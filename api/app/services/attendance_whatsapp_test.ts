import { randomUUID } from 'node:crypto'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { z } from 'zod'
import env from '#start/env'
import { sendWahaText, wahaConfig } from '#services/waha'

export const ATTENDANCE_WHATSAPP_TESTS = 'attendance_whatsapp_tests'
const messageIdSchema = z.string().min(1).max(255)
const metaResponse = z.object({
  messages: z.array(z.object({ id: messageIdSchema })).optional(),
  error: z.object({ code: z.int32() }).optional(),
})
export function attendanceWhatsAppTestConfig() {
  const provider = env.get('WHATSAPP_ATTENDANCE_TEST_PROVIDER', 'meta')
  const recipient = env.get('WHATSAPP_TEST_RECIPIENT')?.trim()
  const classroomId = env.get('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID')
  if (
    !env.get('WHATSAPP_ATTENDANCE_TEST_ENABLED') ||
    !recipient ||
    !/^[1-9]\d{6,14}$/.test(recipient)
  )
    return null
  if (classroomId !== undefined && (!Number.isSafeInteger(classroomId) || classroomId <= 0))
    return null
  if (classroomId === undefined && (provider === 'waha' || env.get('NODE_ENV') === 'production'))
    return null

  if (provider === 'waha') {
    const waha = wahaConfig()
    return waha ? { provider, recipient, classroomId, ...waha } : null
  }

  const phoneNumberId = env.get('WHATSAPP_PHONE_NUMBER_ID')?.trim()
  const token = env.get('WHATSAPP_ACCESS_TOKEN')?.trim()
  if (!phoneNumberId || !/^\d+$/.test(phoneNumberId) || !token) return null

  return {
    provider,
    phoneNumberId,
    token,
    recipient,
    classroomId,
    template: env.get('WHATSAPP_ATTENDANCE_TEMPLATE') || 'hello_world',
    language: env.get('WHATSAPP_ATTENDANCE_TEMPLATE_LANGUAGE') || 'en_US',
  }
}

export async function queueAttendanceWhatsAppTest(
  trx: TransactionClientContract,
  attendanceId: number,
  classroomId: number
) {
  const config = attendanceWhatsAppTestConfig()
  if (!config || (config.classroomId !== undefined && config.classroomId !== classroomId)) return
  await trx
    .knexQuery()
    .into(ATTENDANCE_WHATSAPP_TESTS)
    .insert({ attendance_id: attendanceId, provider: config.provider })
    .onConflict('attendance_id')
    .ignore()
}

export async function sendNextAttendanceWhatsAppTest(request = fetch) {
  const config = attendanceWhatsAppTestConfig()
  if (!config) return

  const queue = db
    .from(`${ATTENDANCE_WHATSAPP_TESTS} as w`)
    .join('attendances as a', 'a.id', 'w.attendance_id')
    .where('w.status', 'pending')
    .where('w.provider', config.provider)
    .select('w.attendance_id')
    .orderBy('w.attendance_id')
  if (config.classroomId !== undefined) queue.where('a.classroom_id', config.classroomId)
  const pending = await queue.first()
  if (!pending) return

  const callbackKey = config.provider === 'meta' ? randomUUID() : null
  const claimed = await db
    .from(ATTENDANCE_WHATSAPP_TESTS)
    .where('attendance_id', pending.attendance_id)
    .where('status', 'pending')
    .update({ status: 'sending', callback_key: callbackKey })
  if (!claimed) return

  const { status, httpStatus, messageId, errorCode } = await sendTestMessage(
    config,
    callbackKey,
    request
  )
  const messageIdColumn = config.provider === 'waha' ? 'waha_message_id' : 'meta_message_id'
  await db
    .from(ATTENDANCE_WHATSAPP_TESTS)
    .where('attendance_id', pending.attendance_id)
    .update({
      status,
      http_status: httpStatus,
      ...(messageId && { [messageIdColumn]: messageId }),
      request_error_code: errorCode,
    })
  if (status !== 'accepted') {
    logger.warn(
      { provider: config.provider, status, httpStatus, errorCode },
      'Envio do WhatsApp de teste sem confirmação de aceite'
    )
  }
}

async function sendTestMessage(
  config: NonNullable<ReturnType<typeof attendanceWhatsAppTestConfig>>,
  callbackKey: string | null,
  request: typeof fetch
) {
  if (config.provider === 'waha') {
    const result = await sendWahaText(
      config,
      config.recipient,
      'Preceptoria: teste de aviso de presença.',
      request
    )
    return { ...result, errorCode: null }
  }
  // A requisição fica fora da transação da frequência. Respostas ambíguas não são reenviadas.
  const url = `https://graph.facebook.com/v25.0/${config.phoneNumberId}/messages`
  try {
    const response = await request(url, {
      method: 'POST',
      headers: new Headers({
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.token}`,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: config.recipient,
        type: 'template',
        biz_opaque_callback_data: callbackKey,
        template: { name: config.template, language: { code: config.language } },
      }),
    })
    const httpStatus = response.status
    const data = await response.json().catch(() => null)
    const meta = metaResponse.safeParse(data).data
    const id = meta?.messages?.[0]?.id
    const errorCode = meta?.error?.code ?? null
    if (response.ok && id) {
      return { status: 'accepted', httpStatus, messageId: id, errorCode }
    }
    const status = !response.ok && httpStatus < 500 && httpStatus !== 408 ? 'failed' : 'unknown'
    return { status, httpStatus, messageId: null, errorCode }
  } catch {
    return { status: 'unknown', httpStatus: null, messageId: null, errorCode: null }
  }
}

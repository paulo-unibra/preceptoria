import { randomUUID } from 'node:crypto'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { z } from 'zod'
import env from '#start/env'

export const ATTENDANCE_WHATSAPP_TESTS = 'attendance_whatsapp_tests'
const metaResponse = z.object({
  messages: z.array(z.object({ id: z.string().min(1).max(255) })).optional(),
  error: z.object({ code: z.int32() }).optional(),
})

export function attendanceWhatsAppTestConfig() {
  const phoneNumberId = env.get('WHATSAPP_PHONE_NUMBER_ID')?.trim()
  const token = env.get('WHATSAPP_ACCESS_TOKEN')?.trim()
  const recipient = env.get('WHATSAPP_TEST_RECIPIENT')?.trim()
  const classroomId = env.get('WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID')
  if (!env.get('WHATSAPP_ATTENDANCE_TEST_ENABLED') || !phoneNumberId || !token || !recipient)
    return null
  if (!/^\d+$/.test(phoneNumberId) || !/^[1-9]\d{6,14}$/.test(recipient)) return null
  if (classroomId !== undefined && (!Number.isSafeInteger(classroomId) || classroomId <= 0))
    return null
  if (env.get('NODE_ENV') === 'production' && classroomId === undefined) return null

  return {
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
    .insert({ attendance_id: attendanceId })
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
    .select('w.attendance_id')
    .orderBy('w.attendance_id')
  if (config.classroomId !== undefined) queue.where('a.classroom_id', config.classroomId)
  const pending = await queue.first()
  if (!pending) return

  const callbackKey = randomUUID()
  const claimed = await db
    .from(ATTENDANCE_WHATSAPP_TESTS)
    .where('attendance_id', pending.attendance_id)
    .where('status', 'pending')
    .update({ status: 'sending', callback_key: callbackKey })
  if (!claimed) return

  // A requisição fica fora da transação da frequência. Respostas ambíguas não são reenviadas.
  let httpStatus: number | null = null
  let status = 'unknown'
  let messageId: string | null = null
  let errorCode: number | null = null
  try {
    const response = await request(
      `https://graph.facebook.com/v25.0/${config.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: config.recipient,
          type: 'template',
          biz_opaque_callback_data: callbackKey,
          template: { name: config.template, language: { code: config.language } },
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      }
    )
    httpStatus = response.status
    const data = metaResponse.safeParse(await response.json().catch(() => null)).data
    const id = data?.messages?.[0]?.id
    if (response.ok && id) {
      messageId = id
      status = 'accepted'
    } else if (!response.ok && httpStatus < 500 && httpStatus !== 408) {
      status = 'failed'
    }
    errorCode = data?.error?.code ?? null
  } catch {
    // Uma falha de conexão não confirma se a Meta recebeu a requisição.
  }

  await db
    .from(ATTENDANCE_WHATSAPP_TESTS)
    .where('attendance_id', pending.attendance_id)
    .update({
      status,
      http_status: httpStatus,
      ...(messageId && { meta_message_id: messageId }),
      request_error_code: errorCode,
    })
  if (status !== 'accepted') {
    logger.warn(
      { status, httpStatus, errorCode },
      'Envio do WhatsApp de teste sem confirmação de aceite'
    )
  }
}

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { z } from 'zod'
import { ATTENDANCE_WHATSAPP_TESTS } from '#services/attendance_whatsapp_test'
import env from '#start/env'

const statuses = ['sent', 'failed', 'delivered', 'read'] as const
const statusSchema = z.object({
  id: z.string().min(1).max(255),
  status: z.enum(statuses),
  biz_opaque_callback_data: z.uuid().optional(),
  errors: z.array(z.object({ code: z.int32() })).optional(),
})

function equal(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export default class WhatsAppWebhookController {
  verify({ request, response }: HttpContext) {
    const token = env.get('WHATSAPP_WEBHOOK_VERIFY_TOKEN')
    if (!token) return response.notFound()
    const query = request.qs()
    const challenge = query['hub.challenge']
    const supplied = query['hub.verify_token']
    if (
      query['hub.mode'] !== 'subscribe' ||
      typeof challenge !== 'string' ||
      typeof supplied !== 'string' ||
      !equal(supplied, token)
    ) {
      return response.forbidden()
    }
    return response.type('text/plain').send(challenge)
  }

  async receive({ request, response }: HttpContext) {
    const secret = env.get('WHATSAPP_APP_SECRET')
    const phoneNumberId = env.get('WHATSAPP_PHONE_NUMBER_ID')?.trim()
    if (!secret || !phoneNumberId) return response.notFound()
    const raw = request.raw()
    const signature = request.header('x-hub-signature-256')
    if (
      !raw ||
      !signature ||
      !equal(signature, `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`)
    ) {
      return response.forbidden()
    }

    const payload = request.body()
    if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry))
      return response.ok({ received: true })

    for (const entry of payload.entry) {
      if (!Array.isArray(entry?.changes)) continue
      for (const change of entry.changes) {
        const value = change?.value
        if (
          change?.field !== 'messages' ||
          value?.metadata?.phone_number_id !== phoneNumberId ||
          !Array.isArray(value.statuses)
        )
          continue
        for (const record of value.statuses) {
          const parsed = statusSchema.safeParse(record)
          if (!parsed.success) continue
          const event = parsed.data
          const prior = statuses.slice(0, statuses.indexOf(event.status))
          await db
            .from(ATTENDANCE_WHATSAPP_TESTS)
            .where('provider', 'meta')
            .where((query) => {
              query.where('meta_message_id', event.id)
              if (event.biz_opaque_callback_data)
                query.orWhere('callback_key', event.biz_opaque_callback_data)
            })
            .where((query) =>
              query.whereNull('meta_message_id').orWhere('meta_message_id', event.id)
            )
            .where((query) =>
              query.whereNull('delivery_status').orWhereIn('delivery_status', prior)
            )
            .update({
              meta_message_id: event.id,
              delivery_status: event.status,
              delivery_error_code:
                event.status === 'failed' ? (event.errors?.[0]?.code ?? null) : null,
            })
        }
      }
    }
    return response.ok({ received: true })
  }
}

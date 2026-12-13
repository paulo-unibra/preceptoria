import { z } from 'zod'
import env from '#start/env'

const messageId = z.string().min(1).max(255)
const message = z.object({ id: z.union([messageId, z.object({ _serialized: messageId })]) })
const contact = z.object({
  numberExists: z.literal(true),
  chatId: z.string().regex(/^\d+@(?:c\.us|lid)$/),
})

export function wahaConfig() {
  const baseUrl = env.get('WHATSAPP_WAHA_URL')?.trim()
  const apiKey = env.get('WHATSAPP_WAHA_API_KEY')?.trim()
  const session = env.get('WHATSAPP_WAHA_SESSION')?.trim() || 'default'
  if (!baseUrl || !apiKey || !URL.canParse(baseUrl) || !/^[a-zA-Z0-9_-]+$/.test(session))
    return null
  const url = new URL(baseUrl)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
  return { url, apiKey, session }
}

export async function sendWahaText(
  config: NonNullable<ReturnType<typeof wahaConfig>>,
  phone: string,
  text: string,
  request: typeof fetch = fetch
) {
  const { apiKey, session, url } = config
  const options = {
    headers: new Headers({ 'Content-Type': 'application/json', 'X-Api-Key': apiKey }),
    redirect: 'error' as const,
    signal: AbortSignal.timeout(8_000),
  }
  let httpStatus: number | null = null
  let sending = false
  try {
    const contactUrl = new URL('/api/contacts/check-exists', url)
    contactUrl.search = new URLSearchParams({ phone, session }).toString()
    const lookup = await request(contactUrl, options)
    httpStatus = lookup.status
    const found = contact.safeParse(await lookup.json().catch(() => null)).data
    if (!lookup.ok || !found) return { status: 'failed', httpStatus, messageId: null }

    sending = true
    httpStatus = null
    const response = await request(new URL('/api/sendText', url), {
      ...options,
      method: 'POST',
      body: JSON.stringify({ session, chatId: found.chatId, text }),
    })
    httpStatus = response.status
    const rawId = message.safeParse(await response.json().catch(() => null)).data?.id
    const id = typeof rawId === 'object' ? rawId._serialized : rawId
    if (response.ok && id) return { status: 'accepted', httpStatus, messageId: id }
    const status = !response.ok && httpStatus < 500 && httpStatus !== 408 ? 'failed' : 'unknown'
    return { status, httpStatus, messageId: null }
  } catch {
    return { status: sending ? 'unknown' : 'failed', httpStatus, messageId: null }
  }
}

/** Helpers GeniusPay partagés (webhook HMAC-SHA256). */
const encoder = new TextEncoder()

export const WEBHOOK_MAX_AGE_SECONDS = 300

export async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function timingSafeEqual(left, right) {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  }
  return diff === 0
}

export async function verifyGeniusWebhookSignature(
  rawBody,
  signature,
  timestamp,
  secret,
  { now = Date.now(), maxAgeSeconds = WEBHOOK_MAX_AGE_SECONDS } = {},
) {
  if (!signature || !secret || !timestamp) return false
  const provided = String(signature).replace(/^sha256=/i, '').trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(provided)) return false

  // Fraîcheur obligatoire : bloque les rejeux au-delà de 5 minutes.
  const parsedTimestamp = Number(timestamp)
  if (!Number.isFinite(parsedTimestamp) || parsedTimestamp <= 0) return false
  const timestampMs = parsedTimestamp > 1e12 ? parsedTimestamp : parsedTimestamp * 1000
  if (Math.abs(now - timestampMs) > maxAgeSeconds * 1000) return false

  const expected = await hmacHex(secret, `${timestamp}.${rawBody}`)
  return timingSafeEqual(expected, provided)
}

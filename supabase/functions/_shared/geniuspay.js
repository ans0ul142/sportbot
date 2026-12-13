/** Helpers GeniusPay partagés (webhook HMAC-SHA256). */
const encoder = new TextEncoder()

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
) {
  if (!signature || !secret) return false
  const provided = String(signature).replace(/^sha256=/i, '').trim().toLowerCase()
  const candidates = timestamp ? [`${timestamp}.${rawBody}`, rawBody] : [rawBody]
  for (const candidate of candidates) {
    const expected = await hmacHex(secret, candidate)
    if (timingSafeEqual(expected, provided)) return true
  }
  return false
}

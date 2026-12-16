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
  if (!signature || !secret) return false
  const provided = String(signature).replace(/^sha256=/i, '').trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(provided)) return false

  const headerTimestamp = timestamp === null || timestamp === undefined
    ? ''
    : String(timestamp).trim()

  // Si l'en-tête HTTP est absent, on accepte le timestamp/created_at du JSON
  // signé (repli compatible GeniusPay). S'il est présent mais invalide, aucun
  // repli n'est tenté : la fraîcheur doit être vérifiée sur la valeur annoncée.
  let candidates = []
  if (headerTimestamp) {
    candidates = [headerTimestamp]
  } else {
    try {
      const payload = JSON.parse(rawBody)
      candidates = [
        payload?.timestamp,
        payload?.created_at,
        payload?.data?.timestamp,
        payload?.data?.created_at,
      ]
        .filter((value) => value !== null && value !== undefined && String(value).trim() !== '')
        .map((value) => String(value))
    } catch {
      candidates = []
    }
  }

  for (const candidate of candidates) {
    const numeric = Number(candidate)
    const parsedMs = Number.isFinite(numeric) && numeric > 0
      ? numeric > 1e12
        ? numeric
        : numeric * 1000
      : Date.parse(candidate)
    if (!Number.isFinite(parsedMs)) continue
    if (Math.abs(now - parsedMs) > maxAgeSeconds * 1000) continue
    const expected = await hmacHex(secret, `${candidate}.${rawBody}`)
    if (timingSafeEqual(expected, provided)) return true
  }
  return false
}

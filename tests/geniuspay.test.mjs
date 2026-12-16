import test from 'node:test'
import assert from 'node:assert/strict'

import {
  hmacHex,
  verifyGeniusWebhookSignature,
  WEBHOOK_MAX_AGE_SECONDS,
} from '../supabase/functions/_shared/geniuspay.js'

test('signature webhook GeniusPay : HMAC-SHA256 timestamp.body, fraîcheur 5 min', async () => {
  const secret = 'whsec_test_123'
  const rawBody = JSON.stringify({
    event: 'payment.success',
    data: { reference: 'SB123', status: 'completed', amount: 2250 },
  })
  const now = Date.now()
  const timestamp = String(Math.floor(now / 1000))
  const signature = await hmacHex(secret, `${timestamp}.${rawBody}`)

  assert.equal(WEBHOOK_MAX_AGE_SECONDS, 300)
  assert.equal(await verifyGeniusWebhookSignature(rawBody, signature, timestamp, secret, { now }), true)
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, `sha256=${signature}`, timestamp, secret, { now }),
    true,
  )
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, 'deadbeef', timestamp, secret, { now }),
    false,
  )
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, signature, '1715000001', secret, { now }),
    false,
  )
  assert.equal(await verifyGeniusWebhookSignature(rawBody, '', timestamp, secret, { now }), false)
  assert.equal(await verifyGeniusWebhookSignature(rawBody, signature, timestamp, '', { now }), false)

  // Rejeu : timestamp de plus de 5 minutes refusé.
  const oldTimestamp = String(Math.floor((now - 301_000) / 1000))
  const oldSignature = await hmacHex(secret, `${oldTimestamp}.${rawBody}`)
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, oldSignature, oldTimestamp, secret, { now }),
    false,
  )

  // Timestamp absent ou signature sur le corps brut uniquement : refusés.
  const rawOnlySignature = await hmacHex(secret, rawBody)
  assert.equal(await verifyGeniusWebhookSignature(rawBody, rawOnlySignature, '', secret, { now }), false)
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, rawOnlySignature, timestamp, secret, { now }),
    false,
  )
})

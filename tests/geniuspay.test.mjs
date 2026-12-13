import test from 'node:test'
import assert from 'node:assert/strict'

import {
  hmacHex,
  verifyGeniusWebhookSignature,
} from '../supabase/functions/_shared/geniuspay.js'

test('signature webhook GeniusPay : HMAC-SHA256 timestamp.body', async () => {
  const secret = 'whsec_test_123'
  const rawBody = JSON.stringify({
    event: 'payment.success',
    data: { reference: 'SB123', status: 'completed', amount: 2250 },
  })
  const timestamp = '1715000000'
  const signature = await hmacHex(secret, `${timestamp}.${rawBody}`)

  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, signature, timestamp, secret),
    true,
  )
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, `sha256=${signature}`, timestamp, secret),
    true,
  )
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, 'deadbeef', timestamp, secret),
    false,
  )
  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, signature, '1715000001', secret),
    false,
  )
  assert.equal(await verifyGeniusWebhookSignature(rawBody, '', timestamp, secret), false)
  assert.equal(await verifyGeniusWebhookSignature(rawBody, signature, timestamp, ''), false)
})

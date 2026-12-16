/**
 * Edge Function Supabase — webhook GeniusPay V3.
 *
 * Vérifie X-Webhook-Signature (HMAC-SHA256) avec GENIUSPAY_WEBHOOK_SECRET.
 * X-Webhook-Timestamp est obligatoire et doit avoir moins de 5 minutes.
 * Le traitement métier est délégué à la RPC atomique
 * `process_payment_webhook` (verrouillage + idempotence + abonnement + commission).
 *
 * Sur payment.success / completed / succeeded :
 *   · transaction → completed + paid_at ;
 *   · abonnement actif +7 jours (weekly) ou +30 jours (monthly) ;
 *   · commission parrain 25 % (563 / 1 875 FCFA) en pending.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { verifyGeniusWebhookSignature } from '../_shared/geniuspay.js'

const SUCCESS_EVENTS = new Set([
  'payment.success',
  'payment.completed',
  'payment.succeeded',
  'payment.confirmed',
])
const SUCCESS_STATUSES = new Set(['completed', 'success', 'succeeded', 'paid'])

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Méthode non autorisée', { status: 405 })

  const rawBody = await req.text()
  const secret = Deno.env.get('GENIUSPAY_WEBHOOK_SECRET')
  if (!secret) return new Response('Webhook non configuré', { status: 500 })

  const signature = req.headers.get('x-webhook-signature') || ''
  const timestamp = req.headers.get('x-webhook-timestamp') || ''
  if (!signature) return new Response('Signature manquante', { status: 401 })
  if (!timestamp) return new Response('Timestamp manquant', { status: 401 })
  if (!(await verifyGeniusWebhookSignature(rawBody, signature, timestamp, secret))) {
    return new Response('Signature invalide ou expirée', { status: 401 })
  }

  let event: any = {}
  try {
    event = JSON.parse(rawBody)
  } catch {
    return new Response('Payload invalide', { status: 400 })
  }

  const eventName = String(event.event || event.type || '').toLowerCase()
  const data = event.data || event
  const status = String(data.status || event.status || '').toLowerCase()
  const isSuccess = SUCCESS_EVENTS.has(eventName) || SUCCESS_STATUSES.has(status)
  if (!isSuccess) return new Response('OK — événement ignoré', { status: 200 })

  const reference = String(
    data.reference ||
      data.transaction_reference ||
      data.metadata?.reference ||
      event.reference ||
      '',
  ).trim()
  if (!reference) return new Response('Référence manquante', { status: 400 })

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const providerTxId = String(
    data.gateway_reference || data.id || data.transaction_id || reference,
  )

  // RPC atomique : verrouillage FOR UPDATE, idempotence, abonnement et commission
  // sont exécutés dans une seule transaction PostgreSQL.
  const { data: result, error: rpcError } = await supabase.rpc(
    'process_payment_webhook',
    {
      p_reference: reference,
      p_provider_tx_id: providerTxId,
      p_status: 'completed',
    },
  )
  if (rpcError) return new Response(rpcError.message, { status: 500 })
  if (!result || result.found === false) {
    return new Response('Transaction introuvable', { status: 404 })
  }
  if (result.ignored) {
    return new Response('OK — événement ignoré', { status: 200 })
  }

  return new Response(
    JSON.stringify({
      received: true,
      ...result,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
})

/**
 * Edge Function Supabase — webhook GeniusPay V3.
 *
 * Vérifie X-Webhook-Signature (HMAC-SHA256) avec GENIUSPAY_WEBHOOK_SECRET.
 * GeniusPay signe `${timestamp}.${rawBody}` (le timestamp est optionnel ici
 * pour rester compatible avec les anciens envois).
 *
 * Sur payment.success / completed / succeeded :
 *   · transaction → completed + paid_at ;
 *   · abonnement actif +7 jours (weekly) ou +30 jours (monthly) ;
 *   · commission parrain 25 % (563 / 1 875 FCFA) en pending.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { verifyGeniusWebhookSignature } from '../_shared/geniuspay.js'

const PLAN_DAYS: Record<string, number> = { weekly: 7, monthly: 30 }
const PLAN_LABELS: Record<string, string> = {
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
}
const AFFILIATE_RATE = 0.25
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
  if (!(await verifyGeniusWebhookSignature(rawBody, signature, timestamp, secret))) {
    return new Response('Signature invalide', { status: 401 })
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

  const { data: txByReference, error: txError } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('reference', reference)
    .maybeSingle()
  if (txError) return new Response(txError.message, { status: 500 })

  let tx = txByReference
  if (!tx) {
    const { data: txByProvider } = await supabase
      .from('payment_transactions')
      .select('*')
      .eq('provider_tx_id', reference)
      .maybeSingle()
    tx = txByProvider
  }
  if (!tx) return new Response('Transaction introuvable', { status: 404 })
  if (['completed', 'paid', 'approved'].includes(String(tx.status))) {
    return new Response('Déjà traité', { status: 200 })
  }

  const providerTxId =
    data.gateway_reference || data.id || data.transaction_id || reference
  const { error: updateError } = await supabase
    .from('payment_transactions')
    .update({
      status: 'completed',
      provider_tx_id: String(providerTxId),
      paid_at: new Date().toISOString(),
    })
    .eq('id', tx.id)
  if (updateError) return new Response(updateError.message, { status: 500 })

  const days = PLAN_DAYS[tx.plan_id] || 30
  const now = Date.now()

  // Prolonge un abonnement actif s'il existe, sinon part de maintenant.
  const { data: previous } = await supabase
    .from('subscriptions')
    .select('expires_at')
    .eq('user_id', tx.user_id)
    .eq('status', 'active')
    .order('expires_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const currentExpiry = previous?.expires_at ? new Date(previous.expires_at).getTime() : 0
  const start = Math.max(now, currentExpiry || 0)
  const expiresAt = new Date(start + days * 24 * 60 * 60 * 1000).toISOString()

  const { data: subscription, error: subError } = await supabase
    .from('subscriptions')
    .insert({
      user_id: tx.user_id,
      plan_id: tx.plan_id,
      plan_label: tx.plan_label || PLAN_LABELS[tx.plan_id] || tx.plan_id,
      status: 'active',
      amount: tx.amount_fcfa,
      currency: 'FCFA',
      started_at: new Date().toISOString(),
      expires_at: expiresAt,
    })
    .select()
    .single()
  if (subError) return new Response(subError.message, { status: 500 })

  const { data: profile } = await supabase
    .from('profiles')
    .select('referred_by')
    .eq('id', tx.user_id)
    .maybeSingle()

  if (profile?.referred_by) {
    const { data: referrer } = await supabase
      .from('profiles')
      .select('id')
      .eq('referral_code', profile.referred_by)
      .maybeSingle()

    if (referrer?.id) {
      await supabase.from('affiliate_commissions').insert({
        partner_id: referrer.id,
        referred_user_id: tx.user_id,
        amount: Math.round(Number(tx.amount_fcfa) * AFFILIATE_RATE),
        currency: 'FCFA',
        status: 'pending',
        plan_label: tx.plan_label || PLAN_LABELS[tx.plan_id] || tx.plan_id,
      })
    }
  }

  return new Response(
    JSON.stringify({
      received: true,
      reference,
      subscription_id: subscription?.id || null,
      expires_at: expiresAt,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
})

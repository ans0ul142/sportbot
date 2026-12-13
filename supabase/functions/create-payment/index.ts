/**
 * Edge Function Supabase — initiation d'un paiement GeniusPay V3.
 *
 * Variables d'environnement (Supabase → Edge Functions → Secrets) :
 *   GENIUSPAY_API_KEY        clé publique pk_…
 *   GENIUSPAY_API_SECRET     clé secrète sk_…
 *   GENIUSPAY_BASE_URL       optionnel, défaut https://geniuspay.ci/api/v1/merchant/payments
 *   GENIUSPAY_WEBHOOK_SECRET whsec_… (utilisé par payment-webhook)
 *   APP_URL                  optionnel, défaut https://vercel.app
 *
 * La transaction est enregistrée en `pending` AVANT l'appel GeniusPay.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const PLANS: Record<string, { amount: number; label: string; days: number }> = {
  weekly: { amount: 2250, label: 'Sportbot Pass Hebdomadaire', days: 7 },
  monthly: { amount: 7500, label: 'Sportbot Pass Mensuel', days: 30 },
}

const PAYMENT_METHODS: Record<string, string> = {
  wave: 'wave',
  orange: 'orange_money',
  mtn: 'mtn_money',
  moov: 'moov_money',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Non authentifié' }, 401)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    )

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) return json({ error: 'Non authentifié' }, 401)

    const body = await req.json().catch(() => ({}))
    const planId = String(body.planId || body.plan_id || '')
    const plan = PLANS[planId]
    if (!plan) return json({ error: 'Formule invalide' }, 400)

    const method = String(body.paymentMethod || body.payment_method || 'wave').toLowerCase()
    const phone = String(body.phone || user.user_metadata?.phone || '').trim()
    const apiKey = Deno.env.get('GENIUSPAY_API_KEY')
    const apiSecret = Deno.env.get('GENIUSPAY_API_SECRET')

    if (!apiKey) {
      return json(
        {
          error: 'Paiement automatique non configuré.',
          fallback: 'manual',
        },
        503,
      )
    }

    const reference = `SB${Date.now()}${crypto.randomUUID().slice(0, 6).toUpperCase()}`
    const adminSupabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const { error: insertError } = await adminSupabase.from('payment_transactions').insert({
      reference,
      user_id: user.id,
      plan_id: planId,
      plan_label: plan.label,
      amount_fcfa: plan.amount,
      payment_method: method,
      status: 'pending',
      metadata: { provider: 'geniuspay', phone, environment: 'live' },
    })
    if (insertError) throw new Error(insertError.message)

    const appUrl = (Deno.env.get('APP_URL') || 'https://vercel.app').replace(/\/+$/, '')
    const returnUrl = body.return_url || `${appUrl}/payment-success`
    const cancelUrl = body.cancel_url || appUrl
    const webhookUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/payment-webhook`
    const endpoint =
      Deno.env.get('GENIUSPAY_BASE_URL') ||
      'https://geniuspay.ci/api/v1/merchant/payments'

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-API-Key': apiKey,
    }
    if (apiSecret) headers['X-API-Secret'] = apiSecret
    else headers.Authorization = `Bearer ${apiKey}`

    const providerResponse = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        reference,
        amount: plan.amount,
        currency: 'XOF',
        payment_method: PAYMENT_METHODS[method] || method,
        description: plan.label,
        customer: {
          email: user.email || '',
          phone,
        },
        // GeniusPay V3 utilise success_url/error_url ; les alias sont conservés
        // pour les versions qui attendent return_url/cancel_url.
        success_url: returnUrl,
        error_url: cancelUrl,
        return_url: returnUrl,
        cancel_url: cancelUrl,
        webhook_url: webhookUrl,
        metadata: {
          reference,
          user_id: user.id,
          plan_id: planId,
          plan_label: plan.label,
        },
      }),
    })

    const raw = await providerResponse.text()
    let payload: any = {}
    try {
      payload = raw ? JSON.parse(raw) : {}
    } catch {
      payload = { message: raw.slice(0, 300) }
    }

    const data = payload?.data || payload
    const checkoutUrl =
      data?.checkout_url ||
      data?.checkoutUrl ||
      data?.payment_url ||
      data?.paymentUrl ||
      data?.url

    if (!providerResponse.ok || !checkoutUrl) {      const message =
        payload?.message ||
        payload?.error?.message ||
        payload?.error ||
        `GeniusPay HTTP ${providerResponse.status}`
      await adminSupabase
        .from('payment_transactions')
        .update({
          status: 'failed',
          metadata: { provider: 'geniuspay', error: String(message).slice(0, 300), phone },
        })
        .eq('reference', reference)

      return json(
        {
          error: `Paiement en ligne indisponible : ${message}`,
          fallback: 'manual',
          reference,
        },
        502,
      )
    }

    // Conserve la référence GeniusPay pour la réconciliation webhook.
    if (data?.reference) {
      await adminSupabase
        .from('payment_transactions')
        .update({
          provider_tx_id: String(data.reference),
          metadata: {
            provider: 'geniuspay',
            phone,
            environment: 'live',
            genius_reference: String(data.reference),
          },
        })
        .eq('reference', reference)
    }

    return json({
      checkout_url: checkoutUrl,
      payment_url: checkoutUrl,
      reference,
      provider_reference: data?.reference || data?.id || null,
      status: data?.status || 'pending',
    })
  } catch (err) {
    return json({ error: (err as Error).message || 'Erreur de paiement.' }, 400)
  }
})

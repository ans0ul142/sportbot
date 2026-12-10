import { createClient } from 'https://esm.sh'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const PLANS: Record<string, { amount: number; label: string }> = {
  weekly: { amount: 2250, label: 'Sportbot Pass Hebdomadaire' },
  monthly: { amount: 7500, label: 'Sportbot Pass Mensuel' },
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization')!
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Non authentifié' }), { status: 401, headers: corsHeaders })
    }

    const { planId, paymentMethod, phone } = await req.json()
    const plan = PLANS[planId]
    if (!plan) {
      return new Response(JSON.stringify({ error: 'Formule invalide' }), { status: 400, headers: corsHeaders })
    }

    const reference = `SB${Date.now()}${crypto.randomUUID().slice(0, 6).toUpperCase()}`
    const adminSupabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    await adminSupabase.from('payment_transactions').insert({
      reference,
      user_id: user.id,
      plan_id: planId,
      amount_fcfa: plan.amount,
      payment_method: paymentMethod,
      status: 'pending',
    })

    // Appel API CinetPay v2
    const res = await fetch(Deno.env.get('MM_API_URL')!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: Deno.env.get('MM_API_KEY')!,
        site_id: Deno.env.get('CINETPAY_SITE_ID')!,
        transaction_id: reference,
        amount: plan.amount,
        currency: 'XOF',
        description: plan.label,
        notify_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/payment-webhook`,
        return_url: `${Deno.env.get('APP_URL')}/dashboard?payment=success`,
        channels: 'MOBILE_MONEY',
        customer_phone_number: phone,
        customer_country: 'CI',
      }),
    })

    const data = await res.json()
    if (data.code !== '201') {
      throw new Error(data.description || data.message || 'Erreur CinetPay')
    }

    return new Response(
      JSON.stringify({ payment_url: data.data.payment_url, reference }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 400, headers: corsHeaders })
  }
})

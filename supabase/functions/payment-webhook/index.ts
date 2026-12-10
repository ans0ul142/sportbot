import { createClient } from 'https://esm.sh'

const PLAN_DAYS: Record<string, number> = { weekly: 7, monthly: 30 }
// 25 % du montant net : ≈563 FCFA pour 2 250 FCFA (hebdo), 1 875 FCFA pour 7 500 FCFA (mensuel).
const AFFILIATE_RATE = 0.25

Deno.serve(async (req) => {
  try {
    // CinetPay envoie les notifications en form-urlencoded ou JSON
    const contentType = req.headers.get('content-type') || ''
    let transactionId = ''
    if (contentType.includes('application/json')) {
      const body = await req.json()
      transactionId = body.cpm_trans_id
    } else {
      const form = await req.formData()
      transactionId = String(form.get('cpm_trans_id') || '')
    }

    if (!transactionId) return new Response('Transaction manquante', { status: 400 })

    // Vérification officielle du statut auprès de CinetPay (recommandé en plus du header)
    const verifyRes = await fetch('https://cinetpay.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: Deno.env.get('MM_API_KEY')!,
        site_id: Deno.env.get('CINETPAY_SITE_ID')!,
        transaction_id: transactionId,
      }),
    })
    const verifyData = await verifyRes.json()
    if (verifyData.code !== '00' || verifyData.data?.status !== 'ACCEPTED') {
      return new Response('Paiement non validé', { status: 200 })
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const { data: tx } = await supabase
      .from('payment_transactions')
      .select('*')
      .eq('reference', transactionId)
      .single()

    if (!tx || tx.status === 'paid') return new Response('Déjà traité', { status: 200 })

    await supabase
      .from('payment_transactions')
      .update({
        status: 'paid',
        provider_tx_id: verifyData.data.operator_id || transactionId,
        paid_at: new Date().toISOString(),
      })
      .eq('id', tx.id)

    const days = PLAN_DAYS[tx.plan_id] || 7
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()

    const { data: sub } = await supabase
      .from('subscriptions')
      .insert({
        user_id: tx.user_id,
        plan_id: tx.plan_id,
        status: 'active',
        payment_method: tx.payment_method,
        expires_at: expiresAt,
      })
      .select()
      .single()

    const { data: profile } = await supabase
      .from('profiles')
      .select('referred_by')
      .eq('id', tx.user_id)
      .single()

    if (profile?.referred_by && sub) {
      await supabase.from('affiliate_commissions').insert({
        referrer_id: profile.referred_by,
        referred_user_id: tx.user_id,
        subscription_id: sub.id,
        amount_fcfa: Math.round(tx.amount_fcfa * AFFILIATE_RATE),
        status: 'pending',
      })
    }

    return new Response('OK', { status: 200 })
  } catch (err) {
    return new Response((err as Error).message, { status: 500 })
  }
})

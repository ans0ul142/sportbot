/**
 * Edge Function Supabase — notification Telegram d'un paiement en attente.
 *
 * Sécurité :
 *   · POST authentifié par un jeton utilisateur Supabase (Authorization: Bearer) ;
 *   · l'utilisateur doit être propriétaire de la transaction `pending` OU admin
 *     (`public.profiles.is_admin = true`) ;
 *   · Origin / Referer limités à localhost, *.vercel.app et APP_URL.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const APP_URL = (Deno.env.get('APP_URL') || '').trim()
const ALLOWED_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function isAllowedOrigin(origin) {
  if (!origin || origin === 'null') return false
  try {
    const url = new URL(origin)
    if (!['http:', 'https:'].includes(url.protocol)) return false
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return true
    if (url.hostname === 'vercel.app' || url.hostname.endsWith('.vercel.app')) return true
    if (APP_URL) {
      const allowed = new URL(APP_URL)
      if (url.origin === allowed.origin) return true
    }
    return false
  } catch {
    return false
  }
}

function resolveAllowedOrigin(req) {
  const origin = (req.headers.get('origin') || '').trim()
  if (isAllowedOrigin(origin)) return origin
  const referer = (req.headers.get('referer') || '').trim()
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin
      if (isAllowedOrigin(refOrigin)) return refOrigin
    } catch {
      /* Referer invalide */
    }
  }
  return null
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    ...ALLOWED_HEADERS,
  }
}

const json = (body, status = 200, origin = null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(origin ? corsHeaders(origin) : {}),
    },
  })

Deno.serve(async (req) => {
  try {
    const origin = resolveAllowedOrigin(req)

    if (req.method === 'OPTIONS') {
      if (!origin) return json({ error: 'Origine non autorisée' }, 403)
      return new Response('ok', { headers: corsHeaders(origin) })
    }
    if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405, origin)

    // 1. Authentification stricte : jeton utilisateur obligatoire.
    const authHeader = req.headers.get('authorization') || ''
    const bearer = authHeader.match(/^Bearer\s+(.+)$/i)
    const token = bearer?.[1]?.trim()
    if (!token) return json({ error: 'Non authentifié' }, 401, origin)

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!supabaseUrl || !anonKey) {
      console.error('[notify-admin-payment] configuration Supabase incomplète')
      return json({ error: 'Configuration serveur incomplète' }, 500, origin)
    }

    // Client porté par le jeton : la RLS s'applique (own / admin).
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    const { data: userData, error: authError } = await supabase.auth.getUser(token)
    const user = userData?.user
    if (authError || !user) return json({ error: 'Non authentifié' }, 401, origin)

    // 2. Validation d'origine pour les appels authentifiés.
    if (!origin) return json({ error: 'Origine non autorisée' }, 403)

    // 3. Lecture de la transaction demandée : id, référence ou provider_tx_id.
    let payload
    try {
      payload = await req.json()
    } catch {
      return json({ error: 'Payload invalide' }, 400, origin)
    }

    const record = payload?.record || payload?.transaction || payload || {}
    const transactionId = payload?.transaction_id || record?.id || null
    const reference =
      payload?.reference || record?.reference || record?.provider_tx_id || null
    if (!transactionId && !reference) {
      return json({ error: 'Transaction requise' }, 400, origin)
    }

    let tx = null
    if (transactionId) {
      const { data, error } = await supabase
        .from('payment_transactions')
        .select('id, user_id, reference, provider_tx_id, status, plan_id, plan_label, amount_fcfa, payment_method, created_at')
        .eq('id', transactionId)
        .maybeSingle()
      if (error) {
        console.error('[notify-admin-payment] lecture transaction :', error.message)
        return json({ error: 'Lecture de la transaction impossible' }, 500, origin)
      }
      tx = data
    }
    if (!tx && reference) {
      const byReference = await supabase
        .from('payment_transactions')
        .select('id, user_id, reference, provider_tx_id, status, plan_id, plan_label, amount_fcfa, payment_method, created_at')
        .eq('reference', reference)
        .maybeSingle()
      tx = byReference.data || null
      if (!tx) {
        const byProvider = await supabase
          .from('payment_transactions')
          .select('id, user_id, reference, provider_tx_id, status, plan_id, plan_label, amount_fcfa, payment_method, created_at')
          .eq('provider_tx_id', reference)
          .maybeSingle()
        tx = byProvider.data || null
      }
    }
    if (!tx) return json({ error: 'Transaction introuvable ou non autorisée' }, 403, origin)

    // 4. Autorisation : propriétaire d'une transaction pending, ou admin.
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_admin')
      .eq('id', user.id)
      .maybeSingle()
    const isAdmin = profile?.is_admin === true
    const isOwner = tx.user_id === user.id
    if (!isOwner && !isAdmin) {
      return json({ error: 'Accès refusé' }, 403, origin)
    }
    if (!isAdmin && tx.status !== 'pending') {
      return json({ error: 'Transaction non en attente' }, 403, origin)
    }
    if (tx.status !== 'pending') {
      return json({ ignored: true, status: tx.status }, 200, origin)
    }

    // 5. Notification Telegram admin.
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const chatId = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')
    if (!botToken || !chatId) {
      return json({ error: 'Secrets TELEGRAM_BOT_TOKEN ou TELEGRAM_ADMIN_CHAT_ID manquants' }, 500, origin)
    }

    const adminUrl = `${(APP_URL || 'https://sportbot-nine.vercel.app').replace(/\/+$/, '')}/admin`
    const text = [
      '🔔 Nouveau paiement Sportbot en attente',
      '',
      `• Formule : ${tx.plan_id === 'monthly' ? 'Mensuel (7 500 FCFA)' : 'Hebdo (2 250 FCFA)'}`,
      `• Montant : ${tx.amount_fcfa} FCFA`,
      `• Opérateur : ${String(tx.payment_method || '').toUpperCase()}`,
      `• Référence SMS : ${tx.provider_tx_id || tx.reference}`,
      '',
      `👉 Valider ici : ${adminUrl}`,
    ].join('\n')

    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    })
    const tgData = await tgRes.json().catch(() => ({}))
    return json(tgData, tgRes.ok ? 200 : 400, origin)
  } catch (error) {
    console.error('[notify-admin-payment] erreur :', error)
    return json({ error: 'Erreur interne' }, 500)
  }
})

/**
 * ============================================================================
 *  PAIEMENT HYBRIDE — configuration et helpers purs
 * ============================================================================
 *  Trois modes, pilotés par VITE_PAYMENT_MODE :
 *
 *    · 'manual'      : virement Mobile Money vers un numéro marchand, puis
 *                      validation par un administrateur (payment_transactions).
 *    · 'aggregator'  : appel de l'Edge Function Supabase `create-payment`
 *                      (GeniusPay V3 : Wave, Orange, MTN, Moov).
 *    · 'demo'        : paiement simulé local (aucune base, aucun réseau).
 *
 *  Règles de repli :
 *    - mode absent + Supabase connecté  → 'aggregator' (GeniusPay, repli manuel UI) ;
 *    - mode absent + Supabase absent    → 'demo' ;
 *    - 'manual'/'aggregator' sans Supabase → 'demo' (impossible de persister).
 *
 *  Ce module ne contient que des fonctions pures (hors `paymentConfig`, calculé
 *  une fois depuis import.meta.env) pour rester testable sans navigateur.
 * ============================================================================
 */
import site from '../config/site.js'
import { isSupabaseEnabled } from './supabase.js'

const env = import.meta.env || {}

export const PAYMENT_MODES = ['manual', 'aggregator', 'demo']

export const PAYMENT_MODE_LABEL = {
  manual: 'Paiement manuel (Mobile Money)',
  aggregator: 'Paiement en ligne (GeniusPay)',
  demo: 'Paiement simulé (démo)',
}

/** Modes qui exigent Supabase pour persister la transaction. */
export const REMOTE_PAYMENT_MODES = ['manual', 'aggregator']

export const MERCHANT_ENV_KEYS = {
  wave: 'VITE_MERCHANT_WAVE',
  orange: 'VITE_MERCHANT_ORANGE',
  mtn: 'VITE_MERCHANT_MTN',
  moov: 'VITE_MERCHANT_MOOV',
}

/**
 * Détermine le mode effectif.
 * @param {{ configured?: string, supabaseEnabled?: boolean }} options
 */
export function resolvePaymentMode({ configured, supabaseEnabled = false } = {}) {
  const mode = String(configured || '').trim().toLowerCase()

  if (PAYMENT_MODES.includes(mode)) {
    if (REMOTE_PAYMENT_MODES.includes(mode) && !supabaseEnabled) return 'demo'
    return mode
  }

  return supabaseEnabled ? 'aggregator' : 'demo'
}

/** Lit les numéros/liens marchands depuis un objet d'environnement. */
export function readMerchants(source = {}) {
  return Object.fromEntries(
    Object.entries(MERCHANT_ENV_KEYS).map(([methodId, key]) => {
      const value = String(source[key] || '').trim()
      return [methodId, value || null]
    }),
  )
}

/** Numéro ou lien marchand d'un opérateur ('wave' | 'orange' | 'mtn' | 'moov'). */
export function merchantFor(methodId, merchants) {
  const id = String(methodId || '').trim().toLowerCase()
  const value = merchants?.[id]
  return value ? String(value).trim() : null
}

/** Un lien marchand (http(s) ou tel:) s'affiche comme bouton, sinon copie. */
export function isPaymentLink(value) {
  return /^(https?:\/\/|tel:)/i.test(String(value || '').trim())
}

/** Référence SMS : 4 à 80 caractères, au moins un chiffre ou une lettre. */
export function normalizeReference(value) {
  const reference = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (reference.length < 4 || reference.length > 80) return null
  if (!/[A-Za-z0-9]/.test(reference)) return null
  return reference
}

/** Libellé d'un opérateur tel qu'affiché dans le site. */
export function paymentMethodLabel(methodId) {
  return site.paymentMethods.find((m) => m.id === methodId)?.name || methodId
}

/** Durée d'activation associée à une formule. */
export function planDurationDays(planId) {
  if (planId === 'weekly') return 7
  if (planId === 'monthly') return 30
  return 30
}

/**
 * Ligne à insérer dans `public.payment_transactions` (mode manual).
 * Le format correspond exactement aux colonnes du schéma.
 */
export function buildPaymentTransaction({ userId, plan, method, reference } = {}) {
  const normalized = normalizeReference(reference)
  if (!userId) throw new Error('user_id requis')
  if (!plan?.id || !Number.isFinite(Number(plan.price))) throw new Error('formule invalide')
  if (!method) throw new Error('opérateur requis')
  if (!normalized) throw new Error('référence SMS invalide')

  return {
    user_id: userId,
    plan_id: plan.id,
    plan_label: plan.name,
    amount_fcfa: Number(plan.price),
    payment_method: String(method).toLowerCase(),
    reference: normalized,
    provider_tx_id: normalized,
    status: 'pending',
  }
}

/**
 * Corps envoyé à l'Edge Function `create-payment` (GeniusPay V3).
 * Champs neutres côté frontend ; l'Edge Function mappe l'opérateur.
 */
export function buildAggregatorPayload({
  userId,
  plan,
  method,
  origin = '',
  returnUrl = '',
  phone = '',
  email = '',
} = {}) {
  if (!userId) throw new Error('user_id requis')
  if (!plan?.id || !Number.isFinite(Number(plan.price))) throw new Error('formule invalide')
  if (!method) throw new Error('opérateur requis')

  const redirect = returnUrl || `${String(origin).replace(/\/+$/, '')}/payment-success`

  return {
    user_id: userId,
    plan_id: plan.id,
    plan_label: plan.name,
    amount_fcfa: Number(plan.price),
    currency: 'XOF',
    payment_method: String(method).toLowerCase(),
    description: `Kôrô Kalkul — ${plan.name}`,
    phone: String(phone || '').trim(),
    customer: {
      email: String(email || '').trim(),
      phone: String(phone || '').trim(),
    },
    return_url: redirect,
    redirect_url: redirect,
  }
}

/** Extrait une URL de paiement quelle que soit la réponse de l'agrégateur. */
export function extractPaymentUrl(data) {
  if (typeof data === 'string') {
    return /^https?:\/\//i.test(data.trim()) ? data.trim() : null
  }

  const candidates = [
    data?.payment_url,
    data?.paymentUrl,
    data?.checkout_url,
    data?.url,
    data?.data?.payment_url,
    data?.data?.paymentUrl,
    data?.data?.checkout_url,
    data?.data?.url,
  ]

  return (
    candidates.find((value) => typeof value === 'string' && /^https?:\/\//i.test(value.trim()))?.trim() ||
    null
  )
}

/** Configuration résolue une fois pour toute l'application. */
export const paymentConfig = {
  mode: resolvePaymentMode({
    configured: env.VITE_PAYMENT_MODE,
    supabaseEnabled: isSupabaseEnabled,
  }),
  configuredMode: String(env.VITE_PAYMENT_MODE || '').trim().toLowerCase() || null,
  merchants: readMerchants(env),
  returnUrl: String(env.VITE_PAYMENT_RETURN_URL || '').trim(),
  currency: 'XOF',
}

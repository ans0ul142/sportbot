/**
 * ============================================================================
 *  CLIENT SUPABASE — configuration et repli « mode démo »
 * ============================================================================
 *  Le client n'est créé que si VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY
 *  sont définies. Sans ces variables, `supabase` vaut `null` et toute
 *  l'application continue de fonctionner en local (localStorage), sans réseau.
 *
 *  Les fonctions de ce module sont pures (hors stockage du code de parrainage),
 *  ce qui permet de les tester sans navigateur ni réseau.
 * ============================================================================
 */
import { createClient } from '@supabase/supabase-js'
import { readAuthReturn } from './authMessages.js'

const env = import.meta.env || {}

export const SUPABASE_URL = env.VITE_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY || ''
/**
 * Schéma PostgREST interrogé. `schema.sql` crée les tables dans `public` : ce
 * schéma doit donc être exposé dans Supabase → Settings → API → Exposed schemas
 * (sinon PostgREST répond PGRST106/PGRST205 et le profil n'est jamais chargé).
 */
export const SUPABASE_SCHEMA = env.VITE_SUPABASE_SCHEMA || 'public'

/**
 * Création défensive : une URL invalide ou une clé mal formée ne doit jamais
 * casser le démarrage de l'application — on retombe alors en mode démo.
 */
function createSupabaseClient(url, key) {
  if (!url || !key) return null
  try {
    return createClient(url, key, {
      db: { schema: SUPABASE_SCHEMA },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      // Pas d'en-tête personnalisé : les Edge Functions n'autorisent que ceux de
      // supabase-js, et le navigateur bloquerait paiement, notifications et IA.
    })
  } catch (error) {
    console.warn('[Kôrô] Supabase désactivé (configuration invalide) :', error.message)
    return null
  }
}

/** Lu avant la création du client, qui efface ces informations de l'adresse. */
export const authReturn =
  typeof window === 'undefined' || !window.location
    ? readAuthReturn()
    : readAuthReturn(window.location.hash, window.location.search)

export let supabase = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY)

/** Réservé aux tests : remplace le client pour mocker les appels réseau. */
export function setSupabaseClientForTests(client) {
  supabase = client
}

/** Vrai uniquement si les variables sont fournies ET que le client a pu être créé. */
export const isSupabaseEnabled = Boolean(supabase)

/** Indique au reste de l'app ce qui est disponible, sans exposer la clé. */
export const supabaseConfig = {
  enabled: isSupabaseEnabled,
  url: isSupabaseEnabled ? SUPABASE_URL : null,
  hasAnonKey: Boolean(SUPABASE_ANON_KEY),
  schema: SUPABASE_SCHEMA,
}

/* --------------------------------------------------------------- parrainage */

export const REFERRAL_STORAGE_KEY = 'sportbot:referral'

/** Normalise un code de parrainage (majuscules, 4 à 32 caractères sûrs). */
export function normalizeReferralCode(value) {
  if (value === null || value === undefined) return null
  const code = String(value)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32)
  return code.length >= 4 ? code : null
}

/** Extrait `?ref=CODE` d'une query string (ou de `location.search`). */
export function readReferralFromUrl(search = '') {
  try {
    return normalizeReferralCode(new URLSearchParams(search).get('ref'))
  } catch {
    return null
  }
}

/** Mémorise le code pour l'inscription qui suivra. */
export function rememberReferral(code) {
  const normalized = normalizeReferralCode(code)
  if (!normalized) return null
  try {
    localStorage.setItem(REFERRAL_STORAGE_KEY, normalized)
  } catch {
    /* stockage indisponible : le code reste utilisable pour cette page */
  }
  return normalized
}

/** Code mémorisé lors d'une visite précédente. */
export function readStoredReferral() {
  try {
    return normalizeReferralCode(localStorage.getItem(REFERRAL_STORAGE_KEY))
  } catch {
    return null
  }
}

export function clearStoredReferral() {
  try {
    localStorage.removeItem(REFERRAL_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

/** URL d'abord, stockage ensuite. Mémorise au passage le code trouvé. */
export function resolveReferral(search = '') {
  const fromUrl = readReferralFromUrl(search)
  if (fromUrl) return rememberReferral(fromUrl)
  return readStoredReferral()
}

/** Lien de parrainage prêt à partager. */
export function buildReferralLink(code, origin = '') {
  const normalized = normalizeReferralCode(code)
  const base = String(origin || '').replace(/\/+$/, '')
  if (!normalized) return null
  return `${base}/?ref=${encodeURIComponent(normalized)}`
}

/* ------------------------------------------------------- profil & abonnement */

/**
 * `true` si l'abonnement est actif.
 *
 * Règles :
 *  · un statut explicite autre que « active » (cancelled, expired, pending…)
 *    désactive l'abonnement, même si `expires_at` est dans le futur ;
 *  · une ligne `status = 'active'` sans date de fin est considérée comme
 *    illimitée (utile pour un accès offert / administrateur) ;
 *  · sans statut (ancienne ligne), on retombe sur `expires_at > now()`.
 */
export function isActiveSubscription(subscription, now = new Date()) {
  if (!subscription) return false

  const status =
    typeof subscription.status === 'string' ? subscription.status.trim().toLowerCase() : null

  if (status && status !== 'active') return false

  if (!subscription.expires_at) {
    return status === 'active'
  }

  const expires = new Date(subscription.expires_at).getTime()
  return Number.isFinite(expires) && expires > new Date(now).getTime()
}

/**
 * Accès complet aux combinés : administrateur, abonnement actif (`isSubscribed`),
 * ou session locale historique qui n'a que `plan`.
 */
export function hasFullAccess(user) {
  if (!user) return false
  if (user.isAdmin === true) return true
  return Boolean(user.isSubscribed ?? user.plan)
}

/** Date de fin utilisée pour classer les abonnements (illimité = +∞). */
function subscriptionEnd(row) {
  if (!row?.expires_at) return Infinity
  const time = new Date(row.expires_at).getTime()
  return Number.isFinite(time) ? time : -Infinity
}

/** Choisit l'abonnement actif le plus récent parmi des lignes. */
export function pickActiveSubscription(rows, now = new Date()) {
  if (!Array.isArray(rows)) return null
  return (
    rows
      .filter((row) => isActiveSubscription(row, now))
      .sort(
        (a, b) =>
          subscriptionEnd(b) - subscriptionEnd(a) ||
          new Date(b.created_at || 0) - new Date(a.created_at || 0),
      )[0] || null
  )
}

/** Garde seulement la formule : « … Pass Hebdomadaire » (ancien nom) → « Hebdomadaire ». */
export const cleanPlanLabel = (label) =>
  String(label || '').replace(/^.*\bpass\s+/i, '').replace(/^kôrô kalkul\s+/i, '').trim()

/** Nom affiché déduit de l'e-mail. */
export function nameFromEmail(email = '') {
  const local = String(email).split('@')[0] || ''
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : 'Utilisateur'
}

/**
 * Fusionne session Supabase + ligne `public.profiles` + abonnement actif
 * en un utilisateur unique consommé par l'application.
 *
 * Robuste aux erreurs : si la table `profiles` n'est pas encore déployée, on
 * retombe sur les métadonnées du compte plutôt que de bloquer l'utilisateur.
 */
export function mapProfileToUser({
  authUser = null,
  profile = null,
  subscription = null,
  now = new Date(),
} = {}) {
  const meta = authUser?.user_metadata || {}
  const email = profile?.email || authUser?.email || ''
  const active = isActiveSubscription(subscription, now)
  const isAdmin = Boolean(profile?.is_admin)

  // Un administrateur a toujours l'accès complet, même sans abonnement payant.
  // On renseigne aussi `plan` / `planLabel` pour les composants historiques qui
  // testent encore `user.plan` ; `isSubscribed` reste la source de vérité.
  const isSubscribed = isAdmin || active
  const plan = active ? subscription.plan_id || 'monthly' : isAdmin ? 'admin' : null
  const planLabel = active
    ? cleanPlanLabel(subscription.plan_label) || 'Abonné'
    : isAdmin
      ? 'Administrateur'
      : null

  return {
    id: authUser?.id || profile?.id || null,
    email,
    name: profile?.full_name || meta.full_name || meta.name || nameFromEmail(email),
    plan,
    planLabel,
    subscribedUntil: active ? subscription.expires_at : null,
    isSubscribed,
    isAdmin,
    referralCode: normalizeReferralCode(profile?.referral_code) || normalizeReferralCode(meta.referral_code),
    referredBy: profile?.referred_by || null,
    createdAt: profile?.created_at || authUser?.created_at || null,
    profileLoaded: Boolean(profile),
    source: 'supabase',
  }
}

/* ------------------------------------------------------------- commissions */

/** Cumul des commissions, séparé entre payées et en attente (annulées exclues). */
export function sumCommissions(rows = []) {
  return rows.reduce(
    (acc, row) => {
      if (row?.status === 'cancelled') return acc
      const amount = Number(row?.amount) || 0
      acc.total += amount
      if (row?.status === 'paid') acc.paid += amount
      else acc.pending += amount
      return acc
    },
    { total: 0, paid: 0, pending: 0 },
  )
}

export default supabase

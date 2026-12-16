import { supabase } from './supabase.js'

const GUEST_KEY = 'sportbot:guest_id'

const todayKey = () => new Date().toISOString().slice(0, 10)

const makeId = () => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    /* fallback ci-dessous */
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** Identifiant local persistant pour les tickets d'un visiteur non connecté. */
export function getGuestId() {
  try {
    const existing = localStorage.getItem(GUEST_KEY)
    if (existing) return existing
    const next = makeId()
    localStorage.setItem(GUEST_KEY, next)
    return next
  } catch {
    return null
  }
}

const normalizePick = (pick = {}) => {
  const status = ['pending', 'won', 'lost'].includes(pick.status) ? pick.status : 'pending'
  return {
    matchId: pick.matchId || pick.match_id || '',
    home: pick.home || 'Domicile',
    away: pick.away || 'Extérieur',
    kickoff: pick.kickoff || '',
    leagueName: pick.leagueName || pick.league_name || '',
    market: pick.market || '1X2',
    selection: pick.selection || pick.tip || '',
    odds: Number(pick.odds) || 1.45,
    confidence: Number(pick.confidence) || Number(pick.successRate) || 0,
    successRate: Number(pick.successRate) || Number(pick.confidence) || 0,
    rule: pick.rule || null,
    ruleLabel: pick.ruleLabel || '',
    status,
    evaluation: pick.evaluation || { status },
  }
}

/** Formate une ligne `user_combos` comme un combiné attendu par History.jsx. */
export function normalizeUserCombo(row = {}) {
  const status = ['pending', 'won', 'lost'].includes(row.status) ? row.status : 'pending'
  const picks = (row.picks || []).map(normalizePick)
  return {
    historyId: `user-${row.id}`,
    id: row.id,
    date: row.combo_date || String(row.created_at || '').slice(0, 10),
    sport: row.sport || 'football',
    label: row.label || 'Mon ticket IA',
    totalOdds: Number(row.total_odds) || 1,
    stake: Number(row.stake) || 0,
    status,
    picks,
    aiAdvice: row.ai_advice || '',
    providerUsed: row.provider_used || '',
    createdAt: row.created_at || null,
    isUserCombo: true,
  }
}

/**
 * Sauvegarde un combiné généré (IA ou ticket personnalisé) dans user_combos.
 * Utilise user.id si connecté, sinon l'identifiant invité local.
 */
export async function saveGeneratedCombo({ combo, sport, aiAdvice, providerUsed, userId }) {
  if (!supabase) {
    throw new Error('Historique cloud indisponible : configuration Supabase manquante.')
  }
  if (!combo || !Array.isArray(combo.picks) || combo.picks.length === 0) {
    throw new Error('Combiné invalide : aucune sélection à sauvegarder.')
  }
  const guestId = userId ? null : getGuestId()
  if (!userId && !guestId) {
    throw new Error('Impossible de créer un identifiant invité pour la sauvegarde.')
  }

  const row = {
    user_id: userId || null,
    guest_id: guestId,
    sport: sport || combo.sport || 'football',
    label: combo.label || 'Mon ticket IA',
    total_odds: Number(combo.totalOdds) || 1,
    stake: Number(combo.stake) || 0,
    status: 'pending',
    picks: combo.picks.map(normalizePick),
    ai_advice: aiAdvice || null,
    provider_used: providerUsed || null,
    combo_date: todayKey(),
  }

  const { data, error } = await supabase.from('user_combos').insert(row).select().single()
  if (error) throw error
  return normalizeUserCombo(data)
}

/** Récupère les tickets de l'utilisateur connecté ou de l'invité local. */
export async function fetchUserCombos(userId) {
  if (!supabase) return []
  const guestId = userId ? null : getGuestId()
  if (!userId && !guestId) return []

  let query = supabase.from('user_combos').select('*')
  query = userId ? query.eq('user_id', userId) : query.eq('guest_id', guestId)
  const { data, error } = await query.order('created_at', { ascending: false })
  if (error) throw error
  return (data || []).map(normalizeUserCombo)
}

/** Met à jour le statut d'un ticket personnel (Gagné / Perdu). */
export async function updateUserComboStatus(id, status) {
  if (!supabase) throw new Error('Historique cloud indisponible.')
  if (!['pending', 'won', 'lost'].includes(status)) {
    throw new Error('Statut de ticket invalide.')
  }
  const { data, error } = await supabase
    .from('user_combos')
    .update({ status })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return normalizeUserCombo(data)
}

/** Supprime un ticket personnel. */
export async function deleteUserCombo(id) {
  if (!supabase) throw new Error('Historique cloud indisponible.')
  const { error } = await supabase.from('user_combos').delete().eq('id', id)
  if (error) throw error
  return true
}

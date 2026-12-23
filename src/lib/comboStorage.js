import { supabase } from './supabase.js'
import { evaluateSelection } from './comboHistory.js'
import { canonicalTeamKey } from './footballTeams.js'

const GUEST_KEY = 'sportbot:guest_id'
export const LEGACY_LOCAL_COMBOS_KEY = 'sportbot:user_combos_local'
export const LOCAL_COMBOS_KEY = 'sportbot:user_combos_local_v2'
const LOCAL_COMBOS_MAX = 500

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

const readLocalCombos = () => {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(LOCAL_COMBOS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Purge locale des anciens tickets de démonstration.
 * - supprime l'ancienne clé (v1) et son cache de démonstration ;
 * - repart sur la clé v2 vide pour les nouveaux tickets visiteurs ;
 * - ne touche JAMAIS à public.user_combos (base) ni aux nouveaux tickets Supabase.
 */
export function resetLocalHistoryCounters() {
  const result = { key: LOCAL_COMBOS_KEY, removed: 0, legacyRemoved: false }
  try {
    if (typeof localStorage === 'undefined') return result
    const count = (key) => {
      try {
        const raw = localStorage.getItem(key)
        if (!raw) return 0
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.length : 1
      } catch {
        return 1
      }
    }
    result.removed += count(LEGACY_LOCAL_COMBOS_KEY)
    result.legacyRemoved = Boolean(localStorage.getItem(LEGACY_LOCAL_COMBOS_KEY))
    localStorage.removeItem(LEGACY_LOCAL_COMBOS_KEY)
    localStorage.setItem(LOCAL_COMBOS_KEY, '[]')
    return result
  } catch {
    return result
  }
}

const writeLocalCombos = (list) => {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(LOCAL_COMBOS_KEY, JSON.stringify(list.slice(0, LOCAL_COMBOS_MAX)))
  } catch {
    /* quota ou stockage indisponible : l'objet reste utilisable en mémoire */
  }
}

const saveLocalCombo = (row) => {
  const localRow = {
    ...row,
    id: `local-${makeId()}`,
    created_at: new Date().toISOString(),
    combo_date: row.combo_date || todayKey(),
  }
  const list = readLocalCombos()
  writeLocalCombos([localRow, ...list])
  return normalizeUserCombo(localRow)
}

const normalizePick = (pick = {}) => {
  const status = ['pending', 'won', 'lost'].includes(pick.status) ? pick.status : 'pending'
  return {
    matchId: pick.matchId || pick.match_id || '',
    home: pick.home || 'Domicile',
    away: pick.away || 'Extérieur',
    kickoff: pick.kickoff || pick.kickoffISO || pick.date || '',
    kickoffISO: pick.kickoffISO || pick.date || pick.kickoff || '',
    date: pick.date || pick.kickoffISO || pick.kickoff || '',
    startTime: pick.startTime || pick.kickoffISO || pick.kickoff || '',
    leagueId: pick.leagueId || pick.league_id || null,
    leagueName: pick.leagueName || pick.league_name || pick.competition || '',
    competition: pick.competition || pick.leagueName || pick.league_name || '',
    market: pick.market || '1X2',
    selection: pick.selection || pick.tip || '',
    odds: Number(pick.odds) || 1.45,
    confidence: Number(pick.confidence) || Number(pick.successRate) || 0,
    successRate: Number(pick.successRate) || Number(pick.confidence) || 0,
    rule: pick.rule || null,
    ruleLabel: pick.ruleLabel || '',
    aiScore: pick.aiScore ?? pick.ai_score ?? null,
    aiTier: pick.aiTier || pick.ai_tier || null,
    palier: pick.palier || null,
    highConfidence: Boolean(pick.highConfidence),
    variant: Boolean(pick.variant),
    baseOdds: pick.baseOdds ?? null,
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
  if (!combo || !Array.isArray(combo.picks) || combo.picks.length === 0) {
    throw new Error('Combiné invalide : aucune sélection à sauvegarder.')
  }
  const guestId = userId ? null : getGuestId()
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

  // Visiteur non connecté (ou Supabase absent) : repli local, jamais d'écriture anon.
  if (!userId || !supabase) return saveLocalCombo(row)

  const { data, error } = await supabase.from('user_combos').insert(row).select().single()
  if (error) throw error
  return normalizeUserCombo(data)
}

/** Récupère les tickets de l'utilisateur connecté ou du visiteur local. */
export async function fetchUserCombos(userId) {
  if (!userId || !supabase) {
    return readLocalCombos()
      .map(normalizeUserCombo)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }

  const { data, error } = await supabase
    .from('user_combos')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data || []).map(normalizeUserCombo)
}

/** Met à jour le statut et/ou les évaluations de picks d'un ticket personnel. */
export async function updateUserComboStatus(comboId, update = {}) {
  const options = typeof update === 'string' ? { status: update } : update || {}
  const patch = {}
  if (options.status !== undefined) {
    if (!['pending', 'won', 'lost'].includes(options.status)) {
      throw new Error('Statut de ticket invalide.')
    }
    patch.status = options.status
  }
  if (Array.isArray(options.picks)) {
    patch.picks = options.picks.map(normalizePick)
  }
  if (!Object.keys(patch).length) {
    throw new Error('Aucune mise à jour de ticket fournie.')
  }

  // Ticket local (visiteur) ou Supabase absent : mise à jour dans localStorage.
  if (!supabase || String(comboId).startsWith('local-')) {
    const list = readLocalCombos()
    const index = list.findIndex((item) => String(item.id) === String(comboId))
    if (index === -1) throw new Error('Ticket local introuvable.')
    const updated = { ...list[index], ...patch }
    list[index] = updated
    writeLocalCombos(list)
    return normalizeUserCombo(updated)
  }

  const { data, error } = await supabase
    .from('user_combos')
    .update(patch)
    .eq('id', comboId)
    .select()
    .single()
  if (error) throw error
  return normalizeUserCombo(data)
}

const teamKey = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const clubKey = (name) => canonicalTeamKey(name) || teamKey(name)
const pairKey = (home, away) => `${clubKey(home)}|${clubKey(away)}`

/**
 * Vérifie automatiquement les tickets personnels en attente à partir des
 * matchs terminés (ESPN / TheSportsDB via fetchWorldMatches).
 * Persiste les évaluations et statuts qui ont évolué, puis renvoie la liste.
 */
export async function autoVerifyPendingCombos(userCombos = [], finishedMatches = []) {
  const matches = Array.isArray(finishedMatches)
    ? finishedMatches
    : finishedMatches?.matches || []
  const finished = matches.filter(
    (match) =>
      match?.status === 'finished' &&
      match.score &&
      Number.isFinite(Number(match.score.home)) &&
      Number.isFinite(Number(match.score.away)),
  )

  const byId = new Map()
  const byNames = new Map()
  for (const match of finished) {
    if (match.id) byId.set(String(match.id), match)
    byNames.set(pairKey(match.home, match.away), match)
    byNames.set(pairKey(match.away, match.home), match)
  }

  const findMatch = (pick) => {
    if (pick.matchId && byId.has(String(pick.matchId))) return byId.get(String(pick.matchId))
    return byNames.get(pairKey(pick.home, pick.away)) || null
  }

  const result = []
  for (const combo of userCombos || []) {
    if (!combo?.isUserCombo || combo.status !== 'pending') {
      result.push(combo)
      continue
    }

    const nextPicks = (combo.picks || []).map((pick) => {
      const match = findMatch(pick)
      if (!match) {
        return {
          ...pick,
          evaluation: {
            status: 'pending',
            actual: pick.evaluation?.actual || null,
          },
        }
      }
      const evaluation = evaluateSelection(
        {
          ...pick,
          sport: pick.sport || match.sport,
          home: pick.home || match.home,
          away: pick.away || match.away,
        },
        { status: 'finished', score: match.score, halfScore: match.halfScore || null },
      )
      return {
        ...pick,
        evaluation: {
          status: evaluation.status,
          actual: `${match.score.home}-${match.score.away}`,
        },
      }
    })

    const anyLost = nextPicks.some((pick) => pick.evaluation.status === 'lost')
    const allWon =
      nextPicks.length > 0 && nextPicks.every((pick) => pick.evaluation.status === 'won')
    const nextStatus = anyLost ? 'lost' : allWon ? 'won' : 'pending'

    const changed =
      nextStatus !== combo.status ||
      nextPicks.some((pick, index) => {
        const previous = combo.picks?.[index]?.evaluation
        return (
          pick.evaluation.status !== previous?.status ||
          pick.evaluation.actual !== previous?.actual
        )
      })

    if (!changed) {
      result.push(combo)
      continue
    }

    try {
      const saved = await updateUserComboStatus(combo.id, {
        status: nextStatus,
        picks: nextPicks,
      })
      result.push(saved)
    } catch {
      // On conserve l'évaluation locale même si la persistance échoue.
      result.push({ ...combo, status: nextStatus, picks: nextPicks })
    }
  }
  return result
}

/** Supprime un ticket personnel. */
export async function deleteUserCombo(id) {
  if (!supabase || String(id).startsWith('local-')) {
    const list = readLocalCombos()
    const next = list.filter((item) => String(item.id) !== String(id))
    if (next.length === list.length) throw new Error('Ticket local introuvable.')
    writeLocalCombos(next)
    return true
  }
  const { error } = await supabase.from('user_combos').delete().eq('id', id)
  if (error) throw error
  return true
}

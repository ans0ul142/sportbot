/**
 * Chargement des prévisions précalculées (`public/data/previsions.json`).
 *
 * Ce fichier est régénéré par `npm run update:predictions` (tâche planifiée).
 * Il permet d'afficher des pronostics même si les API publiques sont
 * indisponibles ou limitées en débit — aucun appel réseau au chargement.
 */

import { supabase } from './supabase.js'

const MEMORY_TTL = 10 * 60 * 1000
const memory = new Map()
let access = false

/** Appelé au chargement du compte : un nouvel accès vide les copies publiques. */
export function setDataAccess(next) {
  if (Boolean(next) !== access) memory.clear()
  access = Boolean(next)
}

/** Version complète, délivrée par Supabase aux seuls abonnés actifs. */
async function loadPremium(name) {
  if (!access || !supabase) return null
  const { data, error } = await supabase.from('premium_data').select('data').eq('name', name).maybeSingle()
  return error ? null : data?.data || null
}

async function loadPublic(name) {
  const res = await fetch(`/data/${name}.json`, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function loadDocument(name, { force, valid }) {
  const known = memory.get(name)
  if (!force && known && Date.now() - known.at < MEMORY_TTL) return known.data
  try {
    const premium = await loadPremium(name).catch(() => null)
    const data = valid(premium) ? premium : await loadPublic(name)
    if (!valid(data)) throw new Error('format inattendu')
    // Un abonné qui n'a reçu que la version publique réessaie au prochain appel.
    if (!(access && data.restricted)) memory.set(name, { at: Date.now(), data })
    return data
  } catch {
    return known?.data || null
  }
}

/** Renvoie le JSON des prévisions, ou null s'il est absent (build single-file, hors ligne). */
export const loadPrevisions = ({ force = false } = {}) =>
  loadDocument('previsions', { force, valid: (data) => Boolean(data?.leagues || data?.bySport) })

/** Historique des combinés ; liste vide s'il est indisponible. */
export const loadHistory = async ({ force = false } = {}) =>
  (await loadDocument('history', { force, valid: (data) => Array.isArray(data?.combos) })) || { combos: [] }

const SPORT_IDS = ['football', 'basketball', 'volleyball', 'tennis', 'hockey']

/**
 * Prévisions d'une ligue.
 * Compatible avec l'ancien format (`leagues`) et le nouveau (`bySport`).
 *
 * @param {object} previsions
 * @param {string} leagueId
 * @param {string} [sportId] — évite toute ambiguïté si un id de ligue existe
 *                             dans plusieurs sports.
 */
export function leaguePredictions(previsions, leagueId, sportId) {
  if (!previsions) return []

  if (sportId) {
    const fixtures = previsions?.bySport?.[sportId]?.leagues?.[leagueId]?.fixtures
    if (Array.isArray(fixtures)) return fixtures
  }

  const legacy = previsions?.leagues?.[leagueId]
  if (Array.isArray(legacy?.fixtures)) return legacy.fixtures

  for (const block of Object.values(previsions?.bySport || {})) {
    const fixtures = block?.leagues?.[leagueId]?.fixtures
    if (Array.isArray(fixtures)) return fixtures
  }

  return []
}

/** Toutes les prévisions d'un sport, toutes ligues confondues. */
export function fixturesForSport(previsions, sportId) {
  if (!previsions) return []

  const block = previsions?.bySport?.[sportId]
  if (block?.leagues) {
    return Object.values(block.leagues).flatMap((entry) =>
      Array.isArray(entry?.fixtures) ? entry.fixtures : [],
    )
  }

  // Ancien format : seul le football est présent.
  if (sportId === 'football' && previsions?.leagues) {
    return Object.values(previsions.leagues).flatMap((entry) =>
      Array.isArray(entry?.fixtures) ? entry.fixtures : [],
    )
  }

  return []
}

/** Sports effectivement couverts par le fichier de prévisions. */
export function sportsInPrevisions(previsions) {
  return SPORT_IDS.filter((sportId) => fixturesForSport(previsions, sportId).length > 0)
}

/** Nombre de ligues renseignées pour un sport. */
export function leagueCountForSport(previsions, sportId) {
  const block = previsions?.bySport?.[sportId]
  if (block?.leagues) return Object.keys(block.leagues).length
  if (sportId === 'football' && previsions?.leagues) return Object.keys(previsions.leagues).length
  return 0
}

/* ------------------------------------------------------- combinés du jour */

/** Formats courts publiés par la génération épurée (3 max par discipline). */
export const CURRENT_COMBO_STYLE_KEYS = ['safe-duo', 'equilibre-trio', 'value-pick']

export function isCurrentDailyCombo(combo) {
  return Boolean(combo && CURRENT_COMBO_STYLE_KEYS.includes(combo.styleKey))
}

/**
 * Les combinés du jour générés par la version épurée, ou `null` si le fichier
 * ne contient pas encore de format courant (anciennes archives MyCombi/13
 * familles ignorées : plus aucun remplissage forcé).
 */
export function combosFromPrevisions(previsions) {
  if (!Array.isArray(previsions?.combos) || previsions.combos.length === 0) return null
  const current = previsions.combos.filter(isCurrentDailyCombo)
  return current.length > 0 ? current : null
}

/** Un combiné précis du fichier de prévisions. */
export function comboFromPrevisions(previsions, comboId) {
  return combosFromPrevisions(previsions)?.find((combo) => combo.id === comboId) || null
}

/** Les combinés d'un sport dans le fichier du jour (13, ou 15 pour le football). */
export function dailyCombosForSport(previsions, sportId) {
  const combos = combosFromPrevisions(previsions)
  if (!combos) return []
  return combos.filter((combo) => combo.sport === sportId)
}

/** Date de génération des combinés (à défaut, celle du fichier). */
export function combosGeneratedAt(previsions) {
  return previsions?.combosGeneratedAt || previsions?.generatedAt || null
}

/** Ancienneté en heures. */
export function ageInHours(isoDate) {
  if (!isoDate) return null
  const diff = Date.now() - new Date(isoDate).getTime()
  return Math.max(0, Math.round(diff / 3600e3))
}

/** Le fichier est-il encore frais ? (par défaut : moins de 36 h) */
export function isFresh(previsions, maxHours = 36) {
  const age = ageInHours(previsions?.generatedAt)
  return age !== null && age <= maxHours
}

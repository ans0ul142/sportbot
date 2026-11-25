/**
 * Chargement des prévisions précalculées (`public/data/previsions.json`).
 *
 * Ce fichier est régénéré par `npm run update:predictions` (tâche planifiée).
 * Il permet d'afficher des pronostics même si les API publiques sont
 * indisponibles ou limitées en débit — aucun appel réseau au chargement.
 */

const PREVISIONS_URL = '/data/previsions.json'
const MEMORY_TTL = 10 * 60 * 1000

let memory = null
let memoryAt = 0

/** Renvoie le JSON des prévisions, ou null s'il est absent (build single-file, hors ligne). */
export async function loadPrevisions({ force = false } = {}) {
  if (!force && memory && Date.now() - memoryAt < MEMORY_TTL) return memory

  try {
    const res = await fetch(PREVISIONS_URL, { cache: 'no-cache' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    if (!data?.leagues) throw new Error('format inattendu')
    memory = data
    memoryAt = Date.now()
    return data
  } catch {
    return null
  }
}

/** Prévisions d'une ligue, ou tableau vide. */
export function leaguePredictions(previsions, leagueId) {
  const league = previsions?.leagues?.[leagueId]
  return Array.isArray(league?.fixtures) ? league.fixtures : []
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

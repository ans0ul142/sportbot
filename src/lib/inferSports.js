/**
 * Cotes asiatiques en direct (InferSports), appelées depuis le navigateur du
 * propriétaire. La clé reste sur son appareil : jamais dans le code ni envoyée
 * à notre serveur.
 */
const BASE = 'https://api.infersports.dev'
const KEY_STORAGE = 'sportbot:infersports-key'
const BATCH = 20

export const readOddsKey = () => {
  try {
    return localStorage.getItem(KEY_STORAGE) || ''
  } catch {
    return ''
  }
}
export const saveOddsKey = (value) => {
  const key = String(value || '').trim()
  if (key) localStorage.setItem(KEY_STORAGE, key)
  else localStorage.removeItem(KEY_STORAGE)
  return key
}

export class OddsError extends Error {
  constructor(message, { status = 0, retryAfter = 0 } = {}) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}

async function call(path, { key = '', body = null } = {}) {
  let response
  try {
    response = await fetch(`${BASE}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    throw new OddsError('Source des cotes injoignable. Vérifie ta connexion.')
  }
  const data = await response.json().catch(() => null)
  if (response.ok) return data
  const retryAfter = Number(data?.error?.retry_after_seconds) || 0
  if (response.status === 401 || response.status === 403) throw new OddsError('Clé refusée. Vérifie que tu l’as copiée en entier.', { status: response.status })
  if (response.status === 429) {
    throw new OddsError(
      retryAfter > 600 ? 'Limite gratuite du jour atteinte. La surveillance reprendra demain.' : 'Trop de demandes : pause de quelques instants.',
      { status: 429, retryAfter },
    )
  }
  throw new OddsError('La source des cotes a un problème. Nouvel essai bientôt.', { status: response.status })
}

/** Matchs de football en direct : score, minute, cartons rouges (1 demande). */
export async function fetchLiveMatches(key) {
  const data = await call('/v1/mcp/scan_slate', { key, body: { sport: 'football', status: 'live', limit: 100 } })
  return (data?.entries || []).filter((entry) => entry.status === 'live')
}

/** Totaux de plusieurs matchs : { [eventId]: quotes }. */
export async function fetchTotals(ids, key) {
  const result = {}
  if (key) {
    for (let i = 0; i < ids.length; i += BATCH) {
      const data = await call('/v1/odds/batch', { key, body: { event_ids: ids.slice(i, i + BATCH), markets: 'totals', period: 'full_time' } })
      for (const item of data?.data || []) if (item.odds) result[item.event_id] = item.odds.odds || []
    }
    return result
  }
  for (const id of ids) {
    const data = await call(`/v1/events/${encodeURIComponent(id)}/odds?markets=totals&period=full_time`)
    result[id] = data?.odds || []
  }
  return result
}

/** Score final, ou null si le match n'est pas encore classé terminé. */
export async function fetchFinalScore(id, key) {
  try {
    const data = await call(`/v1/results/${encodeURIComponent(id)}`, { key })
    return Number.isFinite(data?.score?.home) && Number.isFinite(data?.score?.away) ? data.score : null
  } catch (error) {
    if (error.status === 404) return null
    throw error
  }
}

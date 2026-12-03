/**
 * ============================================================================
 *  COUCHE RÉSEAU — connexion du site aux données réelles
 * ============================================================================
 *  Deux fournisseurs publics, sans clé privée, avec bascule automatique :
 *
 *    1. TheSportsDB  → calendriers + écussons + stades (quota serré : 30 req/min)
 *    2. OpenFootball → saisons complètes en JSON statique sur GitHub (illimité,
 *                      mais sans écussons)
 *
 *  Si les deux échouent (hors ligne), le composant bascule sur les données de
 *  démonstration : l'application reste utilisable dans tous les cas.
 *
 *  Ajouter un fournisseur payant (API-Football, SportMonks…) = écrire une
 *  fonction `fetchFromX` et l'insérer dans la chaîne de `fetchLeagueFixtures`.
 * ============================================================================
 */

const CACHE_PREFIX = 'sportbot:api:v1:'
const META_KEY = 'sportbot:api:meta'
const TTL_MS = 15 * 60 * 1000
const TIMEOUT_MS = 9000

const SPORTSDB_BASE = 'https://www.thesportsdb.com/api/v1/json/123'
const OPENFOOTBALL_BASE = 'https://raw.githubusercontent.com/openfootball/football.json/master'

/** Ligues couvertes par TheSportsDB (identifiants de la ligue chez eux). */
export const LEAGUE_SOURCES = {
  epl: { thesportsdb: '4328', openfootball: 'en.1' },
  liga: { thesportsdb: '4335', openfootball: 'es.1' },
  seriea: { thesportsdb: '4332', openfootball: 'it.1' },
  bundesliga: { thesportsdb: '4331', openfootball: 'de.1' },
  ligue1: { thesportsdb: '4334', openfootball: 'fr.1' },
  ucl: { thesportsdb: '4480' },
  mls: { thesportsdb: '4346' },
  brasileirao: { thesportsdb: '4351' },
  eredivisie: { thesportsdb: '4337' },
  ligamx: { thesportsdb: '4350' },
  primeira: { thesportsdb: '4344' },
}

/**
 * Sports pour lesquels les fournisseurs publics exposent un calendrier réel.
 * Les autres disciplines restent couvertes par les données de démonstration.
 */
export const LIVE_FIXTURE_SPORTS = ['football']
export const supportsLiveFixtures = (sportId) => LIVE_FIXTURE_SPORTS.includes(sportId)

/** Saison en cours au format openfootball (« 2026-27 »). */
export function currentSeason(date = new Date()) {
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const start = month >= 7 ? year : year - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

/* ------------------------------------------------------------------ cache */

function readCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key)
    if (!raw) return null
    const entry = JSON.parse(raw)
    if (!entry || typeof entry.at !== 'number') return null
    return entry
  } catch {
    return null
  }
}

function writeCache(key, payload, source) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), payload }))
    localStorage.setItem(META_KEY, JSON.stringify({ at: Date.now(), source, key }))
  } catch {
    /* quota ou stockage désactivé : on continue sans cache */
  }
}

export function clearApiCache() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k))
    localStorage.removeItem(META_KEY)
  } catch {
    /* ignore */
  }
}

export function lastSync() {
  try {
    const raw = localStorage.getItem(META_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/* --------------------------------------------------------------- transport */

async function fetchJson(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } catch (error) {
    // `Failed to fetch` = blocage réseau/CORS : message plus parlant pour l'UI.
    if (error.name === 'TypeError') throw new Error('réseau bloqué ou quota atteint')
    if (error.name === 'AbortError') throw new Error('délai dépassé')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/* ------------------------------------------------------------ normalisation */

const LIVE_STATUSES = new Set(['1H', '2H', 'HT', 'ET', 'BT', 'P', 'LIVE', 'INT'])
const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN', 'Match Finished', 'Finished'])

/** TheSportsDB → format interne. Fonction pure (testable sans réseau). */
export function normalizeSportsDbEvent(event, leagueId) {
  if (!event || !event.strHomeTeam || !event.strAwayTeam) return null

  const timestamp = event.strTimestamp || `${event.dateEvent}T${event.strTime || '00:00:00'}`
  const date = new Date(timestamp.endsWith('Z') ? timestamp : `${timestamp}Z`)
  const valid = !Number.isNaN(date.getTime())

  const homeScore =
    event.intHomeScore === null || event.intHomeScore === undefined ? null : Number(event.intHomeScore)
  const awayScore =
    event.intAwayScore === null || event.intAwayScore === undefined ? null : Number(event.intAwayScore)

  const rawStatus = String(event.strStatus || '')
  let status = 'upcoming'
  if (LIVE_STATUSES.has(rawStatus)) status = 'live'
  else if (FINISHED_STATUSES.has(rawStatus) || (homeScore !== null && awayScore !== null)) status = 'finished'

  return {
    id: event.idEvent ? `tsdb-${event.idEvent}` : `tsdb-${event.strHomeTeam}-${timestamp}`,
    source: 'thesportsdb',
    leagueId,
    leagueName: event.strLeague || '',
    leagueBadge: event.strLeagueBadge || null,
    home: event.strHomeTeam,
    away: event.strAwayTeam,
    homeBadge: event.strHomeTeamBadge || null,
    awayBadge: event.strAwayTeamBadge || null,
    kickoffISO: valid ? date.toISOString() : null,
    kickoff: valid
      ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : '—',
    dayLabel: valid
      ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      : '—',
    venue: event.strVenue || null,
    round: event.intRound || null,
    status,
    score: homeScore !== null && awayScore !== null ? { home: homeScore, away: awayScore } : null,
    minute: null,
    odds: null, // aucune cote dans les offres publiques
  }
}

/** OpenFootball → format interne. Fonction pure (testable sans réseau). */
export function normalizeOpenFootballMatch(match, leagueId, leagueName) {
  if (!match || !match.team1 || !match.team2) return null

  const time = match.time || '00:00'
  const iso = `${match.date}T${time}:00`
  const date = new Date(iso)
  const valid = !Number.isNaN(date.getTime())

  const ft = match.score?.ft
  const hasScore = Array.isArray(ft) && ft.length === 2

  return {
    id: `of-${match.date}-${match.team1}-${match.team2}`.replace(/\s+/g, '_'),
    source: 'openfootball',
    leagueId,
    leagueName: leagueName || '',
    leagueBadge: null,
    home: match.team1,
    away: match.team2,
    homeBadge: null,
    awayBadge: null,
    kickoffISO: valid ? iso : null,
    kickoff: time,
    dayLabel: valid
      ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      : '—',
    venue: null,
    round: String(match.round || '').replace(/[^0-9]/g, '') || null,
    status: hasScore ? 'finished' : 'upcoming',
    score: hasScore ? { home: ft[0], away: ft[1] } : null,
    minute: null,
    odds: null,
  }
}

/** Garde les matchs à venir les plus proches (et ceux qui viennent de commencer). */
export function selectRelevantFixtures(matches, limit = 12) {
  const now = Date.now()
  return matches
    .filter(
      (m) =>
        m.status !== 'finished' &&
        (!m.kickoffISO || new Date(m.kickoffISO).getTime() >= now - 3 * 3600e3),
    )
    .sort((a, b) => new Date(a.kickoffISO || 0) - new Date(b.kickoffISO || 0))
    .slice(0, limit)
}

/* ------------------------------------------------------------ fournisseurs */

async function fetchFromSportsDb(leagueId, id, limit) {
  const next = await fetchJson(`${SPORTSDB_BASE}/eventsnextleague.php?id=${id}`)
  const firstEvent = Array.isArray(next?.events) ? next.events[0] : null
  if (!firstEvent) return []

  const season = firstEvent.strSeason
  const round = firstEvent.intRound
  let events = next.events

  // L'offre publique tronque à 1 match : on récupère la journée complète.
  if (round && season) {
    for (const r of [Number(round), Number(round) + 1]) {
      if (!Number.isFinite(r)) break
      try {
        const data = await fetchJson(
          `${SPORTSDB_BASE}/eventsround.php?id=${id}&r=${r}&s=${encodeURIComponent(season)}`,
        )
        const roundEvents = Array.isArray(data?.events) ? data.events : []
        if (!roundEvents.length) continue
        events = roundEvents
        const upcoming = roundEvents.filter((e) => !e.intHomeScore)
        if (upcoming.length > 0) break
      } catch {
        break // quota atteint : on garde l'événement unique
      }
    }
  }

  return selectRelevantFixtures(
    events.map((e) => normalizeSportsDbEvent(e, leagueId)).filter(Boolean),
    limit,
  )
}

async function fetchFromOpenFootball(leagueId, file, limit) {
  const seasons = [currentSeason(), '2025-26', '2024-25']
  let lastError = null

  for (const season of seasons) {
    try {
      const data = await fetchJson(`${OPENFOOTBALL_BASE}/${season}/${file}.json`)
      const list = Array.isArray(data?.matches) ? data.matches : []
      if (!list.length) continue
      const normalized = list
        .map((m) => normalizeOpenFootballMatch(m, leagueId, data.name))
        .filter(Boolean)
      const upcoming = selectRelevantFixtures(normalized, limit)
      if (upcoming.length > 0) return { matches: upcoming, season }
    } catch (error) {
      lastError = error
    }
  }

  if (lastError) throw lastError
  return { matches: [], season: currentSeason() }
}

/* ---------------------------------------------------------------- requêtes */

/**
 * Calendrier d'une ligue interne (ex. « epl »), avec bascule automatique :
 * TheSportsDB → OpenFootball → cache → échec.
 */
export async function fetchLeagueFixtures(leagueId, { force = false, limit = 12 } = {}) {
  const source = LEAGUE_SOURCES[leagueId]
  if (!source) {
    return {
      matches: [],
      source: 'unavailable',
      cached: false,
      error: 'Ligue non couverte par les fournisseurs publics.',
    }
  }

  const cacheKey = `fixtures:${leagueId}`
  const cached = readCache(cacheKey)

  if (!force && cached && Date.now() - cached.at < TTL_MS) {
    return {
      matches: cached.payload.matches,
      source: cached.payload.source,
      cached: true,
      fetchedAt: cached.at,
      error: null,
    }
  }

  const attempts = []

  if (source.thesportsdb) {
    try {
      const matches = await fetchFromSportsDb(leagueId, source.thesportsdb, limit)
      if (matches.length) {
        writeCache(cacheKey, { matches, source: 'thesportsdb' }, 'thesportsdb')
        return { matches, source: 'thesportsdb', cached: false, fetchedAt: Date.now(), error: null }
      }
      attempts.push('TheSportsDB : aucun match à venir')
    } catch (error) {
      attempts.push(`TheSportsDB : ${error.message}`)
    }
  }

  if (source.openfootball) {
    try {
      const { matches } = await fetchFromOpenFootball(leagueId, source.openfootball, limit)
      if (matches.length) {
        writeCache(cacheKey, { matches, source: 'openfootball' }, 'openfootball')
        return { matches, source: 'openfootball', cached: false, fetchedAt: Date.now(), error: null }
      }
      attempts.push('OpenFootball : aucun match à venir')
    } catch (error) {
      attempts.push(`OpenFootball : ${error.message}`)
    }
  }

  if (cached) {
    return {
      matches: cached.payload.matches,
      source: cached.payload.source,
      cached: true,
      fetchedAt: cached.at,
      error: `Réseau indisponible — ${attempts.join(' · ')}`,
    }
  }

  return { matches: [], source: 'offline', cached: false, error: attempts.join(' · ') }
}

/** Résultats récents (matchs terminés avec score). */
export async function fetchLeagueResults(leagueId, { force = false, limit = 10 } = {}) {
  const source = LEAGUE_SOURCES[leagueId]
  if (!source) return { matches: [], source: 'unavailable', error: 'Ligue non couverte.' }

  const cacheKey = `results:${leagueId}`
  const cached = readCache(cacheKey)
  if (!force && cached && Date.now() - cached.at < TTL_MS) {
    return { matches: cached.payload, source: 'thesportsdb', cached: true, fetchedAt: cached.at, error: null }
  }

  try {
    const data = await fetchJson(`${SPORTSDB_BASE}/eventspastleague.php?id=${source.thesportsdb}`)
    const events = Array.isArray(data?.events) ? data.events : []
    const matches = events
      .map((e) => normalizeSportsDbEvent(e, leagueId))
      .filter((m) => m && m.score)
      .sort((a, b) => new Date(b.kickoffISO || 0) - new Date(a.kickoffISO || 0))
      .slice(0, limit)
    writeCache(cacheKey, matches, 'thesportsdb')
    return { matches, source: 'thesportsdb', cached: false, fetchedAt: Date.now(), error: null }
  } catch (error) {
    if (cached) {
      return { matches: cached.payload, source: 'thesportsdb', cached: true, fetchedAt: cached.at, error: error.message }
    }
    return { matches: [], source: 'offline', error: error.message }
  }
}

/** Vérifie la disponibilité des fournisseurs (bouton « Tester la connexion »). */
export async function testConnection() {
  const checks = []

  const sportsdbStart = Date.now()
  try {
    const data = await fetchJson(`${SPORTSDB_BASE}/eventsnextleague.php?id=4328`)
    checks.push({
      provider: 'TheSportsDB',
      ok: true,
      latency: Date.now() - sportsdbStart,
      detail: `${Array.isArray(data?.events) ? data.events.length : 0} match(s)`,
    })
  } catch (error) {
    checks.push({ provider: 'TheSportsDB', ok: false, latency: Date.now() - sportsdbStart, detail: error.message })
  }

  const ofStart = Date.now()
  try {
    const data = await fetchJson(`${OPENFOOTBALL_BASE}/${currentSeason()}/en.1.json`)
    checks.push({
      provider: 'OpenFootball',
      ok: true,
      latency: Date.now() - ofStart,
      detail: `${Array.isArray(data?.matches) ? data.matches.length : 0} matchs de saison`,
    })
  } catch (error) {
    checks.push({ provider: 'OpenFootball', ok: false, latency: Date.now() - ofStart, detail: error.message })
  }

  return { ok: checks.some((c) => c.ok), checks }
}

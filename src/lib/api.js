/**
 * ============================================================================
 *  COUCHE RÉSEAU — connexion du site aux données réelles (5 sports)
 * ============================================================================
 *  Trois fournisseurs, avec bascule automatique :
 *
 *    1. API-Sports  → basketball / volleyball / hockey (clé serveur optionnelle
 *                     APISPORTS_KEY ; jamais exposée au navigateur)
 *    2. TheSportsDB → football, basketball, hockey, tennis (sans clé)
 *    3. OpenFootball → saisons football complètes en JSON statique (GitHub)
 *
 *  Chaîne de repli : API-Sports → TheSportsDB → OpenFootball → cache → démo.
 *  Dans le navigateur, `process` n'existe pas : API-Sports est simplement
 *  ignoré et la chaîne continue sur les fournisseurs publics.
 * ============================================================================
 */
import { SPORT_IDS } from '../data/sports.js'

const CACHE_PREFIX = 'sportbot:api:v1:'
const META_KEY = 'sportbot:api:meta'
const TTL_MS = 15 * 60 * 1000
const TIMEOUT_MS = 9000

const SPORTSDB_BASE = 'https://www.thesportsdb.com/api/v1/json/123'
const OPENFOOTBALL_BASE = 'https://raw.githubusercontent.com/openfootball/football.json/master'

/** API-Sports : une base par sport (la clé est fournie côté serveur). */
export const APISPORTS_BASES = {
  basketball: 'https://v1.basketball.api-sports.io',
  volleyball: 'https://v1.volleyball.api-sports.io',
  hockey: 'https://v1.hockey.api-sports.io',
}

/**
 * Ligues couvertes, par fournisseur.
 *   · thesportsdb : identifiant de la ligue chez TheSportsDB
 *   · apisports   : identifiant de la ligue chez API-Sports (surchargeable par
 *                   la variable APISPORTS_LEAGUE_<ID>)
 *   · openfootball: fichier de saison (football uniquement)
 */
export const LEAGUE_SOURCES = {
  /* ---------------------------------------------------------------- Football */
  epl: { sport: 'football', thesportsdb: '4328', openfootball: 'en.1' },
  liga: { sport: 'football', thesportsdb: '4335', openfootball: 'es.1' },
  seriea: { sport: 'football', thesportsdb: '4332', openfootball: 'it.1' },
  bundesliga: { sport: 'football', thesportsdb: '4331', openfootball: 'de.1' },
  ligue1: { sport: 'football', thesportsdb: '4334', openfootball: 'fr.1' },
  ucl: { sport: 'football', thesportsdb: '4480' },
  mls: { sport: 'football', thesportsdb: '4346' },
  brasileirao: { sport: 'football', thesportsdb: '4351' },
  eredivisie: { sport: 'football', thesportsdb: '4337' },
  ligamx: { sport: 'football', thesportsdb: '4350' },
  primeira: { sport: 'football', thesportsdb: '4344' },

  /* -------------------------------------------------------------- Basketball */
  nba: { sport: 'basketball', thesportsdb: '4387', apisports: 12 },
  euroligue: { sport: 'basketball', thesportsdb: '4446', apisports: 120 },

  /* ------------------------------------------------------------------ Hockey */
  nhl: { sport: 'hockey', thesportsdb: '4380', apisports: 57 },
  khl: { sport: 'hockey', thesportsdb: '4419', apisports: 58 },

  /* ------------------------------------------------------------------ Tennis */
  atp1000: { sport: 'tennis', thesportsdb: '4464' },
  wta1000: { sport: 'tennis', thesportsdb: '4517' },

  /* -------------------------------------------------------------- Volleyball
   * TheSportsDB ne publie pas de calendrier volleyball fiable : ces ligues
   * dépendent d'API-Sports (clé APISPORTS_KEY), sinon repli sur la démo. */
  superlega: { sport: 'volleyball', apisports: 4 },
  'ligue-a': { sport: 'volleyball', apisports: 5 },
}

/** Tous les sports disposent désormais d'un calendrier réel (ou d'un repli). */
export const LIVE_FIXTURE_SPORTS = [...SPORT_IDS]
export const supportsLiveFixtures = (sportId) => LIVE_FIXTURE_SPORTS.includes(sportId)

/* -------------------------------------------------------- API-Sports (clé) */

/**
 * Lit APISPORTS_KEY depuis l'environnement serveur uniquement.
 * `process` n'existe pas dans le navigateur : on renvoie null (mode public).
 */
export function resolveApiSportsKey(env) {
  const source = env || (typeof process !== 'undefined' && process.env ? process.env : {})
  const key = source?.APISPORTS_KEY
  return typeof key === 'string' && key.trim() ? key.trim() : null
}

export const APISPORTS_KEY = resolveApiSportsKey()

/** Année de début de saison (basket/hockey/volley : année civile). */
export function seasonStartYear(date = new Date()) {
  const year = date.getFullYear()
  return date.getMonth() + 1 >= 7 ? year : year - 1
}

/**
 * Identifiant API-Sports d'une ligue. Une variable
 * `APISPORTS_LEAGUE_<LIGUE>` (ex. APISPORTS_LEAGUE_NBA=12) permet de corriger
 * un identifiant sans toucher au code.
 */
export function apiSportsLeagueId(leagueId, source, env) {
  const envSource = env || (typeof process !== 'undefined' && process.env ? process.env : {})
  const key = `APISPORTS_LEAGUE_${String(leagueId).toUpperCase().replace(/[^A-Z0-9]/g, '_')}`
  const override = Number(envSource?.[key])
  if (Number.isFinite(override) && override > 0) return override
  const fallback = Number(source?.apisports)
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null
}

/** URL de l'endpoint `games` (à venir ou résultats récents). */
export function buildApiSportsGamesUrl({ sport, leagueId, season, next, last } = {}) {
  const base = APISPORTS_BASES[sport]
  const id = Number(leagueId)
  if (!base || !Number.isFinite(id) || id <= 0) return null

  const params = new URLSearchParams({
    league: String(id),
    season: String(season ?? seasonStartYear()),
  })
  if (next) params.set('next', String(next))
  if (last) params.set('last', String(last))

  return `${base}/games?${params.toString()}`
}

/** Saison en cours au format openfootball (« 2026-27 »). */
export function currentSeason(date = new Date()) {
  const start = seasonStartYear(date)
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

async function fetchJson(url, headers = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', ...headers },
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

/** Statuts API-Sports considérés comme terminés. */
const APISPORTS_FINISHED = new Set([
  'FT',
  'AET',
  'PEN',
  'FT_OT',
  'FT_PEN',
  'AOT',
  'AP',
  'Finished',
  'Match Finished',
  'After Over Time',
  'After Penalties',
  'After Penalty Shootout',
])

/** Statuts API-Sports considérés comme en cours. */
const APISPORTS_LIVE = new Set([
  '1H',
  '2H',
  'HT',
  'ET',
  'BT',
  'P',
  'LIVE',
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'OT',
  'INT',
  'S1',
  'S2',
  'S3',
  'S4',
  'S5',
  'P1',
  'P2',
  'P3',
])

/** API-Sports → format interne. Fonction pure (testable sans réseau). */
export function normalizeApiSportsGame(game, { leagueId, sport } = {}) {
  const home = game?.teams?.home?.name
  const away = game?.teams?.away?.name
  if (!home || !away) return null

  const rawDate = game?.date || game?.timestamp || null
  const date = rawDate ? new Date(rawDate) : null
  const valid = Boolean(date) && !Number.isNaN(date.getTime())

  const total = (side) => {
    const raw = side?.total ?? side?.points ?? side?.sets
    if (raw === null || raw === undefined || raw === '') return null
    const value = Number(raw)
    return Number.isFinite(value) ? value : null
  }

  const homeScore = total(game?.scores?.home)
  const awayScore = total(game?.scores?.away)
  const rawStatus = String(game?.status?.short || game?.status?.long || '')

  let status = 'upcoming'
  if (APISPORTS_FINISHED.has(rawStatus) || /finished|after (over time|penalties|extra time)/i.test(rawStatus)) {
    status = 'finished'
  } else if (
    APISPORTS_LIVE.has(rawStatus) ||
    /^(q|p|s)\d/i.test(rawStatus) ||
    /live|quarter|period|set\s*\d/i.test(rawStatus)
  ) {
    status = 'live'
  }

  // Filet de sécurité : un score connu sur une date passée vaut match terminé.
  if (status === 'upcoming' && homeScore !== null && awayScore !== null && valid && date.getTime() < Date.now()) {
    status = 'finished'
  }

  return {
    id: game?.id ? `apisports-${game.id}` : `apisports-${home}-${rawDate || 'date'}`.replace(/\s+/g, '_'),
    source: 'apisports',
    sport: sport || null,
    leagueId,
    leagueName: game?.league?.name || '',
    leagueBadge: null,
    home,
    away,
    homeBadge: game?.teams?.home?.logo || null,
    awayBadge: game?.teams?.away?.logo || null,
    kickoffISO: valid ? date.toISOString() : null,
    kickoff: valid
      ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : '—',
    dayLabel: valid
      ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      : '—',
    venue: game?.venue?.name || null,
    round: game?.league?.round || null,
    status,
    score: homeScore !== null && awayScore !== null ? { home: homeScore, away: awayScore } : null,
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

async function fetchFromApiSports(leagueId, source, { limit = 12, mode = 'fixtures' } = {}) {
  const key = resolveApiSportsKey()
  if (!key) return []

  const apisportsId = apiSportsLeagueId(leagueId, source)
  if (!apisportsId) return []

  const url = buildApiSportsGamesUrl({
    sport: source.sport,
    leagueId: apisportsId,
    season: seasonStartYear(),
    next: mode === 'fixtures' ? Math.max(limit, 1) : undefined,
    last: mode === 'results' ? Math.max(limit, 1) : undefined,
  })
  if (!url) return []

  const data = await fetchJson(url, { 'x-apisports-key': key })
  const list = Array.isArray(data?.response) ? data.response : []

  // API-Sports renvoie souvent `errors: {}` ; on ne lève que s'il y a un message.
  if (!list.length && data?.errors && !Array.isArray(data.errors)) {
    const message = Object.values(data.errors).filter(Boolean).join(' ')
    if (message) throw new Error(message)
  }

  const normalized = list
    .map((game) => normalizeApiSportsGame(game, { leagueId, sport: source.sport }))
    .filter(Boolean)

  if (mode === 'results') {
    return normalized
      .filter((match) => match.score)
      .sort((a, b) => new Date(b.kickoffISO || 0) - new Date(a.kickoffISO || 0))
      .slice(0, limit)
  }

  return selectRelevantFixtures(normalized, limit)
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

  // 1. API-Sports (basket / volley / hockey) — uniquement si la clé serveur existe.
  if (source.apisports) {
    if (!resolveApiSportsKey()) {
      attempts.push('API-Sports : clé APISPORTS_KEY absente')
    } else {
      try {
        const matches = await fetchFromApiSports(leagueId, source, { limit, mode: 'fixtures' })
        if (matches.length) {
          writeCache(cacheKey, { matches, source: 'apisports' }, 'apisports')
          return { matches, source: 'apisports', cached: false, fetchedAt: Date.now(), error: null }
        }
        attempts.push('API-Sports : aucun match à venir')
      } catch (error) {
        attempts.push(`API-Sports : ${error.message}`)
      }
    }
  }

  // 2. TheSportsDB (football, basket, hockey, tennis)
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

  return { matches: [], source: 'offline', cached: false, error: attempts.join(' · ') || 'Aucun fournisseur disponible pour cette ligue.' }
}

/** Résultats récents (matchs terminés avec score). */
export async function fetchLeagueResults(leagueId, { force = false, limit = 10 } = {}) {
  const source = LEAGUE_SOURCES[leagueId]
  if (!source) return { matches: [], source: 'unavailable', error: 'Ligue non couverte.' }

  const cacheKey = `results:${leagueId}`
  const cached = readCache(cacheKey)
  const cachedMatches = Array.isArray(cached?.payload) ? cached.payload : cached?.payload?.matches
  const cachedSource = (Array.isArray(cached?.payload) ? null : cached?.payload?.source) || 'thesportsdb'

  if (!force && cached && Array.isArray(cachedMatches) && Date.now() - cached.at < TTL_MS) {
    return {
      matches: cachedMatches,
      source: cachedSource,
      cached: true,
      fetchedAt: cached.at,
      error: null,
    }
  }

  const attempts = []

  // 1. API-Sports (basket / volley / hockey)
  if (source.apisports) {
    if (!resolveApiSportsKey()) {
      attempts.push('API-Sports : clé APISPORTS_KEY absente')
    } else {
      try {
        const matches = await fetchFromApiSports(leagueId, source, { limit, mode: 'results' })
        if (matches.length) {
          writeCache(cacheKey, { matches, source: 'apisports' }, 'apisports')
          return { matches, source: 'apisports', cached: false, fetchedAt: Date.now(), error: null }
        }
        attempts.push('API-Sports : aucun résultat')
      } catch (error) {
        attempts.push(`API-Sports : ${error.message}`)
      }
    }
  }

  // 2. TheSportsDB
  if (source.thesportsdb) {
    try {
      const data = await fetchJson(`${SPORTSDB_BASE}/eventspastleague.php?id=${source.thesportsdb}`)
      const events = Array.isArray(data?.events) ? data.events : []
      const matches = events
        .map((event) => normalizeSportsDbEvent(event, leagueId))
        .filter((match) => match && match.score)
        .sort((a, b) => new Date(b.kickoffISO || 0) - new Date(a.kickoffISO || 0))
        .slice(0, limit)

      if (matches.length) {
        writeCache(cacheKey, { matches, source: 'thesportsdb' }, 'thesportsdb')
        return { matches, source: 'thesportsdb', cached: false, fetchedAt: Date.now(), error: null }
      }
      attempts.push('TheSportsDB : aucun résultat')
    } catch (error) {
      attempts.push(`TheSportsDB : ${error.message}`)
    }
  }

  if (Array.isArray(cachedMatches)) {
    return {
      matches: cachedMatches,
      source: cachedSource,
      cached: true,
      fetchedAt: cached.at,
      error: `Réseau indisponible — ${attempts.join(' · ')}`,
    }
  }

  return {
    matches: [],
    source: 'offline',
    error: attempts.join(' · ') || 'Aucun fournisseur disponible pour cette ligue.',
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

  const apiKey = resolveApiSportsKey()
  if (apiKey) {
    const apiStart = Date.now()
    try {
      const data = await fetchJson(
        buildApiSportsGamesUrl({
          sport: 'basketball',
          leagueId: 12,
          season: seasonStartYear(),
          next: 1,
        }),
        { 'x-apisports-key': apiKey },
      )
      checks.push({
        provider: 'API-Sports',
        ok: true,
        latency: Date.now() - apiStart,
        detail: `${data?.results ?? 0} résultat(s)`,
      })
    } catch (error) {
      checks.push({
        provider: 'API-Sports',
        ok: false,
        latency: Date.now() - apiStart,
        detail: error.message,
      })
    }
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

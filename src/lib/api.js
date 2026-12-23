/**
 * ============================================================================
 *  COUCHE RÉSEAU — connexion du site aux données réelles (5 sports)
 * ============================================================================
 *  Trois fournisseurs, avec bascule automatique :
 *
 *    1. ESPN Scoreboard → matchs mondiaux 5 sports (sans clé, via le proxy
 *                        /api/world-fixtures en production)
 *    2. TheSportsDB    → complément 5 sports (volleyball, ligues nationales)
 *    3. OpenFootball   → saisons football complètes en JSON statique (GitHub)
 *
 *  API-Sports reste disponible pour d'anciens filtres de ligue, mais n'est
 *  plus requis par le direct ni par le script nocturne.
 * ============================================================================
 */
import { SPORT_IDS } from '../data/sports.js'

const CACHE_PREFIX = 'sportbot:api:v2:'
const LEGACY_CACHE_PREFIX = 'sportbot:api:v1:'
// Cache dédié aux matchs du monde : versionné pour invalider les anciens états.
const WORLD_CACHE_PREFIX = 'sportbot:world_v3:'
const META_KEY = 'sportbot:api:meta'
const TTL_MS = 15 * 60 * 1000
const TIMEOUT_MS = 9000
const worldMemoryCache = new Map()

const SPORTSDB_BASE = 'https://www.thesportsdb.com/api/v1/json/123'
const OPENFOOTBALL_BASE = 'https://raw.githubusercontent.com/openfootball/football.json/master'
const APISPORTS_FOOTBALL_BASE = 'https://v3.football.api-sports.io'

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

function readCache(key, prefix = CACHE_PREFIX) {
  try {
    const raw = localStorage.getItem(prefix + key)
    if (!raw) return null
    const entry = JSON.parse(raw)
    if (!entry || typeof entry.at !== 'number') return null
    return entry
  } catch {
    return null
  }
}

function writeCache(key, payload, source, prefix = CACHE_PREFIX) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify({ at: Date.now(), payload }))
    localStorage.setItem(META_KEY, JSON.stringify({ at: Date.now(), source, key }))
  } catch {
    /* quota ou stockage désactivé : on continue sans cache */
  }
}

/**
 * Purge les anciennes versions du cache (clés `sportbot:world_*` et
 * `sportbot:api:v1:*`) au démarrage. La version courante est
 * `sportbot:world_v3:*` ; les états d'avant (matchs bloqués en upcoming/live)
 * ne doivent jamais être relus.
 */
export function purgeLegacyWorldCaches() {
  worldMemoryCache.clear()
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('sportbot:world_') && !key.startsWith(WORLD_CACHE_PREFIX)) {
        localStorage.removeItem(key)
      } else if (key.startsWith(LEGACY_CACHE_PREFIX)) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    /* stockage indisponible : rien à purger */
  }
}

// Purge immédiate à l'import du module (démarrage de l'application).
purgeLegacyWorldCaches()

export function clearApiCache() {
  worldMemoryCache.clear()
  try {
    for (const key of Object.keys(localStorage)) {
      if (
        key.startsWith(CACHE_PREFIX) ||
        key.startsWith(WORLD_CACHE_PREFIX) ||
        key.startsWith(LEGACY_CACHE_PREFIX)
      ) {
        localStorage.removeItem(key)
      }
    }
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
    country: normalizeCountry(event.strCountry),
    sport: sportsDbSportId(event.strSport) || null,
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
    country: normalizeCountry(game?.league?.country),
    leagueBadge: game?.league?.logo || null,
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

/* ============================================================================
 *  MATCHS MONDIAUX DU JOUR — 5 sports, ESPN + TheSportsDB, sans clé API
 * ============================================================================
 *  · ESPN Scoreboard : soccer/all, basketball/nba,
 *    basketball/mens-college-basketball, tennis/atp, tennis/wta, hockey/nhl.
 *  · TheSportsDB : eventsday.php?d=…&s=… sur les 5 sports pour compléter
 *    (volleyball, ligues nationales d'Afrique, d'Europe, d'Asie, d'Amérique).
 *
 *  6 sources ESPN + 5 sports TheSportsDB par jour = 22 requêtes principales ;
 *  budget de sécurité fixé à 30. En production, le proxy Vercel
 *  /api/world-fixtures met la réponse en cache CDN 120 s.
 * ========================================================================== */

export const WORLD_REQUEST_BUDGET = 120
// Cache court : les scores doivent pouvoir se rafraîchir en moins de 2 minutes.
export const WORLD_CACHE_TTL = 2 * 60 * 1000
export const WORLD_MATCH_STALE_MS = 2 * 60 * 60 * 1000
export const WORLD_MATCH_EXPIRY_MS = 2.5 * 60 * 60 * 1000
const WORLD_MAX_MATCHES = 800
const WORLD_BUDGET_KEY = 'sportbot:api:world-budget'
let worldBudgetMemory = null
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports'
const ESPN_LEAGUE_BASE = 'https://sports.core.api.espn.com/v2/sports'
const espnLeagueMemory = new Map()

/**
 * Gestionnaire de budget partagé entre les flux ESPN/TheSportsDB.
 * `limit` = nombre de requêtes autorisées, `used` = requêtes déjà consommées
 * (ex. budget quotidien localStorage). Chaque appel `take()` consomme un crédit
 * et ajoute un message explicite dans `attempts` si le plafond est atteint.
 */
export function createBudgetTracker({
  limit = WORLD_REQUEST_BUDGET,
  used = 0,
  label = WORLD_REQUEST_BUDGET,
} = {}) {
  const attempts = []
  let requests = 0
  const remaining = Math.max(0, Number(limit) - Number(used || 0))

  return {
    remaining,
    attempts,
    get used() {
      return requests
    },
    take(provider, sport, date) {
      if (requests >= remaining) {
        attempts.push(`${provider} ${sport} ${date} : budget quotidien ${label} atteint`)
        return false
      }
      requests += 1
      return true
    },
    snapshot() {
      return { requests, remaining, attempts: [...attempts] }
    },
  }
}

const footballSource = (path, name, country) => ({
  sport: 'football',
  path: `soccer/${path}`,
  name,
  country,
})

/**
 * Compétitions ESPN football demandées : Europe, Afrique, Amériques, Asie.
 * Chaque entrée = un scoreboard quotidien. Les réponses vides/400 sont
 * simplement ignorées ; TheSportsDB complète les 5 sports.
 */
const ESPN_FOOTBALL_COMPETITIONS = [
  // Europe
  footballSource('uefa.champions', 'Ligue des Champions UEFA', 'Europe'),
  footballSource('uefa.europa', 'Ligue Europa', 'Europe'),
  footballSource('uefa.europa.conf', 'Ligue Europa Conference', 'Europe'),
  footballSource('eng.1', 'Premier League', 'Angleterre'),
  footballSource('eng.2', 'Championship', 'Angleterre'),
  footballSource('esp.1', 'La Liga', 'Espagne'),
  footballSource('ita.1', 'Serie A', 'Italie'),
  footballSource('ger.1', 'Bundesliga', 'Allemagne'),
  footballSource('fra.1', 'Ligue 1', 'France'),
  footballSource('fra.2', 'Ligue 2', 'France'),
  footballSource('ned.1', 'Eredivisie', 'Pays-Bas'),
  footballSource('por.1', 'Primeira Liga', 'Portugal'),
  footballSource('tur.1', 'Süper Lig', 'Turquie'),
  footballSource('bel.1', 'Pro League', 'Belgique'),
  footballSource('sco.1', 'Scottish Premiership', 'Écosse'),
  // Afrique
  footballSource('caf.champions', 'CAF Champions League', 'Afrique'),
  footballSource('caf.confed', 'CAF Confederation Cup', 'Afrique'),
  footballSource('rsa.1', 'South African Premier Division', 'Afrique du Sud'),
  footballSource('nga.1', 'Nigeria Premier Football League', 'Nigeria'),
  // Amériques
  footballSource('bra.1', 'Brasileirão', 'Brésil'),
  footballSource('arg.1', 'Liga Profesional', 'Argentine'),
  footballSource('mex.1', 'Liga MX', 'Mexique'),
  footballSource('usa.1', 'MLS', 'États-Unis'),
  footballSource('conmebol.libertadores', 'Copa Libertadores', 'Amérique du Sud'),
  // Asie
  footballSource('ksa.1', 'Saudi Pro League', 'Arabie Saoudite'),
  footballSource('afc.champions', 'AFC Champions League', 'Asie'),
  footballSource('jpn.1', 'J1 League', 'Japon'),
]

/**
 * Sources ESPN publiques (sans clé) : les 34 championnats football + les
 * ligues majeures basket / tennis / hockey.
 */
const ESPN_SOURCES = [
  ...ESPN_FOOTBALL_COMPETITIONS,
  { sport: 'basketball', path: 'basketball/nba', name: 'NBA', country: 'États-Unis' },
  {
    sport: 'basketball',
    path: 'basketball/mens-college-basketball',
    name: 'NCAA Basketball',
    country: 'États-Unis',
  },
  { sport: 'tennis', path: 'tennis/atp', name: 'ATP', country: 'International' },
  { sport: 'tennis', path: 'tennis/wta', name: 'WTA', country: 'International' },
  { sport: 'hockey', path: 'hockey/nhl', name: 'NHL', country: 'Amérique du Nord' },
]

/** Compteur persisté des requêtes mondiales du jour (localStorage / mémoire). */
function readWorldBudget(day) {
  if (worldBudgetMemory?.day === day) return worldBudgetMemory.used
  try {
    const raw = localStorage.getItem(WORLD_BUDGET_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed?.day === day) {
      worldBudgetMemory = { day, used: Number(parsed.used) || 0 }
      return worldBudgetMemory.used
    }
  } catch {
    /* stockage désactivé */
  }
  worldBudgetMemory = { day, used: 0 }
  return 0
}

function writeWorldBudget(day, used) {
  worldBudgetMemory = { day, used }
  try {
    localStorage.setItem(WORLD_BUDGET_KEY, JSON.stringify({ day, used }))
  } catch {
    /* stockage désactivé : la mémoire du module suffit pour cette session */
  }
}

const SPORTSDB_SPORT_NAMES = {
  football: 'Soccer',
  basketball: 'Basketball',
  volleyball: 'Volleyball',
  tennis: 'Tennis',
  hockey: 'Ice Hockey',
}

const SPORTSDB_SPORT_IDS = {
  soccer: 'football',
  football: 'football',
  basketball: 'basketball',
  volleyball: 'volleyball',
  tennis: 'tennis',
  'ice hockey': 'hockey',
  hockey: 'hockey',
}

const COUNTRY_ALIASES = {
  '': 'International',
  world: 'International',
  international: 'International',
  usa: 'États-Unis',
  'united states': 'États-Unis',
  england: 'Angleterre',
  spain: 'Espagne',
  italy: 'Italie',
  germany: 'Allemagne',
  france: 'France',
  brazil: 'Brésil',
  argentina: 'Argentine',
  mexico: 'Mexique',
  portugal: 'Portugal',
  netherlands: 'Pays-Bas',
  belgium: 'Belgique',
  turkey: 'Turquie',
  scotland: 'Écosse',
  japan: 'Japon',
  'south korea': 'Corée du Sud',
  'korea republic': 'Corée du Sud',
  'saudi arabia': 'Arabie Saoudite',
  'ivory coast': "Côte d'Ivoire",
  "cote d'ivoire": "Côte d'Ivoire",
  cameroon: 'Cameroun',
  algeria: 'Algérie',
  morocco: 'Maroc',
  tunisia: 'Tunisie',
  egypt: 'Égypte',
  nigeria: 'Nigeria',
  senegal: 'Sénégal',
  'south africa': 'Afrique du Sud',
  'dr congo': 'RD Congo',
  'congo dr': 'RD Congo',
  russia: 'Russie',
  sweden: 'Suède',
  poland: 'Pologne',
}

/** Nettoie le pays renvoyé par les fournisseurs (libellé lisible). */
export function normalizeCountry(value) {
  const raw = String(value || '').trim()
  return COUNTRY_ALIASES[raw.toLowerCase()] || raw || 'International'
}

function sportsDbSportId(value) {
  return SPORTSDB_SPORT_IDS[String(value || '').trim().toLowerCase()] || null
}

/** Date locale `YYYY-MM-DD` (évite le décalage UTC autour de minuit). */
export function dateKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(value.getTime())) return null
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${value.getFullYear()}-${month}-${day}`
}

/** Aujourd'hui + demain, au format demandé par les API. */
export function worldDates(now = new Date(), days = 2, includeYesterday = false) {
  const count = Math.max(1, Math.min(4, Number(days) || 2))
  // J-1 + J + J+1 : la veille sert à résoudre les scores des matchs terminés,
  // tandis que les nouveaux pronostics filtrent status !== finished et kickoff > now.
  const total = includeYesterday ? Math.max(3, count) : count
  const start = includeYesterday ? -1 : 0
  return Array.from({ length: total }, (_, index) =>
    dateKey(new Date(now.getTime() + (start + index) * 864e5)),
  )
}

/** Identifiant stable pour une compétition non listée dans src/data/leagues.js. */
export function worldLeagueId(source, sport, league = {}) {
  const raw = league?.id || league?.name || 'competition'
  const slug = String(raw)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${source}-${sport}-${slug || 'competition'}`.slice(0, 120)
}

/** API-Sports `/fixtures` (football) → format interne. */
export function normalizeApiSportsFixture(fixture) {
  const home = fixture?.teams?.home?.name
  const away = fixture?.teams?.away?.name
  if (!home || !away) return null

  const rawDate = fixture?.fixture?.date
  const date = rawDate ? new Date(rawDate) : null
  const valid = Boolean(date) && !Number.isNaN(date.getTime())
  const rawStatus = String(fixture?.fixture?.status?.short || fixture?.fixture?.status?.long || '')

  const toScore = (value) => {
    if (value === null || value === undefined || value === '') return null
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  }
  const homeScore = toScore(fixture?.goals?.home)
  const awayScore = toScore(fixture?.goals?.away)

  let status = 'upcoming'
  if (APISPORTS_FINISHED.has(rawStatus) || /finished|after (over time|penalties)/i.test(rawStatus)) {
    status = 'finished'
  } else if (APISPORTS_LIVE.has(rawStatus) || /live|half|extra time/i.test(rawStatus)) {
    status = 'live'
  }
  if (status === 'upcoming' && homeScore !== null && awayScore !== null && valid && date.getTime() < Date.now()) {
    status = 'finished'
  }

  return {
    id: fixture?.fixture?.id
      ? `apisports-${fixture.fixture.id}`
      : `apisports-${home}-${rawDate || 'date'}`.replace(/\s+/g, '_'),
    source: 'apisports',
    sport: 'football',
    leagueId: worldLeagueId('apisports', 'football', fixture?.league),
    leagueName: fixture?.league?.name || '',
    leagueBadge: fixture?.league?.logo || null,
    country: normalizeCountry(fixture?.league?.country),
    home,
    away,
    homeBadge: fixture?.teams?.home?.logo || null,
    awayBadge: fixture?.teams?.away?.logo || null,
    kickoffISO: valid ? date.toISOString() : null,
    kickoff: valid
      ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : '—',
    dayLabel: valid
      ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      : '—',
    venue: fixture?.fixture?.venue?.name || null,
    round: fixture?.league?.round || null,
    status,
    score: homeScore !== null && awayScore !== null ? { home: homeScore, away: awayScore } : null,
    minute: null,
    odds: null,
  }
}

/** TheSportsDB `eventsday.php` → format interne, avec sport/pays explicites. */
export function normalizeWorldSportsDbEvent(event, sport) {
  const league = { id: event?.idLeague, name: event?.strLeague }
  const base = normalizeSportsDbEvent(
    event,
    worldLeagueId('thesportsdb', sport, league),
  )
  if (!base) return null

  return {
    ...base,
    sport,
    country: normalizeCountry(event.strCountry),
    leagueName: event.strLeague || base.leagueName,
    leagueBadge: event.strLeagueBadge || base.leagueBadge,
  }
}

/** Filtre léger : jeunesse / U19 / réserves / académies. */
const LOW_INTEREST_RE =
  /(?:^|[^a-z])(u\s?1[5-9]|u\s?2[0-3]|under\s?1[5-9]|under\s?2[0-3]|youth|jeunesse|junior|r[ée]serves?|reserves?|academy|acad[ée]mie|primavera|nxt|b\s?team)(?:[^a-z]|$)/i

export function isLowInterestFixture(match) {
  const text = [match?.leagueName, match?.round, match?.home, match?.away].filter(Boolean).join(' ')
  return LOW_INTEREST_RE.test(text)
}

/** Les grandes compétitions passent avant le reste du monde. */
const TOP_COMPETITION_RE = [
  /\bchampions league\b/i,
  /\beuropa league\b/i,
  /\bconference league\b/i,
  /\bpremier league\b/i,
  /\bla\s?liga\b/i,
  /\bserie\s?a\b/i,
  /\bbundesliga\b/i,
  /\bligue\s?1\b/i,
  /\bnba\b/i,
  /\beuroleague\b|\beuro\s?ligue\b/i,
  /\batp\b|\bwta\b|grand\s?slam/i,
  /\bnhl\b/i,
  /\bkhl\b/i,
  /\bworld\s?cup\b|\bcoupe du monde\b/i,
  /\bcan\b/i,
  /\beuro\b/i,
]

export function competitionTier(match) {
  const text = [match?.leagueName, match?.round].filter(Boolean).join(' ')
  return TOP_COMPETITION_RE.some((pattern) => pattern.test(text)) ? 0 : 1
}

/** Grandes ligues d'abord, puis pays, compétition et heure. */
export function sortWorldFixtures(matches) {
  return [...(matches || [])].sort((a, b) => {
    const tier = competitionTier(a) - competitionTier(b)
    if (tier !== 0) return tier
    const country = String(a?.country || '').localeCompare(String(b?.country || ''), 'fr')
    if (country !== 0) return country
    const league = String(a?.leagueName || '').localeCompare(String(b?.leagueName || ''), 'fr')
    if (league !== 0) return league
    return new Date(a?.kickoffISO || 0) - new Date(b?.kickoffISO || 0)
  })
}

function worldMatchKey(match) {
  const normalize = (value) =>
    String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '')
  return `${match.sport}|${normalize(match.home)}|${normalize(match.away)}|${String(match.kickoffISO || '').slice(0, 16)}`
}

function dedupeWorldMatches(matches) {
  const seen = new Set()
  return matches.filter((match) => {
    const key = worldMatchKey(match)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Plan de requêtes (pur, testable) : ESPN (6 sources) + TheSportsDB (5 sports)
 * pour chaque date, dans la limite du budget mondial.
 */
export function buildWorldRequestPlan({ dates = worldDates(), footballDays = 2, otherDays = 3 } = {}) {
  const dayList = (Array.isArray(dates) && dates.length ? dates : worldDates()).slice(
    0,
    Math.max(1, Math.min(3, Number(otherDays) || 3)),
  )
  const footballDates = new Set(dayList.slice(0, Math.max(1, Number(footballDays) || 2)))
  const primary = []

  for (const date of dayList) {
    for (const source of ESPN_SOURCES) {
      if (source.sport === 'football' && !footballDates.has(date)) continue
      primary.push({ provider: 'espn', sport: source.sport, date, path: source.path })
    }
    for (const sport of SPORT_IDS) {
      if (sport === 'football' && !footballDates.has(date)) continue
      primary.push({ provider: 'thesportsdb', sport, date })
    }
  }

  return {
    primary,
    fallbackBudget: Math.max(0, WORLD_REQUEST_BUDGET - primary.length),
    totalBudget: WORLD_REQUEST_BUDGET,
  }
}

/** ESPN scoreboard → format interne. */
/** Cote américaine (+150 / -110) ou décimale → décimale. */
export function americanToDecimal(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  if (number > 1 && number < 100) return Math.round(number * 100) / 100
  if (number >= 100) return Math.round((number / 100 + 1) * 100) / 100
  if (number <= -100) return Math.round((100 / Math.abs(number) + 1) * 100) / 100
  return null
}

/** Extrait les cotes ESPN `odds` / `pickcenter` quand le flux les expose. */
export function extractEspnOdds(competition) {
  const entry =
    (Array.isArray(competition?.odds) && competition.odds[0]) ||
    (Array.isArray(competition?.pickcenter) && competition.pickcenter[0]) ||
    competition?.odds ||
    null
  if (!entry || typeof entry !== 'object') return null

  const home = americanToDecimal(
    entry.homeTeamOdds?.moneyLine ?? entry.homeTeamOdds?.value ?? entry.homeMoneyLine,
  )
  const away = americanToDecimal(
    entry.awayTeamOdds?.moneyLine ?? entry.awayTeamOdds?.value ?? entry.awayMoneyLine,
  )
  const draw = americanToDecimal(
    entry.drawOdds?.moneyLine ?? entry.drawOdds?.value ?? entry.drawMoneyLine,
  )
  const over = americanToDecimal(entry.overOdds ?? entry.over?.value)
  const under = americanToDecimal(entry.underOdds ?? entry.under?.value)

  if (![home, away, draw, over, under].some((odd) => Number.isFinite(odd))) return null
  return {
    home,
    draw,
    away,
    over25: over,
    under25: under,
    line: Number(entry.overUnder ?? entry.total?.value ?? 2.5) || 2.5,
    provider: 'ESPN',
    observedAt: new Date().toISOString(),
  }
}

export function normalizeEspnEvent(event, source, leagueMeta = null) {
  const competition = event?.competitions?.[0] || {}
  const competitors = Array.isArray(competition.competitors) ? competition.competitors : []
  const home = competitors.find((item) => item.homeAway === 'home') || competitors[0]
  const away = competitors.find((item) => item.homeAway === 'away') || competitors[1]
  if (!home?.team?.displayName || !away?.team?.displayName) return null

  const rawDate = event.date || competition.date
  const date = rawDate ? new Date(rawDate) : null
  const valid = Boolean(date) && !Number.isNaN(date.getTime())
  const state = event.status?.type?.state || competition.status?.type?.state || 'pre'
  const status = state === 'in' ? 'live' : state === 'post' ? 'finished' : 'upcoming'
  const toScore = (value) => {
    if (value === null || value === undefined || value === '') return null
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  }
  const homeScore = toScore(home.score)
  const awayScore = toScore(away.score)
  const firstPeriod = (competitor) => toScore(competitor?.linescores?.[0]?.value)
  const halfHome = firstPeriod(home)
  const halfAway = firstPeriod(away)

  const league = leagueMeta || {}
  const leagueName = league.name || source.name
  const country = normalizeCountry(league.country || source.country)
  const leagueId = worldLeagueId(
    'espn',
    source.sport,
    { id: league.id || source.path, name: leagueName },
  )

  return {
    id: event.id ? `espn-${source.sport}-${event.id}` : `espn-${event.name || 'match'}-${rawDate || 'date'}`,
    source: 'espn',
    sport: source.sport,
    leagueId,
    leagueName,
    leagueBadge: league.logos?.[0]?.href || null,
    country,
    home: home.team.displayName,
    away: away.team.displayName,
    homeBadge: home.team.logo || null,
    awayBadge: away.team.logo || null,
    kickoffISO: valid ? date.toISOString() : null,
    kickoff: valid
      ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : '—',
    dayLabel: valid
      ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      : '—',
    venue: competition.venue?.fullName || event.venue?.fullName || null,
    round: competition.notes?.[0]?.headline || null,
    status,
    score:
      homeScore !== null && awayScore !== null
        ? { home: homeScore, away: awayScore }
        : null,
    halfScore:
      halfHome !== null && halfAway !== null
        ? { home: halfHome, away: halfAway }
        : null,
    minute: event.status?.displayClock || null,
    // `post` couvre aussi les matchs reportés/annulés : `completed` les distingue.
    completed: (event.status?.type || competition.status?.type)?.completed !== false,
    odds: extractEspnOdds(competition),
  }
}

/** Métadonnées d'une ligue ESPN (nom, pays, logo), avec cache mémoire. */
async function fetchEspnLeague(id) {
  if (!id) return null
  if (espnLeagueMemory.has(id)) return espnLeagueMemory.get(id)

  const promise = fetchJson(`${ESPN_LEAGUE_BASE}/soccer/leagues/${id}`)
    .then((data) => ({
      id: data.id,
      name: data.name,
      slug: data.slug,
      country:
        data.country?.name ||
        (String(data.slug || '').startsWith('uefa')
          ? 'Europe'
          : String(data.slug || '').startsWith('caf')
            ? 'Afrique'
            : String(data.slug || '').startsWith('conmebol')
              ? 'Amérique du Sud'
              : ''),
      logos: data.logos,
    }))
    .catch(() => null)

  espnLeagueMemory.set(id, promise)
  const league = await promise
  espnLeagueMemory.set(id, league)
  return league
}

async function fetchWorldEspn(date, source) {
  const compactDate = String(date).replace(/-/g, '')
  const data = await fetchJson(
    `${ESPN_BASE}/${source.path}/scoreboard?dates=${encodeURIComponent(compactDate)}`,
  )
  const events = Array.isArray(data?.events) ? data.events : []

  let leagueMap = null
  if (source.path === 'soccer/all') {
    const ids = [
      ...new Set(
        events
          .map((event) => String(event.uid || '').match(/~l:(\d+)~/)?.[1])
          .filter(Boolean),
      ),
    ]
    const leagues = await Promise.all(ids.map((id) => fetchEspnLeague(id)))
    leagueMap = new Map(
      leagues.filter(Boolean).map((league) => [String(league.id), league]),
    )
  }

  return events
    .map((event) => {
      const leagueId = String(event.uid || '').match(/~l:(\d+)~/)?.[1]
      return normalizeEspnEvent(event, source, leagueMap?.get(leagueId) || null)
    })
    .filter(Boolean)
}

async function fetchWorldApiSports(date, sport, key) {
  const url =
    sport === 'football'
      ? `${APISPORTS_FOOTBALL_BASE}/fixtures?date=${encodeURIComponent(date)}`
      : `${APISPORTS_BASES[sport]}/games?date=${encodeURIComponent(date)}`
  if (!url) return []

  const data = await fetchJson(url, { 'x-apisports-key': key })
  const list = Array.isArray(data?.response) ? data.response : []

  if (!list.length && data?.errors && !Array.isArray(data.errors)) {
    const message = Object.values(data.errors).filter(Boolean).join(' ')
    if (message) throw new Error(message)
  }

  return list
    .map((item) =>
      sport === 'football'
        ? normalizeApiSportsFixture(item)
        : normalizeApiSportsGame(item, {
            leagueId: worldLeagueId('apisports', sport, item?.league),
            sport,
          }),
    )
    .filter(Boolean)
}

async function fetchWorldSportsDb(date, sport) {
  const name = SPORTSDB_SPORT_NAMES[sport]
  if (!name) return []
  const url = `${SPORTSDB_BASE}/eventsday.php?d=${encodeURIComponent(date)}&s=${encodeURIComponent(name)}`
  const data = await fetchJson(url)
  const events = Array.isArray(data?.events) ? data.events : []
  return events.map((event) => normalizeWorldSportsDbEvent(event, sport)).filter(Boolean)
}

/**
 * Récupère les matchs mondiaux d'aujourd'hui et demain, tous sports confondus.
 * Résultat mis en cache 6 h (mémoire + localStorage), budget de 30 requêtes.
 */
export async function fetchWorldFixtures({
  dates = null,
  force = false,
  limit = WORLD_MAX_MATCHES,
  footballDays = null,
  otherDays = 3,
  includeYesterday = true,
} = {}) {
  const baseDates =
    Array.isArray(dates) && dates.length
      ? dates
      : worldDates(new Date(), 3, includeYesterday)
  const dayList = baseDates.slice(
    0,
    Math.max(1, Math.min(4, Number(otherDays) || 3)),
  )
  const resolvedFootballDays =
    footballDays === null ? (includeYesterday ? 3 : 2) : footballDays
  const footballDates = new Set(dayList.slice(0, Math.max(1, Number(resolvedFootballDays) || 2)))
  const cacheKey = `world:${dayList.join('_')}`
  const stale =
    worldMemoryCache.get(cacheKey)?.payload ||
    readCache(cacheKey, WORLD_CACHE_PREFIX)?.payload ||
    null

  if (!force) {
    const memory = worldMemoryCache.get(cacheKey)
    if (memory && Date.now() - memory.at < WORLD_CACHE_TTL) {
      return { ...memory.payload, cached: true }
    }
    const cached = readCache(cacheKey, WORLD_CACHE_PREFIX)
    if (cached && Date.now() - cached.at < WORLD_CACHE_TTL) {
      worldMemoryCache.set(cacheKey, { at: cached.at, payload: cached.payload })
      return { ...cached.payload, cached: true }
    }
  }

  const rawMatches = []
  const budgetDay = dateKey(new Date())
  const budgetUsed = readWorldBudget(budgetDay)
  const tracker = createBudgetTracker({ limit: WORLD_REQUEST_BUDGET, used: budgetUsed })
  const attempts = tracker.attempts

  if (tracker.remaining === 0) {
    const emptyBySport = Object.fromEntries(SPORT_IDS.map((sport) => [sport, []]))
    return {
      matches: stale?.matches || [],
      bySport: stale?.bySport || emptyBySport,
      requests: 0,
      source: 'espn+thesportsdb',
      fetchedAt: stale?.fetchedAt || Date.now(),
      cached: Boolean(stale),
      error: `Budget quotidien de ${WORLD_REQUEST_BUDGET} requêtes atteint. Réessayez demain ou utilisez le cache.`,
    }
  }

  const addMatches = (list, sport) => {
    for (const match of list || []) {
      if (!match || isLowInterestFixture(match)) continue
      const kickoff = match.kickoffISO ? new Date(match.kickoffISO).getTime() : null
      // Les matchs terminés restent visibles (onglet « Terminés ») ; on n'écarte
      // que les rencontres non terminées trop anciennes.
      if (match.status !== 'finished' && kickoff && kickoff < Date.now() - 3 * 3600e3) {
        continue
      }
      rawMatches.push({ ...match, sport: match.sport || sport, country: normalizeCountry(match.country) })
    }
  }

  // 1 + 2. ESPN Scoreboard et TheSportsDB, en parallèle pour rester sous le
  // délai d'exécution Vercel. Le football reste limité aux 2 premiers jours ;
  // les autres sports peuvent aller jusqu'à J+2.
  const requests = []
  for (const date of dayList) {
    for (const source of ESPN_SOURCES) {
      if (source.sport === 'football' && !footballDates.has(date)) continue
      requests.push(
        (async () => {
          if (!tracker.take('ESPN', source.sport, date)) return
          try {
            addMatches(await fetchWorldEspn(date, source), source.sport)
          } catch (error) {
            attempts.push(`ESPN ${source.path} ${date} : ${error.message}`)
          }
        })(),
      )
    }
    for (const sport of SPORT_IDS) {
      if (sport === 'football' && !footballDates.has(date)) continue
      requests.push(
        (async () => {
          if (!tracker.take('TheSportsDB', sport, date)) return
          try {
            addMatches(await fetchWorldSportsDb(date, sport), sport)
          } catch (error) {
            attempts.push(`TheSportsDB ${sport} ${date} : ${error.message}`)
          }
        })(),
      )
    }
  }
  await Promise.all(requests)

  const allowedDates = new Set(dayList)
  const inWindow = (match) => {
    if (!match?.kickoffISO) return true
    const kickoff = new Date(match.kickoffISO)
    if (Number.isNaN(kickoff.getTime())) return true
    const allowed = match.sport === 'football' ? footballDates : allowedDates
    return allowed.has(dateKey(kickoff))
  }
  const matches = sortWorldFixtures(dedupeWorldMatches(rawMatches))
    .filter(inWindow)
    .slice(0, limit)
  const bySport = Object.fromEntries(
    SPORT_IDS.map((sport) => [sport, matches.filter((match) => match.sport === sport)]),
  )

  const payload = {
    matches,
    bySport,
    requests: tracker.used,
    source: 'espn+thesportsdb',
    fetchedAt: Date.now(),
    error: attempts.length ? attempts.join(' · ') : null,
  }

  if (matches.length) {
    worldMemoryCache.set(cacheKey, { at: Date.now(), payload })
    writeCache(cacheKey, payload, payload.source, WORLD_CACHE_PREFIX)
    writeWorldBudget(budgetDay, budgetUsed + tracker.used)
    return { ...payload, cached: false }
  }

  if (stale) {
    writeWorldBudget(budgetDay, budgetUsed + tracker.used)
    return {
      ...stale,
      requests: tracker.used,
      cached: true,
      error: `Réseau indisponible — ${attempts.join(' · ') || 'aucun match'}`,
    }
  }

  writeWorldBudget(budgetDay, budgetUsed + tracker.used)
  return { ...payload, cached: false }
}

/**
 * Côté navigateur : essaie le proxy Vercel `/api/world-fixtures`, puis retombe
 * sur la récupération directe ESPN + TheSportsDB (dev local, prévisualisation
 * statique, ou fonction indisponible).
 */
/**
 * Résultats terminés pour l'historique : flux légers ESPN + TheSportsDB par date.
 * Utilisé par le script nocturne pour vérifier les combinés archivés.
 */
export async function fetchWorldResultsForDates(
  dates = [],
  { pauseMs = 0, sportsDbNeeds = null } = {},
) {
  const unique = [...new Set((dates || []).filter(Boolean))].slice(0, 12)
  const matches = []
  const tracker = createBudgetTracker({ limit: WORLD_REQUEST_BUDGET })

  const espnSources = [
    { sport: 'football', path: 'soccer/all', name: 'Football mondial', country: 'International' },
    // Basket et hockey : mêmes flux que ceux qui fournissent les affiches.
    // (tennis exclu : ESPN y publie des tournois, pas des affiches à deux équipes)
    ...ESPN_SOURCES.filter((source) => ['basketball', 'hockey'].includes(source.sport)),
  ]

  for (const [index, date] of unique.entries()) {
    if (index > 0 && pauseMs > 0) await new Promise((done) => setTimeout(done, pauseMs))
    await Promise.all([
      ...espnSources.map(async (source) => {
        if (!tracker.take('ESPN', source.sport, date)) return
        try {
          matches.push(...(await fetchWorldEspn(date, source)))
        } catch (error) {
          tracker.attempts.push(`ESPN ${source.path} ${date} : ${error.message}`)
        }
      }),
      ...SPORT_IDS.map(async (sport) => {
        if (sportsDbNeeds && !sportsDbNeeds.has(`${date}|${sport}`)) return
        if (!tracker.take('TheSportsDB', sport, date)) return
        try {
          matches.push(...(await fetchWorldSportsDb(date, sport)))
        } catch (error) {
          tracker.attempts.push(`TheSportsDB ${sport} ${date} : ${error.message}`)
        }
      }),
    ])
  }

  return {
    requests: tracker.used,
    attempts: tracker.attempts,
    matches: matches.filter((match) => match.status === 'finished' && match.completed !== false),
  }
}

/** Scores finaux d'une ligue ESPN pour un jour (AAAA-MM-JJ), pré-saison exclue. */
export async function fetchEspnDay({ sport, path, date }) {
  const data = await fetchJson(`${ESPN_BASE}/${path}/scoreboard?dates=${date.replace(/-/g, '')}`)
  return (data?.events || [])
    .filter((event) => Number(event.season?.type) !== 1)
    .map((event) => normalizeEspnEvent(event, { sport, path, name: path }))
    .filter((match) => match?.score && match.status === 'finished' && match.completed !== false && match.kickoffISO)
    .map((match) => ({ id: match.id, date: match.kickoffISO, home: match.home, away: match.away, hg: match.score.home, ag: match.score.away }))
}

/**
 * Complète les scores d'une saison jour par jour. `days` garde ce qui est déjà
 * connu ; les 3 derniers jours sont toujours relus (matchs de nuit, corrections).
 */
export async function updateEspnSeason({ sport, path, from, to, days = {} }) {
  const wanted = []
  for (let at = Date.parse(from); at <= Date.parse(to); at += 864e5) {
    const date = new Date(at).toISOString().slice(0, 10)
    if (!days[date] || Date.parse(to) - at <= 3 * 864e5) wanted.push(date)
  }
  const next = Object.fromEntries(Object.entries(days).filter(([date]) => date >= from))
  const failed = []
  for (let start = 0; start < wanted.length; start += 6) {
    await Promise.all(
      wanted.slice(start, start + 6).map(async (date) => {
        try {
          next[date] = await fetchEspnDay({ sport, path, date })
        } catch (error) {
          failed.push(`${date} : ${error.message}`)
        }
      }),
    )
  }
  const unique = new Map(Object.values(next).flat().map((match) => [match.id, match]))
  return { days: next, failed, matches: [...unique.values()].sort((a, b) => a.date.localeCompare(b.date)) }
}

/** Dates dont les résultats finaux doivent être fusionnés : J-1 et J. */
export function resultDatesFor(now = new Date()) {
  const current = now instanceof Date ? now : new Date(now)
  return [dateKey(new Date(current.getTime() - 864e5)), dateKey(current)]
}

const teamPairKey = (home, away) =>
  `${String(home || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()}|${String(away || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()}`

/**
 * Fusionne les résultats finaux (J-1/J) dans le flux et neutralise les matchs
 * bloqués : passé > 2 h sans score → live/stale (jamais « À venir ») ; passé
 * > 2 h 30 sans score final → finished/expired (jamais en attente).
 * Fonction pure, testable sans réseau.
 */
export function applyWorldResultsAndExpiry(
  matches = [],
  results = [],
  { now = Date.now(), staleMs = WORLD_MATCH_STALE_MS, expiryMs = WORLD_MATCH_EXPIRY_MS } = {},
) {
  const resultList = Array.isArray(results) ? results : results?.matches || []
  const finishedResults = resultList.filter(
    (result) =>
      result &&
      result.status === 'finished' &&
      result.score &&
      Number.isFinite(Number(result.score.home)) &&
      Number.isFinite(Number(result.score.away)),
  )
  const byId = new Map()
  const byPair = new Map()
  for (const result of finishedResults) {
    if (result.id) byId.set(String(result.id), result)
    const pair = teamPairKey(result.home, result.away)
    if (pair) {
      byPair.set(pair, result)
      const day = dateKey(new Date(result.kickoffISO || result.date || now))
      byPair.set(`${pair}|${day}`, result)
    }
  }

  const seenResultIds = new Set()
  const merged = []
  for (const match of matches || []) {
    if (!match) continue
    let next = { ...match }
    const pair = teamPairKey(next.home, next.away)
    const day = next.kickoffISO || next.date ? dateKey(new Date(next.kickoffISO || next.date)) : ''
    const result =
      (next.id ? byId.get(String(next.id)) : null) ||
      byPair.get(`${pair}|${day}`) ||
      byPair.get(pair) ||
      null

    if (result) {
      seenResultIds.add(String(result.id || ''))
      next = {
        ...next,
        status: 'finished',
        score: { home: Number(result.score.home), away: Number(result.score.away) },
        halfScore: result.halfScore || result.halftimeScore || next.halfScore || null,
        halftimeScore: result.halfScore || result.halftimeScore || next.halfScore || next.halftimeScore || null,
        final: true,
        expired: false,
        resolvedAt: Date.now(),
      }
    } else if (next.status === 'finished') {
      next.halftimeScore = next.halfScore || next.halftimeScore || null
    }

    const kickoff = Date.parse(next.kickoffISO || next.date || '')
    if (next.status !== 'finished' && Number.isFinite(kickoff)) {
      const age = now - kickoff
      if (age > expiryMs) {
        next = {
          ...next,
          status: 'finished',
          expired: !next.score,
          final: Boolean(next.score),
          score: next.score || null,
          halfScore: next.halfScore || null,
          halftimeScore: next.halfScore || next.halftimeScore || null,
        }
      } else if (age > staleMs && next.status === 'upcoming') {
        next = { ...next, status: 'live', stale: true }
      }
    }
    next.halftimeScore = next.halfScore || next.halftimeScore || null
    merged.push(next)
  }

  // Ajoute les résultats finaux J-1/J absents du flux (ex. match de la veille
  // que le scoreboard ne renvoie plus).
  for (const result of finishedResults) {
    if (result.id && seenResultIds.has(String(result.id))) continue
    if (!result.id) {
      const pair = teamPairKey(result.home, result.away)
      if (merged.some((match) => teamPairKey(match.home, match.away) === pair)) continue
    }
    const day = dateKey(new Date(result.kickoffISO || result.date || now))
    if (merged.some((match) => match.id && String(match.id) === String(result.id))) continue
    merged.push({
      ...result,
      sport: result.sport || 'football',
      status: 'finished',
      score: { home: Number(result.score.home), away: Number(result.score.away) },
      halfScore: result.halfScore || result.halftimeScore || null,
      halftimeScore: result.halfScore || result.halftimeScore || null,
      final: true,
      expired: false,
      resolvedAt: Date.now(),
    })
    if (result.id) seenResultIds.add(String(result.id))
  }

  const deduped = dedupeWorldMatches(merged)
  const sorted = sortWorldFixtures(deduped).slice(0, WORLD_MAX_MATCHES)
  const bySport = Object.fromEntries(
    SPORT_IDS.map((sport) => [sport, sorted.filter((match) => match.sport === sport)]),
  )
  return {
    matches: sorted,
    bySport,
    merged: finishedResults.length,
    resolved: sorted.filter((match) => match.final).length,
    expired: sorted.filter((match) => match.expired).length,
    resultDates: [...new Set(finishedResults.map((result) => dateKey(new Date(result.kickoffISO || result.date || now))))],
  }
}

const feedNeedsResults = (matches, now = Date.now()) => {
  const targets = new Set(resultDatesFor(new Date(now)))
  return (matches || []).some((match) => {
    const kickoff = Date.parse(match?.kickoffISO || match?.date || '')
    if (!Number.isFinite(kickoff)) return false
    if (!targets.has(dateKey(new Date(kickoff)))) return false
    return match.status !== 'finished' || !match.score
  })
}

/**
 * Chaque appel à fetchWorldMatches fusionne les scores finaux J-1/J avant de
 * renvoyer le flux (sauf flux sans aucun match daté sur J-1/J, ex. tests).
 */
export async function finalizeWorldMatches(
  data = {},
  { now = Date.now(), fetchResults = fetchWorldResultsForDates, forceResults = false } = {},
) {
  const base = { matches: data.matches || [], bySport: data.bySport || {}, ...data }
  let results = []
  const needs = forceResults || feedNeedsResults(base.matches, now)
  if (needs) {
    try {
      const response = await fetchResults(resultDatesFor(new Date(now)))
      results = Array.isArray(response) ? response : response?.matches || []
    } catch {
      results = []
    }
  }
  const resolved = applyWorldResultsAndExpiry(base.matches, results, { now })
  return {
    ...base,
    matches: resolved.matches,
    bySport: resolved.bySport,
    resultsMerged: resolved.merged,
    resolvedCount: resolved.resolved,
    expiredCount: resolved.expired,
    resultsDates: resultDatesFor(new Date(now)),
    finalizedAt: Date.now(),
  }
}

export async function fetchWorldMatches({
  force = false,
  days = 3,
  includeYesterday = true,
} = {}) {
  const safeDays = Math.max(2, Math.min(3, Number(days) || 3))
  let data = null
  try {
    const query = new URLSearchParams()
    if (force) query.set('refresh', String(Date.now()))
    if (safeDays > 2) query.set('days', String(safeDays))
    if (!includeYesterday) query.set('includeYesterday', '0')
    const suffix = query.toString()
    const response = await fetch(`/api/world-fixtures${suffix ? `?${suffix}` : ''}`, {
      headers: { Accept: 'application/json' },
    })
    const contentType = response.headers.get('content-type') || ''
    if (response.ok && contentType.includes('json')) {
      const json = await response.json()
      if (Array.isArray(json?.matches) && json.matches.length > 0) {
        data = { ...json, via: 'server' }
      } else if (safeDays > 2) {
        // 3 jours demandés mais source muette : tentative 2 jours côté serveur.
        try {
          const narrow = await fetchWorldMatches({ force, days: 2, includeYesterday })
          if (Array.isArray(narrow?.matches) && narrow.matches.length > 0) {
            data = { ...narrow, via: narrow.via || 'server', fallbackDays: 3 }
          }
        } catch {
          /* repli client ci-dessous */
        }
      }
    }
  } catch {
    /* proxy absent (dev/preview) : repli client */
  }

  if (!data) {
    const fallback = await fetchWorldFixtures({
      force,
      dates: worldDates(new Date(), safeDays, includeYesterday),
      includeYesterday,
    })
    if (Array.isArray(fallback?.matches) && fallback.matches.length > 0) {
      data = { ...fallback, via: 'client' }
    } else if (safeDays > 2) {
      try {
        const narrow = await fetchWorldFixtures({
          force,
          dates: worldDates(new Date(), 2, includeYesterday),
          includeYesterday,
        })
        data =
          Array.isArray(narrow?.matches) && narrow.matches.length > 0
            ? { ...narrow, via: 'client', fallbackDays: 3 }
            : { ...fallback, via: 'client' }
      } catch {
        data = { ...fallback, via: 'client' }
      }
    } else {
      data = { ...fallback, via: 'client' }
    }
  }

  // Dernier verrou : scores finaux J-1/J fusionnés et matchs expirés marqués.
  return finalizeWorldMatches(data)
}

/**
 * Profils statistiques avant-match via le proxy `/api/team-stats` (cache 6 h).
 * Renvoie `{ formStats, teamStats, attempts, source }` ou `null`.
 */
export async function fetchTeamStats({ home, away, league = '', sport = 'football' } = {}) {
  if (!home || !away) return null
  const query = new URLSearchParams({ home, away, sport })
  if (league) query.set('league', league)
  try {
    const response = await fetch(`/api/team-stats?${query.toString()}`, {
      headers: { Accept: 'application/json' },
    })
    const contentType = response.headers.get('content-type') || ''
    if (!response.ok || !contentType.includes('json')) return null
    const data = await response.json()
    return data?.formStats ? data : null
  } catch {
    return null
  }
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

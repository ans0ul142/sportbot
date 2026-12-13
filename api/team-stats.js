/**
 * ============================================================================
 *  /api/team-stats — profils statistiques avant-match
 * ============================================================================
 *  Croise plusieurs sources publiques gratuites, avec délais courts,
 *  User-Agent explicite et repli immédiat :
 *    ESPN Team Stats / Standings, OpenFootball, TheSportsDB, puis pages
 *    TheStatsDontLie / WhoScored / SoccerSTATS / FCtables (indices HTML).
 *
 *  Cache CDN : 6 h. Toute source en 403/429/erreur est ignorée.
 * ============================================================================
 */
import {
  estimateTeamStats,
  findTeamProfile,
  mergeTeamProfiles,
  normalizeTeamKey,
  normalizeTeamProfile,
  profileToFormStats,
} from '../src/lib/teamStats.js'

const UA = 'Sportbot/1.0 (+https://sportbot-nine.vercel.app)'
const TIMEOUT_MS = 3000
const SEASON = '2026-27'

const ESPN_LEAGUES = {
  'premier league': 'eng.1',
  championship: 'eng.2',
  'la liga': 'esp.1',
  'serie a': 'ita.1',
  bundesliga: 'ger.1',
  'ligue 1': 'fra.1',
  'ligue 2': 'fra.2',
  eredivisie: 'ned.1',
  'primeira liga': 'por.1',
  'süper lig': 'tur.1',
  'scottish premiership': 'sco.1',
  'saudi pro league': 'ksa.1',
  'liga mx': 'mex.1',
  mls: 'usa.1',
  brasileirao: 'bra.1',
  'brasileirão': 'bra.1',
  'liga profesional': 'arg.1',
  'caf champions league': 'caf.champions',
  'afc champions league': 'afc.champions',
}

const OPENFOOTBALL_LEAGUES = {
  'premier league': 'en.1',
  championship: 'en.2',
  'la liga': 'es.1',
  'serie a': 'it.1',
  bundesliga: 'de.1',
  'ligue 1': 'fr.1',
  'ligue 2': 'fr.2',
  eredivisie: 'nl.1',
  'primeira liga': 'pt.1',
  'süper lig': 'tr.1',
  'scottish premiership': 'scot.1',
}

function withTimeout(promise, ms = TIMEOUT_MS) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function fetchText(url, headers = {}) {
  const response = await withTimeout(
    fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json,text/html,*/*', ...headers },
      redirect: 'follow',
    }),
  )
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

async function fetchJson(url) {
  return JSON.parse(await fetchText(url))
}

function statValue(stats, names) {
  const list = Array.isArray(stats) ? stats : []
  const wanted = names.map((name) => normalizeTeamKey(name))
  const found = list.find((stat) => wanted.includes(normalizeTeamKey(stat.name || stat.abbreviation)))
  return found ? Number(found.value ?? found.displayValue) : null
}

function parseEspnEntries(entries, output) {
  for (const entry of entries || []) {
    const team = entry?.team || entry
    const name = team?.displayName || team?.name || team?.shortDisplayName
    if (!name) continue
    const stats = entry.stats || entry.statistics || team.stats
    const goalsFor = statValue(stats, ['goals for', 'goalsFor', 'GF', 'goals'])
    const goalsAgainst = statValue(stats, ['goals against', 'goalsAgainst', 'GA'])
    if (goalsFor !== null || goalsAgainst !== null) {
      output[name] = normalizeTeamProfile({
        goalsFor: goalsFor ?? 1.35,
        goalsAgainst: goalsAgainst ?? 1.35,
        played: Number(team?.record?.summary?.split?.('-')?.[0]) || 6,
        source: 'espn',
      })
    }
    if (entry.children) parseEspnEntries(entry.children, output)
  }
}

async function fetchEspnProfiles(league) {
  const path = ESPN_LEAGUES[normalizeTeamKey(league)] || 'eng.1'
  const data = await fetchJson(
    `https://site.api.espn.com/apis/v2/sports/soccer/${path}/standings?season=${new Date().getFullYear()}`,
  )
  const profiles = {}
  parseEspnEntries(data?.children || data?.standings?.entries || [], profiles)
  return profiles
}

async function fetchOpenFootballProfiles(league) {
  const file = OPENFOOTBALL_LEAGUES[normalizeTeamKey(league)]
  if (!file) return {}
  const data = await fetchJson(
    `https://raw.githubusercontent.com/openfootball/football.json/master/${SEASON}/${file}.json`,
  )
  const matches = Array.isArray(data?.matches) ? data.matches : []
  const table = new Map()

  for (const match of matches) {
    if (match?.score?.ft?.length !== 2) continue
    const [homeGoals, awayGoals] = match.score.ft
    for (const [team, scored, conceded] of [
      [match.team1, homeGoals, awayGoals],
      [match.team2, awayGoals, homeGoals],
    ]) {
      const key = normalizeTeamKey(team)
      const current = table.get(key) || { team, played: 0, goalsFor: 0, goalsAgainst: 0 }
      current.played += 1
      current.goalsFor += scored
      current.goalsAgainst += conceded
      table.set(key, current)
    }
  }

  return Object.fromEntries(
    [...table.values()].map((row) => [
      row.team,
      normalizeTeamProfile({
        played: row.played,
        goalsFor: row.goalsFor / Math.max(row.played, 1),
        goalsAgainst: row.goalsAgainst / Math.max(row.played, 1),
        source: 'openfootball',
      }),
    ]),
  )
}

async function fetchTheSportsDbTeam(name) {
  const data = await fetchJson(
    `https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=${encodeURIComponent(name)}`,
  )
  const team = data?.teams?.[0]
  if (!team) return null
  return normalizeTeamProfile({
    played: 6,
    goalsFor: 1.35,
    goalsAgainst: 1.35,
    source: 'thesportsdb',
  })
}

function htmlHints(html) {
  const hints = {}
  const over = html.match(/over\s*2[.,]5[^%]{0,80}?(\d{1,3})\s*%/i)
  const btts = html.match(/btts[^%]{0,80}?(\d{1,3})\s*%/i)
  if (over) hints.over25 = Number(over[1]) / 100
  if (btts) hints.btts = Number(btts[1]) / 100
  return hints
}

async function fetchHtmlHints(name) {
  const sources = [
    ['TheStatsDontLie', `https://www.thestatsdontlie.com/football/team/${encodeURIComponent(name)}/`],
    ['WhoScored', `https://www.whoscored.com/Search/?t=${encodeURIComponent(name)}`],
    ['SoccerSTATS', `https://www.soccerstats.com/search.asp?search=${encodeURIComponent(name)}`],
    ['FCtables', `https://fctables.com/search/?q=${encodeURIComponent(name)}`],
  ]
  const hints = {}
  const results = await Promise.allSettled(
    sources.map(async ([label, url]) => {
      const html = await fetchText(url, { Accept: 'text/html' })
      return [label, htmlHints(html)]
    }),
  )
  for (const result of results) {
    if (result.status !== 'fulfilled') continue
    const [label, parsed] = result.value
    if (Object.keys(parsed).length) hints[label] = parsed
  }
  return hints
}

export default async function handler(req, res) {
  const { searchParams } = new URL(req.url, `https://${req.headers.host || 'localhost'}`)
  const home = String(searchParams.get('home') || '').trim()
  const away = String(searchParams.get('away') || '').trim()
  const league = String(searchParams.get('league') || '').trim()
  const sport = String(searchParams.get('sport') || 'football')

  const attempts = []
  let profiles = {}

  if (home && away && sport === 'football') {
    const [espnResult, openResult, sportsResult, htmlResult] = await Promise.allSettled([
      fetchEspnProfiles(league),
      fetchOpenFootballProfiles(league),
      fetchTheSportsDbTeam(home),
      fetchHtmlHints(home),
    ])

    if (espnResult.status === 'fulfilled') {
      profiles = { ...profiles, ...espnResult.value }
      attempts.push(`ESPN Team Stats : ${Object.keys(espnResult.value).length} équipes`)
    } else {
      attempts.push(`ESPN Team Stats : ${espnResult.reason?.message || 'indisponible'}`)
    }

    if (openResult.status === 'fulfilled') {
      profiles = { ...profiles, ...openResult.value }
      attempts.push(`OpenFootball : ${Object.keys(openResult.value).length} équipes`)
    } else {
      attempts.push(`OpenFootball : ${openResult.reason?.message || 'indisponible'}`)
    }

    if (sportsResult.status === 'fulfilled' && sportsResult.value) {
      profiles[home] = sportsResult.value
      attempts.push('TheSportsDB : ok')
    } else {
      attempts.push(`TheSportsDB : ${sportsResult.reason?.message || 'aucune équipe'}`)
    }

    if (htmlResult.status === 'fulfilled') {
      const hints = htmlResult.value
      const labels = Object.keys(hints)
      if (labels.length) attempts.push(`Pages publiques : ${labels.join(', ')}`)
      for (const values of Object.values(hints)) {
        const existing = findTeamProfile(profiles, home) || {}
        profiles[home] = mergeTeamProfiles(existing, values)
      }
    } else {
      attempts.push(`Pages publiques : ${htmlResult.reason?.message || 'indisponible'}`)
    }
  }

  const homeProfile = mergeTeamProfiles(
    findTeamProfile(profiles, home),
    estimateTeamStats({ team: home, opponent: away, competition: league, sport }),
  )
  const awayProfile = mergeTeamProfiles(
    findTeamProfile(profiles, away),
    estimateTeamStats({ team: away, opponent: home, competition: league, sport }),
  )

  const payload = {
    generatedAt: new Date().toISOString(),
    sport,
    league,
    home,
    away,
    source: attempts.some((attempt) => /équipes|: ok|Pages publiques/.test(attempt))
      ? 'multi-sources+estimate'
      : 'estimate',
    attempts,
    teamStats: {
      [home]: homeProfile,
      [away]: awayProfile,
    },
    formStats: {
      home: profileToFormStats(homeProfile),
      away: profileToFormStats(awayProfile),
    },
  }

  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400')
  res.setHeader('CDN-Cache-Control', 's-maxage=21600, stale-while-revalidate=86400')
  res.end(JSON.stringify(payload))
}

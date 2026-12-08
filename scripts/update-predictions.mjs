/**
 * Met à jour les prévisions des matchs à venir — 5 sports.
 *
 *   npm run update:predictions
 *
 * Football : saisons complètes OpenFootball (5 grands championnats) → Poisson.
 * Autres  : résultats récents (API-Sports si APISPORTS_KEY, sinon TheSportsDB)
 *           → moyennes d'équipe (src/lib/sportStats.js) → predictFixtureForSport.
 *
 * Écrit `public/data/previsions.json` avec :
 *   · bySport.football / basketball / volleyball / tennis / hockey ;
 *   · `leagues` (football) pour la compatibilité avec l'ancien format.
 *
 * Prévu pour tourner sans navigateur (Node 18+), donc en cron / GitHub Action.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  LEAGUE_SOURCES,
  currentSeason,
  fetchLeagueFixtures,
  fetchLeagueResults,
  normalizeOpenFootballMatch,
  resolveApiSportsKey,
} from '../src/lib/api.js'
import { findTeam, predictFixtureForSport, predictUpcoming } from '../src/lib/predictions.js'
import { buildSportTeamStats } from '../src/lib/sportStats.js'
import { buildPrevisionsDocument, compactPrediction } from '../src/lib/previsionsBuild.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'
import { combos as staticCombos } from '../src/data/combos.js'
import { leagueById } from '../src/data/leagues.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = resolve(ROOT, 'public/data/previsions.json')
const BASE = 'https://raw.githubusercontent.com/openfootball/football.json/master'

const FOOTBALL_LEAGUES = [
  { id: 'epl', file: 'en.1', name: 'Premier League' },
  { id: 'liga', file: 'es.1', name: 'La Liga' },
  { id: 'seriea', file: 'it.1', name: 'Serie A' },
  { id: 'bundesliga', file: 'de.1', name: 'Bundesliga' },
  { id: 'ligue1', file: 'fr.1', name: 'Ligue 1' },
]

const OTHER_SPORTS = ['basketball', 'volleyball', 'tennis', 'hockey']

const SEASON = process.env.SEASON || currentSeason()
const MAX_PER_LEAGUE = Number(process.env.MAX_PER_LEAGUE || 10)
const RESULT_LIMIT = Number(process.env.RESULT_LIMIT || 20)

async function fetchJson(url, attempt = 1) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } catch (error) {
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 800 * attempt))
      return fetchJson(url, attempt + 1)
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

function splitMatches(rawMatches, league) {
  const played = []
  const upcoming = []

  for (const raw of rawMatches) {
    const normalized = normalizeOpenFootballMatch(raw, league.id, league.name)
    if (!normalized) continue
    if (Array.isArray(raw?.score?.ft)) {
      played.push(raw)
    } else {
      upcoming.push(normalized)
    }
  }

  return { played, upcoming }
}

/* ------------------------------------------------------------------ football */

async function collectFootball(footballLeagues, fullBySport) {
  for (const league of FOOTBALL_LEAGUES) {
    const url = `${BASE}/${SEASON}/${league.file}.json`

    try {
      const data = await fetchJson(url)
      const rawMatches = Array.isArray(data?.matches) ? data.matches : []
      if (rawMatches.length === 0) {
        console.warn(`  ⚠ ${league.name} : fichier vide`)
        continue
      }

      const { played, upcoming } = splitMatches(rawMatches, league)
      const now = Date.now()

      const nextFixtures = upcoming
        .filter((m) => m.kickoffISO && new Date(m.kickoffISO).getTime() > now - 3 * 3600e3)
        .sort((a, b) => new Date(a.kickoffISO) - new Date(b.kickoffISO))
        .slice(0, MAX_PER_LEAGUE)

      const fullPredictions = predictUpcoming(nextFixtures, played)
      fullBySport.football.push(...fullPredictions)

      const predictions = fullPredictions
        .map((prediction) => compactPrediction({ ...prediction, sport: 'football' }))
        .filter(Boolean)

      footballLeagues[league.id] = {
        name: data.name || league.name,
        playedMatches: played.length,
        fixtures: predictions,
        source: 'openfootball',
        error: null,
      }

      console.log(
        `  ✓ [football] ${league.name.padEnd(14)} ${String(played.length).padStart(4)} matchs joués · ${predictions.length} prévisions`,
      )
    } catch (error) {
      console.warn(`  ⚠ [football] ${league.name} : ${error.message}`)
      footballLeagues[league.id] = {
        name: league.name,
        error: error.message,
        fixtures: [],
      }
    }
  }
}

/* --------------------------------------------------------------- autres sports */

async function collectSport(sport, target, fullBySport) {
  const entries = Object.entries(LEAGUE_SOURCES).filter(([, source]) => source.sport === sport)

  for (const [leagueId, source] of entries) {
    const meta = leagueById(leagueId)
    const name = meta?.name || leagueId

    try {
      const [fixturesResult, resultsResult] = await Promise.all([
        fetchLeagueFixtures(leagueId, { force: true, limit: MAX_PER_LEAGUE }),
        fetchLeagueResults(leagueId, { force: true, limit: RESULT_LIMIT }),
      ])

      const results = Array.isArray(resultsResult.matches) ? resultsResult.matches : []
      const statsMap = buildSportTeamStats(sport, results)
      const fixtures = (fixturesResult.matches || []).slice(0, MAX_PER_LEAGUE)

      const fullPredictions = fixtures
        .map((fixture) => {
          const homeStats = findTeam(statsMap, fixture.home)
          const awayStats = findTeam(statsMap, fixture.away)
          return predictFixtureForSport(
            {
              ...fixture,
              leagueName: fixture.leagueName || name,
              stats: { home: homeStats || {}, away: awayStats || {} },
            },
            { sport },
          )
        })
        .filter(Boolean)

      fullBySport[sport].push(...fullPredictions)
      const predictions = fullPredictions.map((prediction) => compactPrediction(prediction)).filter(Boolean)

      target[leagueId] = {
        name,
        playedMatches: results.length,
        fixtures: predictions,
        source: fixturesResult.source,
        error: fixturesResult.error || resultsResult.error || null,
      }

      console.log(
        `  ✓ [${sport}] ${name.padEnd(12)} ${String(results.length).padStart(3)} résultats · ${predictions.length} prévisions (${fixturesResult.source})`,
      )
    } catch (error) {
      console.warn(`  ⚠ [${sport}] ${name} : ${error.message}`)
      target[leagueId] = { name, error: error.message, fixtures: [] }
    }
  }
}

/* ---------------------------------------------------------------------- main */

async function main() {
  const startedAt = new Date()
  const footballLeagues = {}
  const sportLeagues = Object.fromEntries(OTHER_SPORTS.map((sport) => [sport, {}]))
  const fullBySport = {
    football: [],
    basketball: [],
    volleyball: [],
    tennis: [],
    hockey: [],
  }

  console.log(`\nPrévisions du ${startedAt.toISOString()} — saison ${SEASON}`)
  console.log(
    `API-Sports : ${resolveApiSportsKey() ? 'clé détectée' : 'sans clé (TheSportsDB / démo)'}\n`,
  )

  await collectFootball(footballLeagues, fullBySport)

  for (const sport of OTHER_SPORTS) {
    await collectSport(sport, sportLeagues[sport], fullBySport)
  }

  // 65 combinés (13 familles × 5 sports) à partir des prévisions réelles.
  const dailyCombos = generateDailyCombos(fullBySport, staticCombos)

  const output = buildPrevisionsDocument({
    generatedAt: startedAt.toISOString(),
    season: SEASON,
    source: 'openfootball+thesportsdb+apisports',
    footballLeagues,
    sportLeagues,
  })
  output.combos = dailyCombos
  output.combosGeneratedAt = output.generatedAt
  output.totals.combos = dailyCombos.length
  output.durationMs = Date.now() - startedAt.getTime()

  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, JSON.stringify(output, null, 2), 'utf8')

  const summary = Object.entries(output.totals.bySport)
    .map(([sport, count]) => `${sport} ${count}`)
    .join(' · ')

  console.log(
    `\n→ ${output.totals.fixtures} prévisions sur ${output.totals.leagues} ligues (${summary}) écrites dans public/data/previsions.json (${output.durationMs} ms)`,
  )
  console.log(`→ ${dailyCombos.length} combinés du jour (13 × 5 sports) inclus.`)

  if (output.totals.fixtures === 0) {
    console.warn('⚠ Aucune prévision générée : vérifiez la saison ou la connexion réseau.')
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error('Échec de la mise à jour :', error)
  process.exitCode = 1
})

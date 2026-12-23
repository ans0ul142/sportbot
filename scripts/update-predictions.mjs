/**
 * Met à jour les prévisions des matchs à venir — 5 sports.
 *
 *   npm run update:predictions
 *
 * Football : saisons OpenFootball (5 grands championnats) → Poisson.
 * Monde    : ESPN Scoreboard (football agrégé, NBA/NCAA, ATP/WTA, NHL) et
 *            TheSportsDB (5 sports), sans clé API, aujourd'hui + demain.
 *            Les équipes sans historique utilisent les moyennes de discipline.
 *
 * Écrit `public/data/previsions.json` avec :
 *   · bySport.football / basketball / volleyball / tennis / hockey ;
 *   · `leagues` (football) pour la compatibilité avec l'ancien format ;
 *   · 3 formats courts haute précision par discipline (SAFE DUO, ÉQUILIBRE TRIO, VALUE PICK).
 *
 * Prévu pour tourner sans navigateur (Node 18+), donc en cron / GitHub Action.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  currentSeason,
  fetchWorldFixtures,
  fetchWorldResultsForDates,
  worldDates,
  normalizeOpenFootballMatch,
} from '../src/lib/api.js'
import {
  findTeam,
  normalizeTeamName,
  predictFixture,
  predictFixtureForSport,
  predictUpcoming,
} from '../src/lib/predictions.js'
import { buildTeamStats } from '../src/lib/stats.js'
import {
  estimateTeamStats,
  normalizeTeamProfile,
  teamProfileSummary,
} from '../src/lib/teamStats.js'
import { buildPrevisionsDocument, compactPrediction } from '../src/lib/previsionsBuild.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'
import { matchesBySport } from '../src/data/matches.js'
import {
  appendHistory,
  buildResultsMap,
  marketWeightsFromHistory,
  pendingResultDates,
  sportsDbNeeds,
  updateHistory,
} from '../src/lib/comboHistory.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = resolve(ROOT, 'public/data/previsions.json')
const HISTORY = resolve(ROOT, 'public/data/history.json')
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
// Nombre de matchs mondiaux retenus par sport pour le fichier de prévisions.
const WORLD_MAX_PER_SPORT = Number(process.env.WORLD_MAX_PER_SPORT || 120)

// TheSportsDB limite à ~30 requêtes/minute (5 par date) : on espace les dates.
const RESULTS_PAUSE_MS = Number(process.env.RESULTS_PAUSE_MS ?? 10000)
const SPORTSDB_RESULTS_LIMIT = 10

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

async function collectFootball(footballLeagues, fullBySport, globalStatsMap) {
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

      // Alimente la table mondiale avec les vraies stats OpenFootball.
      for (const [team, stats] of buildTeamStats(played)) {
        globalStatsMap.set(team, stats)
      }

      const nextFixtures = upcoming
        .filter((m) => m.kickoffISO && new Date(m.kickoffISO).getTime() > now - 3 * 3600e3)
        .sort((a, b) => new Date(a.kickoffISO) - new Date(b.kickoffISO))
        .slice(0, MAX_PER_LEAGUE)

      const fullPredictions = predictUpcoming(nextFixtures, played)
      fullBySport.football.push(...fullPredictions.map((prediction) => ({ ...prediction, sport: 'football' })))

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

/* --------------------------------------------------------- matchs mondiaux */

function predictionKey(prediction) {
  const kickoffDate = prediction.kickoffISO ? new Date(prediction.kickoffISO) : null
  const day =
    kickoffDate && !Number.isNaN(kickoffDate.getTime())
      ? kickoffDate.toISOString().slice(0, 10)
      : ''
  return `${prediction.sport}|${normalizeTeamName(prediction.home)}|${normalizeTeamName(prediction.away)}|${day}`
}

/** Prédiction d'un match mondial, avec moyennes de discipline en repli. */
function buildWorldPrediction(fixture, sport, globalStatsMap) {
  if (!fixture?.home || !fixture?.away) return null

  if (sport === 'football') {
    const fallbackStats = (team, opponent) => {
      const profile = estimateTeamStats({
        team,
        opponent,
        competition: fixture.leagueName || '',
      })
      return {
        played: profile.played,
        last5: [],
        goalsForPerMatch: profile.goalsFor,
        goalsAgainstPerMatch: profile.goalsAgainst,
        adjustedGoalsFor: profile.goalsFor,
        adjustedGoalsAgainst: profile.goalsAgainst,
      }
    }
    const homeStats = findTeam(globalStatsMap, fixture.home) || fallbackStats(fixture.home, fixture.away)
    const awayStats = findTeam(globalStatsMap, fixture.away) || fallbackStats(fixture.away, fixture.home)
    const statsMap = new Map([
      [fixture.home, homeStats],
      [fixture.away, awayStats],
    ])
    const prediction = predictFixture(fixture, statsMap, { minMatches: 3 })
    if (!prediction) return null
    return {
      ...prediction,
      sport,
      country: fixture.country || '',
      teamStatsProfiles: {
        home: teamProfileSummary(
          normalizeTeamProfile({
            goalsFor: homeStats.goalsForPerMatch,
            goalsAgainst: homeStats.goalsAgainstPerMatch,
            played: homeStats.played,
            source: globalStatsMap.has(fixture.home) ? 'openfootball' : 'estimate',
          }),
        ),
        away: teamProfileSummary(
          normalizeTeamProfile({
            goalsFor: awayStats.goalsForPerMatch,
            goalsAgainst: awayStats.goalsAgainstPerMatch,
            played: awayStats.played,
            source: globalStatsMap.has(fixture.away) ? 'openfootball' : 'estimate',
          }),
        ),
      },
    }
  }

  const prediction = predictFixtureForSport(
    { ...fixture, stats: { home: {}, away: {} } },
    { sport },
  )
  return prediction ? { ...prediction, country: fixture.country || '' } : null
}

/**
 * Ajoute les matchs du monde (aujourd'hui + demain) aux prévisions et aux
 * combinés. Les doublons avec les ligues suivies sont écartés.
 */
async function collectWorld(footballLeagues, sportLeagues, fullBySport, globalStatsMap) {
  console.log('\nMatchs mondiaux (fenêtre 3 jours : 2j football · 3j autres sports)…')

  let world
  try {
    // Fenêtre 3 jours : football limité à 2 jours, autres sports sur 3 jours.
    world = await fetchWorldFixtures({ force: true, dates: worldDates(new Date(), 3, true) })
  } catch (error) {
    console.warn(`  ⚠ récupération mondiale impossible : ${error.message}`)
    world = { matches: [], bySport: {}, requests: 0, error: error.message }
  }

  console.log(
    `  ${world.matches?.length || 0} matchs mondiaux · ${world.requests || 0} requêtes API · source ${world.source || '—'}`,
  )

  for (const sport of Object.keys(fullBySport)) {
    const now = Date.now()
    const fixtures = (world.bySport?.[sport] || [])
      .filter(
        (fixture) =>
          fixture.status !== 'finished' &&
          (!fixture.kickoffISO || new Date(fixture.kickoffISO).getTime() > now),
      )
      .slice(0, WORLD_MAX_PER_SPORT)
    const knownKeys = new Set(fullBySport[sport].map(predictionKey))
    const added = []

    for (const fixture of fixtures) {
      const prediction = buildWorldPrediction(fixture, sport, globalStatsMap)
      if (!prediction) continue
      const key = predictionKey(prediction)
      if (knownKeys.has(key)) continue
      knownKeys.add(key)
      added.push(prediction)
    }

    fullBySport[sport].push(...added)

    if (added.length) {
      const target = sport === 'football' ? footballLeagues : sportLeagues[sport]
      target.world = {
        name: 'Monde',
        playedMatches: 0,
        fixtures: added
          .map((prediction) => compactPrediction({ ...prediction, sport }))
          .filter(Boolean),
        source: world.source || 'monde',
        error: world.error || null,
      }
    }

    console.log(
      `  ✓ [${sport}] ${String(fixtures.length).padStart(3)} matchs mondiaux · ${added.length} nouvelles prévisions`,
    )
  }
}

/* ---------------------------------------------------------------------- main */

async function loadHistory() {
  try {
    const raw = await readFile(HISTORY, 'utf8')
    const parsed = JSON.parse(raw)
    return { generatedAt: parsed.generatedAt || null, combos: Array.isArray(parsed.combos) ? parsed.combos : [] }
  } catch {
    return { generatedAt: null, combos: [] }
  }
}

/** Profils d'équipes agrégés pour `previsions.teamStats`. */
function collectTeamStatProfiles(fullBySport) {
  const profiles = new Map()
  for (const predictions of Object.values(fullBySport)) {
    for (const prediction of predictions || []) {
      for (const side of ['home', 'away']) {
        const name = prediction?.[side]
        if (!name) continue
        const raw =
          prediction.teamStatsProfiles?.[side] ||
          prediction.teamStats?.[side] ||
          prediction.inputStats?.[side]
        if (!raw) continue
        const profile = normalizeTeamProfile({
          goalsFor: raw.goalsFor ?? raw.goalsForPerMatch,
          goalsAgainst: raw.goalsAgainst ?? raw.goalsAgainstPerMatch,
          played: raw.played ?? 6,
          form: raw.form,
          last5: raw.last5,
          source: raw.source || 'previsions',
        })
        const key = normalizeTeamName(name)
        profiles.set(key, { team: name, ...teamProfileSummary(profile) })
      }
    }
  }
  return Object.fromEntries(profiles)
}

async function main() {
  const startedAt = new Date()
  const footballLeagues = {}
  const globalStatsMap = new Map()
  const sportLeagues = Object.fromEntries(OTHER_SPORTS.map((sport) => [sport, {}]))
  const fullBySport = {
    football: [],
    basketball: [],
    volleyball: [],
    tennis: [],
    hockey: [],
  }

  console.log(`\nPrévisions du ${startedAt.toISOString()} — saison ${SEASON}`)
  console.log('Sources : ESPN Scoreboard + TheSportsDB (aucune clé API)\n')

  // Résultats d'abord : la collecte des affiches épuise ensuite le quota par
  // minute de TheSportsDB, seule source pour le volley et le hockey européen.
  let history = await loadHistory()
  const pendingDates = pendingResultDates(history.combos, { now: startedAt })
  let historyFailure = null
  try {
    const results = await fetchWorldResultsForDates(pendingDates, {
      pauseMs: RESULTS_PAUSE_MS,
      sportsDbNeeds: new Set(
        [...sportsDbNeeds(history.combos)]
          .filter((need) => pendingDates.includes(need.split('|')[0]))
          .sort()
          .reverse()
          .slice(0, SPORTSDB_RESULTS_LIMIT),
      ),
    })
    history = updateHistory(history, buildResultsMap(results.matches), { now: new Date() })
    console.log(
      `  ✓ historique : ${history.combos.length} combinés, ${results.matches.length} résultats finaux vérifiés (${results.requests} requêtes)`,
    )
    if (results.attempts?.length) {
      console.warn(
        `  ⚠ historique : ${results.attempts.length} source(s) en échec — ${results.attempts.slice(0, 3).join(' · ')}`,
      )
    }
  } catch (error) {
    historyFailure = error
    console.error(
      '  ✗ historique : échec critique de la récupération des résultats (history.json conservé en attente)',
      error,
    )
    history = updateHistory(history, {}, { now: new Date() })
  }
  if (pendingDates.length) await new Promise((done) => setTimeout(done, RESULTS_PAUSE_MS * 6.5))

  await collectFootball(footballLeagues, fullBySport, globalStatsMap)

  // Budget : la récupération mondiale remplace les appels par ligue pour rester
  // bornée. Les équipes sans historique récent reçoivent une estimation
  // différenciée selon leur profil et le niveau de compétition.
  await collectWorld(footballLeagues, sportLeagues, fullBySport, globalStatsMap)

  // Repli démo explicite : une discipline sans aucun match réel dans la fenêtre
  // (ex. tennis hors saison) reçoit quelques matchs de démonstration marqués
  // `source: demo` pour que les 5 disciplines restent alimentées.
  for (const sport of Object.keys(fullBySport)) {
    if (fullBySport[sport].length > 0) continue
    const demos = matchesBySport(sport)
      .filter((match) => match.status !== 'finished')
      .slice(0, 6)
    if (!demos.length) continue
    const tomorrow = new Date(Date.now() + 864e5)
    const day = tomorrow.toISOString().slice(0, 10)
    const demoPredictions = []
    for (const [index, match] of demos.entries()) {
      const kickoffISO = `${day}T${String(match.kickoff || '18:00').slice(0, 5)}:00.000Z`
      const prediction = buildWorldPrediction(
        {
          ...match,
          id: `${sport}-demo-${match.id || index}`,
          sport,
          kickoffISO,
          leagueName: match.leagueName || (sport === 'tennis' ? 'Tennis · démo' : 'Démo'),
        },
        sport,
        globalStatsMap,
      )
      if (prediction) demoPredictions.push({ ...prediction, source: 'demo' })
    }
    if (!demoPredictions.length) continue
    fullBySport[sport].push(...demoPredictions)
    sportLeagues[sport] = {
      ...(sportLeagues[sport] || {}),
      demo: {
        name: 'Démo (aucun match réel dans la fenêtre)',
        playedMatches: 0,
        fixtures: demoPredictions
          .map((prediction) => compactPrediction({ ...prediction, sport }))
          .filter(Boolean),
        source: 'demo',
        error: null,
      },
    }
    console.warn(`  ⚠ [${sport}] aucun match réel dans la fenêtre : ${demoPredictions.length} matchs de démo utilisés`)
  }

  // 3 formats courts haute précision par discipline, uniquement si assez de matchs réels.
  const dailyCombos = generateDailyCombos(fullBySport, [], {
    marketWeights: marketWeightsFromHistory(history.combos || []),
  })

  const output = buildPrevisionsDocument({
    generatedAt: startedAt.toISOString(),
    season: SEASON,
    source: 'openfootball+espn+thesportsdb',
    footballLeagues,
    sportLeagues,
  })
  output.combos = dailyCombos
  output.combosGeneratedAt = output.generatedAt
  output.totals.combos = dailyCombos.length
  output.teamStats = collectTeamStatProfiles(fullBySport)
  output.durationMs = Date.now() - startedAt.getTime()

  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, JSON.stringify(output, null, 2), 'utf8')

  // ---------------------------------------------------------- historique
  history = appendHistory(history, dailyCombos, {
    date: startedAt.toISOString().slice(0, 10),
  })

  await writeFile(HISTORY, JSON.stringify(history, null, 2), 'utf8')
  if (historyFailure) {
    console.error(
      `  ✗ historique : ${history.combos.length} combinés conservés en attente ; nouvelle tentative au prochain passage.`,
    )
    process.exitCode = 1
  }

  const summary = Object.entries(output.totals.bySport)
    .map(([sport, count]) => `${sport} ${count}`)
    .join(' · ')

  console.log(
    `\n→ ${output.totals.fixtures} prévisions sur ${output.totals.leagues} ligues (${summary}) écrites dans public/data/previsions.json (${output.durationMs} ms)`,
  )
  console.log(`→ ${dailyCombos.length} combinés du jour (3 formats max par sport, zéro remplissage forcé) inclus.`)

  if (output.totals.fixtures === 0) {
    console.warn('⚠ Aucune prévision générée : vérifiez la saison ou la connexion réseau.')
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error('Échec de la mise à jour :', error)
  process.exitCode = 1
})

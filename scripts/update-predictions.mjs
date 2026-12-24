/**
 * Prévisions, combinés du jour et historique.
 *
 *   npm run update:football      (d'abord : vrais résultats football)
 *   npm run update:predictions
 *
 * Football : 13 championnats, modèle attaque/défense (footballModel.js).
 * NBA, NHL : scores réels de la saison, publiés si le contrôle passe.
 * Autres   : aucune prévision tant qu'aucune source fiable n'existe.
 *
 * Écrit `public/data/previsions.json` et `public/data/history.json`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  currentSeason,
  fetchWorldFixtures,
  fetchWorldResultsForDates,
  updateEspnSeason,
  worldDates,
} from '../src/lib/api.js'
import { seasonStart, unpackMatches } from '../src/lib/footballData.js'
import { buildFootballPredictions, footballResults } from '../src/lib/footballPredictions.js'
import { normalizeTeamName } from '../src/lib/predictions.js'
import { buildSportPredictions } from '../src/lib/scoreModel.js'
import { normalizeTeamProfile, teamProfileSummary } from '../src/lib/teamStats.js'
import { buildPrevisionsDocument, compactPrediction } from '../src/lib/previsionsBuild.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'
import { publicHistory, publicPrevisions } from '../src/lib/publicData.js'
import { premiumStore } from './premium-store.mjs'
import {
  appendHistory,
  buildResultsMap,
  pendingResultDates,
  sportsDbNeeds,
  updateHistory,
} from '../src/lib/comboHistory.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = resolve(ROOT, 'public/data/previsions.json')
const HISTORY = resolve(ROOT, 'public/data/history.json')
const OTHER_SPORTS = ['basketball', 'volleyball', 'tennis', 'hockey']
const COMBO_DAYS = 4
const SEASON = process.env.SEASON || currentSeason()

// TheSportsDB limite à ~30 requêtes/minute (5 par date) : on espace les dates.
const RESULTS_PAUSE_MS = Number(process.env.RESULTS_PAUSE_MS ?? 10000)
const SPORTSDB_RESULTS_LIMIT = 10

/* ------------------------------------------------------------ vraies données */

/** Résultats et calendrier écrits par `npm run update:football`. */
async function loadFootball() {
  const read = async (name) => JSON.parse(await readFile(resolve(ROOT, `public/data/foot/${name}.json`), 'utf8'))
  const index = await read('index')
  const matchesByLeague = {}
  for (const league of index.leagues) matchesByLeague[league.id] = unpackMatches((await read(league.id)).matches)
  return { index, matchesByLeague }
}

/** Ligues hors football avec assez de vrais résultats pour être calculées. */
const SCORE_LEAGUES = [
  { sport: 'basketball', path: 'basketball/nba', name: 'NBA', firstDay: '10-15' },
  { sport: 'hockey', path: 'hockey/nhl', name: 'NHL', firstDay: '10-01' },
]

async function collectScoreSports(world, fullBySport, sportLeagues, now) {
  for (const league of SCORE_LEAGUES) {
    try {
      const day = now.toISOString().slice(0, 10)
      const from = `${seasonStart(day).slice(0, 4)}-${league.firstDay}`
      const file = resolve(ROOT, `public/data/scores/${league.name.toLowerCase()}.json`)
      const known = await readFile(file, 'utf8').then(JSON.parse).catch(() => ({ days: {} }))
      const { days, failed, matches } = await updateEspnSeason({ sport: league.sport, path: league.path, from, to: day, days: known.days })
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify({ league: league.name, days }))
      if (failed.length) console.warn(`  ⚠ [${league.name}] ${failed.length} jour(s) manquant(s) — ${failed.slice(0, 2).join(' · ')}`)
      if (failed.length > 3) throw new Error('trop de jours manquants')
      const fixtures = (world.bySport?.[league.sport] || []).filter(
        (f) => f.status === 'upcoming' && f.leagueName === league.name && Date.parse(f.kickoffISO) > now.getTime(),
      )
      const { check, predictions } = buildSportPredictions({ sport: league.sport, matches, fixtures, now })
      const percent = (value) => (value === null ? '—' : `${Math.round(value * 100)} %`)
      console.log(
        `  ${check.reliable ? '✓' : '✗'} [${league.name}] ${check.games} matchs réels · contrôle : ${check.picks} sélections, annoncé ${percent(check.announced)}, réel ${percent(check.real)} · écarts ${check.spread.margin.toFixed(1)}/${check.spread.total.toFixed(1)} · ${predictions.length} prévisions${check.reliable ? '' : ' (non publié)'}`,
      )
      fullBySport[league.sport].push(...predictions)
      if (predictions.length) {
        sportLeagues[league.sport][league.name.toLowerCase()] = {
          name: league.name,
          playedMatches: matches.length,
          fixtures: predictions.map(compactPrediction).filter(Boolean),
          source: 'espn',
          error: null,
        }
      }
    } catch (error) {
      console.warn(`  ⚠ [${league.name}] ${error.message} — aucun combiné plutôt qu’une estimation`)
    }
  }
}

/* ---------------------------------------------------------------------- main */

class RestrictedHistory extends Error {
  constructor() {
    super('Historique complet introuvable : vérifiez les secrets SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY.')
  }
}

async function loadHistory(store) {
  // Une erreur Supabase arrête tout : repartir de la version publique ferait
  // perdre les paris en cours.
  const premium = store && (await store.read('history'))
  if (premium) return { generatedAt: premium.generatedAt || null, combos: premium.combos || [] }
  try {
    const raw = await readFile(HISTORY, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed.restricted) throw new RestrictedHistory()
    return { generatedAt: parsed.generatedAt || null, combos: Array.isArray(parsed.combos) ? parsed.combos : [] }
  } catch (error) {
    if (error instanceof RestrictedHistory) throw error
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
  const store = premiumStore()
  console.log(store ? 'Versions complètes : Supabase (abonnés)' : '⚠ Secrets Supabase absents : fichiers complets publics')
  const footballLeagues = {}
  const football = await loadFootball()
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
  let history = await loadHistory(store)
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
    history = updateHistory(
      history,
      { ...footballResults(history.combos, football), ...buildResultsMap(results.matches) },
      { now: new Date() },
    )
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
    history = updateHistory(history, footballResults(history.combos, football), { now: new Date() })
  }
  if (pendingDates.length) await new Promise((done) => setTimeout(done, RESULTS_PAUSE_MS * 6.5))

  let world = { bySport: {} }
  try {
    world = await fetchWorldFixtures({ force: true, dates: worldDates(new Date(), 3, true) })
    console.log(`  ${world.matches?.length || 0} matchs mondiaux · ${world.requests || 0} requêtes`)
  } catch (error) {
    console.warn(`  ⚠ récupération mondiale impossible : ${error.message}`)
  }

  // Aucune équipe sans vraies statistiques, aucun match de démonstration :
  // un sport sans données fiables n'a simplement pas de combiné ce jour-là.
  fullBySport.football = buildFootballPredictions({
    ...football,
    world: world.bySport?.football || [],
    now: startedAt,
  })
  for (const league of football.index.leagues) {
    const fixtures = fullBySport.football.filter((item) => item.leagueId === league.id)
    // Identifiants historiques attendus par la page Matchs.
    const id = { E0: 'epl', SP1: 'liga', I1: 'seriea', D1: 'bundesliga', F1: 'ligue1' }[league.id] || league.id
    if (fixtures.length || id !== league.id) {
      footballLeagues[id] = {
        name: league.name,
        playedMatches: league.played,
        fixtures: fixtures.map(compactPrediction).filter(Boolean),
        source: 'football-data',
        error: null,
      }
    }
  }
  console.log(`  ✓ [football] ${fullBySport.football.length} prévisions sur ${football.index.leagues.length} championnats`)
  await collectScoreSports(world, fullBySport, sportLeagues, startedAt)

  // Combinés « du jour » : seulement les matchs des 4 prochains jours.
  const horizon = startedAt.getTime() + COMBO_DAYS * 864e5
  const nearby = Object.fromEntries(
    Object.entries(fullBySport).map(([sport, list]) => [sport, list.filter((item) => Date.parse(item.kickoffISO) <= horizon)]),
  )
  const dailyCombos = generateDailyCombos(nearby)

  const output = buildPrevisionsDocument({
    generatedAt: startedAt.toISOString(),
    season: SEASON,
    source: 'football-data+espn',
    footballLeagues,
    sportLeagues,
  })
  output.combos = dailyCombos
  output.combosGeneratedAt = output.generatedAt
  output.totals.combos = dailyCombos.length
  output.teamStats = collectTeamStatProfiles(fullBySport)
  output.durationMs = Date.now() - startedAt.getTime()

  // ---------------------------------------------------------- historique
  history = appendHistory(history, dailyCombos, {
    date: startedAt.toISOString().slice(0, 10),
  })

  // Les abonnés d'abord : si l'envoi échoue, les fichiers publics ne changent pas.
  if (store) {
    await store.write('previsions', output)
    await store.write('history', history)
    console.log('  ✓ versions complètes envoyées à Supabase')
  }
  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, JSON.stringify(store ? publicPrevisions(output) : output, null, 2), 'utf8')
  await writeFile(HISTORY, JSON.stringify(store ? publicHistory(history) : history, null, 2), 'utf8')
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

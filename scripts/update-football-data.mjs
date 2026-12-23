/**
 * Télécharge les vrais résultats et statistiques (football-data.co.uk) et le
 * calendrier (OpenFootball), puis écrit `public/data/foot/`.
 *
 *   npm run update:football
 *
 * Un championnat en échec garde son fichier précédent.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  FOOTBALL_LEAGUES, kickoffISO, packMatches, parseFixtures, parseResults, seasonCode, seasonStart, unpackMatches,
} from '../src/lib/footballData.js'
import { checkModel } from '../src/lib/footballModel.js'
import { resolveTeam } from '../src/lib/footballTeams.js'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public/data/foot')
const STATS = 'https://football-data.co.uk'
const CALENDAR = 'https://raw.githubusercontent.com/openfootball/football.json/master'
const DAYS_AHEAD = 24
const today = new Date().toISOString().slice(0, 10)
const horizon = new Date(Date.now() + DAYS_AHEAD * 864e5).toISOString().slice(0, 10)

async function fetchText(url, attempt = 1) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.text()
  } catch (error) {
    if (attempt >= 3) throw error
    await new Promise((done) => setTimeout(done, 1000 * attempt))
    return fetchText(url, attempt + 1)
  }
}

async function previousMatches(id) {
  try {
    return unpackMatches(JSON.parse(await readFile(resolve(OUT, `${id}.json`), 'utf8')).matches)
  } catch {
    return []
  }
}

/** Saison en cours complète ; saisons passées réduites aux scores. */
async function loadMatches(league) {
  const seasons = await Promise.all(
    [2, 1, 0].map((back) =>
      fetchText(`${STATS}/mmz4281/${seasonCode(today, back)}/${league.id}.csv`).then(parseResults),
    ),
  )
  return seasons.flatMap((matches, index) =>
    index === 2 ? matches : matches.map(({ date, home, away, hg, ag }) => ({ date, home, away, hg, ag })),
  )
}

async function loadCalendar(league, teams) {
  if (!league.calendar) return []
  const code = seasonStart(today).slice(0, 4)
  const folder = `${code}-${String(Number(code) + 1).slice(2)}`
  const { matches = [] } = JSON.parse(await fetchText(`${CALENDAR}/${folder}/${league.calendar}.json`))
  return matches
    .filter((match) => match.date >= today && match.date <= horizon && !match.score)
    .map((match) => {
      const home = resolveTeam(match.team1, teams)
      const away = resolveTeam(match.team2, teams)
      if (!home || !away) console.warn(`  ⚠ équipe inconnue : ${match.team1} – ${match.team2}`)
      return home && away ? { league: league.id, date: match.date, kickoff: kickoffISO(match.date, match.time, league.zone), home, away } : null
    })
    .filter(Boolean)
}

await mkdir(OUT, { recursive: true })
const announced = await fetchText(`${STATS}/fixtures.csv`).then(parseFixtures).catch(() => [])
const start = seasonStart(today)
const index = { updatedAt: new Date().toISOString(), source: 'football-data.co.uk + openfootball', leagues: [], fixtures: [] }
const check = { total: 0, correct: 0 }
let failures = 0

const loaded = await Promise.all(
  FOOTBALL_LEAGUES.map(async (league) => {
    let matches
    let fresh = true
    try {
      matches = await loadMatches(league)
      if (!matches.length) throw new Error('fichier vide')
    } catch (error) {
      console.warn(`  ⚠ ${league.name} : ${error.message} — fichier précédent conservé`)
      fresh = false
      matches = await previousMatches(league.id)
    }
    const teams = [...new Set(matches.filter((m) => m.date >= start).flatMap((m) => [m.home, m.away]))].sort()
    const calendar = await loadCalendar(league, teams).catch((error) => {
      console.warn(`  ⚠ calendrier ${league.name} : ${error.message}`)
      return []
    })
    return { league, matches, fresh, teams, calendar }
  }),
)

for (const { league, matches, fresh, teams, calendar } of loaded) {
  if (!fresh) failures += 1
  if (!matches.length) continue
  const season = matches.filter((match) => match.date >= start)
  if (fresh) await writeFile(resolve(OUT, `${league.id}.json`), JSON.stringify({ id: league.id, matches: packMatches(matches) }))

  const seen = new Set(season.map((m) => `${m.home}|${m.away}`))
  const upcoming = [...announced.filter((f) => f.league === league.id && f.date >= today), ...calendar].filter((fixture) => {
    const key = `${fixture.home}|${fixture.away}`
    if (seen.has(key) || !teams.includes(fixture.home) || !teams.includes(fixture.away)) return false
    seen.add(key)
    return true
  })
  index.fixtures.push(...upcoming)
  index.leagues.push({ id: league.id, name: league.name, country: league.country, played: season.length, lastDate: season.at(-1)?.date || null, teams })

  // Contrôle du modèle : à partir de 45 jours de saison, sans tricher.
  if (season.length) {
    const from = new Date(Date.parse(season[0].date) + 45 * 864e5).toISOString().slice(0, 10)
    const result = checkModel(matches, { from })
    check.total += result.total
    check.correct += result.correct
  }
  console.log(`  ✓ ${league.name.padEnd(15)} ${String(season.length).padStart(4)} matchs joués · ${upcoming.length} à venir`)
}

if (!index.leagues.length) throw new Error('aucun championnat disponible')
index.fixtures.sort((a, b) => a.date.localeCompare(b.date) || String(a.kickoff || '9').localeCompare(String(b.kickoff || '9')))
index.modelCheck = { ...check, rate: check.total ? Math.round((check.correct / check.total) * 100) : null }
await writeFile(resolve(OUT, 'index.json'), JSON.stringify(index))
console.log(`→ ${index.fixtures.length} matchs à venir · modèle : ${index.modelCheck.rate} % sur ${check.total} matchs · ${failures} échec(s)`)

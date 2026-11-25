/**
 * Met à jour les prévisions des matchs à venir.
 *
 *   npm run update:predictions
 *
 * Étapes :
 *   1. télécharge la saison en cours des 5 grands championnats (OpenFootball) ;
 *   2. calcule les statistiques réelles de chaque équipe (buts, forme) ;
 *   3. applique le moteur de Poisson aux prochaines rencontres ;
 *   4. écrit `public/data/previsions.json`, servi tel quel par le site.
 *
 * Ce script est prévu pour tourner sans navigateur (Node 18+), donc dans une
 * tâche planifiée (cron, GitHub Action, Vercel Cron).
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { normalizeOpenFootballMatch } from '../src/lib/api.js'
import { currentSeason } from '../src/lib/api.js'
import { predictUpcoming } from '../src/lib/predictions.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = resolve(ROOT, 'public/data/previsions.json')
const BASE = 'https://raw.githubusercontent.com/openfootball/football.json/master'

const LEAGUES = [
  { id: 'epl', file: 'en.1', name: 'Premier League' },
  { id: 'liga', file: 'es.1', name: 'La Liga' },
  { id: 'seriea', file: 'it.1', name: 'Serie A' },
  { id: 'bundesliga', file: 'de.1', name: 'Bundesliga' },
  { id: 'ligue1', file: 'fr.1', name: 'Ligue 1' },
]

const SEASON = process.env.SEASON || currentSeason()
const MAX_PER_LEAGUE = Number(process.env.MAX_PER_LEAGUE || 10)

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
      // Les stats se calculent sur le format brut d'OpenFootball.
      played.push(raw)
    } else {
      upcoming.push(normalized)
    }
  }

  return { played, upcoming }
}

async function main() {
  const startedAt = new Date()
  const output = {
    generatedAt: startedAt.toISOString(),
    season: SEASON,
    source: 'openfootball',
    leagues: {},
    totals: { fixtures: 0, leagues: 0 },
  }

  for (const league of LEAGUES) {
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

      const predictions = predictUpcoming(nextFixtures, played)
        .map(({ fixtureId, home, away, kickoffISO, probs, expectedGoals, confidence, teamStats, inputStats }) => ({
          fixtureId,
          home,
          away,
          kickoffISO,
          probs,
          expectedGoals,
          confidence,
          teamStats,
          inputStats,
        }))

      output.leagues[league.id] = {
        name: data.name || league.name,
        playedMatches: played.length,
        fixtures: predictions,
      }
      output.totals.fixtures += predictions.length
      output.totals.leagues += 1

      console.log(
        `  ✓ ${league.name.padEnd(14)} ${String(played.length).padStart(4)} matchs joués · ${predictions.length} prévisions`,
      )
    } catch (error) {
      console.warn(`  ⚠ ${league.name} : ${error.message}`)
      output.leagues[league.id] = { name: league.name, error: error.message, fixtures: [] }
    }
  }

  output.durationMs = Date.now() - startedAt.getTime()

  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, JSON.stringify(output, null, 2), 'utf8')

  console.log(
    `\n→ ${output.totals.fixtures} prévisions sur ${output.totals.leagues} ligues écrites dans public/data/previsions.json (${output.durationMs} ms)`,
  )

  if (output.totals.fixtures === 0) {
    console.warn('⚠ Aucune prévision générée : vérifiez la saison ou la connexion réseau.')
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error('Échec de la mise à jour :', error)
  process.exitCode = 1
})

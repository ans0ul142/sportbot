import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { unpackMatches } from '../src/lib/footballData.js'
import { footballFormStats, loadRealStats, scoreFormStats } from '../src/lib/realTeamStats.js'

const read = (file) => readFileSync(file, 'utf8')
const matches = unpackMatches(JSON.parse(read('public/data/foot/E0.json')).matches)

test('mode expert football : moyennes mesurées, jamais déduites des buts', () => {
  const day = '2026-12-20'
  const { stats, games } = footballFormStats(matches, { home: 'Fulham', away: 'Brighton', day })
  const played = matches.filter((m) => m.date >= '2026-07-01' && m.date < day && [m.home, m.away].includes('Fulham'))
  const corners = played.reduce((sum, m) => sum + (m.home === 'Fulham' ? m.hc : m.ac), 0) / played.length
  assert.equal(games.home, played.length, 'seulement les matchs d’avant l’affiche')
  assert.ok(Math.abs(stats.home.corners - corners) < 0.01)
  assert.ok(Object.values(stats.away).every((value) => Number(value) > 0))
  assert.equal(footballFormStats(matches, { home: 'Fulham', away: 'Brighton', day: '2026-07-10' }), null)
})

test('mode expert NBA / NHL : points réels, équipe inconnue refusée', () => {
  const game = (n, home, away, hg, ag) => ({ id: String(n), date: `2026-11-0${n}T00:00:00Z`, home, away, hg, ag })
  const days = { a: [game(1, 'A', 'B', 110, 100), game(2, 'B', 'A', 90, 120)], b: [game(3, 'A', 'B', 100, 95), game(9, 'A', 'B', 10, 10)] }
  const real = scoreFormStats(days, { home: 'A', away: 'B', before: Date.parse('2026-11-05') }, ['pointsFor', 'pointsAgainst'])
  assert.deepEqual(real, { stats: { home: { pointsFor: 110, pointsAgainst: 95 }, away: { pointsFor: 95, pointsAgainst: 110 } }, games: { home: 3, away: 3 } })
  assert.equal(scoreFormStats(days, { home: 'A', away: 'Z', before: Date.now() }, ['pointsFor', 'pointsAgainst']), null)
})

test('sport sans source ou équipe non couverte : aucun chiffre', async () => {
  assert.equal(await loadRealStats({ home: 'X', away: 'Y', sport: 'tennis' }), null)
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(read('public/data/foot/index.json'), { status: 200 })
  try {
    assert.equal(await loadRealStats({ home: 'Huntly', away: 'Formartine', sport: 'football' }), null)
  } finally {
    globalThis.fetch = original
  }
})

test('pages : plus de démo ni d’estimation', () => {
  assert.doesNotMatch(read('src/pages/Matches.jsx'), /data\/matches|démo|DemoMatch/i)
  assert.doesNotMatch(read('src/pages/Analyse.jsx'), /estimateMatchStats|estimateSportMatchStats|fetchTeamStats/)
})

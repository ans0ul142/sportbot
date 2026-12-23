import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { scanTopMatchesWithAI } from '../src/lib/aiAdvisor.js'
import { evaluateCombo } from '../src/lib/comboHistory.js'
import { buildCustomPicks, realCandidates, realMatches, repereOdd } from '../src/lib/realCandidates.js'
import { buildSafe50Combo } from '../src/lib/safe50Builder.js'

const now = Date.parse('2026-12-25T00:00:00Z')
const foot = (home, h = 2, a = 0.8, kickoffISO = '2026-12-26T15:00:00Z') => ({
  fixtureId: `fd-${home}`, sport: 'football', home, away: `${home}2`, leagueName: 'Serie A', kickoffISO,
  expectedGoals: { homeGoals: h, awayGoals: a },
})
const nba = {
  fixtureId: 'espn-basketball-1', sport: 'basketball', home: 'Boston', away: 'Miami', leagueName: 'NBA', source: 'espn',
  kickoffISO: '2026-12-26T01:00:00Z', probs: { home: 0.84, draw: 0, away: 0.16 },
  markets: [
    { pickLabel: 'Vainqueur', rows: [{ kind: 'prob', label: 'Boston gagne', value: '1', p: 0.84 }] },
    { pickLabel: 'Total points', rows: [{ kind: 'ou', line: 221.5, over: 0.3, under: 0.7, unit: 'pts' }] },
  ],
}
const file = (football, basketball = []) => ({
  bySport: { football: { leagues: { a: { fixtures: football } } }, basketball: { leagues: { nba: { fixtures: basketball } } } },
})

test('cote repère : la marge baisse la cote, jamais l’inverse', () => {
  assert.equal(repereOdd(0.85), 1.12)
  assert.ok(repereOdd(0.5) < 2)
})

test('matchs réels seulement, tous sports, dans la fenêtre', () => {
  const previsions = file([foot('A'), { ...foot('B'), expectedGoals: null }, foot('C', 2, 1, '2027-01-20T15:00:00Z')], [nba, { ...nba, fixtureId: 'x', source: null }])
  assert.deepEqual(realMatches(previsions, { now }).map((m) => m.id), ['espn-basketball-1', 'fd-A'])
  assert.deepEqual(realMatches(previsions, { now, sport: 'football' }).map((m) => m.id), ['fd-A'])
  assert.deepEqual(realCandidates({ home: 'X', away: 'Y', sport: 'football' }), [])
  assert.ok(!realCandidates(realMatches(file([foot('A')]), { now })[0]).some((c) => c.selection === 'Moins de (3.5)'))
})

test('Combiné sécurisé : 80 % minimum, cote ≥ 1.10, chance totale exacte et résultat vérifiable', () => {
  const combo = buildSafe50Combo(realMatches(file([foot('A'), foot('B', 1.9, 1)], [nba]), { now }), { now })
  assert.equal(combo.picks.length, 3)
  for (const pick of combo.picks) assert.ok(pick.probability >= 0.8 && pick.odds >= 1.1, JSON.stringify(pick))
  const product = combo.picks.reduce((total, pick) => total * pick.probability, 1)
  assert.ok(Math.abs(combo.allWinProbability - product) < 1e-9)
  const results = Object.fromEntries(combo.picks.map((pick) => [pick.matchId, { id: pick.matchId, status: 'finished', score: pick.sport === 'basketball' ? { home: 120, away: 99 } : { home: 2, away: 1 } }]))
  assert.equal(evaluateCombo(combo, results).status, 'won')
})

test('combiné personnalisé : vrais matchs, rotation, seuil du profil respecté', () => {
  const matches = realMatches(file(['A', 'B', 'C', 'D', 'E'].map((home, i) => foot(home, 1.4 + i * 0.2))), { now })
  const rule = { picks: 2, threshold: 0.68, targetOdds: 1.35 }
  const first = buildCustomPicks(matches, rule, 0)
  assert.equal(first.length, 2)
  assert.ok(first.every((pick) => pick.probability >= 0.68 && pick.kickoffISO))
  assert.notDeepEqual(buildCustomPicks(matches, rule, 1).map((p) => p.matchId), first.map((p) => p.matchId))
  assert.deepEqual(buildCustomPicks([], rule), [])
  assert.doesNotMatch(readFileSync('src/pages/Pronos.jsx', 'utf8'), /data\/matches/)
})

test('Radar : top 3 calculé si l’IA est absente, refus clair sans données', async () => {
  const pool = realMatches(file([foot('A'), foot('B'), foot('C'), foot('D')]), { now })
  const radar = await scanTopMatchesWithAI(pool, 'Football')
  assert.equal(radar.suggestions.length, 3)
  assert.equal(new Set(radar.suggestions.map((s) => s.matchId)).size, 3)
  await assert.rejects(scanTopMatchesWithAI([{ id: 'x', home: 'Huntly', away: 'Y' }]), /vraies statistiques/)
})

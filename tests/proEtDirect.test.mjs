import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { analyzeLiveMatchWithAI } from '../src/lib/aiAdvisor.js'
import { bestMultiMarket } from '../src/lib/multiCoupon.js'
import { expandPrediction, findRealPrediction, liveChances, liveMinute, realFootballMatches } from '../src/lib/realPrediction.js'

const prediction = (home, away, more = {}) => ({
  fixtureId: `fd-${home}`, sport: 'football', home, away, leagueName: 'Serie A', kickoffISO: '2026-12-26T15:00:00Z',
  expectedGoals: { homeGoals: 1.7, awayGoals: 0.9 },
  volumes: { corners: { home: 6, away: 4, total: 10, average: 9.8, dispersion: 1.2 }, fouls: null },
  ...more,
})
const file = (...fixtures) => ({ bySport: { football: { leagues: { a: { fixtures } } } } })
const now = Date.parse('2026-12-25T00:00:00Z')

test('minute lue dans tous les formats du direct', () => {
  assert.equal(liveMinute("67'"), 67)
  assert.equal(liveMinute("45'+2'"), 45)
  assert.equal(liveMinute("90'+4'"), 90)
  assert.equal(liveMinute('HT'), 45)
  assert.equal(liveMinute(null), null)
})

test('direct : le score et le temps changent les chances', () => {
  const at = (home, away, minute) => liveChances(prediction('A', 'B'), { score: { home, away }, minute }).result
  assert.ok(at(1, 0, "80'").home > at(1, 0, "20'").home)
  assert.ok(at(0, 1, "80'").away > 0.6)
  const sum = Object.values(at(2, 2, "50'")).reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(sum - 1) < 1e-9)
  assert.equal(liveChances(null, { score: { home: 1, away: 0 }, minute: 10 }), null)
  assert.equal(liveChances(prediction('A', 'B'), { score: null, minute: 10 }), null)
})

test('direct : affiche retrouvée malgré le nom, jamais à une autre date', () => {
  const previsions = file(prediction('Inter Milan', 'Juventus'))
  const live = { sport: 'football', home: 'Internazionale', away: 'Juventus', kickoffISO: '2026-12-26T15:00:00Z' }
  assert.ok(findRealPrediction(previsions, live))
  assert.equal(findRealPrediction(previsions, { ...live, kickoffISO: '2027-02-01T15:00:00Z' }), null)
  assert.equal(findRealPrediction(previsions, { ...live, home: 'Huntly' }), null)
})

test('Analyse Pro : seulement de vraies prévisions, sans marché inventé', () => {
  const previsions = file(prediction('A', 'B'), { ...prediction('C', 'D'), expectedGoals: null }, prediction('E', 'F', { kickoffISO: '2027-01-20T15:00:00Z' }))
  const list = realFootballMatches(previsions, { now })
  assert.deepEqual(list.map((match) => match.home), ['A'])
  const full = expandPrediction(list[0].prediction)
  assert.equal(full.fouls, null)
  assert.equal(full.corners.lines.length, 3)
  const best = bestMultiMarket(full, { strategy: false })
  assert.ok(best.odds > 1.5 && best.probability > 0.5)
  assert.doesNotMatch(best.market, /Stratégie|Touches|Dégagement/)
  assert.equal(expandPrediction({ sport: 'football', home: 'X', away: 'Y' }), null)
})

test('Flash IA refusé sans vraies statistiques ; Stratégie laissée intacte', async () => {
  const source = readFileSync('src/pages/MultiAnalyse.jsx', 'utf8') + readFileSync('src/pages/Live.jsx', 'utf8')
  assert.doesNotMatch(source, /analyzeWorldMatch/)
  assert.match(readFileSync('src/pages/Strategie.jsx', 'utf8'), /buildStrategyBoard/)
  await assert.rejects(analyzeLiveMatchWithAI({ home: 'A', away: 'B', score: { home: 0, away: 0 }, minute: "10'" }))
})

test('page Analyse : onglets et mode expert tiennent sur un téléphone', () => {
  const page = readFileSync('src/pages/Analyse.jsx', 'utf8')
  assert.match(page, /grid grid-cols-4[^"]*sm:flex/)
  assert.match(page, /\{tab\.short\}/)
  assert.match(page, /grid-cols-\[minmax\(0,1fr\)\] gap-5/)
})

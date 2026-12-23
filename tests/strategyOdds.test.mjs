import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { buildStrategyBoard } from '../src/lib/strategyBoard.js'
import { RULE_CALIBRATION, minimumOdds, moreThanProbability, parseOdds, ruleValue } from '../src/lib/strategyOdds.js'

const volume = (home, away, dispersion = 1.1) => ({ home, away, total: home + away, average: 9, dispersion })
const prediction = {
  sport: 'football', source: 'football-data', home: 'Hull', away: 'Liverpool',
  expectedGoals: { homeGoals: 1.1, awayGoals: 1.9 },
  volumes: { corners: volume(4, 6.5), fouls: volume(10, 11.5), onTarget: volume(3.4, 5.6) },
}
const real = { id: 'r', sport: 'football', home: 'Hull', away: 'Liverpool', kickoffISO: '2026-12-26T17:30:00Z', status: 'upcoming', prediction }

test('cote minimum : seuil de rentabilité plus 5 %, arrondi au-dessus', () => {
  assert.equal(minimumOdds(0.5), 2.1)
  assert.equal(minimumOdds(0.7), 1.5)
  assert.equal(minimumOdds(0.8), 1.32)
})

test('faire plus que l’adversaire : égalité exclue, plus fort = plus probable', () => {
  const even = moreThanProbability(5, 5)
  assert.ok(even > 0.4 && even < 0.5)
  assert.ok(moreThanProbability(7, 3) > 0.85)
  assert.ok(moreThanProbability(3, 7) < 0.1)
})

test('tirs cadrés : basé sur les tirs cadrés, pas sur la victoire', () => {
  const signal = { code: '4.2', selection: 'V2', successRate: 55 }
  const base = ruleValue(signal, prediction)
  assert.equal(ruleValue({ ...signal, successRate: 99 }, prediction).minOdds, base.minOdds)
  const weaker = { ...prediction, volumes: { ...prediction.volumes, onTarget: volume(4.4, 4.6) } }
  assert.ok(ruleValue(signal, weaker).minOdds > base.minOdds)
})

test('rien de vérifiable = pas de cote minimum', () => {
  for (const code of ['1.1', '3.1', '4.1', '4.3']) {
    assert.equal(ruleValue({ code, selection: 'V1', successRate: 90 }, prediction), null, code)
  }
  assert.equal(ruleValue({ code: '4.2', selection: 'V1' }, { volumes: {} }), null)
  assert.equal(RULE_CALIBRATION['1.1'], undefined)
})

test('tableau : cote minimum sur les vrais matchs seulement', () => {
  const invented = { id: 'x', sport: 'football', home: 'A', away: 'B', kickoffISO: '2026-12-26T17:30:00Z', status: 'upcoming' }
  const { signals } = buildStrategyBoard([real, invented])
  assert.ok(signals.some((signal) => signal.match.id === 'r' && signal.value?.minOdds > 1))
  assert.ok(signals.filter((signal) => signal.match.id === 'x').every((signal) => signal.value === null))
})

test('cote saisie avec virgule ou point', () => {
  assert.equal(parseOdds('1,45'), 1.45)
  assert.equal(parseOdds(' 1.45 '), 1.45)
  for (const bad of ['', 'abc', '1', '0,9', null]) assert.equal(parseOdds(bad), null)
})

test('page : plus de cote 1xBet inventée', () => {
  const page = readFileSync('src/pages/Strategie.jsx', 'utf8')
  assert.doesNotMatch(page, /cote 1xBet ~/)
  assert.match(page, /Cote minimum/)
})

test('ticket : une statistique n’est jamais présentée comme la victoire', async () => {
  const { shortMarketName } = await import('../src/lib/marketLabels.js')
  const { formatTicketFor1xBet } = await import('../src/lib/share.js')
  const { STRATEGY_RULE_CATALOG } = await import('../src/lib/bettingStrategy.js')
  const name = (code) => shortMarketName(STRATEGY_RULE_CATALOG.find((rule) => rule.code === code).marketLabel)
  assert.deepEqual(
    ['1.5', '2.1', '2.2', '2.3', '3.2', '3.3', '4.1', '4.2', '4.3'].map(name),
    ['2e MT', '1re MT', 'But dans chaque MT', 'Nul dans une MT', 'Fautes', 'Corners', 'Touches', 'Tirs cadrés', 'Dégagements'],
  )
  const pick = (label) => ({ home: 'A', away: 'B', market: 'Stratégie 1xBet', ruleLabel: label, marketLabel: label, selection: 'Total Plus de (0.5)', odds: 1.4 })
  const text = formatTicketFor1xBet({ label: 'x', picks: [pick('1ère Mi-temps -> Total Plus de (0.5)'), pick('2ème Mi-temps -> Total Plus de (1.5)')] })
  assert.match(text, /1re mi-temps : Total Plus de/)
  assert.match(text, /2e mi-temps : Total Plus de/)
})

test('touches : aucune ligne inventée', () => {
  assert.ok(buildStrategyBoard([real]).signals.every((signal) => signal.code !== '3.1'))
})

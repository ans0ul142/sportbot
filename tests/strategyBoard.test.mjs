import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildRuleCombos,
  buildStrategyBoard,
  collectStrategySignals,
  groupSignalsByRule,
} from '../src/lib/strategyBoard.js'

function fakeSignal(index, rule = 5) {
  return {
    match: {
      id: `m-${index}`,
      home: `Home ${index}`,
      away: `Away ${index}`,
      leagueName: 'Ligue test',
      kickoff: '20:00',
    },
    analysis: {},
    signal: {
      id: rule,
      code: String(rule),
      label: `Règle ${rule}`,
      triggered: true,
      comboEligible: true,
      tip: 'Tip test',
      odds: 1.4 + index * 0.01,
      successRate: 70 + index,
      level: 'safe',
    },
    rule,
    code: String(rule),
    label: `Règle ${rule}`,
    tip: 'Tip test',
    odds: 1.4 + index * 0.01,
    successRate: 70 + index,
    level: 'safe',
  }
}

test('regroupement des signaux par règle', () => {
  const signals = [fakeSignal(1, 5), fakeSignal(2, 5), fakeSignal(3, 7)]
  const groups = groupSignalsByRule(signals)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].signals.length, 2)
})

test('collectStrategySignals exclut le tableau 0-0 et les règles inactives', () => {
  const entries = [
    {
      match: { id: 'a', home: 'A', away: 'B' },
      analysis: {
        signals: [
          { id: 5, triggered: true, comboEligible: true, tip: 'TIP', odds: 1.5, successRate: 75, label: 'R5' },
          { id: 14, triggered: true, comboEligible: false, tip: '0-0', odds: 12, successRate: 80, label: '0-0' },
        ],
      },
    },
  ]
  const signals = collectStrategySignals(entries)
  assert.equal(signals.length, 1)
  assert.equal(signals[0].rule, 5)
})

test('buildRuleCombos : 5 matchs distincts par règle représentée', () => {
  const signals = [1, 2, 3, 4, 5].map((index) => fakeSignal(index, 5))
  signals.push(fakeSignal(6, 7))
  const combos = buildRuleCombos(signals)

  assert.equal(combos.length, 1)
  const combo = combos[0]
  assert.equal(combo.picks.length, 5)
  assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, 5)
  assert.equal(combo.rule, 5)
  assert.ok(combo.totalOdds > 1)
  assert.ok(combo.averageSuccessRate >= 70)
  assert.ok(combo.picks.every((pick) => pick.rule === 5))
})

test('buildRuleCombos ignore une règle avec moins de 5 matchs', () => {
  const signals = [1, 2, 3, 4].map((index) => fakeSignal(index, 5))
  assert.deepEqual(buildRuleCombos(signals), [])
})

test('buildStrategyBoard assemble analyses, groupes et SAFE/FUN', () => {
  const matches = Array.from({ length: 8 }, (_, index) => ({
    id: `match-${index}`,
    home: `Home ${index}`,
    away: `Away ${index}`,
    leagueName: 'Premier League',
    kickoffISO: '2026-12-13T20:00:00Z',
    status: 'upcoming',
  }))
  const board = buildStrategyBoard(matches)
  assert.equal(board.analyses.length, 8)
  assert.ok(Array.isArray(board.signals))
  assert.ok(Array.isArray(board.groups))
  assert.equal(board.safeFunCombos.length, 2)
  assert.deepEqual(
    board.safeFunCombos.map((combo) => combo.id),
    ['football-strategie-safe', 'football-strategie-fun'],
  )
})

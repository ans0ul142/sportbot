import test from 'node:test'
import assert from 'node:assert/strict'

import {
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

test('buildStrategyBoard : scanner pur, aucun combiné automatique', () => {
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
  // Plus aucun combiné SAFE/FUN ni par règle : le constructeur est manuel.
  assert.equal(board.safeFunCombos, undefined)
  assert.equal(board.ruleCombos, undefined)
})

test('stratégie pure : pas de buildRuleCombos ni de buildSafeFunCombos exportés', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../src/lib/strategyBoard.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /buildRuleCombos/)
  assert.doesNotMatch(source, /buildSafeFunCombos/)
  assert.doesNotMatch(source, /buildStrategyCombos/)
  assert.doesNotMatch(source, /football-strategie-safe/)
  assert.doesNotMatch(source, /football-strategie-fun/)
})

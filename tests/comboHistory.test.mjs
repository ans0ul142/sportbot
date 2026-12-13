import test from 'node:test'
import assert from 'node:assert/strict'

import {
  appendHistory,
  archiveCombos,
  evaluateCombo,
  evaluateSelection,
  summarizeHistory,
  updateHistory,
} from '../src/lib/comboHistory.js'

const RESULT = {
  status: 'finished',
  score: { home: 2, away: 1 },
  halfScore: { home: 0, away: 1 },
}

const pick = (market, selection) => ({ market, selection, home: 'Arsenal', away: 'Chelsea', odds: 1.8 })

test('évaluation 1N2, double chance et total', () => {
  assert.equal(evaluateSelection(pick('1X2', 'Victoire Arsenal'), RESULT).status, 'won')
  assert.equal(evaluateSelection(pick('1X2', 'Victoire Chelsea'), RESULT).status, 'lost')
  assert.equal(evaluateSelection(pick('Double chance', '1X — domicile ou nul'), RESULT).status, 'won')
  assert.equal(evaluateSelection(pick('Double chance', 'X2 — extérieur ou nul'), RESULT).status, 'lost')
  assert.equal(evaluateSelection(pick('Total buts 2.5', 'Plus de 2,5 buts'), RESULT).status, 'won')
  assert.equal(evaluateSelection(pick('Total buts 2.5', 'Moins de 2,5 buts'), RESULT).status, 'lost')
})

test('évaluation BTTS, score exact et score dans chaque mi-temps', () => {
  assert.equal(evaluateSelection(pick('BTTS', 'Oui'), RESULT).status, 'won')
  assert.equal(evaluateSelection(pick('BTTS', 'Non'), RESULT).status, 'lost')
  assert.equal(evaluateSelection(pick('Score exact', '2-1'), RESULT).status, 'won')
  assert.equal(evaluateSelection(pick('Score exact', '1-1'), RESULT).status, 'lost')
  assert.equal(
    evaluateSelection(pick('Stratégie 1xBet · R12', 'Score dans chaque mi-temps : 1 < 2'), RESULT)
      .status,
    'won',
  )
  assert.equal(
    evaluateSelection(pick('Stratégie 1xBet · R12', 'Score dans chaque mi-temps : 1 = 2'), RESULT)
      .status,
    'lost',
  )
})

test('match en cours → pending', () => {
  assert.equal(
    evaluateSelection(pick('1X2', 'Victoire Arsenal'), {
      status: 'live',
      score: { home: 1, away: 0 },
    }).status,
    'pending',
  )
  assert.equal(evaluateSelection(pick('1X2', 'Victoire Arsenal'), null).status, 'pending')
})

test('combiné : toutes justes = won, une fausse = lost', () => {
  const combo = {
    id: 'c1',
    picks: [
      { ...pick('1X2', 'Victoire Arsenal'), matchId: 'm1' },
      { ...pick('BTTS', 'Oui'), matchId: 'm2' },
    ],
  }
  const results = { m1: RESULT, m2: RESULT }
  assert.equal(evaluateCombo(combo, results).status, 'won')

  const lost = evaluateCombo(
    { ...combo, picks: [combo.picks[0], { ...combo.picks[1], selection: 'Non' }] },
    results,
  )
  assert.equal(lost.status, 'lost')
})

test('archive, mise à jour et bilan', () => {
  const combos = [
    { id: 'football-safe', sport: 'football', label: 'SAFE', totalOdds: 2.5, picks: [{ ...pick('1X2', 'Victoire Arsenal'), matchId: 'm1' }] },
  ]
  const archived = archiveCombos(combos, { date: '2026-12-13' })
  assert.equal(archived[0].status, 'pending')
  assert.equal(archived[0].historyId, '2026-12-13|football-safe')

  const updated = updateHistory({ combos: archived }, { m1: RESULT }, { now: new Date('2026-12-13T20:00:00Z') })
  assert.equal(updated.combos[0].status, 'won')
  const summary = summarizeHistory(updated.combos)
  assert.deepEqual(
    { total: summary.total, won: summary.won, lost: summary.lost, pending: summary.pending },
    { total: 1, won: 1, lost: 0, pending: 0 },
  )
  assert.equal(summary.winRate, 100)
  assert.equal(summary.avgWinningOdds, 2.5)

  const appended = appendHistory({ combos: [] }, combos, { date: '2026-12-13' })
  assert.equal(appended.combos.length, 1)
  const again = appendHistory(appended, combos, { date: '2026-12-13' })
  assert.equal(again.combos.length, 1)
})

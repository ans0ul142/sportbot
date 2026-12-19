import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AI_SCORE_WEIGHTS,
  AI_TIER_THRESHOLDS,
  STAT_DISCIPLINE_D,
  buildBettingStrategy,
  computeAiScore,
  resolveMarketAvailability,
} from '../src/lib/bettingStrategy.js'

const PREDICTION = {
  fixtureId: 'fx-3step',
  sport: 'football',
  home: 'Arsenal',
  away: 'Chelsea',
  leagueName: 'Premier League',
  kickoffISO: '2026-12-19T20:00:00Z',
  expectedGoals: { homeGoals: 1.55, awayGoals: 1.05, totalGoals: 2.6 },
  expected: {
    homeFouls: 11,
    awayFouls: 11,
    homeCorners: 5,
    awayCorners: 5,
    homeShotsOnTarget: 5,
    awayShotsOnTarget: 3,
  },
  doubleChance: { '1X': 0.72, '12': 0.72, X2: 0.55 },
  probs: { home: 0.48, draw: 0.27, away: 0.25 },
}

const byCode = (strategy, code) =>
  strategy.signals.find((signal) => signal.code === code)

test('score IA /100 : base 50 + enjeu 20 + tactique 20 + calendrier 10 - piège 25', () => {
  assert.equal(AI_SCORE_WEIGHTS.base, 50)
  assert.equal(AI_TIER_THRESHOLDS.high, 80)
  assert.equal(computeAiScore({}), 50)
  assert.equal(computeAiScore({ stake: true, tactical: true, home: true }), 100)
  assert.equal(computeAiScore({ stake: true, tactical: true, home: true, trap: true }), 75)
  assert.equal(computeAiScore({ stake: 0.5, tactical: 0.5, home: 0.5 }), 75)
  assert.equal(computeAiScore({ derby: true, form: 'good', rest: true }), 100)

  const standard = buildBettingStrategy(PREDICTION, { aiScore: 65 })
  assert.equal(standard.aiScore, 65)
  assert.equal(standard.aiTier, 'standard')
  assert.equal(standard.palier, 'Standard')
  assert.ok(standard.signals.every((signal) => signal.aiScore === 65))

  const high = buildBettingStrategy(PREDICTION, {
    context: { stake: true, tactical: true, home: true },
  })
  assert.equal(high.aiScore, 100)
  assert.equal(high.aiTier, 'high-confidence')
  assert.equal(high.palier, 'Haute Confiance')
})

test('étape 1 : marché non attribué => triggered false immédiat', () => {
  const overrides = {
    'tr:2-2': 9,
    'stat:touches:over': 1.85,
    'stat:touches:under': 1.9,
    'stat:touches:pivot': 38.5,
  }
  const allowlist = buildBettingStrategy(PREDICTION, {
    overrides,
    availableMarkets: ['1.1', '3.1'],
  })
  assert.equal(byCode(allowlist, '1.1').triggered, true)
  assert.equal(byCode(allowlist, '1.2').triggered, false)
  assert.equal(byCode(allowlist, '1.2').marketAvailable, false)
  assert.equal(byCode(allowlist, '3.1').triggered, true)
  assert.equal(byCode(allowlist, '3.2').triggered, false)

  const map = buildBettingStrategy(PREDICTION, {
    overrides,
    marketAvailability: { '1.1': false },
  })
  assert.equal(byCode(map, '1.1').triggered, false)
  assert.equal(byCode(map, '1.1').marketAvailable, false)
  assert.equal(byCode(map, '1.2').triggered, true)

  const resolved = resolveMarketAvailability(PREDICTION, {
    availableMarkets: ['tr:over25', 'stat:touches'],
  })
  assert.equal(resolved.mode, 'list')
  assert.equal(resolved.isAvailable('1.1'), true)
  assert.equal(resolved.isAvailable('1.2'), false)
  assert.equal(resolved.isAvailable('3.1'), true)
})

test('étape 3 : variantes Haute Confiance Catégories 1 & 2 si cote de base < 1.45', () => {
  const overrides = {
    'tr:2-2': 9,
    'tr:0-0': 12,
    'tr:1-0': 12,
    'tr:0-1': 12,
    'tr:2-0': 4,
    'tr:over25': 1.4,
    'tr:over15': 1.4,
    'tr:under35': 1.4,
  }
  const high = buildBettingStrategy(PREDICTION, { overrides, aiScore: 85 })
  assert.equal(byCode(high, '1.1').variant, true)
  assert.equal(byCode(high, '1.1').selection, 'Total Plus de (2.5) & BTTS Oui')
  assert.equal(byCode(high, '1.1').baseOdds, 1.4)
  assert.equal(byCode(high, '1.3').variant, true)
  assert.equal(byCode(high, '1.3').selection, 'Total Plus de (2.5)')
  assert.equal(byCode(high, '1.4').variant, true)
  assert.equal(byCode(high, '1.4').selection, 'Total Moins de (2.5)')

  const standard = buildBettingStrategy(PREDICTION, { overrides, aiScore: 65 })
  assert.equal(byCode(standard, '1.1').variant, undefined)
  assert.equal(byCode(standard, '1.1').selection, 'Total Plus de (2.5)')
  assert.equal(byCode(standard, '1.3').selection, 'Total Plus de (1.5)')

  const halfOverrides = {
    'ht1:0-0': 5,
    'tr:1-1': 2,
    'tr:2-2': 9,
    'ht1:1-1': 2,
    'ht1:0-1': 20,
    'ht1:1-0': 20,
    'ht1:over05': 1.4,
    'halves:draw': 1.4,
  }
  const highHalf = buildBettingStrategy(PREDICTION, {
    overrides: halfOverrides,
    aiScore: 85,
  })
  assert.equal(byCode(highHalf, '2.1').variant, true)
  assert.equal(byCode(highHalf, '2.1').selection, 'Total Plus de (1.0)')
  assert.equal(byCode(highHalf, '2.3').variant, true)
  assert.equal(byCode(highHalf, '2.3').selection, 'X')
  assert.equal(byCode(highHalf, '2.3').marketLabel, '1ère Mi-temps - Match nul (X)')
})

test('étape 3 : Catégorie 3 — Corners D=2, Fautes D=3, Touches D=4 ; D-1 en Haute Confiance', () => {
  assert.deepEqual(STAT_DISCIPLINE_D, { corners: 2, fouls: 3, touches: 4 })
  const overrides = {
    'stat:touches:over': 1.85,
    'stat:touches:under': 1.9,
    'stat:touches:pivot': 38.5,
    'stat:fouls:over': 1.85,
    'stat:fouls:under': 1.9,
    'stat:fouls:pivot': 24.5,
    'stat:corners:over': 1.85,
    'stat:corners:under': 1.9,
    'stat:corners:pivot': 10.5,
  }
  const standard = buildBettingStrategy(PREDICTION, { overrides, aiScore: 60 })
  assert.equal(byCode(standard, '3.1').selection, 'Total Plus de (34.5)') // 38.5 - 4
  assert.equal(byCode(standard, '3.1').triggerInfo.shift, 4)
  assert.equal(byCode(standard, '3.2').selection, 'Total Plus de (21.5)') // 24.5 - 3
  assert.equal(byCode(standard, '3.2').triggerInfo.shift, 3)
  assert.equal(byCode(standard, '3.3').selection, 'Total Plus de (8.5)') // 10.5 - 2
  assert.equal(byCode(standard, '3.3').triggerInfo.shift, 2)

  const high = buildBettingStrategy(PREDICTION, { overrides, aiScore: 85 })
  assert.equal(byCode(high, '3.1').selection, 'Total Plus de (35.5)') // 38.5 - 3
  assert.equal(byCode(high, '3.1').triggerInfo.shift, 3)
  assert.equal(byCode(high, '3.2').selection, 'Total Plus de (22.5)') // 24.5 - 2
  assert.equal(byCode(high, '3.2').triggerInfo.shift, 2)
  assert.equal(byCode(high, '3.3').selection, 'Total Plus de (9.5)') // 10.5 - 1
  assert.equal(byCode(high, '3.3').triggerInfo.shift, 1)

  const under = buildBettingStrategy(PREDICTION, {
    aiScore: 85,
    overrides: {
      'stat:touches:over': 1.95,
      'stat:touches:under': 1.9,
      'stat:touches:pivot': 38.5,
    },
  })
  assert.equal(byCode(under, '3.1').selection, 'Total Moins de (41.5)') // 38.5 + 3
  assert.equal(byCode(under, '3.1').triggerInfo.shift, 3)
})

test('Catégorie 4 : 4.3 Dégagements de but reste inversé', () => {
  const home = buildBettingStrategy(PREDICTION, { aiScore: 85 })
  assert.equal(byCode(home, '4.1').selection, 'V1')
  assert.equal(byCode(home, '4.2').selection, 'V1')
  assert.equal(byCode(home, '4.3').selection, 'V2')
  assert.equal(byCode(home, '4.3').triggerInfo.inverted, true)

  const away = buildBettingStrategy(
    { ...PREDICTION, expectedGoals: { homeGoals: 0.95, awayGoals: 1.65, totalGoals: 2.6 } },
    { aiScore: 85 },
  )
  assert.equal(byCode(away, '4.3').selection, 'V1')
  assert.equal(byCode(away, '4.3').triggerInfo.selectionSide, 'home')
})

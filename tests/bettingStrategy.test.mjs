/**
 * Tests du moteur 1xBet : 4 catégories / 14 règles actives, cotes calibrées
 * et partage. Aucun réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ACTIVE_STRATEGY_RULES,
  BOOKMAKER_MARGIN,
  SAFE_THRESHOLD,
  STRATEGY_RULE_CATALOG,
  STRATEGY_RULES,
  analyzeMatchForStrategy,
  buildBettingStrategy,
  calibrateOdd,
  exactScoreOdds,
  strategyPicksFor,
} from '../src/lib/bettingStrategy.js'
import {
  buildComboShareText,
  comboShareUrl,
  telegramShareUrl,
  whatsappShareUrl,
} from '../src/lib/share.js'
import { combos as staticCombos } from '../src/data/combos.js'

const PREDICTION = {
  fixtureId: 'fx-strategy',
  sport: 'football',
  home: 'Arsenal',
  away: 'Chelsea',
  leagueName: 'Premier League',
  kickoffISO: '2026-12-20T20:00:00Z',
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

test('calibration des cotes : marge 1xBet ~4,5 % et plancher réaliste', () => {
  assert.equal(BOOKMAKER_MARGIN, 0.045)
  assert.equal(calibrateOdd(0.5), 1.91)
  assert.equal(calibrateOdd(0.25), 3.82)
  assert.equal(calibrateOdd(0.95), 1.45)
  assert.ok(calibrateOdd(0.00001) >= 1.45)
})

test('catalogue : 4 catégories, 14 règles actives, 1 tableau 0-0 informatif', () => {
  assert.equal(ACTIVE_STRATEGY_RULES, 14)
  assert.equal(STRATEGY_RULES, 15)
  assert.equal(STRATEGY_RULE_CATALOG.length, 14)
  assert.deepEqual(
    STRATEGY_RULE_CATALOG.map((rule) => rule.code),
    ['1.1', '1.2', '1.3', '1.4', '1.5', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '4.1', '4.2', '4.3'],
  )
  assert.deepEqual(
    [...new Set(STRATEGY_RULE_CATALOG.map((rule) => rule.category))],
    [1, 2, 3, 4],
  )

  const strategy = buildBettingStrategy(PREDICTION)
  assert.equal(strategy.signals.length, 15)
  for (const signal of strategy.signals) {
    assert.ok(signal.code)
    if (signal.code === '0-0') continue
    assert.ok([1, 2, 3, 4].includes(signal.category))
    assert.equal(typeof signal.ruleName, 'string')
    assert.equal(typeof signal.marketLabel, 'string')
    assert.equal(typeof signal.selection, 'string')
    assert.ok(signal.odds > 1)
    assert.ok(signal.successRate >= 0 && signal.successRate <= 100)
    assert.ok(signal.triggerInfo && typeof signal.triggerInfo === 'object')
    assert.equal(signal.comboEligible, true)
    assert.ok(['ultra-safe', 'safe', 'low'].includes(signal.level))
  }
  assert.equal(strategy.exactScores.ht1['0-0'] > 1, true)
  assert.equal(strategy.exactScores.ht2['2-2'] > 1, true)
  assert.equal(strategy.tableZeroZero.length, 5)
})

test('catégorie 1 : les 5 déclencheurs de scores exacts TR', () => {
  const strategy = buildBettingStrategy(PREDICTION, {
    overrides: {
      'tr:2-2': 9,
      'tr:0-0': 20,
      'tr:1-0': 12,
      'tr:0-1': 12,
      'tr:3-2': 18,
    },
  })
  assert.equal(byCode(strategy, '1.1').triggered, true) // 2-2 <= 10
  assert.equal(byCode(strategy, '1.2').triggered, true) // 2-2 <= 13
  assert.equal(byCode(strategy, '1.3').triggered, true) // 0-0, 1-0, 0-1 >= 10
  assert.equal(byCode(strategy, '1.5').triggered, true) // 3-2 favori = 18
  assert.equal(
    byCode(strategy, '1.1').marketLabel,
    'Total -> Total Plus de (2.5) [Temps réglementaire]',
  )
  assert.equal(
    byCode(strategy, '1.2').marketLabel,
    'Les deux équipes vont marquer -> Oui [Temps réglementaire]',
  )
  assert.equal(byCode(strategy, '1.5').triggerInfo.favoriteScore, '3-2')
})

test('catégorie 1 : 1.4 MIN des scores ≤ 5 et 1.5 favori extérieur 2:3', () => {
  const minLow = buildBettingStrategy(PREDICTION, {
    overrides: { 'tr:1-0': 4, 'tr:0-0': 12, 'tr:0-1': 12, 'tr:2-2': 12, 'tr:3-2': 12 },
  })
  assert.equal(byCode(minLow, '1.4').triggered, true)

  const awayFavorite = {
    ...PREDICTION,
    home: 'Chelsea',
    away: 'Arsenal',
    expectedGoals: { homeGoals: 0.95, awayGoals: 1.65, totalGoals: 2.6 },
    probs: { home: 0.25, draw: 0.27, away: 0.48 },
  }
  const away = buildBettingStrategy(awayFavorite, { overrides: { 'tr:2-3': 18 } })
  assert.equal(byCode(away, '1.5').triggerInfo.favoriteScore, '2-3')
  assert.equal(byCode(away, '1.5').triggered, true)
})

test('catégorie 2 : mi-temps, but dans chaque mi-temps et nul dans une mi-temps', () => {
  const strategy = buildBettingStrategy(PREDICTION, {
    overrides: {
      'ht1:0-0': 5,
      'tr:0-0': 9,
      'tr:1-1': 2,
      'tr:2-2': 15,
      'tr:1-0': 20,
      'tr:0-1': 20,
      'tr:3-2': 20,
      'tr:2-3': 20,
      'tr:3-0': 20,
      'tr:0-3': 20,
      'ht1:1-0': 20,
      'ht1:0-1': 20,
      'ht1:1-1': 2,
      'ht1:2-2': 15,
    },
  })
  assert.equal(byCode(strategy, '2.1').triggered, true) // 0-0 MT1 = 5 >= 3
  assert.equal(byCode(strategy, '2.2').triggered, true) // 0-0 MT1 = 5 >= 4
  assert.equal(byCode(strategy, '2.3').triggered, true) // min TR = 0-0, min MT1 = 0-0
  assert.equal(
    byCode(strategy, '2.1').marketLabel,
    '1ère Mi-temps -> Total Plus de (0.5)',
  )
  assert.equal(byCode(strategy, '2.2').marketLabel, 'But dans chaque mi-temps -> Oui')
  assert.equal(
    byCode(strategy, '2.3').marketLabel,
    'Match nul dans au moins une mi-temps -> Oui',
  )

  const notDraw = buildBettingStrategy(PREDICTION, {
    overrides: {
      'ht1:1-0': 2,
      'tr:1-0': 2,
      'ht1:0-0': 12,
      'tr:0-0': 12,
    },
  })
  assert.equal(byCode(notDraw, '2.3').triggered, false)
})

test('catégorie 3 : décalage de 2 paliers selon a/b sur la ligne pivot', () => {
  const over = buildBettingStrategy(PREDICTION, {
    overrides: {
      'stat:touches:over': 1.85,
      'stat:touches:under': 1.9,
      'stat:touches:pivot': 10.5,
    },
  })
  const touchesOver = byCode(over, '3.1')
  assert.equal(touchesOver.triggered, true) // |1.85 - 1.90| = 0.05
  assert.equal(touchesOver.selection, 'Total Plus de (6.5)') // D=4 : pivot 10.5 - 4
  assert.equal(touchesOver.triggerInfo.pivot, 10.5)
  assert.equal(touchesOver.triggerInfo.difference <= 0.1, true)
  assert.match(touchesOver.marketLabel, /^Touches -> Total \(Temps réglementaire\)$/)

  const under = buildBettingStrategy(PREDICTION, {
    overrides: {
      'stat:touches:over': 1.95,
      'stat:touches:under': 1.9,
      'stat:touches:pivot': 10.5,
    },
  })
  const touchesUnder = byCode(under, '3.1')
  assert.equal(touchesUnder.triggered, true) // |1.95 - 1.90| = 0.05
  assert.equal(touchesUnder.selection, 'Total Moins de (14.5)') // D=4 : pivot 10.5 + 4

  const tooFar = buildBettingStrategy(PREDICTION, {
    overrides: {
      'stat:touches:over': 1.7,
      'stat:touches:under': 2.1,
      'stat:touches:pivot': 10.5,
    },
  })
  assert.equal(byCode(tooFar, '3.1').triggered, false)
  assert.equal(byCode(over, '3.2').marketLabel, 'Fautes -> Total (Temps réglementaire)')
  assert.equal(byCode(over, '3.3').marketLabel, 'Corners -> Total (Temps réglementaire)')
})

test('catégorie 4 : 1X2 touches/tirs et 4.3 dégagements inversé', () => {
  const home = buildBettingStrategy(PREDICTION)
  assert.equal(byCode(home, '4.1').marketLabel, 'Touches -> 1X2')
  assert.equal(byCode(home, '4.2').marketLabel, 'Tirs cadrés -> 1X2')
  assert.equal(byCode(home, '4.3').marketLabel, 'Dégagements de but -> 1X2')
  assert.equal(byCode(home, '4.1').selection, 'V1')
  assert.equal(byCode(home, '4.2').selection, 'V1')
  assert.equal(byCode(home, '4.3').selection, 'V2') // logique inversée
  assert.equal(byCode(home, '4.3').triggerInfo.inverted, true)
  assert.equal(byCode(home, '4.3').triggerInfo.selectionSide, 'away')

  const awayFavorite = {
    ...PREDICTION,
    home: 'Chelsea',
    away: 'Arsenal',
    expectedGoals: { homeGoals: 0.95, awayGoals: 1.65, totalGoals: 2.6 },
    probs: { home: 0.25, draw: 0.27, away: 0.48 },
  }
  const away = buildBettingStrategy(awayFavorite)
  assert.equal(byCode(away, '4.1').selection, 'V2')
  assert.equal(byCode(away, '4.2').selection, 'V2')
  assert.equal(byCode(away, '4.3').selection, 'V1') // inversé : extérieur offensif -> V1
  assert.equal(byCode(away, '4.3').triggerInfo.offenseSide, 'away')
  assert.equal(byCode(away, '4.3').triggerInfo.selectionSide, 'home')
})

test('analyzeMatchForStrategy : 15 signaux dont 14 éligibles, tableau exclu', () => {
  const analysis = analyzeMatchForStrategy(PREDICTION)
  assert.equal(analysis.signals.length, 15)
  assert.equal(analysis.signals.filter((signal) => signal.comboEligible).length, 14)
  assert.ok(Array.isArray(analysis.ultraSafeSignals))
  assert.ok(Array.isArray(analysis.safeSignals))
  for (const signal of analysis.qualifiedSignals) {
    assert.equal(signal.comboEligible, true)
    assert.ok(signal.successRate >= SAFE_THRESHOLD)
  }
})

test('tableau 0-0 : 5 paliers, exclus des combinés et des picks', () => {
  const tips = {}
  for (const [odd, tip] of [
    [3, '-2,5 buts'],
    [7, '-3,5 buts'],
    [12, '+1,5 buts'],
    [20, '+2,5 buts'],
    [30, '+2,5 buts et plus'],
  ]) {
    tips[tip] = buildBettingStrategy(PREDICTION, { overrides: { 'tr:0-0': odd } })
      .signals.find((signal) => signal.id === 15).tip
  }
  assert.deepEqual(Object.keys(tips), [
    '-2,5 buts',
    '-3,5 buts',
    '+1,5 buts',
    '+2,5 buts',
    '+2,5 buts et plus',
  ])

  for (const odd of [2, 6, 10, 12, 17, 18, 20, 25, 30]) {
    const analysis = analyzeMatchForStrategy(PREDICTION, { overrides: { 'tr:0-0': odd } })
    const table = analysis.signals.find((signal) => signal.code === '0-0')
    assert.equal(table.comboEligible, false)
    assert.ok(!analysis.qualifiedSignals.some((signal) => signal.code === '0-0'))
    assert.ok(!analysis.ultraSafeSignals.some((signal) => signal.code === '0-0'))
    assert.ok(!analysis.safeSignals.some((signal) => signal.code === '0-0'))
  }

  const picks = strategyPicksFor(PREDICTION, { threshold: 0 })
  assert.ok(picks.length >= 1)
  assert.ok(!picks.some((pick) => pick.code === '0-0'))
  assert.ok(picks.some((pick) => pick.code === '4.1'))
  for (const pick of picks) {
    assert.ok(pick.rule >= 1 && pick.rule <= 14)
    assert.ok(pick.code)
    assert.ok(pick.tip && pick.selection)
    assert.ok(pick.odds > 1)
  }
})

test('partage WhatsApp / Telegram avec code parrain', () => {
  const combo = staticCombos.find((item) => item.id === 'ultra-safe')
  const text = buildComboShareText(combo, {
    ref: 'PARTENAIRE-2026',
    origin: 'https://vercel.app',
  })

  assert.match(text, /ULTRA SAFE/)
  assert.match(text, /https:\/\/vercel\.app\/combines\/ultra-safe\?ref=PARTENAIRE-2026/)
  assert.match(text, /Cote totale/)
  assert.match(whatsappShareUrl(text), /^https:\/\/wa\.me\/\?text=/)
  assert.match(telegramShareUrl(text, 'https://vercel.app/x'), /^https:\/\/t\.me\/share\/url\?/)

  assert.equal(comboShareUrl(combo, { origin: 'https://vercel.app' }), 'https://vercel.app/combines/ultra-safe')
  assert.equal(
    comboShareUrl(combo, { origin: 'https://vercel.app/', ref: 'A B' }),
    'https://vercel.app/combines/ultra-safe?ref=A%20B',
  )
})

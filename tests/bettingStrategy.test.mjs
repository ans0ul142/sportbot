/**
 * Tests de la stratégie football (cotes calibrées 1xBet + 12 règles) et du
 * partage WhatsApp/Telegram. Aucun réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BOOKMAKER_MARGIN,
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
  kickoffISO: '2026-12-10T20:00:00Z',
  expectedGoals: { homeGoals: 1.55, awayGoals: 1.05, totalGoals: 2.6 },
  doubleChance: { '1X': 0.72, '12': 0.72, X2: 0.55 },
  probs: { home: 0.48, draw: 0.27, away: 0.25 },
}

test('calibration des cotes : marge 1xBet ~4,5 % et plancher réaliste', () => {
  assert.equal(BOOKMAKER_MARGIN, 0.045)
  assert.equal(calibrateOdd(0.5), 1.91)
  assert.equal(calibrateOdd(0.25), 3.82)
  assert.equal(calibrateOdd(0.95), 1.45)
  assert.ok(calibrateOdd(0.00001) >= 1.45)
})

test('matrice des scores exacts TR / 1re MT / 2e MT', () => {
  const tr = exactScoreOdds(1.5, 1.1)
  assert.ok(tr['0-0'] > 1)
  assert.ok(tr['3-2'] > 1)
  assert.ok(tr['2-2'] > 1)

  const strategy = buildBettingStrategy(PREDICTION)
  assert.ok(strategy.exactScores.ht1['0-0'] > 1)
  assert.ok(strategy.exactScores.ht2['2-2'] > 1)
  assert.equal(strategy.signals.length, 14)
  assert.equal(strategy.tableZeroZero.length, 5)
})

test('les règles 1 à 12 utilisent le bon couple condition → pari', () => {
  const strategy = buildBettingStrategy(PREDICTION, {
    overrides: {
      'tr:0-0': 20,
      'tr:3-2': 18,
      'tr:2-2': 9,
      'tr:1-0': 12,
      'tr:0-1': 12,
      'ht1:0-0': 5,
      'ht2:2-2': 20,
      dc12: 1.6,
      ht1Under25: 1.2,
    },
  })

  const byId = Object.fromEntries(strategy.signals.map((signal) => [signal.id, signal]))
  assert.equal(byId[1].label, '+1,5 but en 2e mi-temps')
  assert.equal(byId[1].triggered, true) // 3-2 favori = 18
  assert.equal(byId[2].label, '+0,5 but en 1re mi-temps')
  assert.equal(byId[2].triggered, true) // 0-0 TR = 20
  assert.equal(byId[3].triggered, true) // 2-2 = 9
  assert.equal(byId[4].triggered, true) // 2-2 = 9
  assert.equal(byId[5].triggered, true) // 1-0/0-0/0-1 >= 10
  assert.equal(byId[7].triggered, true) // 0-0 MT1 = 5
  assert.equal(byId[8].triggered, false, 'nuls non identiques')
  assert.equal(byId[9].code, '9A')
  assert.equal(byId[9].triggered, true)
  assert.equal(byId[10].code, '9B')
  assert.equal(byId[10].triggered, true)
  assert.equal(byId[11].code, '9C')
  assert.equal(byId[11].triggered, true)
  assert.match(byId[12].tip, /^Score dans chaque mi-temps : 1 [<=>] 2$/)
  assert.equal(byId[13].triggered, true)
  assert.equal(byId[14].tip, '+2,5 buts') // 0-0 TR = 20
  for (const signal of strategy.signals) {
    assert.ok(signal.successRate >= 0 && signal.successRate <= 100)
    assert.ok(['ultra-safe', 'safe', 'low'].includes(signal.level))
  }
})

test('règle 6 : plus petite cote des scores ≤ 5', () => {
  const strategy = buildBettingStrategy(PREDICTION, {
    overrides: { 'tr:1-0': 4, 'tr:0-0': 12, 'tr:0-1': 12, 'tr:2-2': 12, 'tr:3-2': 12 },
  })
  assert.equal(strategy.signals.find((signal) => signal.id === 6).triggered, true)
})

test('règle 8 : nul identique en 1re MT et TR', () => {
  const overrides = {
    'tr:0-0': 9,
    'tr:1-1': 12,
    'tr:2-2': 15,
    'ht1:0-0': 9,
    'ht1:1-1': 12,
    'ht1:2-2': 15,
  }
  const strategy = buildBettingStrategy(PREDICTION, { overrides })
  assert.equal(strategy.signals.find((signal) => signal.id === 8).triggered, true)
})

test('9A / 9B / 9C : trois marchés indépendants avec cote et taux propres', () => {
  const strategy = buildBettingStrategy(PREDICTION)
  const touches = strategy.signals.find((signal) => signal.id === 9)
  const tirs = strategy.signals.find((signal) => signal.id === 10)
  const degagements = strategy.signals.find((signal) => signal.id === 11)

  assert.equal(touches.code, '9A')
  assert.equal(tirs.code, '9B')
  assert.equal(degagements.code, '9C')
  assert.match(touches.label, /Touches/)
  assert.match(tirs.label, /Tirs/)
  assert.match(degagements.label, /Dégagements/)
  assert.match(touches.tip, /Victoire/)
  assert.match(tirs.tip, /Victoire/)
  assert.match(degagements.tip, /Victoire/)
  assert.equal(touches.triggered, true)
  assert.equal(tirs.triggered, true)
  assert.equal(degagements.triggered, true)
  for (const signal of [touches, tirs, degagements]) {
    assert.ok(signal.odds > 1)
    assert.ok(signal.successRate >= 0 && signal.successRate <= 100)
    assert.ok(signal.comboEligible)
  }
})

test('Règle 12 : évalue les 3 issues et retient la plus probable', () => {
  const rule = buildBettingStrategy(PREDICTION).signals.find((signal) => signal.id === 12)
  assert.equal(rule.options.length, 3)
  assert.deepEqual(
    rule.options.map((option) => option.label),
    ['1 < 2', '1 = 2', '1 > 2'],
  )
  for (const option of rule.options) {
    assert.ok(option.probability > 0 && option.probability <= 1)
    assert.ok(option.odds >= 1.45, `cote 1xBet irréaliste : ${option.odds}`)
    assert.ok(option.successRate >= 0 && option.successRate <= 100)
  }
  const sum = rule.options.reduce((acc, option) => acc + option.probability, 0)
  assert.ok(Math.abs(sum - 1) < 0.001)
  const best = [...rule.options].sort((a, b) => b.probability - a.probability)[0]
  assert.equal(rule.bestOutcome, best.label)
  assert.equal(rule.successRate, best.successRate)
  assert.equal(rule.odds, best.odds)
  assert.match(rule.tip, new RegExp(`: ${best.label}$`))
})

test('analyzeMatchForStrategy classe les signaux par taux et niveau', () => {
  const analysis = analyzeMatchForStrategy(PREDICTION)
  assert.equal(analysis.signals.length, 14)
  assert.ok(Array.isArray(analysis.ultraSafeSignals))
  assert.ok(Array.isArray(analysis.safeSignals))
  for (const signal of analysis.ultraSafeSignals) {
    assert.ok(signal.successRate >= 80)
    assert.equal(signal.level, 'ultra-safe')
  }
  for (const signal of analysis.safeSignals) {
    assert.ok(signal.successRate >= 60 && signal.successRate < 80)
    assert.equal(signal.level, 'safe')
  }
})

test('tableau 0-0 : les 5 paliers', () => {
  const tips = {}
  for (const [odd, tip] of [
    [3, '-2,5 buts'],
    [7, '-3,5 buts'],
    [12, '+1,5 buts'],
    [20, '+2,5 buts'],
    [30, '+2,5 buts et plus'],
  ]) {
    tips[tip] = buildBettingStrategy(PREDICTION, { overrides: { 'tr:0-0': odd } })
      .signals.find((signal) => signal.id === 14).tip
  }
  assert.deepEqual(Object.keys(tips), [
    '-2,5 buts',
    '-3,5 buts',
    '+1,5 buts',
    '+2,5 buts',
    '+2,5 buts et plus',
  ])
  assert.ok(Object.values(tips).every((tip) => tip))
})

test('tableau 0-0 : totalement exclu des combinés, informatif seulement', () => {
  for (const odd of [2, 6, 10, 12, 17, 18, 20, 25, 30]) {
    const analysis = analyzeMatchForStrategy(PREDICTION, { overrides: { 'tr:0-0': odd } })
    const rule = analysis.signals.find((signal) => signal.id === 14)
    assert.equal(rule.comboEligible, false, `cote 0-0 ${odd} doit rester exclue`)
    assert.ok(
      !analysis.qualifiedSignals.some((signal) => signal.id === 14),
      'le tableau 0-0 ne doit jamais être qualifié pour un combiné',
    )
    assert.ok(!analysis.ultraSafeSignals.some((signal) => signal.id === 14))
    assert.ok(!analysis.safeSignals.some((signal) => signal.id === 14))
  }
})

test('strategyPicksFor ne retourne jamais le tableau 0-0', () => {
  const picks = strategyPicksFor(PREDICTION, { threshold: 0 })
  assert.ok(picks.length >= 1)
  assert.ok(!picks.some((pick) => pick.rule === 14))
  assert.ok(picks.some((pick) => pick.rule === 9))
  assert.ok(picks.some((pick) => pick.rule === 10))
  assert.ok(picks.some((pick) => pick.rule === 11))
  for (const pick of picks) {
    assert.ok(pick.rule >= 1 && pick.rule <= 13)
    assert.ok(pick.tip && pick.selection)
    assert.ok(pick.odds > 1)
    assert.ok(pick.successRate >= 0 && pick.successRate <= 100)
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

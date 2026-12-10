/**
 * Tests de la stratégie football (cotes calibrées 1xBet + 12 règles) et du
 * partage WhatsApp/Telegram. Aucun réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BOOKMAKER_MARGIN,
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

test('calibration des cotes : marge bookmaker ~5,5 %', () => {
  assert.equal(BOOKMAKER_MARGIN, 0.055)
  assert.equal(calibrateOdd(0.5), 1.89)
  assert.equal(calibrateOdd(0.25), 3.78)
  assert.ok(calibrateOdd(0.00001) >= 1.01)
})

test('matrice des scores exacts TR / 1re MT / 2e MT', () => {
  const tr = exactScoreOdds(1.5, 1.1)
  assert.ok(tr['0-0'] > 1)
  assert.ok(tr['3-2'] > 1)
  assert.ok(tr['2-2'] > 1)

  const strategy = buildBettingStrategy(PREDICTION)
  assert.ok(strategy.exactScores.ht1['0-0'] > 1)
  assert.ok(strategy.exactScores.ht2['2-2'] > 1)
  assert.equal(strategy.signals.length, 12)
  assert.equal(strategy.tableZeroZero.length, 5)
})

test('les règles se déclenchent avec les seuils attendus', () => {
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
  assert.equal(byId[1].tip, '+2,5 buts')
  assert.equal(byId[2].triggered, true)
  assert.equal(byId[3].triggered, true)
  assert.equal(byId[4].triggered, true)
  assert.equal(byId[5].triggered, true)
  assert.equal(byId[6].triggered, true)
  assert.equal(byId[8].triggered, true)
  assert.equal(byId[10].tip, '1re MT < 2e MT')
  assert.equal(byId[11].triggered, true)
  assert.equal(byId[12].triggered, true)
})

test('règle 7 : plus petite cote des scores ≤ 5', () => {
  const strategy = buildBettingStrategy(PREDICTION, {
    overrides: { 'tr:1-0': 4, 'tr:0-0': 12, 'tr:0-1': 12, 'tr:2-2': 12, 'tr:3-2': 12 },
  })
  assert.equal(strategy.signals.find((signal) => signal.id === 7).triggered, true)
})

test('règle 9 : nul identique en 1re MT et TR', () => {
  const overrides = {
    'tr:0-0': 9,
    'tr:1-1': 12,
    'tr:2-2': 15,
    'ht1:0-0': 9,
    'ht1:1-1': 12,
    'ht1:2-2': 15,
  }
  const strategy = buildBettingStrategy(PREDICTION, { overrides })
  assert.equal(strategy.signals.find((signal) => signal.id === 9).triggered, true)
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
      .signals.find((signal) => signal.id === 1).tip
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

test('strategyPicksFor prépare des sélections de combiné', () => {
  const picks = strategyPicksFor(PREDICTION, [3, 7, 6], {
    overrides: { 'tr:0-0': 20, 'tr:1-0': 12, 'tr:0-1': 12 },
  })
  assert.ok(picks.length >= 1)
  for (const pick of picks) {
    assert.ok(pick.rule >= 1 && pick.rule <= 12)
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

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BOOKMAKER_REFERENCES,
  buildOddsComparison,
  formatOddsComparison,
  oneXBetMarketMargin,
  referenceOdd,
} from '../src/lib/odds.js'
import { americanToDecimal, extractEspnOdds } from '../src/lib/api.js'

test('références 1xBet / Betclic : marges et cotes cohérentes', () => {
  assert.equal(BOOKMAKER_REFERENCES.oneXBet.margin, 0.045)
  assert.equal(BOOKMAKER_REFERENCES.betclic.margin, 0.075)
  assert.equal(referenceOdd(0.5, 0.045), 1.91)
  assert.equal(referenceOdd(0.5, 0.075), 1.85)
  assert.equal(referenceOdd(0.95, 0.045), 1.45)
  assert.ok(referenceOdd(0.64, 0.045) > referenceOdd(0.64, 0.075))
  assert.equal(oneXBetMarketMargin('Score exact 2-1'), 0.085)
  assert.equal(oneXBetMarketMargin('Touches V1'), 0.065)
  assert.equal(oneXBetMarketMargin('Total buts 2.5'), 0.045)
})

test('comparaison transparente avec source, heure et explication', () => {
  const comparison = buildOddsComparison({
    probability: 0.64,
    marketOdd: 1.68,
    market: '1X2',
    selection: 'Victoire Arsenal',
    source: 'ESPN',
    observedAt: new Date('2026-12-13T20:10:00Z'),
  })
  assert.equal(comparison.probability, 64)
  assert.equal(comparison.market, 1.68)
  assert.ok(comparison.oneXBet > 1)
  assert.ok(comparison.betclic > 1)
  assert.equal(comparison.source, 'ESPN')
  assert.equal(comparison.observedTime, '20:10')
  assert.match(comparison.explanation, /Victoire Arsenal/)
  assert.match(formatOddsComparison(comparison), /1xBet/)
  assert.match(formatOddsComparison(comparison), /Betclic/)
  assert.match(formatOddsComparison(comparison), /IA 64/)
})

test('cotes ESPN américaines et pickcenter', () => {
  assert.equal(americanToDecimal(150), 2.5)
  assert.equal(americanToDecimal(-110), 1.91)
  assert.equal(americanToDecimal(1.68), 1.68)
  assert.equal(americanToDecimal(null), null)

  const odds = extractEspnOdds({
    odds: [
      {
        homeTeamOdds: { moneyLine: -120 },
        awayTeamOdds: { moneyLine: 220 },
        drawOdds: { moneyLine: 240 },
        overOdds: -105,
        underOdds: -115,
        overUnder: 2.5,
      },
    ],
  })
  assert.ok(odds)
  assert.equal(odds.home, 1.83)
  assert.equal(odds.away, 3.2)
  assert.equal(odds.draw, 3.4)
  assert.equal(odds.line, 2.5)
  assert.equal(odds.provider, 'ESPN')
})

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  MAX_MULTI_MATCHES,
  MIN_MULTI_ODDS,
  bestMultiMarket,
  buildMultiCoupon,
  footballMarketCandidates,
} from '../src/lib/multiCoupon.js'

const PREDICTION = {
  meta: { home: 'Arsenal', away: 'Chelsea' },
  expectedGoals: { homeGoals: 1.7, awayGoals: 1.1 },
  result: { home: 0.52, draw: 0.24, away: 0.24 },
  doubleChance: { '1X': 0.76, '12': 0.76, X2: 0.48 },
  goals: { over15: 0.75, over25: 0.55, over35: 0.33, bttsYes: 0.58, bttsNo: 0.42 },
  halves: { firstMore: 0.46, secondMore: 0.25, equal: 0.29 },
  fouls: { lines: [{ line: 20.5, over: 0.52, under: 0.48 }] },
  shots: { lines: [{ line: 22.5, over: 0.48, under: 0.52 }] },
  corners: { lines: [{ line: 9.5, over: 0.5, under: 0.5 }] },
  cards: { lines: [{ line: 3.5, over: 0.44, under: 0.56 }] },
}

function entry(index) {
  return {
    match: {
      id: `m-${index}`,
      home: `Home ${index}`,
      away: `Away ${index}`,
      leagueName: 'League',
      kickoff: '20:00',
    },
    prediction: PREDICTION,
    best: bestMultiMarket(PREDICTION),
  }
}

test('tous les marchés retenus ont une cote > 1,50', () => {
  const candidates = footballMarketCandidates(PREDICTION)
  assert.ok(candidates.length > 0)
  for (const candidate of candidates) {
    assert.ok(candidate.odds > MIN_MULTI_ODDS, `${candidate.selection} : ${candidate.odds}`)
  }
  const best = bestMultiMarket(PREDICTION)
  assert.ok(best)
  assert.ok(best.odds > MIN_MULTI_ODDS)
})

test('coupon unique plafonné à 15 matchs maximum', () => {
  const entries = Array.from({ length: 20 }, (_, index) => entry(index))
  const coupon = buildMultiCoupon(entries)
  assert.equal(coupon.count, MAX_MULTI_MATCHES)
  assert.equal(coupon.picks.length, 15)
  assert.equal(new Set(coupon.picks.map((pick) => pick.matchId)).size, 15)
  assert.ok(coupon.picks.every((pick) => pick.odds > MIN_MULTI_ODDS))
  assert.ok(coupon.totalOdds > 1)
})

test('sélection manuelle et dédoublonnage', () => {
  const entries = [entry(1), entry(2), entry(2)]
  const coupon = buildMultiCoupon(entries, { selectedIds: ['m-1', 'm-2'] })
  assert.equal(coupon.picks.length, 2)
  assert.deepEqual(coupon.picks.map((pick) => pick.matchId), ['m-1', 'm-2'])
})

test('un match sans marché > 1,50 est exclu', () => {
  const coupon = buildMultiCoupon([
    {
      match: { id: 'safe', home: 'A', away: 'B' },
      prediction: {},
      best: null,
    },
  ])
  assert.equal(coupon.count, 0)
})

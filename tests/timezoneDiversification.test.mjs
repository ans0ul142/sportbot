import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  COMMON_TIMEZONES,
  DEFAULT_TIMEZONE,
  formatKickoffInUserTimezone,
  getUserTimezone,
  setUserTimezone,
} from '../src/lib/timezone.js'
import {
  buildStrategyCombos,
  createSelectionTracking,
  isSelectionBlocked,
  recordSelection,
  generateDailyCombos,
} from '../src/lib/dailyCombos.js'
import { combos as staticCombos } from '../src/data/combos.js'
import { buildComboShareText, formatTicketFor1xBet, formatTicketForBetclic } from '../src/lib/share.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const iso = '2026-12-19T14:00:00Z'

test('fuseaux de référence : 8 zones Afrique francophone + international', () => {
  assert.equal(DEFAULT_TIMEZONE, 'Africa/Abidjan')
  assert.deepEqual(
    COMMON_TIMEZONES.map((zone) => zone.id),
    [
      'Africa/Abidjan',
      'Africa/Douala',
      'Africa/Casablanca',
      'Africa/Tunis',
      'Africa/Lubumbashi',
      'Indian/Antananarivo',
      'Europe/Paris',
      'America/Toronto',
    ],
  )
  for (const zone of COMMON_TIMEZONES) {
    assert.ok(zone.label && zone.label.includes(zone.id))
  }
})

test('conversion exacte UTC → Abidjan (GMT), Douala (GMT+1), Paris (CET)', () => {
  assert.equal(formatKickoffInUserTimezone(iso, 'Africa/Abidjan'), 'Sam 19 déc · 14:00')
  assert.equal(formatKickoffInUserTimezone(iso, 'Africa/Douala'), 'Sam 19 déc · 15:00')
  assert.equal(formatKickoffInUserTimezone(iso, 'Europe/Paris'), 'Sam 19 déc · 15:00')
  assert.equal(formatKickoffInUserTimezone(iso, 'America/Toronto'), 'Sam 19 déc · 09:00')

  // Été : Paris passe à CEST (UTC+2), l'Afrique de l'Ouest reste GMT.
  const summer = '2026-07-19T14:00:00Z'
  assert.equal(formatKickoffInUserTimezone(summer, 'Africa/Abidjan'), 'Dim 19 juil · 14:00')
  assert.equal(formatKickoffInUserTimezone(summer, 'Europe/Paris'), 'Dim 19 juil · 16:00')
})

test('formatKickoffInUserTimezone ne produit jamais Invalid Date', () => {
  assert.equal(formatKickoffInUserTimezone('', 'Africa/Abidjan'), '')
  assert.equal(formatKickoffInUserTimezone(null, 'Africa/Abidjan'), '')
  assert.equal(formatKickoffInUserTimezone(undefined, 'Africa/Abidjan'), '')
  assert.equal(formatKickoffInUserTimezone('20:00', 'Africa/Abidjan'), '20:00')
  assert.equal(formatKickoffInUserTimezone('Sam 19 déc · 15:00', 'Africa/Abidjan'), 'Sam 19 déc · 15:00')
  assert.equal(formatKickoffInUserTimezone('pas une date', 'Africa/Abidjan'), 'pas une date')
  const invalid = formatKickoffInUserTimezone('not-a-date', 'Invalid/Zone')
  assert.ok(!/Invalid Date/.test(invalid))
})

test('surcharge localStorage sportbot:timezone et repli automatique', () => {
  const previous = globalThis.localStorage
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    setUserTimezone('Africa/Douala')
    assert.equal(store.get('sportbot:timezone'), 'Africa/Douala')
    assert.equal(getUserTimezone(), 'Africa/Douala')
    assert.equal(
      formatKickoffInUserTimezone('2026-12-19T14:00:00Z'),
      'Sam 19 déc · 15:00',
    )

    setUserTimezone('auto')
    assert.equal(store.has('sportbot:timezone'), false)
    assert.ok(getUserTimezone())

    // Une valeur invalide ne doit jamais casser la détection.
    store.set('sportbot:timezone', 'Zone/Inconnue')
    assert.ok(getUserTimezone())
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('date/heure locale affichée dans TicketMatchRow, pickCompetition et share', async () => {
  const ticket = await read('src/components/TicketMatchRow.jsx')
  assert.match(ticket, /formatKickoffInUserTimezone/)
  assert.match(ticket, /kickoffLabel/)
  assert.match(ticket, /· \{kickoffLabel\}/)
  assert.match(ticket, /title=\{kickoffLabel\}/)

  const share = await read('src/lib/share.js')
  assert.match(share, /formatKickoffInUserTimezone/)
  assert.match(share, /const details = \[competition, kickoff\]/)
  assert.match(share, /matchDisplay\(pick\)/)

  const pickCompetition = await read('src/lib/pickCompetition.js')
  assert.match(pickCompetition, /kickoffISO:/)
  assert.match(pickCompetition, /date:/)
  assert.match(pickCompetition, /startTime:/)

  const daily = await read('src/lib/dailyCombos.js')
  assert.match(daily, /kickoffISO: prediction\.kickoffISO/)
  const strategy = await read('src/lib/strategyBoard.js')
  assert.match(strategy, /date: signal\.match\?\.kickoffISO/)
  const safe50 = await read('src/lib/safe50Builder.js')
  assert.match(safe50, /kickoffISO: match\.kickoffISO/)
})

test('share : la date/heure locale formatée figure dans les tickets 1xBet, Betclic et le partage', () => {
  const previous = globalThis.localStorage
  const store = new Map([['sportbot:timezone', 'Africa/Douala']])
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    const combo = {
      id: 'tz-share',
      sport: 'football',
      totalOdds: 1.8,
      picks: [
        {
          matchId: 'tz-m1',
          home: 'Arsenal',
          away: 'Brentford',
          competition: 'Premier League',
          date: '2026-12-19T14:00:00Z',
          kickoffISO: '2026-12-19T14:00:00Z',
          market: '1X2',
          selection: 'Victoire Arsenal',
          odds: 1.8,
        },
      ],
    }
    const oneXBet = formatTicketFor1xBet(combo)
    assert.match(oneXBet, /Arsenal – Brentford \(Premier League · Sam 19 déc · 15:00\)/)
    assert.match(oneXBet, /\| V1 \|/)
    assert.match(oneXBet, /cote 1\.8/)

    const betclic = formatTicketForBetclic(combo)
    assert.match(betclic, /Premier League · Sam 19 déc · 15:00/)

    const shared = buildComboShareText(combo, { url: 'https://sportbot-nine.vercel.app' })
    assert.match(shared, /Arsenal – Brentford \(Premier League · Sam 19 déc · 15:00\)/)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

const footballPrediction = (index) => ({
  fixtureId: `tz-fx-${index}`,
  sport: 'football',
  home: `Home ${index}`,
  away: `Away ${index}`,
  leagueId: 'epl',
  leagueName: 'Premier League',
  kickoffISO: '2026-12-19T20:00:00Z',
  confidence: 60,
  probs: { home: 0.58, draw: 0.27, away: 0.15, over25: 0.55, btts: 0.52 },
  expectedGoals: { homeGoals: 1.5, awayGoals: 1.1 },
  expected: { homeFouls: 11, awayFouls: 11, homeCorners: 5, awayCorners: 5 },
})

test('diversification : aucun doublon (matchId, marché) dans la vague daily et priorité aux nouveaux matchs', () => {
  const football = Array.from({ length: 6 }, (_, index) => footballPrediction(index + 1))
  const daily = generateDailyCombos({ football }, staticCombos)
  const footballCombos = daily.filter((combo) => combo.sport === 'football')

  const seen = new Map()
  for (const combo of footballCombos) {
    for (const pick of combo.picks || []) {
      const pair = `${pick.matchId}::${pick.market}`
      assert.equal(
        seen.has(pair),
        false,
        `doublon ${pair} entre ${seen.get(pair)} et ${combo.id}`,
      )
      seen.set(pair, combo.id)
    }
  }

  const nonFallback = footballCombos.filter((combo) => !combo.fallback)
  assert.ok(nonFallback.length >= 4)
  // Règle 1 : ultra-safe utilise fx-1, safe privilégie fx-2/fx-3, non utilisés avant.
  const ultra = nonFallback.find((combo) => combo.id === 'football-ultra-safe')
  const safe = nonFallback.find((combo) => combo.id === 'football-safe')
  assert.ok(ultra.picks.length > 0)
  assert.ok(safe.picks.length > 0)
  const ultraMatches = new Set(ultra.picks.map((pick) => pick.matchId))
  assert.ok(safe.picks.every((pick) => !ultraMatches.has(pick.matchId)))
})

test('diversification du repli intégral : aucun doublon (matchId, marché) entre les 67 combinés', () => {
  const daily = generateDailyCombos({}, staticCombos)
  assert.equal(daily.length, 67)
  const pairs = new Map()
  for (const combo of daily) {
    for (const pick of combo.picks || []) {
      const pair = `${pick.matchId}::${pick.market}`
      assert.equal(
        pairs.has(pair),
        false,
        `doublon ${pair} entre ${pairs.get(pair)} et ${combo.id}`,
      )
      pairs.set(pair, combo.id)
    }
  }
  for (const combo of daily) {
    if (!combo.strategy) assert.ok(combo.picks.length > 0, `${combo.id} : repli vide`)
  }
})

test('diversification Strategy : SAFE et FUN ne rejouent pas le même couple match + marché', () => {
  const football = Array.from({ length: 8 }, (_, index) => footballPrediction(index + 1))
  const combos = buildStrategyCombos(football)
  const pairs = new Map()
  for (const combo of combos) {
    for (const pick of combo.picks || []) {
      const pair = `${pick.matchId}::${pick.market}`
      assert.equal(
        pairs.has(pair),
        false,
        `doublon ${pair} entre ${pairs.get(pair)} et ${combo.id}`,
      )
      pairs.set(pair, combo.id)
    }
  }
  assert.ok(combos.length === 2)
  assert.ok(combos.some((combo) => (combo.picks || []).length > 0))

  // Suivi directement testable : un couple attribué est bloqué, pas un autre marché du même match.
  const tracking = createSelectionTracking()
  const first = { matchId: 'fx-1', market: '1X2', selection: 'V1' }
  recordSelection(tracking, first)
  assert.equal(isSelectionBlocked(tracking, first), true)
  assert.equal(
    isSelectionBlocked(tracking, { matchId: 'fx-1', market: 'Over/Under 2.5', selection: 'Plus de 2,5 buts' }),
    false,
  )
  assert.equal(tracking.usedMatchCounts.get('fx-1'), 1)
  assert.ok(tracking.usedMatchMarkets.has('fx-1::1X2::V1'))
})

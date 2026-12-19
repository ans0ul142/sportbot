import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { combos as staticCombos } from '../src/data/combos.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'
import { buildRuleCombos } from '../src/lib/strategyBoard.js'
import { buildSafe50Combo } from '../src/lib/safe50Builder.js'
import { normalizeUserCombo } from '../src/lib/comboStorage.js'
import {
  buildComboShareText,
  buildSafe50ShareText,
  formatTicketFor1xBet,
} from '../src/lib/share.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const football = (index) => ({
  fixtureId: `fx-${index}`,
  sport: 'football',
  home: `Home ${index}`,
  away: `Away ${index}`,
  leagueId: 'epl',
  leagueName: 'Premier League',
  kickoffISO: '2026-12-17T20:00:00Z',
  confidence: 60,
  probs: { home: 0.58, draw: 0.27, away: 0.15, over25: 0.55, btts: 0.52 },
})

test('tous les picks générés portent competition (dailyCombos, règles, Safe 50, stockage)', () => {
  const daily = generateDailyCombos(
    { football: Array.from({ length: 6 }, (_, i) => football(i + 1)) },
    staticCombos,
  )
  const dailyMissing = daily.flatMap((combo) =>
    combo.picks.filter((pick) => !pick.competition).map((pick) => `${combo.id}:${pick.matchId}`),
  )
  assert.deepEqual(dailyMissing, [])
  assert.ok(
    daily
      .filter((combo) => !combo.fallback)
      .flatMap((combo) => combo.picks)
      .every((pick) => pick.competition === 'Premier League'),
  )

  // Repli statique : compétition résolue depuis matchById / leagueById.
  for (const combo of staticCombos) {
    for (const pick of combo.picks) {
      assert.ok(pick.competition, `${combo.id} ${pick.matchId} sans compétition`)
    }
  }

  // Picks de règle Stratégie.
  const fakeSignals = Array.from({ length: 5 }, (_, i) => {
    const match = {
      id: `rule-match-${i}`,
      home: `Rule Home ${i}`,
      away: `Rule Away ${i}`,
      leagueName: 'La Liga',
      kickoff: '21:00',
    }
    const base = {
      id: 1,
      code: '1.1',
      label: 'Total -> Total Plus de (2.5) [Temps réglementaire]',
      tip: 'Total Plus de (2.5)',
      odds: 1.72,
      successRate: 70,
      level: 'safe',
    }
    return { match, signal: base, rule: 1, code: '1.1', ...base }
  })
  const ruleCombos = buildRuleCombos(fakeSignals)
  assert.equal(ruleCombos.length, 1)
  assert.ok(ruleCombos[0].picks.every((pick) => pick.competition === 'La Liga'))

  // Mega Safe 50.
  const safe50 = buildSafe50Combo(
    [
      {
        id: 'safe-match',
        sport: 'football',
        home: 'Safe Home',
        away: 'Safe Away',
        leagueName: 'Serie A',
        kickoffISO: '2026-12-17T20:00:00Z',
        status: 'upcoming',
      },
    ],
    { now: Date.parse('2026-12-17T10:00:00Z') },
  )
  assert.ok(safe50.picks.length > 0)
  assert.ok(safe50.picks.every((pick) => pick.competition === 'Serie A'))

  // Stockage local / user_combos : competition conservée.
  const saved = normalizeUserCombo({
    id: 'u-1',
    sport: 'football',
    label: 'Ticket test',
    total_odds: 2,
    picks: [
      { matchId: 'x', home: 'A', away: 'B', leagueName: 'Bundesliga', market: '1X2', selection: 'A', odds: 2 },
      { matchId: 'y', home: 'C', away: 'D', competition: 'NBA', market: '1X2', selection: 'C', odds: 2 },
    ],
  })
  assert.equal(saved.picks[0].competition, 'Bundesliga')
  assert.equal(saved.picks[0].leagueName, 'Bundesliga')
  assert.equal(saved.picks[1].competition, 'NBA')
})

test('tickets 1xBet et partages affichent la compétition entre parenthèses', () => {
  const pick = {
    matchId: 'custom-1',
    home: 'Arsenal',
    away: 'Brentford',
    competition: 'Premier League',
    market: '1N2',
    selection: 'Victoire Arsenal',
    odds: 1.8,
  }
  const ticket = formatTicketFor1xBet({
    id: 'test',
    label: 'TEST',
    totalOdds: 1.8,
    picks: [pick],
  })
  assert.match(ticket, /Arsenal – Brentford \(Premier League\) \| V1/)

  const share = buildComboShareText({
    id: 'test',
    label: 'TEST',
    totalOdds: 1.8,
    picks: [pick],
  })
  assert.match(share, /Arsenal – Brentford \(Premier League\) : Victoire Arsenal/)

  const safe50Share = buildSafe50ShareText({
    id: 'safe-50',
    label: 'COMBINÉ SÉCURISÉ 50 (1.10–1.30)',
    totalOdds: 1.5,
    picks: [
      { ...pick, market: 'Total buts', selection: 'Moins de (4.5) buts', odds: 1.25 },
    ],
  })
  assert.match(safe50Share, /Arsenal – Brentford \(Premier League\) \| Moins de \(4\.5\) buts/)
})

test('UI : compétition rendue sur toutes les cartes et historiques', async () => {
  const ticket = await read('src/components/TicketMatchRow.jsx')
  const coupon = await read('src/components/CouponCard.jsx')
  const detail = await read('src/pages/ComboDetail.jsx')
  const strategie = await read('src/pages/Strategie.jsx')
  const pronos = await read('src/pages/Pronos.jsx')
  const multi = await read('src/pages/MultiAnalyse.jsx')
  const history = await read('src/pages/History.jsx')
  const share = await read('src/lib/share.js')

  assert.match(ticket, /competitionOf\(pick\)/)
  assert.match(ticket, /text-xs text-slate-400/)
  assert.match(ticket, /truncate/)
  assert.match(ticket, /data-ticket-row/)
  assert.match(coupon, /TicketMatchRow/)
  assert.match(detail, /TicketMatchRow/)
  assert.match(strategie, /TicketMatchRow/)
  assert.match(strategie, /StrategyComboCard/)
  assert.match(pronos, /competition: leagueById/)
  assert.match(pronos, /TicketMatchRow/)
  assert.match(multi, /TicketMatchRow/)
  assert.match(history, /TicketMatchRow/)
  assert.match(share, /function matchDisplay/)
  assert.match(share, /competitionOf\(pick\)/)
  assert.match(share, /\$\{matchDisplay\(pick\)\}/)
})

test('normalisation : helper de compétition et picks statiques', async () => {
  const helper = await read('src/lib/pickCompetition.js')
  const combos = await read('src/data/combos.js')
  const daily = await read('src/lib/dailyCombos.js')
  const board = await read('src/lib/strategyBoard.js')
  const safe50 = await read('src/lib/safe50Builder.js')
  const storage = await read('src/lib/comboStorage.js')

  assert.match(helper, /export function competitionOf/)
  assert.match(helper, /export function withCompetition/)
  assert.match(combos, /withCompetition/)
  assert.match(daily, /withCompetition/)
  assert.match(daily, /competition: pick\.competition \|\| pick\.leagueName/)
  assert.match(board, /competition: signal\.match\?\.leagueName/)
  assert.match(safe50, /competition: match\.leagueName \|\| match\.competition/)
  assert.match(storage, /competition: pick\.competition \|\| pick\.leagueName/)
})

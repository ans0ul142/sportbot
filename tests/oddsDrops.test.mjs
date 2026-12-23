import test from 'node:test'
import assert from 'node:assert/strict'

import { alertVerdict, clockMinute, fairOdds, isMinorLeague, journalStats, minimumFor, settleOver, updateTrack } from '../src/lib/oddsDrops.js'

const T0 = Date.parse('2026-12-23T14:00:00Z')
const quote = (bookmaker, line, over, under, extra = {}) => ({
  bookmaker, line, market_type: 'totals', period: 'full_time', status: 'open', prices: { over, under }, ...extra,
})
const entry = (home = 0, away = 0, clock = "1st half 17'", more = {}) => ({
  event_id: 'e1', league: 'Vie U19', home_team: 'A', away_team: 'B', score: { home, away }, red_cards: null, clock, ...more,
})
/** Rejoue une suite de contrôles, un toutes les 90 s. */
const play = (steps) => {
  let track = null
  const seen = []
  steps.forEach(([match, quotes], index) => {
    const out = updateTrack(track, { entry: match, quotes, now: T0 + index * 9e4 })
    track = out.track
    seen.push(out.alert)
  })
  return seen
}

test('baisse nette à score égal : à confirmer, puis confirmée', () => {
  const [a, b, c] = play([
    [entry(), [quote('crown', 2, 1.94, 1.9), quote('sbobet', 2, 1.92, 1.94)]],
    [entry(), [quote('crown', 2, 1.62, 2.24), quote('sbobet', 2, 1.66, 2.2)]],
    [entry(), [quote('crown', 2, 1.55, 2.4), quote('sbobet', 2, 1.6, 2.3)]],
  ])
  assert.equal(a, null)
  assert.equal(b.status, 'pending')
  assert.equal(c.status, 'confirmed')
  assert.equal(c.from, 1.94)
  assert.equal(c.to, 1.55)
  assert.deepEqual(c.others, ['sbobet'])
  assert.ok(alertVerdict(c, 2.08).play)
  assert.equal(alertVerdict(c, 1.6).play, false)
  assert.equal(alertVerdict(c, null), null)
})

test('but, même annoncé en retard : pas d’alerte', () => {
  const quotes = (over, under) => [quote('crown', 2.5, over, under)]
  const direct = play([[entry(), quotes(2.4, 1.6)], [entry(1), quotes(1.7, 2.1)]])
  assert.equal(direct[1], null)
  const late = play([[entry(), quotes(2.4, 1.6)], [entry(), quotes(1.7, 2.1)], [entry(1), quotes(1.7, 2.1)]])
  assert.equal(late[1].status, 'pending')
  assert.equal(late[2].status, 'cancelled')
})

test('carton rouge : la baisse est expliquée', () => {
  const red = entry(0, 0, "1st half 20'", { red_cards: { home: 1, away: 0 } })
  assert.equal(play([[entry(), [quote('crown', 2, 1.95, 1.9)]], [red, [quote('crown', 2, 1.6, 2.3)]]])[1], null)
})

test('cote qui remonte : fausse alerte', () => {
  const seen = play([
    [entry(), [quote('crown', 2, 1.95, 1.9)]],
    [entry(), [quote('crown', 2, 1.7, 2.15)]],
    [entry(), [quote('crown', 2, 1.93, 1.92)]],
  ])
  assert.equal(seen[2].status, 'cancelled')
})

test('« moins de » qui baisse, cote cassée, pari fermé ou fin de match : rien', () => {
  assert.equal(play([[entry(), [quote('crown', 2, 1.9, 1.96)]], [entry(), [quote('crown', 2, 2.19, 1.7)]]])[1], null)
  assert.equal(play([[entry(), [quote('crown', 2, 2.27, 1.7)]], [entry(), [quote('crown', 2, 1.0, 1.0)]]])[1], null)
  assert.equal(play([[entry(), [quote('crown', 2, 1.9, 1.9)]], [entry(), [quote('crown', 2, 1.5, 2.5, { status: 'suspended' })]]])[1], null)
  const late = entry(0, 0, "2nd half 42'")
  assert.equal(play([[late, [quote('crown', 0.5, 2.4, 1.5)]], [late, [quote('crown', 0.5, 1.8, 2)]]])[1], null)
})

test('Crown fait foi : une baisse isolée ailleurs ne suffit pas', () => {
  const seen = play([
    [entry(), [quote('crown', 2, 1.9, 1.95), quote('sbobet', 2, 1.95, 1.9)]],
    [entry(), [quote('crown', 2, 1.92, 1.93), quote('sbobet', 2, 1.6, 2.3)]],
  ])
  assert.equal(seen[1], null)
})

test('signal faible : grand championnat ou aucune confirmation = passe', () => {
  const run = (league) => play([
    [entry(0, 0, "1st half 17'", { league }), [quote('crown', 2, 1.94, 1.9)]],
    [entry(0, 0, "1st half 19'", { league }), [quote('crown', 2, 1.6, 2.3)]],
    [entry(0, 0, "1st half 20'", { league }), [quote('crown', 2, 1.55, 2.4)]],
  ])[2]
  assert.match(alertVerdict(run('Vie U19'), 2.2).text, /trop faible/)
  assert.equal(isMinorLeague('ENPL'), false)
  assert.equal(isMinorLeague('Uganda'), true)
})

test('minute, vraie cote et cote minimum', () => {
  assert.equal(clockMinute("2nd half 21'"), 66)
  assert.equal(clockMinute('half-time'), 45)
  assert.equal(clockMinute("1st half 47'"), 45)
  assert.equal(clockMinute(null), null)
  assert.ok(Math.abs(fairOdds(1.9, 1.9) - 2) < 1e-9)
  assert.equal(minimumFor(1.9, 1.9), 2.1)
})

test('règlement des lignes asiatiques et bilan', () => {
  assert.equal(settleOver(2.5, 3, 1.8), 0.8)
  assert.equal(settleOver(2, 2, 1.8), 0)
  assert.equal(settleOver(2.25, 2, 1.8), -0.5)
  assert.equal(settleOver(2.75, 3, 1.8), 0.4)
  const stats = journalStats([
    { line: 2.5, to: 1.6, typed: 2, result: { home: 3, away: 0 } },
    { line: 2.5, to: 1.6, result: { home: 1, away: 0 } },
    { line: 2.5, to: 1.6 },
  ])
  assert.deepEqual([stats.total, stats.done, stats.won, stats.typed, stats.typedYield], [3, 2, 1, 1, 1])
  assert.ok(Math.abs(stats.yield + 0.2) < 1e-9)
})

test('clé collée : nettoyée, et refusée si elle est masquée ou incomplète', async () => {
  const { checkOddsKey } = await import('../src/lib/inferSports.js')
  assert.equal(checkOddsKey(' Bearer isk_AbCd1234efgh\n').key, 'isk_AbCd1234efgh')
  for (const hidden of ['isk_ab••••••cd', 'isk_ab…cd', 'isk_ab****cd', 'isk_ab...cd']) {
    assert.equal(checkOddsKey(hidden).key, '')
    assert.match(checkOddsKey(hidden).error, /cachée/)
  }
  assert.match(checkOddsKey('isk_').error, /pas une clé complète/)
  assert.match(checkOddsKey('').error, /Colle/)
})

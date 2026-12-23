import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { updateEspnSeason } from '../src/lib/api.js'
import { appendHistory, evaluateCombo, buildResultsMap } from '../src/lib/comboHistory.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'
import { unpackMatches } from '../src/lib/footballData.js'
import { buildFootballPredictions, footballResults } from '../src/lib/footballPredictions.js'
import { displayLabel } from '../src/lib/marketLabels.js'
import { buildSportPredictions, checkSport } from '../src/lib/scoreModel.js'
import { buildSingleSurePickMarkets } from '../src/lib/singleSurePick.js'

const json = (file) => JSON.parse(readFileSync(`public/data/foot/${file}.json`, 'utf8'))
const index = json('index')
const matchesByLeague = Object.fromEntries(index.leagues.map(({ id }) => [id, unpackMatches(json(id).matches)]))
const now = new Date(`${matchesByLeague.E0.at(-1).date}T23:00:00Z`)
const kickoffISO = new Date(now.getTime() + 2 * 864e5).toISOString()
const world = (home, away, extra = {}) => ({ id: 'w', sport: 'football', status: 'upcoming', home, away, kickoffISO, ...extra })
const build = (list) => buildFootballPredictions({ index: { ...index, fixtures: [] }, matchesByLeague, world: list, now })

test('football : aucune prévision sans vraies statistiques', () => {
  assert.equal(build([world('Huntly', 'Formartine United')]).length, 0)
  assert.equal(build([world('Porto B', 'Sporting CP B')]).length, 0)
  const [prediction] = build([world('Internazionale', 'Juventus')])
  assert.equal(prediction.home, 'Inter Milan')
  assert.ok(prediction.inputStats.home.played >= 5 && prediction.inputStats.home.foulsCommitted > 0)
  assert.equal(prediction.probs.over35, undefined)
  assert.ok(Math.abs(prediction.probs.home + prediction.probs.draw + prediction.probs.away - 1) < 1e-9)
})

test('historique : score retrouvé malgré un nom ou un jour différents', () => {
  const real = matchesByLeague.I1.findLast((match) => match.home === 'Inter')
  const day = new Date(Date.parse(real.date) - 864e5).toISOString().slice(0, 10)
  const combo = {
    sport: 'football',
    picks: [{ matchId: 'of-x', home: 'FC Internazionale Milano', away: real.away, kickoffISO: `${day}T00:00:00`, market: 'Total', selection: 'Plus de (0.5)' }],
  }
  const results = footballResults([combo], { index, matchesByLeague })
  assert.deepEqual(results['of-x'].score, { home: real.hg, away: real.ag })
  const pick = { matchId: 'fd-I1-x', home: 'Inter Milan', away: 'Juventus', kickoffISO, market: '1X2', selection: 'V1' }
  const espn = { ...world('Internazionale', 'Juventus'), id: 'espn-football-1', status: 'finished', score: { home: 2, away: 0 } }
  assert.equal(evaluateCombo({ sport: 'football', picks: [pick] }, buildResultsMap([espn])).status, 'won')
})

/** Saison fictive à scores normaux, reproductible. */
function season({ biased = false, games = 900 } = {}) {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random())
  const teams = Array.from({ length: 30 }, (_, i) => `T${i}`)
  return Array.from({ length: games }, (_, n) => {
    const h = Math.floor(random() * 30)
    const a = (h + 1 + Math.floor(random() * 29)) % 30
    const strength = (i) => 15 - i
    const at = new Date(Date.parse('2026-10-20') + Math.floor(n / 8) * 864e5).toISOString()
    // `biased` : le favori écrase ses matchs gagnés mais en perd beaucoup de peu.
    if (biased) {
      const favourite = h < a
      const upset = random() < 0.5
      const [win, lose] = upset ? [113, 112] : [130, 95]
      const homeWins = favourite !== upset
      return { date: at, home: teams[h], away: teams[a], hg: homeWins ? win : lose, ag: homeWins ? lose : win }
    }
    return { date: at, home: teams[h], away: teams[a], hg: Math.round(114 + strength(h) + normal() * 11), ag: Math.round(111 + strength(a) + normal() * 11) }
  })
}
const fixtures = [{ id: 'n1', home: 'T0', away: 'T29', kickoffISO: '2027-03-01T00:00:00Z', leagueName: 'NBA' }]

test('basket : le total dépend des équipes et le contrôle passe sur un sport prévisible', () => {
  const { check, predictions } = buildSportPredictions({ sport: 'basketball', matches: season(), fixtures, now: new Date('2027-02-20') })
  assert.ok(check.reliable, JSON.stringify(check))
  assert.ok(predictions[0].probs.home > 0.8)
  assert.ok(check.spread.total > 10 && check.spread.total < 25)
})

test('sport dont les promesses ne tiennent pas : rien n’est publié', () => {
  const matches = season({ biased: true })
  assert.equal(checkSport('basketball', matches).reliable, false)
  assert.equal(buildSportPredictions({ sport: 'basketball', matches, fixtures }).predictions.length, 0)
  assert.equal(checkSport('hockey', []).reliable, false)
})

test('Dôni Dôni : nom traduit et aucun marché sans vraie prévision', () => {
  assert.equal(displayLabel("L'Escalier"), 'Dôni Dôni')
  assert.deepEqual(buildSingleSurePickMarkets(world('Huntly', 'Formartine United')), [])
  const markets = buildSingleSurePickMarkets({ ...world('A', 'B'), prediction: { probs: { home: 0.5, draw: 0.25, away: 0.25, over15: 0.7 } } })
  assert.ok(markets.some((market) => market.selection.startsWith('1X') && Math.abs(market.probability - 0.75) < 1e-9))
})

test('script nocturne et tableau de bord : plus d’estimation ni de démonstration', () => {
  const script = readFileSync('scripts/update-predictions.mjs', 'utf8')
  assert.doesNotMatch(script, /estimateTeamStats|demo|matchesBySport/)
  const dashboard = readFileSync('src/pages/Dashboard.jsx', 'utf8')
  assert.match(dashboard, /combosFromPrevisions\(previsions\)/)
  assert.doesNotMatch(dashboard, /generateDailyCombos|analyzeWorldMatch/)
})

test('scores ESPN : seuls les jours manquants et récents sont demandés', async () => {
  const original = globalThis.fetch
  const asked = []
  globalThis.fetch = async (url) => {
    const date = String(url).match(/dates=(\d{8})$/)?.[1]
    asked.push(date)
    if (date === '20261212') return new Response('', { status: 500 })
    return new Response('{"events":[]}', { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const game = { id: 'g', date: '2026-12-11T01:00:00Z', home: 'A', away: 'B', hg: 1, ag: 0 }
    const { failed, matches } = await updateEspnSeason({
      sport: 'hockey', path: 'hockey/nhl', from: '2026-12-10', to: '2026-12-16', days: { '2026-12-10': [game], '2026-12-11': [game] },
    })
    assert.deepEqual(asked.sort(), ['20261212', '20261213', '20261214', '20261215', '20261216'])
    assert.equal(failed.length, 1)
    assert.equal(matches.length, 1)
  } finally {
    globalThis.fetch = original
  }
})

test('relance le même jour : remplacé avant le coup d’envoi, figé ensuite', () => {
  const combo = (home) => ({ id: 'football-safe-duo', sport: 'football', picks: [{ matchId: home, home, away: 'B', kickoffISO: '2026-12-26T15:00:00Z' }] })
  const at = (hour) => ({ date: '2026-12-26', now: new Date(`2026-12-26T${hour}:00:00Z`) })
  const morning = appendHistory({ combos: [] }, [combo('A')], at('02'))
  const replaced = appendHistory(morning, [combo('C')], at('10'))
  assert.deepEqual(replaced.combos.map((c) => c.picks[0].home), ['C'])
  assert.deepEqual(appendHistory(replaced, [combo('D')], at('16')).combos.map((c) => c.picks[0].home), ['C'])
})

test('cotes affichées réalistes et cohérentes avec la cote totale', () => {
  const predictions = ['A', 'B'].map((home, i) => ({ id: `m${i}`, sport: 'football', home, away: 'Z', kickoffISO, probs: { home: 0.72, draw: 0.2, away: 0.08 } }))
  const duo = generateDailyCombos({ football: predictions })[0]
  assert.ok(duo.picks.every((pick) => pick.odds < 1.1 && pick.oddsComparison.oneXBet === pick.odds))
  assert.equal(duo.totalOdds, Math.round(duo.picks.reduce((total, pick) => total * pick.odds, 1) * 100) / 100)
})

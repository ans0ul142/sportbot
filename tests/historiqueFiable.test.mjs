import test from 'node:test'
import assert from 'node:assert/strict'

import {
  appendHistory,
  buildLiveDynamicHistory,
  buildResultsMap,
  evaluateCombo,
  evaluateSelection,
  isUnverifiedCombo,
  pendingResultDates,
  sportsDbNeeds,
  updateHistory,
} from '../src/lib/comboHistory.js'
import { fetchWorldResultsForDates, normalizeEspnEvent } from '../src/lib/api.js'
import { candidatesFromPrediction, generateDailyCombos } from '../src/lib/dailyCombos.js'

const grade = (sport, market, selection, home, away, extra = {}) =>
  evaluateSelection(
    { sport, market, selection, home: 'Arsenal', away: 'Chelsea' },
    { status: 'finished', score: { home, away }, ...extra },
  ).status

test('double chance nommée : « Arsenal ou nul » gagne si Arsenal gagne', () => {
  assert.equal(grade('football', 'Double chance', 'Arsenal ou nul', 2, 0), 'won')
  assert.equal(grade('football', 'Double chance', 'Arsenal ou nul', 1, 1), 'won')
  assert.equal(grade('football', 'Double chance', 'Arsenal ou nul', 0, 1), 'lost')
  assert.equal(grade('football', 'Double chance', 'Chelsea ou nul', 0, 1), 'won')
  assert.equal(grade('football', 'Double chance', 'Pas de match nul', 2, 0), 'won')
  assert.equal(grade('football', 'Double chance', 'Pas de match nul', 1, 1), 'lost')
})

test('1X2 : équipe illisible → en attente, jamais « perdu »', () => {
  assert.equal(grade('football', '1X2', 'PSV Eindhoven', 2, 0), 'pending')
  assert.equal(grade('football', '1X2', 'V1', 2, 0), 'won')
  assert.equal(grade('football', '1X2', 'Chelsea', 2, 0), 'lost')
  assert.equal(grade('football', '1X2', 'Match nul', 1, 1), 'won')
})

test('hockey : « Les deux équipes marquent » sous Total buts n’est pas un total', () => {
  assert.equal(grade('hockey', 'Total buts', 'Les deux équipes marquent (Oui)', 4, 2), 'won')
  assert.equal(grade('hockey', 'Total buts', 'Les deux équipes marquent (Oui)', 2, 0), 'lost')
  assert.equal(grade('hockey', 'Total buts', 'Au moins une équipe ne marque pas (Non)', 2, 0), 'won')
  assert.equal(grade('hockey', 'Total', 'Oui', 4, 2), 'won')
  assert.equal(grade('hockey', 'Handicap', 'Score exact 4-2 (EX)', 4, 2), 'won')
  assert.equal(grade('hockey', 'Période', 'Plus de 1.5 buts', 4, 2), 'pending')
})

test('basket : total du match, total d’équipe, écart et mi-temps', () => {
  assert.equal(grade('basketball', 'Total points', 'Moins de 232.5 pts', 110, 100), 'won')
  assert.equal(grade('basketball', 'Total points', 'Chelsea plus de 108.5 pts', 120, 100), 'lost')
  assert.equal(grade('basketball', 'Écart', 'Arsenal par 10 à 14 pts', 112, 100), 'won')
  assert.equal(grade('basketball', 'Écart', 'Arsenal par 10 à 14 pts', 100, 112), 'lost')
  assert.equal(grade('basketball', 'Écart', 'Écart de 1 à 5 pts', 100, 104), 'won')
  // Le premier score partiel est un quart-temps, pas une mi-temps.
  assert.equal(
    grade('basketball', 'Mi-temps', 'Arsenal mène à la mi-temps (MT)', 112, 100, {
      halfScore: { home: 30, away: 20 },
    }),
    'pending',
  )
})

test('volley / tennis : le score est en sets, les points et jeux restent en attente', () => {
  assert.equal(grade('volleyball', 'Total points', 'Plus de 173.5 pts', 3, 1), 'pending')
  assert.equal(grade('volleyball', 'Total', 'Plus de (173.5)', 3, 1), 'pending')
  assert.equal(grade('volleyball', 'Total sets', 'Plus de 3.5 sets', 3, 1), 'won')
  assert.equal(grade('volleyball', 'Vainqueur', 'Arsenal 3-1 (3-1)', 3, 1), 'won')
  assert.equal(grade('volleyball', 'Vainqueur', 'Chelsea 3-1 (3-1)', 1, 3), 'won')
  assert.equal(grade('volleyball', 'Vainqueur', 'Arsenal 3-0 (3-0)', 3, 1), 'lost')
  assert.equal(grade('tennis', 'Total jeux', 'Moins de 29.5 jeux', 2, 1), 'pending')
})

test('handicap : évalué seulement si l’équipe est connue', () => {
  assert.equal(grade('hockey', 'Handicap', 'Chelsea +1.5 (+1.5)', 3, 2), 'won')
  assert.equal(grade('hockey', 'Handicap', 'Chelsea +1.5 (+1.5)', 4, 2), 'lost')
  assert.equal(grade('hockey', 'Handicap', '+1.5', 3, 2), 'pending')
  assert.equal(grade('volleyball', 'Handicap', 'Chelsea remporte au moins 2 sets (+1.5)', 3, 2), 'won')
})

test('football : total de 1re mi-temps', () => {
  const half = { halfScore: { home: 1, away: 0 } }
  assert.equal(grade('football', '1re mi-temps', 'Plus de 0,5 but', 1, 0, half), 'won')
  assert.equal(grade('football', '1re mi-temps', 'Plus de 0,5 but', 1, 0), 'pending')
})

const combo = (over = {}) => ({
  historyId: '2026-12-20|a',
  id: 'a',
  date: '2026-12-20',
  sport: 'football',
  status: 'pending',
  picks: [
    { matchId: 'm1', home: 'Arsenal', away: 'Chelsea', market: '1X2', selection: 'V1', kickoffISO: '2026-12-20T15:00:00Z' },
  ],
  ...over,
})

test('un résultat validé ne repasse jamais en cours quand la source se tait', () => {
  const now = new Date('2026-12-21T02:00:00Z')
  const won = updateHistory({ combos: [combo()] }, { m1: { status: 'finished', score: { home: 2, away: 0 } } }, { now })
  assert.equal(won.combos[0].status, 'won')
  assert.deepEqual(won.combos[0].picks[0].score, { home: 2, away: 0 })
  const later = updateHistory(won, {}, { now: new Date('2026-12-22T02:00:00Z') })
  assert.equal(later.combos[0].status, 'won')
  assert.equal(later.combos[0].settledAt, won.combos[0].settledAt)
})

test('résultats : même affiche à une autre date ignorée, noms allemands rapprochés', () => {
  const result = (day, home, away) => ({
    id: 'x' + day, home, away, status: 'finished', kickoffISO: `${day}T15:30:00Z`, score: { home: 0, away: 3 },
  })
  const noId = combo({ picks: [{ ...combo().picks[0], matchId: 'of-1' }] })
  assert.equal(evaluateCombo(noId, buildResultsMap([result('2026-12-13', 'Arsenal', 'Chelsea')])).status, 'pending')
  assert.equal(evaluateCombo(noId, buildResultsMap([result('2026-12-20', 'Arsenal', 'Chelsea')])).status, 'lost')
  const german = combo({
    picks: [{ matchId: 'of-2', home: 'Borussia Mönchengladbach', away: 'FC Bayern München', market: 'Double chance', selection: 'X2', kickoffISO: '2026-12-20T00:00:00' }],
  })
  assert.equal(
    evaluateCombo(german, buildResultsMap([result('2026-12-20', 'Borussia Mönchengladbach', 'Bayern Munich')])).status,
    'won',
  )
})

test('dates à vérifier : dates des matchs (et veille US), pas dates des combinés', () => {
  const at = (kickoffISO, more = {}) => combo({ picks: [{ ...combo().picks[0], kickoffISO, ...more }] })
  const now = new Date('2027-01-10T08:00:00Z')
  assert.deepEqual(pendingResultDates([at('2027-01-09T00:30:00Z')], { now }), ['2027-01-09', '2027-01-08'])
  assert.deepEqual(pendingResultDates([at('2027-01-09T15:00:00Z')], { now }), ['2027-01-09'])
  assert.deepEqual(pendingResultDates([at('2027-01-12T15:00:00Z')], { now }), [])
  assert.deepEqual(pendingResultDates([at('2026-12-20T15:00:00Z')], { now }), [])
  assert.deepEqual(
    pendingResultDates([at('2027-01-09T15:00:00Z', { matchStatus: 'finished', score: { home: 1, away: 0 } })], { now }),
    [],
  )
})

test('matchs de démonstration : ni archivés, ni affichés', () => {
  const demo = combo({ id: 'demo', historyId: 'demo', picks: [{ ...combo().picks[0], matchId: 'tennis-demo-t1' }] })
  assert.equal(appendHistory({ combos: [] }, [demo, combo()], { date: '2026-12-20' }).combos.length, 1)
  assert.equal(buildLiveDynamicHistory({ archivedCombos: [demo, combo()], todayCombos: [demo] }).combos.length, 1)
})

test('combiné ancien sans résultat : signalé non vérifié', () => {
  assert.equal(isUnverifiedCombo(combo(), new Date('2026-12-21T10:00:00Z')), false)
  assert.equal(isUnverifiedCombo(combo(), new Date('2026-12-25T10:00:00Z')), true)
  assert.equal(isUnverifiedCombo(combo({ status: 'won' }), new Date('2026-12-25T10:00:00Z')), false)
})

const espnEvent = (completed) => ({
  id: '9',
  date: '2026-12-20T00:00Z',
  status: { type: { state: 'post', completed } },
  competitions: [{ competitors: [
    { homeAway: 'home', score: '5', team: { displayName: 'Boston Bruins' } },
    { homeAway: 'away', score: '2', team: { displayName: 'New York Rangers' } },
  ] }],
})

test('résultats nocturnes : NBA, NCAA et NHL demandés à ESPN, matchs reportés exclus', async () => {
  const original = globalThis.fetch
  const urls = []
  let completed = true
  globalThis.fetch = async (url) => {
    urls.push(decodeURIComponent(String(url)))
    const body = /hockey\/nhl/.test(decodeURIComponent(String(url))) ? { events: [espnEvent(completed)] } : { events: [] }
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }
  }
  try {
    const done = await fetchWorldResultsForDates(['2026-12-20'])
    for (const path of ['basketball/nba', 'basketball/mens-college-basketball', 'hockey/nhl']) {
      assert.ok(urls.some((url) => url.includes(path)), path)
    }
    assert.equal(done.matches[0]?.id, 'espn-hockey-9')
    completed = false
    assert.equal((await fetchWorldResultsForDates(['2026-12-20'])).matches.length, 0)
  } finally {
    globalThis.fetch = original
  }
  assert.equal(normalizeEspnEvent(espnEvent(false), { sport: 'hockey', path: 'hockey/nhl', name: 'NHL' }).completed, false)
})

test('combinés du jour : le libellé complet (avec l’équipe) est conservé', () => {
  const prediction = {
    id: 'h1', sport: 'hockey', home: 'Dinamo Minsk', away: 'HC Sochi', kickoffISO: '2026-12-23T16:10:00Z',
    markets: [{ key: 'hcp', pickLabel: 'Handicap', rows: [{ kind: 'prob', label: 'HC Sochi +1.5', value: '+1.5', p: 0.7 }] }],
  }
  const found = candidatesFromPrediction(prediction).find((c) => c.market === 'Handicap')
  assert.equal(found.selection, '+1.5')
  assert.match(found.selectionFull, /HC Sochi/)
  const daily = generateDailyCombos({ hockey: [prediction, { ...prediction, id: 'h2', home: 'A', away: 'HC Sochi' }] }, [])
  const archived = appendHistory({ combos: [] }, daily, { date: '2026-12-23' }).combos
  for (const c of archived) for (const p of c.picks) assert.ok(p.selectionFull, 'selectionFull archivé')
})

test('deux matchs NBA à 3 jours d’écart : l’identifiant différent interdit le rapprochement', () => {
  const nba = combo({
    sport: 'basketball',
    picks: [{ matchId: 'espn-basketball-2', home: 'Miami Heat', away: 'Chicago Bulls', market: 'Total', selection: 'Moins de (232.5)', kickoffISO: '2026-12-24T00:30:00Z' }],
  })
  const played = { id: 'espn-basketball-1', home: 'Miami Heat', away: 'Chicago Bulls', status: 'finished', kickoffISO: '2026-12-22T00:30:00Z', score: { home: 128, away: 122 } }
  assert.equal(evaluateCombo(nba, buildResultsMap([played])).status, 'pending')
  // Autre source, même affiche, mais match à venir bien après : refusé aussi.
  assert.equal(evaluateCombo(nba, buildResultsMap([{ ...played, id: 'tsdb-7' }])).status, 'pending')
})

test('TheSportsDB : seuls les sports et dates utiles sont demandés', async () => {
  const volley = combo({ sport: 'volleyball', picks: [{ ...combo().picks[0], matchId: 'tsdb-5', kickoffISO: '2026-12-20T18:00:00Z' }] })
  const needs = sportsDbNeeds([combo(), volley])
  assert.deepEqual([...needs], ['2026-12-20|volleyball'])
  const original = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(decodeURIComponent(String(url)))
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    await fetchWorldResultsForDates(['2026-12-20', '2026-12-19'], { sportsDbNeeds: needs })
    assert.equal(urls.filter((url) => /eventsday/.test(url)).length, 1)
  } finally {
    globalThis.fetch = original
  }
})

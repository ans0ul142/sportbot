import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { hubTabFor } from '../src/config/navigation.js'
import { FOOTBALL_LEAGUES, kickoffISO, packMatches, parseResults, seasonCode, unpackMatches } from '../src/lib/footballData.js'
import { expectedGoals, fitStrengths } from '../src/lib/footballModel.js'
import { resolveFixture, resolveTeam } from '../src/lib/footballTeams.js'
import { buildMatchSheet, headToHead, roundedPercents, standings } from '../src/lib/matchSheet.js'

const read = (name) => JSON.parse(readFileSync(`public/data/foot/${name}.json`, 'utf8'))
const index = read('index')
const day = (n) => new Date(Date.UTC(2026, 7, 1) + n * 864e5).toISOString().slice(0, 10)

/** Mini-championnat : A est fort, D est faible. */
function season(rounds = 6) {
  const power = { A: 3, B: 2, C: 1, D: 0 }
  const list = []
  let n = 0
  for (let r = 0; r < rounds; r++)
    for (const [home, away] of [['A', 'D'], ['B', 'C'], ['D', 'B'], ['C', 'A'], ['A', 'B'], ['C', 'D']])
      list.push({ date: day(n++), home, away, hg: power[home], ag: power[away], hc: 6, ac: 4, hf: 10, af: 14 })
  return list
}

test('CSV : dates, valeurs absentes et aller-retour compact', () => {
  const csv = '\uFEFFDiv,Date,HomeTeam,AwayTeam,FTHG,FTAG,HF,AF,HxG\nE0,21/12/2026,Chelsea,Aston Villa,0,2,12,24,\nE0,28/12/2026,Leeds,Fulham,,,,,\n'
  const [match, ...rest] = parseResults(csv)
  assert.equal(rest.length, 0)
  assert.deepEqual([match.date, match.ag, match.hf, match.hxg, match.hc], ['2026-12-21', 2, 12, null, null])
  assert.deepEqual(unpackMatches(packMatches([match]))[0], match)
  assert.equal(seasonCode('2026-12-23'), '2627')
  assert.equal(seasonCode('2027-03-01', 1), '2526')
})

test('heure locale convertie en UTC, hiver comme été', () => {
  assert.equal(kickoffISO('2026-12-26', '12:30', 'Europe/London'), '2026-12-26T12:30:00.000Z')
  assert.equal(kickoffISO('2026-12-26', '20:00', 'Europe/Paris'), '2026-12-26T19:00:00.000Z')
  assert.equal(kickoffISO('2026-08-26', '20:00', 'Europe/Paris'), '2026-08-26T18:00:00.000Z')
  assert.equal(kickoffISO('2026-12-26', null, 'Europe/Paris'), null)
})

test('noms d’équipes : bons rapprochements, aucun faux ami', () => {
  const teams = (id) => index.leagues.find((league) => league.id === id).teams
  assert.equal(resolveTeam('Manchester United FC', teams('E0')), 'Man United')
  assert.equal(resolveTeam('Manchester City', teams('E0')), 'Man City')
  assert.equal(resolveTeam('Paris Saint-Germain FC', teams('F1')), 'Paris SG')
  assert.equal(resolveTeam('Paris FC', teams('F1')), 'Paris FC')
  assert.equal(resolveTeam('Dundee United', teams('SC0')), 'Dundee United')
  assert.equal(resolveTeam('Dundee', teams('SC0')), 'Dundee')
  assert.equal(resolveTeam('Willem II Tilburg', teams('N1')), 'Willem II')
  for (const other of ['Porto B', 'Chelsea U21', 'Arsenal Women']) {
    assert.equal(resolveFixture(other, 'Benfica', index.leagues), null)
    assert.equal(resolveTeam(other, [...teams('P1'), ...teams('E0')]), null)
  }
  assert.equal(resolveFixture('Huntly', 'Formartine United', index.leagues), null)
})

test('modèle : l’équipe forte domine et le futur n’est jamais utilisé', () => {
  const matches = season()
  const goals = expectedGoals(fitStrengths(matches), 'A', 'D')
  assert.ok(goals.home > goals.away * 2)
  const future = [...matches, { date: day(99), home: 'A', away: 'D', hg: 0, ag: 9 }]
  assert.deepEqual(fitStrengths(future, { before: day(60) }), fitStrengths(matches, { before: day(60) }))
  assert.equal(expectedGoals(fitStrengths(matches), 'A', 'Inconnue'), null)
})

test('fiche : probabilités cohérentes, fautes incluses, données absentes signalées', () => {
  const sheet = buildMatchSheet({ matches: season(), home: 'A', away: 'D', date: day(60) })
  assert.ok(sheet.ready)
  const { home, draw, away } = sheet.chances
  assert.ok(Math.abs(home + draw + away - 1) < 1e-9)
  assert.ok(Math.abs(sheet.scenarios.reduce((total, s) => total + s.p, 0) - 1) < 1e-9)
  assert.equal(sheet.verdict.leader, 'A')
  const volume = (key) => sheet.volumes.find((item) => item.key === key)
  assert.ok(volume('fouls').available && volume('fouls').total > 15)
  assert.equal(volume('cards').available, false)
  assert.equal(sheet.finalScore, null)
})

test('fiche : refusée quand une équipe a trop peu joué', () => {
  assert.equal(buildMatchSheet({ matches: season(1), home: 'A', away: 'D', date: day(2) }).ready, false)
})

test('classement et face-à-face', () => {
  const table = standings(season(1))
  assert.deepEqual(table.map((row) => row.team), ['A', 'B', 'C', 'D'])
  assert.equal(table[0].points, 9)
  assert.equal(headToHead(season(1), 'D', 'A')[0].winner, 'away')
})

test('données publiées : 13 championnats lisibles, chaque affiche donne une fiche', () => {
  assert.equal(index.leagues.length, FOOTBALL_LEAGUES.length)
  assert.ok(index.modelCheck.total > 200 && index.modelCheck.rate > 45)
  for (const league of index.leagues) {
    const matches = unpackMatches(read(league.id).matches)
    const fixture = index.fixtures.find((f) => f.league === league.id) || { home: league.teams[0], away: league.teams[1], date: '2026-12-26' }
    const sheet = buildMatchSheet({ matches, ...fixture })
    assert.ok(sheet.ready, league.name)
    assert.ok(sheet.volumes.every((item) => item.available), league.name)
  }
})

test('hub Analyse : fiche par défaut, expert pour une analyse à restaurer', () => {
  assert.equal(hubTabFor(''), 'fiche')
  assert.equal(hubTabFor('?tab=live'), 'live')
  assert.equal(hubTabFor('', { analysis: {} }), 'match')
  assert.equal(hubTabFor('?tab=fiche&home=A&away=B', { match: {} }), 'fiche')
})

test('pourcentages affichés : toujours 100 au total', () => {
  assert.deepEqual(roundedPercents([0.305, 0.2701, 0.4249]), [31, 27, 42])
  for (const list of [[1 / 3, 1 / 3, 1 / 3], [0.746, 0.182, 0.072]]) {
    assert.equal(roundedPercents(list).reduce((a, b) => a + b, 0), 100)
  }
})

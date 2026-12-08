/**
 * Tests de l'alimentation multi-sport : sources de ligues, connecteur
 * API-Sports, normalisation, statistiques d'équipe et structure du fichier de
 * prévisions. Aucun appel réseau réel.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  LEAGUE_SOURCES,
  LIVE_FIXTURE_SPORTS,
  apiSportsLeagueId,
  buildApiSportsGamesUrl,
  normalizeApiSportsGame,
  resolveApiSportsKey,
  seasonStartYear,
  supportsLiveFixtures,
} from '../src/lib/api.js'
import { buildSportTeamStats, countPlayableResults } from '../src/lib/sportStats.js'
import { buildPrevisionsDocument, compactPrediction } from '../src/lib/previsionsBuild.js'
import {
  fixturesForSport,
  leagueCountForSport,
  leaguePredictions,
  sportsInPrevisions,
} from '../src/lib/previsions.js'

/* ------------------------------------------------------------------ sources */

test('les ligues basket, hockey et tennis sont branchées sur TheSportsDB', () => {
  assert.deepEqual(
    {
      nba: LEAGUE_SOURCES.nba.thesportsdb,
      euroligue: LEAGUE_SOURCES.euroligue.thesportsdb,
      nhl: LEAGUE_SOURCES.nhl.thesportsdb,
      khl: LEAGUE_SOURCES.khl.thesportsdb,
      atp1000: LEAGUE_SOURCES.atp1000.thesportsdb,
      wta1000: LEAGUE_SOURCES.wta1000.thesportsdb,
    },
    {
      nba: '4387',
      euroligue: '4446',
      nhl: '4380',
      khl: '4419',
      atp1000: '4464',
      wta1000: '4517',
    },
  )

  assert.equal(LEAGUE_SOURCES.nba.sport, 'basketball')
  assert.equal(LEAGUE_SOURCES.nhl.sport, 'hockey')
  assert.equal(LEAGUE_SOURCES.atp1000.sport, 'tennis')
  assert.equal(LEAGUE_SOURCES.superlega.sport, 'volleyball')
})

test('le direct est activé pour les 5 sports', () => {
  assert.deepEqual(LIVE_FIXTURE_SPORTS, [
    'football',
    'basketball',
    'volleyball',
    'tennis',
    'hockey',
  ])
  for (const sport of LIVE_FIXTURE_SPORTS) {
    assert.equal(supportsLiveFixtures(sport), true)
  }
  assert.equal(supportsLiveFixtures('curling'), false)
})

/* --------------------------------------------------------------- API-Sports */

test('la clé API-Sports ne vient que du serveur', () => {
  assert.equal(resolveApiSportsKey({ APISPORTS_KEY: '  secret-key  ' }), 'secret-key')
  assert.equal(resolveApiSportsKey({ APISPORTS_KEY: '   ' }), null)
  assert.equal(resolveApiSportsKey({}), null)
  assert.equal(resolveApiSportsKey({ APISPORTS_KEY: null }), null)
})

test('identifiants de ligue API-Sports et surcharge par variable', () => {
  assert.equal(apiSportsLeagueId('nba', LEAGUE_SOURCES.nba, {}), 12)
  assert.equal(apiSportsLeagueId('nhl', LEAGUE_SOURCES.nhl, {}), 57)
  assert.equal(apiSportsLeagueId('superlega', LEAGUE_SOURCES.superlega, {}), 4)

  assert.equal(apiSportsLeagueId('nba', LEAGUE_SOURCES.nba, { APISPORTS_LEAGUE_NBA: '99' }), 99)
  assert.equal(
    apiSportsLeagueId('ligue-a', LEAGUE_SOURCES['ligue-a'], { APISPORTS_LEAGUE_LIGUE_A: '123' }),
    123,
  )
  assert.equal(apiSportsLeagueId('atp1000', LEAGUE_SOURCES.atp1000, {}), null)
})

test('construction des URLs API-Sports (à venir / résultats)', () => {
  const next = buildApiSportsGamesUrl({
    sport: 'basketball',
    leagueId: 12,
    season: 2026,
    next: 5,
  })
  assert.ok(next.startsWith('https://v1.basketball.api-sports.io/games?'))
  assert.match(next, /league=12/)
  assert.match(next, /season=2026/)
  assert.match(next, /next=5/)

  const last = buildApiSportsGamesUrl({
    sport: 'volleyball',
    leagueId: 4,
    season: 2026,
    last: 10,
  })
  assert.ok(last.startsWith('https://v1.volleyball.api-sports.io/games?'))
  assert.match(last, /last=10/)

  assert.equal(buildApiSportsGamesUrl({ sport: 'tennis', leagueId: 1, season: 2026 }), null)
  assert.equal(buildApiSportsGamesUrl({ sport: 'hockey', leagueId: 0, season: 2026 }), null)
})

test('année de début de saison', () => {
  assert.equal(seasonStartYear(new Date('2026-07-01T00:00:00Z')), 2026)
  assert.equal(seasonStartYear(new Date('2026-12-08T00:00:00Z')), 2026)
  assert.equal(seasonStartYear(new Date('2026-01-15T00:00:00Z')), 2025)
})

const API_GAME = {
  id: 987,
  date: '2026-12-10T19:30:00+00:00',
  league: { id: 12, name: 'NBA', season: 2026, round: 'Regular Season' },
  teams: { home: { name: 'Boston Celtics' }, away: { name: 'New York Knicks' } },
  status: { short: 'NS', long: 'Not Started' },
  scores: { home: { total: null }, away: { total: null } },
}

test('normalisation API-Sports : à venir, terminé, en direct', () => {
  const upcoming = normalizeApiSportsGame(API_GAME, { leagueId: 'nba', sport: 'basketball' })
  assert.equal(upcoming.status, 'upcoming')
  assert.equal(upcoming.source, 'apisports')
  assert.equal(upcoming.sport, 'basketball')
  assert.equal(upcoming.leagueId, 'nba')
  assert.equal(upcoming.home, 'Boston Celtics')
  assert.equal(upcoming.score, null)
  assert.ok(upcoming.kickoffISO)

  const finished = normalizeApiSportsGame(
    {
      ...API_GAME,
      status: { short: 'FT', long: 'Finished' },
      scores: { home: { total: 112 }, away: { total: 104 } },
    },
    { leagueId: 'nba', sport: 'basketball' },
  )
  assert.equal(finished.status, 'finished')
  assert.deepEqual(finished.score, { home: 112, away: 104 })

  const live = normalizeApiSportsGame(
    { ...API_GAME, status: { short: 'Q3', long: 'Third Quarter' } },
    { leagueId: 'nba', sport: 'basketball' },
  )
  assert.equal(live.status, 'live')

  assert.equal(normalizeApiSportsGame({ ...API_GAME, teams: { home: { name: 'A' } } }), null)
  assert.equal(normalizeApiSportsGame(null), null)
})

/* ------------------------------------------------------------- stats équipes */

const RESULTS = [
  { home: 'A', away: 'B', score: { home: 110, away: 100 } },
  { home: 'B', away: 'A', score: { home: 95, away: 105 } },
  { home: 'A', away: 'C', score: { home: 120, away: 115 } },
]

test('moyennes basketball calculées depuis les résultats', () => {
  const stats = buildSportTeamStats('basketball', RESULTS)
  const a = stats.get('A')

  assert.equal(a.played, 3)
  assert.equal(a.wins, 3)
  assert.equal(a.pointsFor, 111.7)
  assert.equal(a.pointsAgainst, 103.3)
  assert.deepEqual(a.last5, ['V', 'V', 'V'])
})

test('moyennes hockey calculées depuis les résultats', () => {
  const stats = buildSportTeamStats('hockey', [
    { home: 'H1', away: 'H2', score: { home: 4, away: 2 } },
    { home: 'H2', away: 'H1', score: { home: 3, away: 3 } },
  ])
  const h1 = stats.get('H1')
  assert.equal(h1.played, 2)
  assert.equal(h1.goalsFor, 3.5)
  assert.equal(h1.goalsAgainst, 2.5)
  assert.equal(h1.wins, 1)
})

test('proxys volleyball et tennis', () => {
  const volley = buildSportTeamStats('volleyball', [
    { home: 'V1', away: 'V2', score: { home: 3, away: 1 } },
    { home: 'V2', away: 'V1', score: { home: 3, away: 2 } },
  ])
  const v1 = volley.get('V1')
  assert.equal(v1.played, 2)
  assert.ok(v1.pointsFor >= 18 && v1.pointsFor <= 25)
  assert.ok(v1.pointsAgainst >= 18 && v1.pointsAgainst <= 25)

  const tennis = buildSportTeamStats('tennis', [
    { home: 'T1', away: 'T2', score: { home: 2, away: 0 } },
    { home: 'T2', away: 'T1', score: { home: 2, away: 1 } },
  ])
  const t1 = tennis.get('T1')
  assert.equal(t1.played, 2)
  assert.ok(t1.servePointsWon >= 45 && t1.servePointsWon <= 80)
  assert.ok(t1.returnPointsWon >= 20 && t1.returnPointsWon <= 55)
  assert.equal(t1.firstServe, 62)
})

test('les résultats sans score sont ignorés', () => {
  const stats = buildSportTeamStats('basketball', [
    { home: 'X', away: 'Y' },
    { home: 'X', away: 'Y', score: { home: null, away: 1 } },
    { home: 'X', away: 'Y', score: { home: 90, away: 80 } },
  ])
  assert.equal(stats.get('X').played, 1)
  assert.equal(countPlayableResults([{ score: { home: 1, away: 2 } }, {}, null]), 1)
  assert.equal(countPlayableResults(undefined), 0)
})

/* ------------------------------------------------------- document prévisions */

const PREDICTION = {
  fixtureId: 'fx-1',
  sport: 'basketball',
  home: 'A',
  away: 'B',
  leagueId: 'nba',
  leagueName: 'NBA',
  kickoffISO: '2026-12-10T20:00:00.000Z',
  probs: { home: 0.62, draw: 0, away: 0.38 },
  expected: { home: 112, away: 106, total: 218, unit: 'points', label: 'Points attendus' },
  confidence: 61,
  marketsCount: 16,
  topPicks: [{ selection: 'Plus de 212,5 pts' }],
}

test('compactPrediction conserve les champs utiles', () => {
  const compact = compactPrediction(PREDICTION)
  assert.equal(compact.fixtureId, 'fx-1')
  assert.equal(compact.sport, 'basketball')
  assert.equal(compact.expected.total, 218)
  assert.equal(compact.marketsCount, 16)
  assert.equal(compact.topPicks, undefined)
  assert.equal(compactPrediction(null), null)
})

test('le document de prévisions contient bySport + compatibilité leagues', () => {
  const doc = buildPrevisionsDocument({
    generatedAt: '2026-12-08T02:10:00.000Z',
    season: '2026-27',
    source: 'test',
    footballLeagues: {
      epl: { name: 'Premier League', playedMatches: 10, fixtures: [{ fixtureId: 'f1' }] },
    },
    sportLeagues: {
      basketball: {
        nba: { name: 'NBA', playedMatches: 8, fixtures: [{ fixtureId: 'b1' }, { fixtureId: 'b2' }] },
      },
      tennis: {
        atp1000: { name: 'ATP', playedMatches: 0, fixtures: [] },
      },
    },
  })

  assert.deepEqual(Object.keys(doc.bySport).sort(), [
    'basketball',
    'football',
    'hockey',
    'tennis',
    'volleyball',
  ])
  assert.equal(doc.leagues.epl.name, 'Premier League')
  assert.equal(doc.leagues.nba, undefined)
  assert.equal(doc.bySport.basketball.leagues.nba.fixtures.length, 2)
  assert.equal(doc.bySport.hockey.leagues && Object.keys(doc.bySport.hockey.leagues).length, 0)
  assert.equal(doc.totals.fixtures, 3)
  assert.equal(doc.totals.leagues, 3)
  assert.deepEqual(doc.totals.bySport, {
    football: 1,
    basketball: 2,
    volleyball: 0,
    tennis: 0,
    hockey: 0,
  })
})

test('lecture des prévisions : nouveau format et ancien format', () => {
  const doc = buildPrevisionsDocument({
    generatedAt: '2026-12-08T02:10:00.000Z',
    season: '2026-27',
    footballLeagues: { epl: { fixtures: [{ fixtureId: 'f1' }] } },
    sportLeagues: {
      basketball: { nba: { fixtures: [{ fixtureId: 'b1' }] } },
      volleyball: { superlega: { fixtures: [{ fixtureId: 'v1' }] } },
    },
  })

  assert.equal(leaguePredictions(doc, 'epl').length, 1)
  assert.equal(leaguePredictions(doc, 'nba', 'basketball').length, 1)
  assert.equal(leaguePredictions(doc, 'nba').length, 1)
  assert.equal(leaguePredictions(doc, 'inconnue').length, 0)
  assert.equal(fixturesForSport(doc, 'basketball').length, 1)
  assert.deepEqual(sportsInPrevisions(doc), ['football', 'basketball', 'volleyball'])
  assert.equal(leagueCountForSport(doc, 'basketball'), 1)

  // Ancien format : uniquement `leagues`.
  const legacy = { leagues: { epl: { fixtures: [{ fixtureId: 'old' }] } } }
  assert.equal(leaguePredictions(legacy, 'epl').length, 1)
  assert.equal(fixturesForSport(legacy, 'football').length, 1)
  assert.deepEqual(sportsInPrevisions(legacy), ['football'])
})

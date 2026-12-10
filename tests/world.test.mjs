/**
 * Tests de la récupération mondiale (5 sports) : normalisation, filtre jeunesse,
 * classement des compétitions et budget de requêtes. Aucun appel réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  WORLD_REQUEST_BUDGET,
  buildWorldRequestPlan,
  competitionTier,
  dateKey,
  isLowInterestFixture,
  normalizeApiSportsFixture,
  normalizeCountry,
  normalizeWorldSportsDbEvent,
  sortWorldFixtures,
  worldDates,
  worldLeagueId,
} from '../src/lib/api.js'

const FOOTBALL_FIXTURE = {
  fixture: {
    id: 9001,
    date: '2026-12-10T18:00:00+00:00',
    venue: { name: 'Emirates Stadium' },
    status: { short: 'NS', long: 'Not Started' },
  },
  league: {
    id: 39,
    name: 'Premier League',
    country: 'England',
    logo: 'https://media.api-sports.io/football/leagues/39.png',
    round: 'Regular Season - 15',
  },
  teams: {
    home: { name: 'Arsenal', logo: 'https://media.api-sports.io/teams/42.png' },
    away: { name: 'Chelsea', logo: 'https://media.api-sports.io/teams/49.png' },
  },
  goals: { home: null, away: null },
}

test('dateKey / worldDates : aujourd’hui et demain', () => {
  const now = new Date(2026, 11, 9, 12, 0, 0)
  assert.equal(dateKey(now), '2026-12-09')
  assert.deepEqual(worldDates(now), ['2026-12-09', '2026-12-10'])
})

test('normalisation d’un match API-Sports football', () => {
  const match = normalizeApiSportsFixture(FOOTBALL_FIXTURE)

  assert.equal(match.sport, 'football')
  assert.equal(match.source, 'apisports')
  assert.equal(match.leagueName, 'Premier League')
  assert.equal(match.country, 'Angleterre')
  assert.equal(match.leagueBadge, FOOTBALL_FIXTURE.league.logo)
  assert.equal(match.homeBadge, FOOTBALL_FIXTURE.teams.home.logo)
  assert.equal(match.status, 'upcoming')
  assert.equal(match.score, null)
  assert.equal(match.venue, 'Emirates Stadium')
  assert.match(match.kickoffISO, /^2026-12-10T18:00:00\.000Z$/)
  assert.match(match.leagueId, /^apisports-football-/)
})

test('un score API-Sports rend le match terminé', () => {
  const match = normalizeApiSportsFixture({
    ...FOOTBALL_FIXTURE,
    fixture: { ...FOOTBALL_FIXTURE.fixture, status: { short: 'FT' } },
    goals: { home: 2, away: 1 },
  })
  assert.equal(match.status, 'finished')
  assert.deepEqual(match.score, { home: 2, away: 1 })
})

test('normalisation TheSportsDB mondiale : sport, pays, compétition, logo', () => {
  const match = normalizeWorldSportsDbEvent(
    {
      idEvent: '123',
      strTimestamp: '2026-12-10T20:00:00',
      strLeague: 'La Liga',
      strLeagueBadge: 'https://r2.thesportsdb.com/liga.png',
      strCountry: 'Spain',
      strSport: 'Soccer',
      strHomeTeam: 'Real Madrid',
      strAwayTeam: 'Barcelona',
      strHomeTeamBadge: 'https://r2.thesportsdb.com/real.png',
      strAwayTeamBadge: 'https://r2.thesportsdb.com/barca.png',
      strVenue: 'Bernabéu',
      strStatus: 'NS',
    },
    'football',
  )

  assert.equal(match.sport, 'football')
  assert.equal(match.country, 'Espagne')
  assert.equal(match.leagueName, 'La Liga')
  assert.equal(match.leagueBadge, 'https://r2.thesportsdb.com/liga.png')
  assert.match(match.leagueId, /^thesportsdb-football-/)
})

test('pays normalisés de façon lisible', () => {
  assert.equal(normalizeCountry('USA'), 'États-Unis')
  assert.equal(normalizeCountry('england'), 'Angleterre')
  assert.equal(normalizeCountry(''), 'International')
  assert.equal(normalizeCountry(null), 'International')
})

test('filtre jeunesse, U19, réserves et académies', () => {
  assert.equal(isLowInterestFixture({ leagueName: 'U19 Premier League' }), true)
  assert.equal(isLowInterestFixture({ leagueName: 'Reserve League' }), true)
  assert.equal(isLowInterestFixture({ leagueName: 'NBA Academy' }), true)
  assert.equal(isLowInterestFixture({ home: 'Arsenal U21', away: 'Chelsea' }), true)
  assert.equal(
    isLowInterestFixture({ leagueName: 'Premier League', home: 'Arsenal', away: 'Chelsea' }),
    false,
  )
})

test('les grandes compétitions passent avant le reste du monde', () => {
  const matches = [
    { id: 'mex', leagueName: 'Liga MX', country: 'Mexique', kickoffISO: '2026-12-10T20:00:00Z' },
    { id: 'pl', leagueName: 'Premier League', country: 'Angleterre', kickoffISO: '2026-12-10T18:00:00Z' },
    { id: 'ucl', leagueName: 'UEFA Champions League', country: 'Europe', kickoffISO: '2026-12-10T21:00:00Z' },
    { id: 'aus', leagueName: 'A-League', country: 'Australie', kickoffISO: '2026-12-10T09:00:00Z' },
  ]

  assert.equal(competitionTier(matches[1]), 0)
  assert.equal(competitionTier(matches[3]), 1)
  assert.deepEqual(
    sortWorldFixtures(matches).map((match) => match.id),
    ['pl', 'ucl', 'aus', 'mex'],
  )
})

test('le plan de requêtes mondiales reste sous 15 par jour', () => {
  const dates = ['2026-12-10', '2026-12-11']
  const withKey = buildWorldRequestPlan({ hasApiKey: true, dates })
  const withoutKey = buildWorldRequestPlan({ hasApiKey: false, dates })

  assert.equal(WORLD_REQUEST_BUDGET, 14, 'strictement moins de 15 requêtes')
  assert.equal(withKey.primary.length, 10, '8 API-Sports + 2 TheSportsDB tennis')
  assert.equal(withKey.primary.filter((item) => item.provider === 'apisports').length, 8)
  assert.equal(withKey.fallbackBudget, 4)
  assert.ok(withKey.primary.length + withKey.fallbackBudget < 15)

  assert.equal(withoutKey.primary.length, 10, '5 sports × 2 jours TheSportsDB')
  assert.equal(withoutKey.primary.filter((item) => item.provider === 'thesportsdb').length, 10)
  assert.ok(withoutKey.primary.length < 15)
})

test('worldLeagueId reste stable et lisible', () => {
  const id = worldLeagueId('apisports', 'football', { id: 39, name: 'Premier League' })
  assert.equal(id, 'apisports-football-39')
  assert.match(worldLeagueId('thesportsdb', 'hockey', { name: 'Ligue Magnus' }), /^thesportsdb-hockey-ligue-magnus$/)
})

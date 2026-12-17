/**
 * Tests de la récupération mondiale (5 sports) : normalisation, filtre jeunesse,
 * classement des compétitions et budget de requêtes. Aucun appel réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  WORLD_REQUEST_BUDGET,
  buildWorldRequestPlan,
  competitionTier,
  createBudgetTracker,
  dateKey,
  fetchWorldResultsForDates,
  isLowInterestFixture,
  normalizeApiSportsFixture,
  normalizeCountry,
  normalizeEspnEvent,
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
  assert.deepEqual(worldDates(now, 3), ['2026-12-09', '2026-12-10', '2026-12-11'])
})

test('plan multi-jours : football limité à 2 jours, autres sports à 3 jours', () => {
  const dates = ['2026-12-10', '2026-12-11', '2026-12-12']
  const plan = buildWorldRequestPlan({ dates })
  const third = dates[2]
  assert.equal(plan.primary.filter((item) => item.date === third && item.sport === 'football').length, 0)
  assert.ok(plan.primary.some((item) => item.date === third && item.sport === 'basketball'))
  assert.ok(plan.primary.some((item) => item.date === third && item.sport === 'hockey'))
  assert.equal(plan.primary.filter((item) => item.sport === 'football').length, 27 * 2 + 2)
  assert.equal(plan.primary.filter((item) => item.provider === 'thesportsdb').length, 14)
  assert.ok(plan.primary.length + plan.fallbackBudget <= WORLD_REQUEST_BUDGET)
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

test('normalisation ESPN : score, statut et métadonnées de compétition', () => {
  const event = {
    id: '401',
    uid: 's:600~l:700~e:401',
    date: '2026-12-10T20:00Z',
    status: { type: { state: 'in' }, displayClock: "67'" },
    competitions: [
      {
        competitors: [
          {
            homeAway: 'home',
            score: '1',
            team: { displayName: 'Arsenal', logo: 'https://a.espncdn.com/arsenal.png' },
          },
          {
            homeAway: 'away',
            score: '0',
            team: { displayName: 'Chelsea', logo: 'https://a.espncdn.com/chelsea.png' },
          },
        ],
        venue: { fullName: 'Emirates Stadium' },
      },
    ],
  }
  const source = { sport: 'football', path: 'soccer/all', name: 'Football mondial', country: 'International' }
  const league = { id: 700, name: 'English Premier League', country: 'England', logos: [{ href: 'https://a.espncdn.com/pl.png' }] }
  const match = normalizeEspnEvent(event, source, league)

  assert.equal(match.sport, 'football')
  assert.equal(match.source, 'espn')
  assert.equal(match.leagueName, 'English Premier League')
  assert.equal(match.country, 'Angleterre')
  assert.equal(match.leagueBadge, 'https://a.espncdn.com/pl.png')
  assert.equal(match.status, 'live')
  assert.deepEqual(match.score, { home: 1, away: 0 })
  assert.equal(match.home, 'Arsenal')
  assert.equal(match.venue, 'Emirates Stadium')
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

test('le plan de requêtes mondiales ESPN + TheSportsDB reste borné', () => {
  const dates = ['2026-12-10', '2026-12-11']
  const plan = buildWorldRequestPlan({ dates })

  assert.equal(WORLD_REQUEST_BUDGET, 120)
  assert.equal(plan.primary.length, 74, '32 sources ESPN + 5 sports TSDB × 2 jours')
  assert.equal(plan.primary.filter((item) => item.provider === 'espn').length, 64)
  assert.equal(plan.primary.filter((item) => item.provider === 'thesportsdb').length, 10)
  assert.equal(plan.fallbackBudget, 46)
  assert.ok(plan.primary.length + plan.fallbackBudget <= WORLD_REQUEST_BUDGET)
})

test('worldLeagueId reste stable et lisible', () => {
  const id = worldLeagueId('apisports', 'football', { id: 39, name: 'Premier League' })
  assert.equal(id, 'apisports-football-39')
  assert.match(worldLeagueId('thesportsdb', 'hockey', { name: 'Ligue Magnus' }), /^thesportsdb-hockey-ligue-magnus$/)
})

test('createBudgetTracker partage le budget entre les flux ESPN/TheSportsDB', () => {
  const tracker = createBudgetTracker({ limit: 2, used: 1 })
  assert.equal(tracker.remaining, 1)
  assert.equal(tracker.take('ESPN', 'football', '2026-12-16'), true)
  assert.equal(tracker.used, 1)
  assert.equal(tracker.take('TheSportsDB', 'football', '2026-12-16'), false)
  assert.equal(tracker.used, 1)
  assert.match(tracker.attempts[0], /budget quotidien 120 atteint/)
  assert.deepEqual(tracker.snapshot().requests, 1)
})

test('fetchWorldResultsForDates utilise le gestionnaire de budget partagé', async () => {
  const source = await readFile(new URL('../src/lib/api.js', import.meta.url), 'utf8')
  const start = source.indexOf('export async function fetchWorldResultsForDates')
  const end = source.indexOf('export async function fetchWorldMatches', start)
  const fn = source.slice(start, end)
  assert.match(fn, /createBudgetTracker/)
  assert.match(fn, /tracker\.take/)
  assert.doesNotMatch(fn, /\btakeBudget\(/)
})

test('fetchWorldResultsForDates s’exécute sans ReferenceError avec fetch mocké', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () =>
    new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  try {
    const result = await fetchWorldResultsForDates(['2026-12-16'])
    assert.equal(result.requests, 6)
    assert.ok(Array.isArray(result.matches))
    assert.ok(Array.isArray(result.attempts))
  } finally {
    globalThis.fetch = original
  }
})

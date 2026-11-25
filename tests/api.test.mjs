/**
 * Tests de la couche réseau — aucune requête n'est faite ici :
 * on vérifie la normalisation et la sélection, qui sont des fonctions pures.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  currentSeason,
  normalizeOpenFootballMatch,
  normalizeSportsDbEvent,
  selectRelevantFixtures,
} from '../src/lib/api.js'

const sportsDbEvent = {
  idEvent: '2494118',
  strTimestamp: '2026-11-27T20:00:00',
  strLeague: 'English Premier League',
  strLeagueBadge: 'https://r2.thesportsdb.com/league.png',
  strHomeTeam: 'Nottingham Forest',
  strAwayTeam: 'Chelsea',
  strHomeTeamBadge: 'https://r2.thesportsdb.com/home.png',
  strAwayTeamBadge: 'https://r2.thesportsdb.com/away.png',
  strVenue: 'City Ground',
  intRound: '12',
  intHomeScore: null,
  intAwayScore: null,
  strStatus: 'NS',
}

test('TheSportsDB : un match à venir est normalisé', () => {
  const m = normalizeSportsDbEvent(sportsDbEvent, 'epl')
  assert.equal(m.home, 'Nottingham Forest')
  assert.equal(m.away, 'Chelsea')
  assert.equal(m.status, 'upcoming')
  assert.equal(m.venue, 'City Ground')
  assert.equal(m.score, null)
  assert.equal(m.odds, null)
  assert.equal(m.homeBadge, 'https://r2.thesportsdb.com/home.png')
  assert.match(m.kickoffISO, /^2026-11-27T20:00:00\.000Z$/)
  assert.equal(m.kickoff, '20:00')
})

test('TheSportsDB : un score renseigné rend le match terminé', () => {
  const m = normalizeSportsDbEvent(
    { ...sportsDbEvent, intHomeScore: '2', intAwayScore: '1', strStatus: 'FT' },
    'epl',
  )
  assert.equal(m.status, 'finished')
  assert.deepEqual(m.score, { home: 2, away: 1 })
})

test('TheSportsDB : un match en cours reste « live »', () => {
  const m = normalizeSportsDbEvent({ ...sportsDbEvent, strStatus: '2H' }, 'epl')
  assert.equal(m.status, 'live')
})

test('TheSportsDB : une entrée incomplète est rejetée', () => {
  assert.equal(normalizeSportsDbEvent({ strHomeTeam: 'A' }, 'epl'), null)
  assert.equal(normalizeSportsDbEvent(null, 'epl'), null)
})

test('OpenFootball : match futur sans score', () => {
  const m = normalizeOpenFootballMatch(
    { round: 'Matchday 12', date: '2026-11-28', time: '15:00', team1: 'Arsenal FC', team2: 'Chelsea FC' },
    'epl',
    'English Premier League 2026/27',
  )
  assert.equal(m.status, 'upcoming')
  assert.equal(m.score, null)
  assert.equal(m.kickoff, '15:00')
  assert.equal(m.round, '12')
  assert.equal(m.source, 'openfootball')
  assert.equal(m.leagueName, 'English Premier League 2026/27')
})

test('OpenFootball : match joué avec score', () => {
  const m = normalizeOpenFootballMatch(
    { date: '2026-08-21', time: '20:00', team1: 'Arsenal FC', team2: 'Coventry City FC', score: { ft: [3, 0] } },
    'epl',
    'PL',
  )
  assert.equal(m.status, 'finished')
  assert.deepEqual(m.score, { home: 3, away: 0 })
})

test('OpenFootball : entrée incomplète rejetée', () => {
  assert.equal(normalizeOpenFootballMatch({ date: '2026-01-01' }, 'epl', 'PL'), null)
})

test('la saison courante suit le calendrier européen', () => {
  assert.equal(currentSeason(new Date('2026-11-25T12:00:00Z')), '2026-27')
  assert.equal(currentSeason(new Date('2026-03-01T12:00:00Z')), '2025-26')
  assert.equal(currentSeason(new Date('2027-07-01T12:00:00Z')), '2027-28')
})

test('la sélection ignore les matchs terminés et les anciens', () => {
  const now = Date.now()
  const iso = (offsetHours) => new Date(now + offsetHours * 3600e3).toISOString()
  const list = [
    { id: 'passe', status: 'upcoming', kickoffISO: iso(-48) },
    { id: 'termine', status: 'finished', kickoffISO: iso(-2) },
    { id: 'bientot', status: 'upcoming', kickoffISO: iso(5) },
    { id: 'plus-tard', status: 'upcoming', kickoffISO: iso(30) },
    { id: 'en-cours', status: 'live', kickoffISO: iso(-1) },
  ]
  const selected = selectRelevantFixtures(list, 10)
  assert.deepEqual(selected.map((m) => m.id), ['en-cours', 'bientot', 'plus-tard'])
})

test('la sélection respecte la limite demandée', () => {
  const now = Date.now()
  const list = Array.from({ length: 20 }, (_, i) => ({
    id: String(i),
    status: 'upcoming',
    kickoffISO: new Date(now + (i + 1) * 3600e3).toISOString(),
  }))
  assert.equal(selectRelevantFixtures(list, 5).length, 5)
  assert.equal(selectRelevantFixtures(list, 5)[0].id, '0')
})

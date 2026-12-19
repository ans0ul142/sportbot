import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  CONTINENT_ALL,
  buildCascadeOptions,
  resolveContinent,
} from '../src/lib/matchCascade.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const soccerMatches = [
  {
    id: 'e1', sport: 'football', home: 'Arsenal', away: 'Brentford',
    leagueName: 'Premier League', leagueId: 'epl', country: 'Angleterre',
  },
  {
    id: 'e2', sport: 'football', home: 'Chelsea', away: 'Arsenal',
    leagueName: 'Premier League', leagueId: 'epl', country: 'Angleterre',
  },
  {
    id: 'e3', sport: 'football', home: 'Liverpool', away: 'Chelsea',
    leagueName: 'Premier League', leagueId: 'epl', country: 'Angleterre',
  },
  {
    id: 'e4', sport: 'football', home: 'Brentford', away: 'Liverpool',
    leagueName: 'Premier League', leagueId: 'epl', country: 'Angleterre',
  },
  {
    id: 'e5', sport: 'football', home: 'Real Madrid', away: 'Sevilla',
    leagueName: 'La Liga', leagueId: 'liga', country: 'Espagne',
  },
  {
    id: 'c1', sport: 'football', home: 'Égypte', away: 'Maroc',
    leagueName: 'CAN', country: 'Afrique',
  },
  {
    id: 'ci1', sport: 'football', home: 'ASEC Mimosas', away: 'Stade Malien',
    leagueName: 'Ligue 1 Côte d’Ivoire', country: "Côte d'Ivoire",
  },
  {
    id: 'u1', sport: 'football', home: 'Arsenal', away: 'Real Madrid',
    leagueName: 'Ligue des Champions', country: 'Europe',
  },
  {
    id: 'b1', sport: 'football', home: 'Flamengo', away: 'Palmeiras',
    leagueName: 'Brasileirão', leagueId: 'brasileirao', country: 'Brésil',
  },
  {
    id: 'a1', sport: 'football', home: 'Urawa Reds', away: 'Vissel Kobe',
    leagueName: 'J1 League', country: 'Japon',
  },
  {
    id: 'o1', sport: 'football', home: 'Sydney FC', away: 'Melbourne City',
    leagueName: 'A-League', country: 'Australie',
  },
  {
    id: 'basket1', sport: 'basketball', home: 'Boston Celtics', away: 'New York Knicks',
    leagueName: 'NBA', leagueId: 'nba', country: 'États-Unis',
  },
]

test('resolveContinent : compétitions internationales, continents et pays', () => {
  for (const international of [
    'Ligue des Champions', 'Champions League', 'Coupe du Monde', 'World Cup',
    'CAN', 'AFCON', 'Euro', 'Copa América', 'Nations League',
    'Europa League', 'Conference League', 'CAF Champions', 'CAF Confederation',
    'AFC Champions', 'Libertadores', 'Sudamericana', 'ATP Masters 1000',
    'WTA 1000', 'Davis Cup', 'Olympics', 'International Friendly',
  ]) {
    assert.equal(
      resolveContinent({ leagueName: international }),
      'International',
      `${international} doit être International`,
    )
  }

  assert.equal(resolveContinent({ leagueName: 'Premier League', country: 'Angleterre' }), 'Europe')
  assert.equal(resolveContinent({ leagueName: 'Ligue 1', country: 'France' }), 'Europe')
  assert.equal(resolveContinent({ leagueName: 'Brasileirão', country: 'Brésil' }), 'Amériques')
  assert.equal(resolveContinent({ leagueName: 'Liga MX', country: 'Mexique' }), 'Amériques')
  assert.equal(resolveContinent({ leagueName: 'Ligue 1 Côte d’Ivoire', country: "Côte d'Ivoire" }), 'Afrique')
  assert.equal(resolveContinent({ leagueName: 'J1 League', country: 'Japon' }), 'Asie')
  assert.equal(resolveContinent({ leagueName: 'A-League', country: 'Australie' }), 'Océanie')

  assert.equal(resolveContinent({ leagueId: 'epl' }), 'Europe')
  assert.equal(resolveContinent({ leagueId: 'brasileirao' }), 'Amériques')
  assert.equal(resolveContinent({ leagueId: 'nba' }), 'Amériques')
  assert.equal(resolveContinent({ leagueId: 'can' }), 'International')
  assert.equal(resolveContinent({ leagueId: 'atp1000' }), 'International')
  assert.equal(resolveContinent({ country: 'Afrique du Sud' }), 'Afrique')
  assert.equal(resolveContinent({ country: 'Amérique du Nord' }), 'Amériques')
  assert.equal(resolveContinent({ country: 'Japon' }), 'Asie')
})

test('cascade : continents disponibles, International inclus, compétitions filtrées', () => {
  const all = buildCascadeOptions(soccerMatches, 'football', CONTINENT_ALL)
  assert.equal(all.continents[0], CONTINENT_ALL)
  for (const continent of ['Afrique', 'Europe', 'Amériques', 'Asie', 'Océanie', 'International']) {
    assert.ok(all.continents.includes(continent), `continent manquant : ${continent}`)
  }

  const europe = buildCascadeOptions(soccerMatches, 'football', 'Europe')
  assert.ok(europe.competitions.includes('Premier League'))
  assert.ok(europe.competitions.includes('La Liga'))
  assert.ok(!europe.competitions.includes('CAN'))
  assert.ok(!europe.competitions.includes('Ligue des Champions'))
  assert.ok(!europe.competitions.includes('Brasileirão'))
  assert.ok(!europe.competitions.includes('J1 League'))

  const africa = buildCascadeOptions(soccerMatches, 'football', 'Afrique')
  assert.ok(africa.competitions.includes('Ligue 1 Côte d’Ivoire'))
  assert.ok(!africa.competitions.includes('Premier League'))

  const international = buildCascadeOptions(soccerMatches, 'football', 'International')
  assert.ok(international.competitions.includes('Ligue des Champions'))
  assert.ok(international.competitions.includes('CAN'))
  assert.ok(!international.competitions.includes('Premier League'))

  const americas = buildCascadeOptions(soccerMatches, 'football', 'Amériques')
  assert.ok(americas.competitions.includes('Brasileirão'))

  const asia = buildCascadeOptions(soccerMatches, 'football', 'Asie')
  assert.ok(asia.competitions.includes('J1 League'))

  const oceania = buildCascadeOptions(soccerMatches, 'football', 'Océanie')
  assert.ok(oceania.competitions.includes('A-League'))

  // Le sport basketball ne doit pas voir les compétitions de football.
  const basketball = buildCascadeOptions(soccerMatches, 'basketball', CONTINENT_ALL)
  assert.ok(basketball.competitions.includes('NBA'))
  assert.ok(!basketball.competitions.includes('Premier League'))
})

test('cascade : listes par défaut Domicile/Extérieur puis sélection Domicile → Extérieur', () => {
  const base = buildCascadeOptions(
    soccerMatches, 'football', 'Europe', 'Premier League', '', '',
  )
  assert.deepEqual(base.homeOptionValues, ['Arsenal', 'Chelsea', 'Liverpool', 'Brentford'])
  assert.deepEqual(base.awayOptionValues, ['Brentford', 'Arsenal', 'Chelsea', 'Liverpool'])
  assert.equal(base.homeGroups[0].label, 'Équipes jouant à domicile')
  assert.ok(base.awayOptionValues.includes('Brentford'))
  assert.ok(base.awayOptionValues.includes('Chelsea'))

  // Domicile = Arsenal : Brentford (adversaire programmé à l'extérieur) en tête.
  const homeFirst = buildCascadeOptions(
    soccerMatches, 'football', 'Europe', 'Premier League', 'Arsenal', '',
  )
  assert.deepEqual(homeFirst.awayOptionValues, ['Brentford', 'Chelsea', 'Liverpool'])
  assert.equal(homeFirst.awayGroups[0].label, 'Matchs programmés contre Arsenal')
  assert.deepEqual(
    homeFirst.awayGroups[0].options.map((item) => item.value),
    ['Brentford'],
  )
  assert.ok(
    homeFirst.awayGroups[1].options.every((item) => item.value !== 'Arsenal'),
  )
  assert.ok(!homeFirst.awayOptionValues.includes('Arsenal'))
  assert.equal(homeFirst.matchedFixture, null)
})

test('cascade : sélection Extérieur → Domicile priorisé et matchedFixture automatique', () => {
  const awayFirst = buildCascadeOptions(
    soccerMatches, 'football', 'Europe', 'Premier League', '', 'Arsenal',
  )
  assert.deepEqual(awayFirst.homeOptionValues, ['Chelsea', 'Brentford', 'Liverpool'])
  assert.equal(awayFirst.homeGroups[0].label, 'Matchs programmés face à Arsenal')
  assert.deepEqual(
    awayFirst.homeGroups[0].options.map((item) => item.value),
    ['Chelsea'],
  )
  assert.ok(awayFirst.homeGroups[1].options.every((item) => item.value !== 'Arsenal'))
  assert.ok(!awayFirst.homeOptionValues.includes('Arsenal'))

  const matched = buildCascadeOptions(
    soccerMatches, 'football', 'Europe', 'Premier League', 'Chelsea', 'Arsenal',
  )
  assert.equal(matched.matchedFixture?.id, 'e2')
  assert.equal(matched.matchedFixture?.home, 'Chelsea')
  assert.equal(matched.matchedFixture?.away, 'Arsenal')

  const noMatch = buildCascadeOptions(
    soccerMatches, 'football', 'Europe', 'Premier League', 'Arsenal', 'Chelsea',
  )
  assert.equal(noMatch.matchedFixture, null)

  // La CAN est bien dans International et le match réel est retrouvé.
  const can = buildCascadeOptions(
    soccerMatches, 'football', 'International', 'CAN', 'Égypte', 'Maroc',
  )
  assert.equal(can.matchedFixture?.id, 'c1')
})

test('Analyse.jsx : carte Monde avec zone, cascade 3 listes et préremplissage auto', async () => {
  const analyse = await read('src/pages/Analyse.jsx')
  assert.match(analyse, /buildCascadeOptions/)
  assert.match(analyse, /resolveContinent/)
  assert.match(analyse, /CONTINENT_ALL/)
  assert.match(analyse, /title="Monde"/)
  assert.match(analyse, /Continent \/ Zone/)
  assert.match(analyse, /cascade\.continents\.map/)
  assert.match(analyse, /cascade\.competitions\.map/)
  assert.match(analyse, /cascade\.homeGroups\.map/)
  assert.match(analyse, /cascade\.awayGroups\.map/)
  assert.match(analyse, /handleHomeSelect/)
  assert.match(analyse, /handleAwaySelect/)
  assert.match(analyse, /matchedFixture/)
  assert.match(analyse, /Saisie libre…/)
  assert.match(analyse, /formatKickoffInUserTimezone/)
  assert.doesNotMatch(analyse, /title="Matchs mondiaux"/)

  const helper = await read('src/lib/matchCascade.js')
  assert.match(helper, /export function resolveContinent/)
  assert.match(helper, /export function buildCascadeOptions/)
  assert.match(helper, /Matchs programmés contre/)
  assert.match(helper, /Matchs programmés face à/)
})

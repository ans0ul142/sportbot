import test from 'node:test'
import assert from 'node:assert/strict'

import { competitionsForSport, leaguesBySport } from '../src/data/leagues.js'
import { SPORT_IDS } from '../src/data/sports.js'

test('catalogue mondial fusionné avec les compétitions du jour', () => {
  const football = competitionsForSport('football', ['Compétition du jour'])
  assert.ok(football.includes('Compétition du jour'))
  assert.ok(football.includes('Ligue des Champions'))
  assert.ok(football.includes('CAF Champions League'))
  assert.ok(football.includes('Brasileirão'))
  assert.ok(football.includes('AFC Champions League'))
  assert.equal(new Set(football).size, football.length)
})

test('chaque sport dispose d’un catalogue non vide', () => {
  for (const sport of SPORT_IDS) {
    const names = competitionsForSport(sport)
    assert.ok(names.length > 0, `${sport} : catalogue vide`)
    assert.ok(leaguesBySport(sport).length > 0)
  }
})

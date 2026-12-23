import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { BETTOR_PROFILES, followedLeagueNames, profileLabel } from '../src/config/preferences.js'
import { buildCustomPicks, matchesForPreferences } from '../src/lib/realCandidates.js'

const match = (home, leagueName, day) => ({
  id: home, sport: 'football', home, away: `${home} B`, leagueName, kickoffISO: `2026-12-${day}T15:00:00Z`,
  prediction: { sport: 'football', expectedGoals: { homeGoals: 1.6, awayGoals: 1.1 } },
})
const matches = [
  match('A', 'Serie A', 26), match('B', 'Serie A', 27), match('C', 'La Liga', 26),
  match('D', 'La Liga', 27), match('Inter Milan', 'Serie A', 28), match('Inter Milan', 'Serie A', 30),
]
const rule = { picks: 3, threshold: 0.55, targetOdds: 1.7 }

test('libellés lisibles, jamais les codes internes', () => {
  assert.equal(profileLabel('audacieux'), 'Audacieux')
  assert.equal(profileLabel(null), 'Équilibré')
  assert.equal(BETTOR_PROFILES.length, 3)
  assert.deepEqual(followedLeagueNames(['liga', 'nba'], 'football'), ['La Liga'])
  assert.deepEqual(followedLeagueNames([], 'football'), [])
})

test('compétitions suivies d’abord, complétées s’il manque des matchs', () => {
  const picks = buildCustomPicks(matches, rule, 0, { leagues: ['La Liga'] })
  assert.equal(picks.length, 3)
  assert.deepEqual(new Set(picks.slice(0, 2).map((pick) => pick.leagueName)), new Set(['La Liga']))
})

test('club préféré : son prochain match toujours présent, même en régénérant', () => {
  for (const seed of [0, 1, 2]) {
    const [first] = buildCustomPicks(matches, rule, seed, { club: 'Internazionale' })
    assert.equal(first.home, 'Inter Milan')
    assert.match(first.kickoffISO, /12-28/)
  }
})

test('profil : préférences modifiables sur place', () => {
  const page = readFileSync('src/pages/Profile.jsx', 'utf8')
  assert.match(page, /<PreferencesEditor value=\{onboarding\} onChange=\{updateOnboarding\} \/>/)
})

test('trêve : mes compétitions et mon club sont cherchés plus loin que les autres', () => {
  const far = (home, league) => ({ ...match(home, league, 26).prediction, fixtureId: home, home, away: `${home} B`, leagueName: league, kickoffISO: '2027-01-02T15:00:00Z' })
  const previsions = { bySport: { football: { leagues: { a: { fixtures: [far('E', 'La Liga'), far('F', 'Serie A'), far('Paris SG', 'Ligue 1')] } } } } }
  const now = Date.parse('2026-12-23T12:00:00Z')
  const names = (choices) => matchesForPreferences(previsions, { sport: 'football', now, ...choices }).map((item) => item.home).sort()
  assert.deepEqual(names({}), [])
  assert.deepEqual(names({ leagues: ['La Liga'], club: 'Paris Saint-Germain' }), ['E', 'Paris SG'])
})

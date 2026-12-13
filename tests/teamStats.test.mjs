import test from 'node:test'
import assert from 'node:assert/strict'

import {
  estimateMatchStats,
  estimateSportMatchStats,
  estimateTeamStats,
  findTeamProfile,
  normalizeTeamProfile,
  profileToFormStats,
  teamProfileSummary,
} from '../src/lib/teamStats.js'
import { analyzeWorldMatch } from '../src/lib/strategyBoard.js'

test('estimation différenciée et reproductible des profils', () => {
  const arsenal = estimateTeamStats({
    team: 'Arsenal',
    opponent: 'Chelsea',
    competition: 'Premier League',
  })
  const chelsea = estimateTeamStats({
    team: 'Chelsea',
    opponent: 'Arsenal',
    competition: 'Premier League',
  })
  const arsenal2 = estimateTeamStats({
    team: 'Arsenal',
    opponent: 'Chelsea',
    competition: 'Premier League',
  })

  assert.deepEqual(arsenal, arsenal2)
  assert.notEqual(arsenal.goalsFor, chelsea.goalsFor)
  assert.ok(arsenal.goalsFor > 0.2 && arsenal.goalsFor < 4.5)
  assert.ok(arsenal.xg > 0)
  assert.ok(arsenal.corners > 0)
  assert.equal(arsenal.source, 'estimate')
})

test('normalisation et conversion vers le formulaire', () => {
  const profile = normalizeTeamProfile({
    goalsForPerMatch: 1.8,
    goalsAgainstPerMatch: 0.9,
    shots: 15,
    shotsOnTarget: 6,
    corners: 6,
    foulsCommitted: 11,
    foulsWon: 12,
    over25: 0.58,
    btts: 0.61,
  })
  const stats = profileToFormStats(profile)

  assert.equal(stats.goalsFor, 1.8)
  assert.equal(stats.goalsAgainst, 0.9)
  assert.equal(stats.shots, 15)
  assert.equal(stats.corners, 6)
  assert.equal(profile.over25, 0.58)
  assert.equal(profile.played, 6)
  assert.equal(teamProfileSummary(profile).source, 'estimate')
})

test('estimateMatchStats et recherche par nom', () => {
  const match = estimateMatchStats({
    home: 'Côte d’Ivoire',
    away: 'Sénégal',
    competition: 'Ligue 1 Côte d’Ivoire',
  })
  assert.ok(match.stats.home.goalsFor > 0)
  assert.ok(match.stats.away.goalsAgainst > 0)
  assert.notDeepEqual(match.stats.home, match.stats.away)

  const profiles = { "Cote d'Ivoire": match.profiles.home }
  assert.ok(findTeamProfile(profiles, 'Côte d’Ivoire'))
})

test('estimation des champs pour les autres sports', () => {
  const basket = estimateSportMatchStats({ home: 'Lakers', away: 'Celtics', sport: 'basketball' })
  assert.ok(basket.home.pointsFor > 90)
  assert.ok(basket.away.pointsAgainst > 90)

  const volley = estimateSportMatchStats({ home: 'Trento', away: 'Perugia', sport: 'volleyball' })
  assert.ok(volley.home.pointsFor > 15)
  assert.ok(volley.home.blocks > 0)

  const tennis = estimateSportMatchStats({ home: 'Sinner', away: 'Alcaraz', sport: 'tennis' })
  assert.ok(tennis.home.firstServe > 50)
  assert.ok(tennis.away.returnPointsWon > 20)

  const hockey = estimateSportMatchStats({ home: 'Rangers', away: 'Bruins', sport: 'hockey' })
  assert.ok(hockey.home.goalsFor > 1)
  assert.ok(hockey.away.savePct > 80)
})

test('analyzeWorldMatch produit une analyse des 13 règles actives', () => {
  const entry = analyzeWorldMatch({
    id: 'world-1',
    home: 'Arsenal',
    away: 'Chelsea',
    leagueName: 'Premier League',
    kickoffISO: '2026-12-13T20:00:00Z',
    status: 'upcoming',
  })

  assert.ok(entry)
  assert.equal(entry.analysis.signals.length, 14)
  assert.ok(entry.analysis.signals.filter((signal) => signal.comboEligible).length === 13)
  assert.ok(entry.prediction.result.home > 0)
  assert.ok(entry.prediction.goals.over25 > 0)
})

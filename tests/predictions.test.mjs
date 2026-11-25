/**
 * Tests des statistiques et des prédictions — aucune requête réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTeamStats,
  PRIOR_MATCHES,
  statsReliability,
  toPredictionStats,
} from '../src/lib/stats.js'
import {
  bestOutcome,
  findTeam,
  normalizeTeamName,
  predictUpcoming,
} from '../src/lib/predictions.js'

const played = [
  { team1: 'Arsenal FC', team2: 'Chelsea FC', score: { ft: [2, 0] } },
  { team1: 'Chelsea FC', team2: 'Arsenal FC', score: { ft: [1, 1] } },
  { team1: 'Arsenal FC', team2: 'Leeds United FC', score: { ft: [3, 1] } },
  { team1: 'Leeds United FC', team2: 'Chelsea FC', score: { ft: [0, 2] } },
]

test('les stats ne comptent que les matchs joués', () => {
  const withUpcoming = [...played, { team1: 'Arsenal FC', team2: 'Chelsea FC' }]
  const stats = buildTeamStats(withUpcoming)
  assert.equal(stats.get('Arsenal FC').played, 3)
})

test('buts marqués / encaissés et domicile / extérieur', () => {
  const stats = buildTeamStats(played)
  const arsenal = stats.get('Arsenal FC')
  assert.equal(arsenal.goalsFor, 6)
  assert.equal(arsenal.goalsAgainst, 2)
  assert.equal(arsenal.home.played, 2)
  assert.equal(arsenal.home.goalsFor, 5)
  assert.equal(arsenal.away.played, 1)
  assert.equal(arsenal.away.goalsFor, 1)
})

test('la forme suit les résultats du plus ancien au plus récent', () => {
  const stats = buildTeamStats(played)
  const chelsea = stats.get('Chelsea FC')
  // défaite 0-2, nul 1-1, victoire 2-0
  assert.deepEqual(chelsea.last5, ['D', 'N', 'V'])
  assert.equal(chelsea.points, 4)
})

test('le lissage bayésien ramène les extrêmes vers la moyenne', () => {
  const oneSided = [{ team1: 'A', team2: 'B', score: { ft: [5, 0] } }]
  const stats = buildTeamStats(oneSided)
  const a = stats.get('A')
  assert.equal(a.goalsForPerMatch, 5) // brut
  // (5 + 6×1,35) / (1 + 6) ≈ 1,87
  const expected = (5 + PRIOR_MATCHES * 1.35) / (1 + PRIOR_MATCHES)
  assert.ok(Math.abs(a.adjustedGoalsFor - expected) < 1e-9)
  assert.ok(a.adjustedGoalsFor < 2)
})

test('toPredictionStats renvoie des buts utilisables et laisse les volumes vides', () => {
  const stats = buildTeamStats(played)
  const value = toPredictionStats(stats.get('Arsenal FC'))
  assert.ok(value.goalsFor > 0 && value.goalsFor < 4)
  assert.equal(value.foulsCommitted, '')
  assert.equal(value.shots, '')
})

test('la fiabilité dépend du nombre de matchs joués', () => {
  assert.equal(statsReliability({ played: 20 }), 1)
  assert.equal(statsReliability({ played: 8 }), 0.85)
  assert.equal(statsReliability({ played: 2 }), 0.45)
  assert.equal(statsReliability({ played: 0 }), 0)
})

test('normalisation des noms d’équipe : préfixes retirés, identité conservée', () => {
  assert.equal(normalizeTeamName('Arsenal FC'), 'arsenal')
  assert.equal(normalizeTeamName('AS Roma'), 'roma')
  assert.equal(normalizeTeamName('Paris Saint-Germain FC'), 'paris saint germain')
  // « City » et « United » distinguent Manchester City de Manchester United
  assert.notEqual(normalizeTeamName('Manchester City'), normalizeTeamName('Manchester United'))
})

test('findTeam retrouve une équipe malgré une graphie différente', () => {
  const stats = buildTeamStats(played)
  assert.ok(findTeam(stats, 'Arsenal'))
  assert.ok(findTeam(stats, 'arsenal fc'))
  assert.equal(findTeam(stats, 'Équipe inconnue'), null)
})

test('predictUpcoming produit des probabilités cohérentes', () => {
  const fixtures = [{ id: 'f1', home: 'Arsenal FC', away: 'Leeds United FC', kickoffISO: '2026-12-01T20:00:00' }]
  // Leeds n'a que 2 matchs dans le jeu de test : on abaisse le seuil.
  const [prediction] = predictUpcoming(fixtures, played, { minMatches: 2 })
  assert.ok(prediction)
  const { home, draw, away } = prediction.probs
  assert.ok(Math.abs(home + draw + away - 1) < 1e-9)
  assert.ok(home > away, 'Arsenal doit être favori')
  assert.ok(prediction.confidence >= 0 && prediction.confidence <= 90)
})

test('predictUpcoming applique le seuil de matchs par défaut', () => {
  const fixtures = [{ id: 'f1', home: 'Arsenal FC', away: 'Leeds United FC', kickoffISO: '2026-12-01T20:00:00' }]
  // Par défaut minMatches = 3 : Leeds (2 matchs) est écarté.
  assert.deepEqual(predictUpcoming(fixtures, played), [])
})

test('predictUpcoming ignore les équipes sans matchs joués', () => {
  const fixtures = [{ id: 'f1', home: 'Arsenal FC', away: 'Équipe Fantôme', kickoffISO: '2026-12-01T20:00:00' }]
  assert.deepEqual(predictUpcoming(fixtures, played), [])
})

test('bestOutcome sélectionne l’issue la plus probable', () => {
  const prediction = { home: 'A', away: 'B', probs: { home: 0.6, draw: 0.25, away: 0.15 } }
  assert.equal(bestOutcome(prediction).key, '1')
  assert.equal(bestOutcome({ ...prediction, probs: { home: 0.2, draw: 0.5, away: 0.3 } }).key, 'N')
  assert.equal(bestOutcome({ ...prediction, probs: { home: 0.2, draw: 0.2, away: 0.6 } }).key, '2')
})

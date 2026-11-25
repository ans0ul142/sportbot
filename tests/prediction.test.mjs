/**
 * Tests du moteur de prédiction — exécuter avec : npm test
 * Aucune dépendance : node:test + node:assert.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { predictMatch, overUnder, poissonPmf, scoreMatrix } from '../src/lib/prediction.js'

const close = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `attendu ${b}, obtenu ${a}`)

const baseInput = {
  teams: { home: 'Arsenal', away: 'Brentford', competition: 'Premier League' },
  stats: {
    home: {
      goalsFor: 2.1, goalsAgainst: 0.9, xg: 1.95, xga: 0.85,
      foulsCommitted: 10.8, foulsWon: 12.4, shots: 15.8, corners: 6.4,
    },
    away: {
      goalsFor: 1.25, goalsAgainst: 1.55, xg: 1.15, xga: 1.6,
      foulsCommitted: 12.6, foulsWon: 10.9, shots: 11.2, corners: 4.3,
    },
  },
  referee: 'moyenne',
  intensity: 'normal',
  absences: { home: 'aucune', away: 'un' },
}

test('la loi de Poisson est normalisée et cohérente', () => {
  let sum = 0
  for (let k = 0; k <= 40; k++) sum += poissonPmf(k, 1.7)
  close(sum, 1, 1e-9)
  close(poissonPmf(0, 0), 1)
  close(poissonPmf(3, 0), 0)
})

test('la matrice de scores est normalisée à 1', () => {
  const m = scoreMatrix(1.6, 1.1)
  let sum = 0
  for (const row of m) for (const p of row) sum += p
  close(sum, 1, 1e-9)
})

test('toutes les issues 1N2 somment à 100 %', () => {
  const r = predictMatch(baseInput)
  close(r.result.home + r.result.draw + r.result.away, 1, 1e-9)
})

test('la double chance respecte ses identités', () => {
  const r = predictMatch(baseInput)
  const { home, draw, away } = r.result
  close(r.doubleChance['1X'], home + draw)
  close(r.doubleChance['12'], home + away)
  close(r.doubleChance.X2, draw + away)
})

test('Over/Under : les probabilités décroissent avec la ligne', () => {
  const { goals } = predictMatch(baseInput)
  assert.ok(goals.over15 > goals.over25, 'O1.5 doit dépasser O2.5')
  assert.ok(goals.over25 > goals.over35, 'O2.5 doit dépasser O3.5')
  close(goals.bttsYes + goals.bttsNo, 1, 1e-9)
})

test('chaque couple Over/Under vaut 100 %', () => {
  const r = predictMatch(baseInput)
  for (const group of [r.fouls.lines, r.shots.lines, r.shots.onTargetLines, r.corners.lines, r.cards.lines]) {
    for (const l of group) close(l.over + l.under, 1, 1e-9)
  }
})

test('les probabilités de mi-temps somment à 100 %', () => {
  const { halves } = predictMatch(baseInput)
  close(halves.firstMore + halves.secondMore + halves.equal, 1, 1e-9)
})

test('le favori à domicile est correctement identifié', () => {
  const r = predictMatch(baseInput)
  assert.ok(r.result.home > r.result.away)
  assert.ok(r.meta.lambdaH > r.meta.lambdaA)
})

test('une asymétrie extrême reste bornée sans atteindre la certitude', () => {
  // Écart de force volontairement énorme : le modèle doit rester crédible.
  const extreme = {
    ...baseInput,
    stats: {
      home: { goalsFor: 4, goalsAgainst: 0.3, xg: 4, xga: 0.2, foulsCommitted: 9, foulsWon: 14, shots: 20, corners: 8 },
      away: { goalsFor: 0.4, goalsAgainst: 3.5, xg: 0.3, xga: 3.8, foulsCommitted: 14, foulsWon: 9, shots: 7, corners: 3 },
    },
  }
  const r = predictMatch(extreme)
  assert.ok(r.result.home < 0.99, `victoire domicile trop haute : ${r.result.home}`)
  assert.ok(r.result.home > r.result.away)
  assert.ok(r.meta.lambdaH <= 3.8 && r.meta.lambdaA >= 0.2, 'bornes de λ non respectées')
  close(r.result.home + r.result.draw + r.result.away, 1, 1e-9)
})

test('sans statistiques, le modèle reste plausible', () => {
  const empty = { teams: { home: 'A', away: 'B' }, stats: { home: {}, away: {} } }
  const r = predictMatch(empty)
  assert.ok(r.meta.lambdaTotal > 2 && r.meta.lambdaTotal < 4, `total ${r.meta.lambdaTotal}`)
  assert.ok(r.result.home > r.result.away, 'avantage du terrain attendu')
  close(r.result.home + r.result.draw + r.result.away, 1, 1e-9)
  assert.equal(r.meta.dataScore, 0)
})

test('les indices de confiance restent dans les bornes', () => {
  const r = predictMatch(baseInput)
  for (const [key, value] of Object.entries(r.confidence)) {
    assert.ok(Number.isInteger(value), `${key} doit être entier`)
    assert.ok(value >= 20 && value <= 90, `${key} hors bornes : ${value}`)
  }
})

test('la confiance baisse quand les données manquent', () => {
  const full = predictMatch(baseInput)
  const partial = predictMatch({ ...baseInput, stats: { home: {}, away: {} } })
  assert.ok(full.confidence.result > partial.confidence.result)
})

test('un arbitre sévère augmente fautes et cartons', () => {
  const soft = predictMatch({ ...baseInput, referee: 'faible' })
  const hard = predictMatch({ ...baseInput, referee: 'elevee' })
  assert.ok(hard.fouls.total > soft.fouls.total)
  assert.ok(hard.cards.total > soft.cards.total)
})

test('un derby augmente les fautes et réduit les buts', () => {
  const normal = predictMatch(baseInput)
  const derby = predictMatch({ ...baseInput, intensity: 'derby' })
  assert.ok(derby.fouls.total > normal.fouls.total)
  assert.ok(derby.expected.totalGoals < normal.expected.totalGoals)
})

test('les absences pèsent sur l’attaque et la défense', () => {
  const full = predictMatch({ ...baseInput, absences: { home: 'aucune', away: 'aucune' } })
  const decimated = predictMatch({ ...baseInput, absences: { home: 'plusieurs', away: 'aucune' } })
  assert.ok(decimated.expected.homeGoals < full.expected.homeGoals)
  assert.ok(decimated.expected.awayGoals > full.expected.awayGoals)
})

test('le calcul est déterministe', () => {
  const a = predictMatch(baseInput)
  const b = predictMatch(baseInput)
  assert.deepEqual(a.result, b.result)
  assert.deepEqual(a.confidence, b.confidence)
  assert.equal(a.meta.lambdaH, b.meta.lambdaH)
})

test('les scores exacts sont triés et au nombre de 5', () => {
  const { topScores } = predictMatch(baseInput)
  assert.equal(topScores.length, 5)
  for (let i = 1; i < topScores.length; i++) {
    assert.ok(topScores[i - 1].p >= topScores[i].p)
  }
})

test('overUnder gère les lignes atypiques', () => {
  const low = overUnder(2, 0.5, 1)
  assert.ok(low.over > 0.8)
  const high = overUnder(2, 15.5, 1)
  assert.ok(high.over < 0.01)
  close(low.over + low.under, 1, 1e-9)
})

test('les facteurs et limites sont toujours fournis', () => {
  const r = predictMatch(baseInput)
  assert.ok(r.factors.length >= 3)
  assert.ok(r.limits.length >= 4)
  assert.ok(r.factors.every((f) => typeof f.text === 'string' && f.text.length > 10))
})

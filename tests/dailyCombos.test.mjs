/**
 * Tests de la génération épurée : 3 formats courts haute précision par discipline,
 * zéro MyCombi, zéro remplissage statique forcé, zéro stratégie automatique.
 * Aucun réseau.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { combos as staticCombos, comboStyles } from '../src/data/combos.js'
import { SPORT_IDS } from '../src/data/sports.js'
import {
  DAILY_FAMILIES,
  SPORT_THRESHOLDS,
  candidatesFromPrediction,
  minProbabilityFor,
  dailyCombosForSport,
  generateDailyCombos,
} from '../src/lib/dailyCombos.js'
import {
  comboFromPrevisions,
  combosFromPrevisions,
  combosGeneratedAt,
  dailyCombosForSport as dailyCombosFromPrevisions,
} from '../src/lib/previsions.js'

const FAMILY_IDS = DAILY_FAMILIES.map((family) => family.id)

function footballPrediction(index) {
  return {
    fixtureId: `football-fx-${index}`,
    sport: 'football',
    home: `Football Home ${index}`,
    away: `Football Away ${index}`,
    leagueId: 'epl',
    leagueName: 'Premier League',
    kickoffISO: '2026-12-09T20:00:00.000Z',
    confidence: 60,
    probs: {
      home: 0.68,
      draw: 0.18,
      away: 0.14,
      over15: 0.78,
      over25: 0.55,
      over35: 0.32,
      btts: 0.52,
    },
  }
}

function predictionsBySport(count = 6) {
  return {
    football: Array.from({ length: count }, (_, index) => footballPrediction(index + 1)),
  }
}

test('3 formats seulement : SAFE DUO, ÉQUILIBRE TRIO, VALUE PICK', () => {
  assert.deepEqual(FAMILY_IDS, ['safe-duo', 'equilibre-trio', 'value-pick'])
  assert.equal(DAILY_FAMILIES.length, 3)
  assert.deepEqual(
    DAILY_FAMILIES.map((family) => family.count),
    [2, 3, 2],
  )
  assert.deepEqual(
    DAILY_FAMILIES.map((family) => family.minProbability),
    [0.74, 0.66, 0.6],
  )
  const source = DAILY_FAMILIES.map((family) => `${family.label} ${family.tagline}`).join(' ')
  assert.match(source, /SAFE DUO/)
  assert.match(source, /ÉQUILIBRE TRIO/)
  assert.match(source, /VALUE PICK/)
  assert.doesNotMatch(source, /MyCombi|STRATÉGIE SAFE|STRATÉGIE FUN/)
})

test('génération : 3 combinés qualifiés maximum par sport, sans stratégie ni repli', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)
  assert.equal(daily.length, 3)
  assert.deepEqual(
    daily.map((combo) => combo.id),
    ['football-safe-duo', 'football-equilibre-trio', 'football-value-pick'],
  )
  assert.ok(daily.every((combo) => combo.sport === 'football'))
  assert.ok(daily.every((combo) => combo.generated === true))
  assert.ok(daily.every((combo) => combo.fallback === false))
  assert.ok(daily.every((combo) => !combo.strategy))
  assert.equal(new Set(daily.map((combo) => combo.id)).size, 3)
  assert.ok(daily.every((combo) => comboStyles[combo.styleKey]))
})

test('seuils, nombre de sélections et probabilités', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)
  const byId = Object.fromEntries(daily.map((combo) => [combo.id, combo]))
  const rules = {
    'football-safe-duo': { count: 2, minP: 0.74 },
    'football-equilibre-trio': { count: 3, minP: 0.66 },
    'football-value-pick': { count: 2, minP: 0.6 },
  }
  for (const [id, rule] of Object.entries(rules)) {
    const combo = byId[id]
    assert.ok(combo, `${id} manquant`)
    assert.equal(combo.picks.length, rule.count, `${id} : nombre de sélections`)
    assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, rule.count)
    for (const pick of combo.picks) {
      assert.ok(pick.probability >= rule.minP, `${id} : probabilité ${pick.probability} < ${rule.minP}`)
      assert.ok(Number(pick.odds) > 1)
      assert.ok(pick.home && pick.away)
      assert.ok(pick.competition === 'Premier League')
      assert.equal(pick.confidence, Math.round(pick.probability * 100))
    }
    const product = Number(combo.picks.reduce((acc, pick) => acc * pick.odds, 1).toFixed(2))
    assert.equal(combo.totalOdds, product)
  }
  // SAFE DUO privilégie Double Chance / +1,5 buts.
  assert.ok(
    byId['football-safe-duo'].picks.some((pick) =>
      /double chance|plus de 1[.,]5/i.test(`${pick.market} ${pick.selection}`),
    ),
  )
  // VALUE PICK : écart de valeur positif.
  assert.ok(byId['football-value-pick'].picks.every((pick) => pick.valueGap > 0))
})

test('un seul match qualifié : ticket à 1 sélection au lieu d’une liste vide', () => {
  const oneMatch = generateDailyCombos({ football: [footballPrediction(1)] }, staticCombos)
  assert.equal(oneMatch.length, 3, 'les 3 formats doivent être publiés avec 1 sélection')
  for (const combo of oneMatch) {
    assert.equal(combo.picks.length, 1, `${combo.id} : 1 sélection attendue`)
    assert.ok(combo.picks[0].probability >= 0.66)
  }
  const twoMatches = generateDailyCombos({ football: [1, 2].map(footballPrediction) }, staticCombos)
  assert.equal(twoMatches.length, 3)
  for (const combo of twoMatches) {
    assert.ok(combo.picks.length >= 1 && combo.picks.length <= 2)
  }
})

test('aucun remplissage forcé : sport vide = aucun combiné, aucun statique réinjecté', () => {
  assert.equal(generateDailyCombos({}, staticCombos).length, 0)
  for (const sport of SPORT_IDS.filter((id) => id !== 'football')) {
    assert.equal(dailyCombosForSport(generateDailyCombos(predictionsBySport(), staticCombos), sport).length, 0)
  }
})

test('seuils différenciés par discipline : football vs sports à 2 issues', () => {
  assert.deepEqual(SPORT_THRESHOLDS.football, { 'safe-duo': 0.74, 'equilibre-trio': 0.66, 'value-pick': 0.6 })
  for (const sport of ['basketball', 'tennis', 'volleyball', 'hockey']) {
    assert.deepEqual(SPORT_THRESHOLDS[sport], { 'safe-duo': 0.64, 'equilibre-trio': 0.58, 'value-pick': 0.55 })
    assert.equal(minProbabilityFor(sport, 'safe-duo'), 0.64)
    assert.equal(minProbabilityFor(sport, 'equilibre-trio'), 0.58)
    assert.equal(minProbabilityFor(sport, 'value-pick'), 0.55)
  }
  assert.equal(minProbabilityFor('football', 'safe-duo'), 0.74)
  assert.equal(minProbabilityFor('football', 'equilibre-trio'), 0.66)
  assert.equal(minProbabilityFor('football', 'value-pick'), 0.6)
})

function sportPrediction(sport, index, p = 0.62) {
  const home = `${sport} Home ${index}`
  const away = `${sport} Away ${index}`
  return {
    fixtureId: `${sport}-fx-${index}`,
    sport,
    home,
    away,
    leagueId: `${sport}-league`,
    leagueName: `${sport} League`,
    kickoffISO: '2026-12-09T20:00:00.000Z',
    confidence: 60,
    probs: { home: p, draw: 0, away: 1 - p },
    markets: [
      {
        key: 'winner',
        title: 'Vainqueur',
        pickLabel: 'Vainqueur',
        rows: [{ kind: 'prob', label: `${home} gagne`, value: '1', p }],
      },
    ],
  }
}

test('calibrage : un même 0.62 ne passe pas les mêmes formats au football et au tennis', () => {
  const football = generateDailyCombos(
    { football: Array.from({ length: 6 }, (_, i) => sportPrediction('football', i + 1, 0.62)) },
    staticCombos,
  )
  const tennis = generateDailyCombos(
    { tennis: Array.from({ length: 6 }, (_, i) => sportPrediction('tennis', i + 1, 0.62)) },
    staticCombos,
  )
  assert.deepEqual(football.map((c) => c.id), ['football-value-pick'])
  assert.deepEqual(tennis.map((c) => c.id), ['tennis-equilibre-trio', 'tennis-value-pick'])
  // Aucun format sous son seuil.
  assert.ok(football[0].picks.every((pick) => pick.probability >= 0.6))
  for (const combo of tennis) {
    const min = minProbabilityFor('tennis', combo.id.replace('tennis-', ''))
    assert.ok(combo.picks.every((pick) => pick.probability >= min))
  }
})

test('calibrage : 0.64 passe SAFE DUO au basket mais pas au football', () => {
  const football = generateDailyCombos(
    { football: Array.from({ length: 6 }, (_, i) => sportPrediction('football', i + 1, 0.64)) },
    staticCombos,
  )
  const basketball = generateDailyCombos(
    { basketball: Array.from({ length: 6 }, (_, i) => sportPrediction('basketball', i + 1, 0.64)) },
    staticCombos,
  )
  assert.deepEqual(football.map((c) => c.id), ['football-value-pick'])
  assert.deepEqual(
    basketball.map((c) => c.id),
    ['basketball-safe-duo', 'basketball-equilibre-trio', 'basketball-value-pick'],
  )
  assert.equal(basketball.find((c) => c.id === 'basketball-safe-duo').picks.length, 2)
})

test('plus aucun MyCombi, aucune stratégie SAFE/FUN dans le générateur', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../src/lib/dailyCombos.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /MyCombi|mycombi/)
  assert.doesNotMatch(source, /football-strategie-safe/)
  assert.doesNotMatch(source, /football-strategie-fun/)
  assert.doesNotMatch(source, /buildStrategyCombos/)
  assert.doesNotMatch(source, /makeFallbackCombo/)
})

test('candidatesFromPrediction : marchés détaillés + repli football avec over 1,5', () => {
  const candidates = candidatesFromPrediction(footballPrediction(1))
  assert.ok(candidates.length >= 8)
  for (const candidate of candidates) {
    assert.ok(candidate.p > 0 && candidate.p < 1)
    assert.equal(candidate.odds, Number((1 / candidate.p).toFixed(2)))
  }
  assert.ok(candidates.some((candidate) => candidate.selection === 'Plus de 1,5 buts'))
  assert.ok(candidates.some((candidate) => candidate.selection === 'Plus de 2,5 buts'))
  assert.ok(candidates.some((candidate) => /1X/.test(candidate.selection)))
  assert.deepEqual(candidatesFromPrediction(null), [])
  assert.deepEqual(candidatesFromPrediction({ home: 'A', away: 'B' }), [])
})

test('lecture des combinés depuis le fichier de prévisions', () => {
  const combos = generateDailyCombos(predictionsBySport(), staticCombos)
  const previsions = {
    generatedAt: '2026-12-09T02:10:00.000Z',
    combosGeneratedAt: '2026-12-09T02:10:00.000Z',
    combos,
  }
  assert.equal(combosFromPrevisions(previsions).length, 3)
  assert.equal(comboFromPrevisions(previsions, 'football-safe-duo').sport, 'football')
  assert.equal(dailyCombosFromPrevisions(previsions, 'football').length, 3)
  assert.equal(combosGeneratedAt(previsions), '2026-12-09T02:10:00.000Z')
  assert.equal(combosFromPrevisions({ combos: [] }), null)
  assert.equal(combosFromPrevisions(null), null)
  assert.equal(comboFromPrevisions({ combos: [] }, 'x'), null)
  assert.deepEqual(dailyCombosFromPrevisions({}, 'football'), [])
})

test('génération déterministe (hors horodatage de relevé)', () => {
  const input = predictionsBySport()
  const stable = (combos) =>
    JSON.parse(
      JSON.stringify(combos, (key, value) =>
        key === 'observedAt' || key === 'observedTime' ? undefined : value,
      ),
    )
  assert.deepEqual(
    stable(generateDailyCombos(input, staticCombos)),
    stable(generateDailyCombos(input, staticCombos)),
  )
})

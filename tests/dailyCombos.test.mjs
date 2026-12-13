/**
 * Tests de la génération quotidienne des 65 combinés (13 familles × 5 sports).
 * Aucun réseau : on injecte des prévisions synthétiques et le repli statique.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { combos as staticCombos, comboStyles } from '../src/data/combos.js'
import { SPORT_IDS } from '../src/data/sports.js'
import {
  DAILY_FAMILIES,
  candidatesFromPrediction,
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
    probs: { home: 0.58, draw: 0.27, away: 0.15, over25: 0.55, btts: 0.52 },
  }
}

function marketsPrediction(sport, index) {
  return {
    fixtureId: `${sport}-fx-${index}`,
    sport,
    home: `${sport} Home ${index}`,
    away: `${sport} Away ${index}`,
    leagueId: `${sport}-league`,
    leagueName: `${sport} League`,
    kickoffISO: '2026-12-09T20:00:00.000Z',
    confidence: 58,
    probs: { home: 0.62, draw: 0, away: 0.38 },
    markets: [
      {
        key: 'winner',
        title: 'Vainqueur',
        pickLabel: 'Vainqueur',
        rows: [
          { kind: 'prob', label: 'Home gagne', value: '1', p: 0.62 },
          { kind: 'prob', label: 'Away gagne', value: '2', p: 0.38 },
        ],
      },
      {
        key: 'handicap',
        title: 'Handicap',
        pickLabel: 'Handicap',
        rows: [
          { kind: 'prob', label: 'Home -4,5', value: '-4,5', p: 0.52 },
          { kind: 'prob', label: 'Away +4,5', value: '+4,5', p: 0.48 },
        ],
      },
      {
        key: 'total',
        title: 'Total points',
        pickLabel: 'Total',
        rows: [
          { kind: 'ou', label: 'Total points', line: 210.5, over: 0.55, under: 0.45, unit: 'pts' },
          { kind: 'ou', label: 'Total points', line: 220.5, over: 0.42, under: 0.58, unit: 'pts' },
        ],
      },
      {
        key: 'margin',
        title: 'Écart final',
        pickLabel: 'Écart',
        rows: [
          { kind: 'prob', label: 'Home de 5 à 9 pts', value: '', p: 0.22 },
          { kind: 'prob', label: 'Away par 10 pts ou plus', value: '', p: 0.18 },
        ],
      },
      {
        key: 'periods',
        title: 'Mi-temps & quart-temps',
        pickLabel: 'Période',
        rows: [{ kind: 'prob', label: 'Home mène à la mi-temps', value: 'MT', p: 0.58 }],
      },
    ],
  }
}

function predictionsBySport({ football = 6, others = 6 } = {}) {
  const bySport = { football: [] }
  for (let i = 1; i <= football; i++) bySport.football.push(footballPrediction(i))

  for (const sport of SPORT_IDS.filter((id) => id !== 'football')) {
    bySport[sport] = []
    for (let i = 1; i <= others; i++) bySport[sport].push(marketsPrediction(sport, i))
  }
  return bySport
}

test('exactement 67 combinés (65 familles + 2 stratégies)', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)

  assert.equal(daily.length, 67)
  assert.equal(daily.length, SPORT_IDS.length * DAILY_FAMILIES.length + 2)

  for (const sport of SPORT_IDS) {
    const sportCombos = dailyCombosForSport(daily, sport)
    assert.equal(
      sportCombos.length,
      sport === 'football' ? 15 : 13,
      `${sport} : combinés attendus`,
    )
    const expectedIds =
      sport === 'football'
        ? [
            ...FAMILY_IDS.map((familyId) => `${sport}-${familyId}`),
            'football-strategie-safe',
            'football-strategie-fun',
          ]
        : FAMILY_IDS.map((familyId) => `${sport}-${familyId}`)
    assert.deepEqual(
      sportCombos.map((combo) => combo.id),
      expectedIds,
      `${sport} : familles attendues`,
    )
  }

  assert.equal(new Set(daily.map((combo) => combo.id)).size, 67)
})

test('les 2 combinés Stratégie respectent seuils, cotes et 13 règles actives', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)
  const definitions = {
    'football-strategie-safe': { threshold: 72, minOdds: 1.25, strictOdds: false },
    'football-strategie-fun': { threshold: 60, minOdds: 1.35, strictOdds: true },
  }

  for (const [id, ruleSet] of Object.entries(definitions)) {
    const combo = daily.find((item) => item.id === id)
    assert.ok(combo, `${id} manquant`)
    assert.equal(combo.sport, 'football')
    assert.ok(combo.picks.length <= 5)
    assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, combo.picks.length)

    const ruleCounts = new Map()
    for (const pick of combo.picks) {
      assert.ok(pick.rule >= 1 && pick.rule <= 13, `${id} : tableau 0-0 ou pari hors règles`)
      assert.ok(!/1X2|repli/i.test(pick.market), `${id} : repli interdit`)
      assert.ok(pick.successRate >= ruleSet.threshold, `${id} : seuil non respecté`)
      assert.ok(
        ruleSet.strictOdds ? pick.odds > ruleSet.minOdds : pick.odds >= ruleSet.minOdds,
        `${id} : cote minimale non respectée`,
      )
      assert.ok(pick.tip && pick.selection)
      assert.ok(Number(pick.odds) > 1)
      ruleCounts.set(pick.rule, (ruleCounts.get(pick.rule) || 0) + 1)
    }

    for (const [rule, count] of ruleCounts) {
      assert.ok(count <= 2, `${id} : règle ${rule} répétée ${count} fois`)
    }

    if (combo.picks.length) {
      const average = Math.round(
        combo.picks.reduce((acc, pick) => acc + pick.successRate, 0) / combo.picks.length,
      )
      assert.equal(combo.averageSuccessRate, average)
    }
  }
})

test('chaque combiné est jouable : cotes, confiance, matchs distincts', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)

  for (const combo of daily) {
    assert.ok(SPORT_IDS.includes(combo.sport), `${combo.id} : sport`)
    assert.equal(combo.status, 'pending')
    assert.ok(comboStyles[combo.styleKey], `${combo.id} : styleKey inconnu`)
    assert.ok(combo.label && typeof combo.label === 'string')
    assert.ok(Number(combo.stake) > 0)
    assert.ok(Array.isArray(combo.picks), `${combo.id} : sélections manquantes`)
    if (combo.strategy) {
      // Strict : un ticket stratégie peut être vide si aucun signal n'atteint
      // le seuil ce jour-là. On ne tolère jamais de repli 1X2/statique.
      assert.ok(combo.picks.length <= 5, `${combo.id} : trop de sélections`)
      for (const pick of combo.picks) {
        assert.ok(pick.rule >= 1 && pick.rule <= 12)
      }
      continue
    }
    assert.ok(combo.picks.length > 0, `${combo.id} : aucune sélection`)
    assert.ok(combo.picks.length <= 5, `${combo.id} : trop de sélections`)

    const matchIds = combo.picks.map((pick) => pick.matchId)
    assert.equal(new Set(matchIds).size, matchIds.length, `${combo.id} : deux paris sur le même match`)

    for (const pick of combo.picks) {
      assert.ok(Number(pick.odds) > 1, `${combo.id} : cote invalide`)
      assert.ok(Number(pick.confidence) >= 0 && Number(pick.confidence) <= 100)
      assert.ok(pick.market && pick.selection)
    }

    const product = Number(
      combo.picks.reduce((acc, pick) => acc * Number(pick.odds), 1).toFixed(2),
    )
    assert.equal(combo.totalOdds, product, `${combo.id} : cote totale incohérente`)
    assert.ok(combo.confidence >= 0 && combo.confidence <= 100)
  }
})

test('les sélections générées embarquent les équipes (matchs réels hors data/matches)', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)
  const generated = daily.filter((combo) => combo.generated)

  assert.ok(generated.length >= 50, 'la majorité des combinés doivent être générés')

  for (const combo of generated) {
    if (combo.strategy) continue
    for (const pick of combo.picks) {
      assert.ok(pick.home && pick.away, `${combo.id} : équipes manquantes`)
      assert.ok(pick.kickoff && pick.kickoff !== '—', `${combo.id} : heure manquante`)
      assert.equal(pick.odds, Number((1 / pick.probability).toFixed(2)))
      assert.equal(pick.probability, Number(pick.probability))
    }
  }
})

test('repli statique intégral quand un sport n’a aucune prévision', () => {
  const daily = generateDailyCombos({}, staticCombos)

  assert.equal(daily.length, 67)
  for (const combo of daily) {
    if (combo.strategy) {
      assert.equal(combo.fallback, false, `${combo.id} : repli interdit`)
      continue
    }
    assert.equal(combo.fallback, true, `${combo.id} : repli attendu`)
    assert.ok(combo.picks.length > 0)
  }

  const basketball = dailyCombosForSport(daily, 'basketball')
  const staticBasket = staticCombos.find((combo) => combo.id === 'basketball-ultra-safe')
  assert.deepEqual(
    basketball.find((combo) => combo.id === 'basketball-ultra-safe').picks.map((p) => p.selection),
    staticBasket.picks.map((p) => p.selection),
  )

  const football = dailyCombosForSport(daily, 'football')
  assert.equal(football.find((combo) => combo.id === 'football-total-match').label, 'BUTS MATCH')
  assert.equal(football.find((combo) => combo.id === 'football-ultra-safe').fallback, true)
})

test('repli partiel quand un sport a trop peu de matchs', () => {
  const daily = generateDailyCombos({ football: [footballPrediction(1)] }, staticCombos)
  const football = dailyCombosForSport(daily, 'football')

  assert.equal(daily.length, 67)
  assert.equal(football.length, 15)
  assert.ok(football.some((combo) => combo.generated), 'ULTRA SAFE doit être généré avec 1 match')
  assert.ok(
    football.some((combo) => combo.fallback),
    'les familles à 2+ matchs doivent retomber sur le statique',
  )
})

test('les sélections suivent la probabilité et la cote équitable', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)
  const ultraSafe = daily.find((combo) => combo.id === 'basketball-ultra-safe')
  const allCandidates = predictionsBySport().basketball.flatMap((prediction) =>
    candidatesFromPrediction(prediction),
  )
  const best = Math.max(...allCandidates.map((candidate) => candidate.p))

  assert.equal(ultraSafe.generated, true)
  assert.equal(ultraSafe.picks.length, 1)
  assert.equal(ultraSafe.picks[0].probability, best)
  assert.equal(ultraSafe.picks[0].odds, Number((1 / best).toFixed(2)))

  const dailyCombo = daily.find((combo) => combo.id === 'basketball-daily-combo')
  assert.equal(dailyCombo.picks.length, 4)
  const pickOdds = dailyCombo.picks.map((pick) => pick.odds)
  assert.deepEqual(pickOdds, [...pickOdds].sort((a, b) => b - a), 'DAILY COMBO trié par cote')
})

test('diversité : les combinés ne répètent pas les mêmes sélections', () => {
  const daily = generateDailyCombos(predictionsBySport(), staticCombos)
  const footballPicks = daily
    .filter((combo) => combo.sport === 'football')
    .flatMap((combo) => combo.picks.map((pick) => `${pick.matchId}|${pick.market}|${pick.selection}`))
  assert.ok(footballPicks.length > 0)
  assert.equal(new Set(footballPicks).size, footballPicks.length)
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

test('candidatesFromPrediction : marchés + repli football', () => {
  const marketCandidates = candidatesFromPrediction(marketsPrediction('basketball', 1))
  assert.ok(marketCandidates.length >= 8)
  for (const candidate of marketCandidates) {
    assert.ok(candidate.p > 0 && candidate.p < 1)
    assert.equal(candidate.odds, Number((1 / candidate.p).toFixed(2)))
  }

  const footballCandidates = candidatesFromPrediction(footballPrediction(1))
  assert.ok(footballCandidates.some((candidate) => candidate.kind === 'total'))
  assert.ok(footballCandidates.some((candidate) => candidate.selection === 'Plus de 2,5 buts'))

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

  assert.equal(combosFromPrevisions(previsions).length, 67)
  assert.equal(comboFromPrevisions(previsions, 'tennis-safe').sport, 'tennis')
  assert.equal(dailyCombosFromPrevisions(previsions, 'hockey').length, 13)
  assert.equal(combosGeneratedAt(previsions), '2026-12-09T02:10:00.000Z')

  assert.equal(combosFromPrevisions({ combos: [] }), null)
  assert.equal(combosFromPrevisions(null), null)
  assert.equal(comboFromPrevisions({ combos: [] }, 'x'), null)
  assert.deepEqual(dailyCombosFromPrevisions({}, 'football'), [])
})

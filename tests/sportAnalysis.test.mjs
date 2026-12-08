/**
 * Tests du moteur d'analyse multi-sport et de son branchement sur les
 * prévisions : chaque discipline doit produire ses marchés (points/quart-temps,
 * sets, jeux, périodes/buts) et jamais les marchés football (corners, cartons).
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { predictSport, SPORT_ANALYSIS_IDS, SPORT_UNITS } from '../src/lib/sportAnalysis.js'
import { predictMatch } from '../src/lib/prediction.js'
import { predictFixtureForSport, PREDICTION_SPORTS } from '../src/lib/predictions.js'
import { LIVE_FIXTURE_SPORTS, supportsLiveFixtures } from '../src/lib/api.js'

const teams = { home: 'Équipe A', away: 'Équipe B', competition: 'Test' }
const base = { teams, absences: { home: 'aucune', away: 'aucune' } }

const STATS = {
  basketball: {
    home: { pointsFor: 118, pointsAgainst: 108, pace: 102, rebounds: 46, assists: 27 },
    away: { pointsFor: 109, pointsAgainst: 113, pace: 98, rebounds: 43, assists: 24 },
  },
  volleyball: {
    home: { pointsFor: 23, pointsAgainst: 20, aces: 1.6, blocks: 2.6, reception: 58 },
    away: { pointsFor: 21, pointsAgainst: 22, aces: 1.1, blocks: 2.0, reception: 52 },
  },
  tennis: {
    home: { servePointsWon: 72, returnPointsWon: 34, firstServe: 66, doubleFaults: 2 },
    away: { servePointsWon: 66, returnPointsWon: 29, firstServe: 61, doubleFaults: 4 },
  },
  hockey: {
    home: { goalsFor: 3.4, goalsAgainst: 2.6, shots: 32, powerPlay: 23, savePct: 91.5 },
    away: { goalsFor: 2.8, goalsAgainst: 3.1, shots: 29, powerPlay: 18, savePct: 89.2 },
  },
}

const FOOTBALL_SECTION_KEYS = ['fouls', 'shots', 'corners', 'cards', 'halves']
const FOOTBALL_WORDS = /corner|carton|fautes|tirs cadrés/i

const forSport = (sport, stats = STATS[sport]) => predictSport({ sport, ...base, stats })

test('les quatre sports hors football disposent d’un modèle dédié', () => {
  assert.deepEqual([...SPORT_ANALYSIS_IDS].sort(), ['basketball', 'hockey', 'tennis', 'volleyball'])
  assert.deepEqual([...PREDICTION_SPORTS].sort(), ['basketball', 'football', 'hockey', 'tennis', 'volleyball'])
  for (const sport of SPORT_ANALYSIS_IDS) {
    assert.equal(SPORT_UNITS[sport], sport === 'basketball' ? 'points' : sport === 'volleyball' ? 'sets' : sport === 'tennis' ? 'jeux' : 'buts')
  }
})

test('football : predictSport refuse le sport et predictMatch garde ses marchés', () => {
  assert.throws(() => predictSport({ sport: 'football', ...base }), /predictMatch/)
  const football = predictMatch({ teams, stats: { home: {}, away: {} }, intensity: 'normal' })
  assert.ok(football.corners.total > 0)
  assert.ok(football.cards.total > 0)
  assert.ok(football.fouls.total > 0)
  assert.ok(football.halves)
})

test('basketball : points, marge, quart-temps — aucun marché football', () => {
  const r = forSport('basketball')
  const keys = r.sections.map((s) => s.key)

  assert.equal(r.sport, 'basketball')
  assert.equal(r.expected.unit, 'points')
  assert.ok(keys.includes('total') && keys.includes('periods') && keys.includes('margin'))
  assert.ok(
    r.sections.some((s) => /quart-temps|mi-temps/i.test(s.title)),
    'une famille quart-temps / mi-temps est attendue',
  )
  assert.ok(
    r.sections.some((s) => s.rows.some((row) => /pts/i.test(row.unit || ''))),
    'des totaux en points sont attendus',
  )
  for (const key of FOOTBALL_SECTION_KEYS) assert.ok(!keys.includes(key), `famille football « ${key} » présente`)
  assert.doesNotMatch(r.sections.map((s) => s.title).join(' '), FOOTBALL_WORDS)
})

test('volleyball : sets et points, score exact en sets', () => {
  const r = forSport('volleyball')
  const keys = r.sections.map((s) => s.key)

  assert.equal(r.expected.unit, 'sets')
  assert.ok(keys.includes('winner') && keys.includes('sets') && keys.includes('points'))
  const winner = r.sections.find((s) => s.key === 'winner')
  const scores = winner.rows.filter((row) => /^\d-\d$/.test(row.value))
  assert.equal(scores.length, 6, 'les six scores en sets doivent être proposés')
  assert.ok(Math.abs(scores.reduce((acc, row) => acc + row.p, 0) - 1) < 0.05, 'les scores en sets doivent sommer à 1')
  for (const key of FOOTBALL_SECTION_KEYS) assert.ok(!keys.includes(key))
  assert.doesNotMatch(r.sections.map((s) => s.title).join(' '), FOOTBALL_WORDS)
})

test('tennis : jeux, sets et tie-break', () => {
  const r = forSport('tennis')
  const keys = r.sections.map((s) => s.key)
  const titles = r.sections.map((s) => s.title).join(' ')

  assert.equal(r.expected.unit, 'sets')
  assert.ok(r.expected.secondary.unit === 'jeux')
  assert.ok(keys.includes('games') && keys.includes('sets') && keys.includes('tiebreak'))
  assert.match(titles, /jeux/i)
  assert.match(titles, /tie-break/i)
  const winner = r.sections.find((s) => s.key === 'winner')
  const scores = winner.rows.filter((row) => /^\d-\d$/.test(row.value))
  assert.equal(scores.length, 4)
  assert.ok(Math.abs(scores.reduce((acc, row) => acc + row.p, 0) - 1) < 0.05)
  for (const key of FOOTBALL_SECTION_KEYS) assert.ok(!keys.includes(key))
})

test('hockey : buts, 1X2 temps réglementaire et périodes', () => {
  const r = forSport('hockey')
  const keys = r.sections.map((s) => s.key)
  const titles = r.sections.map((s) => s.title).join(' ')

  assert.equal(r.expected.unit, 'buts')
  assert.ok(keys.includes('winner') && keys.includes('goals') && keys.includes('periods'))
  const winner = r.sections.find((s) => s.key === 'winner')
  const labels = winner.rows.map((row) => row.label).join(' | ')
  assert.match(labels, /temps réglementaire/i)
  assert.match(labels, /prolongation/i)
  assert.match(labels, /Match nul après 60 min/i)
  assert.match(titles, /périodes/i)
  assert.ok(r.sections.find((s) => s.key === 'periods').rows.length >= 9)
  for (const key of FOOTBALL_SECTION_KEYS) assert.ok(!keys.includes(key))
})

test('les probabilités restent bornées et cohérentes', () => {
  for (const sport of SPORT_ANALYSIS_IDS) {
    const r = forSport(sport)
    assert.ok(r.result.home >= 0.01 && r.result.home <= 0.99, `${sport} : victoire domicile`)
    assert.ok(r.result.away >= 0.01 && r.result.away <= 0.99, `${sport} : victoire extérieur`)
    assert.ok(
      Math.abs(r.result.home + r.result.away - 1) < 0.02,
      `${sport} : les issues doivent sommer à 1`,
    )
    assert.ok(r.confidence.global >= 22 && r.confidence.global <= 92)

    for (const section of r.sections) {
      assert.ok(Array.isArray(section.rows) && section.rows.length >= 2, `${sport}/${section.key}`)
      assert.ok(section.confidence >= 22 && section.confidence <= 92, `${sport}/${section.key} : confiance`)
      for (const row of section.rows) {
        if (row.kind === 'ou') {
          assert.ok(row.over > 0 && row.over < 1, `${sport}/${section.key} : over`)
          assert.ok(row.under > 0 && row.under < 1, `${sport}/${section.key} : under`)
          assert.ok(Math.abs(row.over + row.under - 1) < 0.02, `${sport} : over + under`)
        } else {
          assert.ok(row.p > 0 && row.p < 1, `${sport}/${section.key} : probabilité`)
        }
      }
    }
  }
})

test('les meilleures stats augmentent la probabilité de victoire', () => {
  for (const sport of SPORT_ANALYSIS_IDS) {
    const equal = forSport(sport, { home: {}, away: {} })
    const strong = forSport(sport)
    assert.ok(
      strong.result.home > equal.result.home,
      `${sport} : un favori mieux noté doit voir sa probabilité augmenter`,
    )
  }
})

test('les analyses sont déterministes et documentent leurs limites', () => {
  for (const sport of SPORT_ANALYSIS_IDS) {
    const a = forSport(sport)
    const b = forSport(sport)
    assert.deepEqual(a, b, `${sport} : résultat non déterministe`)
    assert.ok(a.factors.length >= 2)
    assert.ok(a.limits.length >= 3)
    assert.equal(typeof a.brief, 'string')
    assert.ok(a.brief.length > 30)
    assert.ok(Array.isArray(a.topPicks))
    for (const pick of a.topPicks) {
      assert.ok(pick.p > 0.5 && pick.p < 1)
      assert.ok(pick.selection && pick.market)
    }
  }
})

test('les prévisions savent produire des marchés par sport', () => {
  const fixture = {
    id: 'fx-test',
    home: 'Équipe A',
    away: 'Équipe B',
    leagueId: 'nba',
    leagueName: 'NBA',
    kickoffISO: '2026-11-28T20:00:00',
  }

  for (const sport of ['basketball', 'volleyball', 'tennis', 'hockey']) {
    const prediction = predictFixtureForSport(fixture, { sport, stats: STATS[sport] })
    assert.ok(prediction, `${sport} : prévision attendue`)
    assert.equal(prediction.sport, sport)
    assert.ok(prediction.markets.length >= 3, `${sport} : familles de marchés`)
    assert.ok(prediction.marketsCount >= 8, `${sport} : nombre de lignes`)
    assert.equal(prediction.probs.draw, 0)
    assert.ok(prediction.confidence >= 22 && prediction.confidence <= 92)
    assert.ok(Array.isArray(prediction.topPicks))
    assert.ok(prediction.expected.unit)
  }
})

test('les fournisseurs de calendrier en direct couvrent les 5 sports', () => {
  assert.deepEqual(LIVE_FIXTURE_SPORTS, [
    'football',
    'basketball',
    'volleyball',
    'tennis',
    'hockey',
  ])
  for (const sport of LIVE_FIXTURE_SPORTS) {
    assert.equal(supportsLiveFixtures(sport), true)
  }
  assert.equal(supportsLiveFixtures('curling'), false)
})

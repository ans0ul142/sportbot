import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  AI_LESSONS_KEY,
  buildPostMatchReview,
  evaluateSelection,
  readAiLessons,
  saveAiLessons,
} from '../src/lib/postMatchReview.js'
import {
  marketTypeKey,
  marketWeightsFromHistory,
  marketWinRatesFromHistory,
} from '../src/lib/comboHistory.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'
import { combos as staticCombos } from '../src/data/combos.js'
import {
  LEGACY_LOCAL_COMBOS_KEY,
  LOCAL_COMBOS_KEY,
  fetchUserCombos,
  resetLocalHistoryCounters,
} from '../src/lib/comboStorage.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const basePrediction = {
  sport: 'football',
  meta: { home: 'Arsenal', away: 'Brentford', competition: 'Premier League' },
  result: { home: 0.64, draw: 0.22, away: 0.14 },
  doubleChance: { '1X': 0.86, '12': 0.78, X2: 0.36 },
  goals: { over25: 0.62, bttsYes: 0.58 },
  expected: { homeGoals: 1.8, awayGoals: 0.95, totalGoals: 3.0 },
  topPicks: [{ market: '1X2', selection: 'Victoire Arsenal', p: 0.64 }],
}

const baseMatch = {
  id: 'post-match-1',
  status: 'finished',
  home: 'Arsenal',
  away: 'Brentford',
  score: { home: 2, away: 1 },
  halfScore: { home: 1, away: 0 },
}

test('bilan post-match : score final, points forts validés et pari IA gagné', () => {
  const review = buildPostMatchReview({
    prediction: basePrediction,
    match: baseMatch,
    report: {
      selected_market_id: '1X2',
      selection_label: 'Victoire Arsenal',
      odds: 1.55,
      confidence: 78,
    },
  })

  assert.equal(review.finished, true)
  assert.equal(review.banner, 'Match terminé · Score final : 2 - 1')
  assert.deepEqual(review.score, { home: 2, away: 1 })
  assert.deepEqual(review.halfScore, { home: 1, away: 0 })
  assert.equal(review.halfTimeText, 'Mi-temps : 1 - 0')
  assert.equal(review.selectedMarketId, '1X2')
  assert.equal(review.selection, 'Victoire Arsenal')

  const details = review.strengths.map((item) => item.detail)
  assert.ok(details.includes('Victoire Domicile validée (64 % estimés)'))
  assert.ok(details.includes('Over 2.5 buts validé (3.00 buts projetés vs 3 réels)'))
  assert.ok(details.some((detail) => detail.includes('Pari principal IA gagné')))
  assert.ok(details.some((detail) => detail.startsWith('BTTS Oui validé')))
  assert.equal(review.gaps.length, 0)
  assert.ok(review.lessons.length >= 4)
})

test('bilan post-match : détection des écarts BTTS, total et pari IA perdu', () => {
  const review = buildPostMatchReview({
    prediction: {
      ...basePrediction,
      goals: { over25: 0.7, bttsYes: 0.68 },
    },
    match: { ...baseMatch, score: { home: 2, away: 0 }, halfScore: { home: 1, away: 0 } },
    report: {
      selected_market_id: 'Les deux équipes marquent',
      selection_label: 'Oui',
      odds: 1.8,
    },
  })

  const gaps = review.gaps.map((item) => item.detail)
  assert.ok(
    gaps.includes("BTTS manqué : l'équipe extérieure n'a pas marqué malgré 0.95 xG"),
  )
  assert.ok(gaps.some((detail) => detail.startsWith('Over 2.5 buts manqué')))
  assert.ok(gaps.some((detail) => detail.includes('Pari principal IA perdu')))
  assert.ok(review.strengths.some((item) => item.detail.includes('Victoire Domicile validée')))
  assert.equal(review.items.find((item) => item.key === 'btts').validated, false)
})

test('bilan post-match : match non terminé sans faux bilan', () => {
  const review = buildPostMatchReview({
    prediction: basePrediction,
    match: { ...baseMatch, status: 'upcoming', score: null },
    report: null,
  })
  assert.equal(review.finished, false)
  assert.equal(review.banner, undefined)
  assert.deepEqual(review.strengths, [])
  assert.deepEqual(review.gaps, [])
})

test('evaluateSelection : 1N2, double chance, total, BTTS et mi-temps', () => {
  const score = { home: 2, away: 1 }
  assert.equal(
    evaluateSelection({ marketId: '1X2', selection: 'Victoire Arsenal', home: 'Arsenal', away: 'Brentford', score }).validated,
    true,
  )
  assert.equal(
    evaluateSelection({ marketId: '1X2', selection: 'V2', home: 'Arsenal', away: 'Brentford', score }).validated,
    false,
  )
  assert.equal(
    evaluateSelection({ marketId: 'Double chance', selection: '1X — domicile ou nul', home: 'Arsenal', away: 'Brentford', score }).validated,
    true,
  )
  assert.equal(
    evaluateSelection({ marketId: 'Over/Under 2.5', selection: 'Plus de 2,5 buts', home: 'Arsenal', away: 'Brentford', score }).validated,
    true,
  )
  assert.equal(
    evaluateSelection({ marketId: 'Over/Under 2.5', selection: 'Moins de 2,5 buts', home: 'Arsenal', away: 'Brentford', score }).validated,
    false,
  )
  assert.equal(
    evaluateSelection({ marketId: 'Les deux équipes marquent', selection: 'Oui', home: 'Arsenal', away: 'Brentford', score }).validated,
    true,
  )
  assert.equal(
    evaluateSelection({ marketId: 'BTTS', selection: 'Non', home: 'Arsenal', away: 'Brentford', score }).validated,
    false,
  )
  assert.equal(
    evaluateSelection({
      marketId: '1ère Mi-temps - Match nul (X)',
      selection: 'X',
      home: 'Arsenal',
      away: 'Brentford',
      score,
      halfScore: { home: 1, away: 0 },
    }).validated,
    false,
  )
})

test('localStorage sportbot:ai_lessons : enregistrement dédupliqué du bilan', () => {
  const previous = globalThis.localStorage
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    const review = buildPostMatchReview({
      prediction: basePrediction,
      match: baseMatch,
      report: { selected_market_id: '1X2', selection_label: 'Victoire Arsenal' },
    })
    saveAiLessons(review)
    saveAiLessons({ ...review, lessons: [...review.lessons, 'doublon'] })
    const stored = readAiLessons()
    assert.equal(stored.length, 1)
    assert.equal(stored[0].id, review.id)
    assert.ok(store.has(AI_LESSONS_KEY))
    assert.ok(stored[0].lessons.length >= 4)
    assert.equal(JSON.parse(store.get(AI_LESSONS_KEY)).length, 1)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('historique public : structure valide et compteurs cohérents', async () => {
  const raw = await read('public/data/history.json')
  const history = JSON.parse(raw)
  assert.ok(Array.isArray(history.combos))
  assert.ok(!Number.isNaN(Date.parse(history.generatedAt)))
  if (history.combos.length === 0 && history.summary) {
    assert.deepEqual(history.summary, { total: 0, won: 0, lost: 0, pending: 0, winRate: 0 })
  }
  if (history.summary) {
    const won = history.combos.filter((combo) => combo.status === 'won').length
    const lost = history.combos.filter((combo) => combo.status === 'lost').length
    const pending = history.combos.filter((combo) => combo.status === 'pending').length
    assert.equal(history.summary.total, history.combos.length)
    assert.equal(history.summary.won, won)
    assert.equal(history.summary.lost, lost)
    assert.equal(history.summary.pending, pending)
  }
})

test('resetLocalHistoryCounters : purge la v1, vide la v2, ne touche pas user_combos en base', async () => {
  const previous = globalThis.localStorage
  const store = new Map([
    [LEGACY_LOCAL_COMBOS_KEY, JSON.stringify([{ id: 'demo-1' }, { id: 'demo-2' }])],
    [LOCAL_COMBOS_KEY, JSON.stringify([{ id: 'recent-1' }])],
  ])
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    const result = resetLocalHistoryCounters()
    assert.equal(result.legacyRemoved, true)
    assert.ok(result.removed >= 2)
    assert.equal(store.has(LEGACY_LOCAL_COMBOS_KEY), false)
    assert.equal(store.get(LOCAL_COMBOS_KEY), '[]')
    assert.equal((await fetchUserCombos(undefined)).length, 0)

    const storage = await read('src/lib/comboStorage.js')
    assert.match(storage, /sportbot:user_combos_local_v2/)
    assert.match(storage, /export function resetLocalHistoryCounters/)
    assert.match(storage, /ne touche JAMAIS à public\.user_combos/i)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('marketWeights : taux réels par marché et pondération légère des combinés', () => {
  assert.equal(marketTypeKey('1X2', 'Victoire Arsenal'), '1X2')
  assert.equal(marketTypeKey('Double chance', '1X — domicile ou nul'), 'Double chance')
  assert.equal(marketTypeKey('Over/Under 2.5', 'Plus de 2,5 buts'), 'Over/Under 2.5')
  assert.equal(marketTypeKey('Les deux équipes marquent', 'Oui'), 'Les deux équipes marquent')

  const history = [
    {
      status: 'won',
      picks: [
        { market: 'Over/Under 2.5', selection: 'Plus de 2,5 buts', evaluation: { status: 'won' } },
        { market: 'Les deux équipes marquent', selection: 'Oui', evaluation: { status: 'lost' } },
      ],
    },
  ]
  const rates = marketWinRatesFromHistory(history)
  assert.equal(rates['Over/Under 2.5'].winRate, 100)
  assert.equal(rates['Les deux équipes marquent'].winRate, 0)
  const weights = marketWeightsFromHistory(history)
  assert.equal(weights['Over/Under 2.5'], 1.15)
  assert.equal(weights['Les deux équipes marquent'], 0.85)
  assert.deepEqual(marketWeightsFromHistory([]), {})

  const prediction = (index) => ({
    fixtureId: `weigh-fx-${index}`,
    sport: 'football',
    home: `Home ${index}`,
    away: `Away ${index}`,
    leagueId: 'epl',
    leagueName: 'Premier League',
    kickoffISO: '2026-12-19T20:00:00Z',
    confidence: 60,
    probs: { home: 0.68, draw: 0.18, away: 0.14, over15: 0.78, over25: 0.55, btts: 0.52 },
    expectedGoals: { homeGoals: 1.5, awayGoals: 1.1 },
    expected: { homeFouls: 11, awayFouls: 11, homeCorners: 5, awayCorners: 5 },
  })
  const football = Array.from({ length: 6 }, (_, index) => prediction(index + 1))

  const baseline = generateDailyCombos({ football }, staticCombos)
  const weighted = generateDailyCombos({ football }, staticCombos, {
    marketWeights: { 'Double chance': 0.5, '1X2': 1.5, 'Over/Under 1.5': 1.2 },
  })
  const baseValue = baseline.find((combo) => combo.id === 'football-value-pick')
  const weightedValue = weighted.find((combo) => combo.id === 'football-value-pick')
  assert.ok(baseValue.picks.length > 0 && weightedValue.picks.length > 0)
  assert.notEqual(baseValue.picks[0].market, weightedValue.picks[0].market)
  assert.ok(['1X2', 'Over/Under 1.5'].includes(weightedValue.picks[0].market))
})

test('migration + Edge Function : reset admin, notes d’apprentissage et injection learning_context', async () => {
  const sql = await read('supabase/migrations/20261219070000_ai_learning_and_reset.sql')
  assert.match(sql, /create table if not exists public\.ai_learning_notes/i)
  assert.match(sql, /create or replace function public\.admin_reset_stats\(\)/i)
  assert.match(sql, /security definer/i)
  assert.match(sql, /if not public\.is_admin\(\) then/i)
  assert.match(sql, /delete from public\.ai_analyses/i)
  assert.match(sql, /delete from public\.user_combos/i)
  assert.match(sql, /enable row level security/i)
  assert.match(sql, /for select\s+using \(true\)/i)
  assert.match(sql, /grant select on table public\.ai_learning_notes to anon, authenticated/i)
  assert.match(sql, /grant execute on function public\.admin_reset_stats\(\) to authenticated/i)
  assert.match(sql, /grant all on table public\.ai_learning_notes to service_role/i)
  assert.match(sql, /add column if not exists discipline text/i)

  const admin = await read('src/pages/Admin.jsx')
  assert.match(admin, /admin_reset_stats/)
  assert.match(admin, /Réinitialiser les statistiques IA & tickets/)
  assert.match(admin, /window\.confirm/)
  assert.match(admin, /onReset=\{resetStats\}/)

  const edge = await read('supabase/functions/sports-ai-advisor/index.ts')
  assert.match(edge, /action === "record_post_match_lesson"/)
  assert.match(edge, /action === "get_learning_context"/)
  assert.match(edge, /buildLearningContext/)
  assert.match(edge, /learningPromptBlock/)
  assert.match(edge, /learning_context/)
  assert.match(edge, /verifyLearningBlock/)
  assert.match(edge, /systemPrompt \+= learningBlock/)
  assert.match(edge, /discipline: discipline \|\| ""/)
  assert.match(edge, /AI_LEARNING|ai_learning_notes/)
  assert.match(edge, /trap_markets|reliable_markets/)
  assert.match(edge, /discipline: sport/)
  assert.match(edge, /select\("sport, discipline, market/)

  const advisor = await read('src/lib/aiAdvisor.js')
  assert.match(advisor, /recordPostMatchLesson/)
  assert.match(advisor, /getLearningContext/)
  assert.match(advisor, /action: 'record_post_match_lesson'/)
  assert.match(advisor, /action: 'get_learning_context'/)
})

test('Analyse + rapport : bandeau match terminé, bilan et enregistrement automatique', async () => {
  const analyse = await read('src/pages/Analyse.jsx')
  assert.match(analyse, /buildPostMatchReview/)
  assert.match(analyse, /saveAiLessons/)
  assert.match(analyse, /recordPostMatchLessonWithAI/)
  assert.match(analyse, /Match terminé · Score final/)
  assert.match(analyse, /PostMatchReview/)
  assert.match(analyse, /finishedMatch/)
  assert.match(analyse, /match\.status !== 'finished'/)
  assert.match(analyse, /review=\{postMatchReview\}/)

  const report = await read('src/components/ProAiAnalysisReport.jsx')
  assert.match(report, /PostMatchReview/)
  assert.match(report, /reviewSaving/)
  assert.match(report, /review\?\.finished/)

  const component = await read('src/components/PostMatchReview.jsx')
  assert.match(component, /bg-accent-green\/15/)
  assert.match(component, /border-accent-green\/40/)
  assert.match(component, /Points forts validés/)
  assert.match(component, /Écarts constatés/)
  assert.match(component, /Bilan comparatif Prédiction vs Réalité/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /recordPostMatchLessonWithAI/)
})

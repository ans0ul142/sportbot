import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { setSupabaseClientForTests } from '../src/lib/supabase.js'
import {
  analyzeMatchWithSupabaseAI,
  auditHistoryWithAI,
  buildLocalHistoryAuditFallback,
  buildLocalProAnalysisFallback,
} from '../src/lib/aiAdvisor.js'
import { buildProfileRecommendations } from '../src/lib/profileRecommendations.js'
import { buildLiveDynamicHistory } from '../src/lib/comboHistory.js'
import { aggregateAdminStats } from '../src/lib/adminStats.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const PROFILE_LABELS = [
  'Prudent',
  'Équilibré',
  'Agressif',
  'Spécialiste Buteurs',
  'Spécialiste Buts (+2,5 / BTTS)',
  'Combinés',
  'Paris Simples',
]

const sampleMarkets = [
  { id: 'm-1x2-home', market: '1X2', selection: 'Victoire Arsenal', odds: 1.8, probability: 64 },
  { id: 'm-dc', market: 'Double chance', selection: '1X — domicile ou nul', odds: 1.2, probability: 82 },
  { id: 'm-over', market: 'Total buts', selection: 'Plus de 2,5 buts', odds: 1.9, probability: 58 },
  { id: 'm-btts', market: 'BTTS', selection: 'Oui', odds: 1.75, probability: 56 },
  { id: 'm-away', market: '1X2', selection: 'Victoire Chelsea', odds: 4.2, probability: 22 },
]

test('CORS Edge : origines officielles, OPTIONS/POST/403/500 et repli apikey', async () => {
  const fn = await read('supabase/functions/sports-ai-advisor/index.ts')
  for (const origin of [
    'https://sportbot-ai.js.org',
    'https://sportbot-ai.vercel.app',
    'https://sportbot-nine.vercel.app',
  ]) {
    assert.ok(fn.includes(origin), `origine manquante : ${origin}`)
  }
  assert.match(fn, /vercel\.app/)
  assert.match(fn, /localhost/)
  assert.match(fn, /APP_URL/)
  assert.match(fn, /Access-Control-Allow-Origin/)
  assert.match(fn, /Access-Control-Allow-Headers/)
  assert.match(fn, /authorization, x-client-info, apikey, content-type/)
  assert.match(fn, /Access-Control-Allow-Methods/)
  assert.match(fn, /POST, OPTIONS/)
  assert.match(fn, /Vary/)
  assert.match(fn, /const isOptions = req\.method === "OPTIONS"/)
  assert.match(fn, /if \(isOptions\) \{\s*return new Response\("ok", \{ headers: cors \}\)/)
  assert.match(fn, /corsHeaders\("\*"\)/)
  assert.match(fn, /status: 403/)
  assert.match(fn, /hasSupabaseCredential/)
  assert.match(fn, /apikey/)
  assert.match(fn, /referer/i)
  assert.match(fn, /status: isClientError \? 400 : 500/)
  assert.match(fn, /headers: \{ \.\.\.cors, "Content-Type": "application\/json" \}/)
})

test('7 profils : recommandations immédiates, sélections filtrées et niveau de risque', () => {
  for (const profile of PROFILE_LABELS) {
    const recommendation = buildProfileRecommendations({
      profile,
      markets: sampleMarkets,
    })
    assert.equal(recommendation.profile, profile)
    assert.ok(recommendation.recommended, `${profile} : pari recommandé manquant`)
    assert.ok(recommendation.selections.length >= 1, `${profile} : sélections manquantes`)
    assert.ok(['faible', 'moyen', 'élevé'].includes(recommendation.riskLevel))
    assert.ok(recommendation.recommended.odds > 1)
    assert.ok(recommendation.recommended.probabilityPct > 0)
    assert.match(recommendation.reasoning, new RegExp(profile.replace(/[()+/.]/g, '\\$&')))
  }

  const prudent = buildProfileRecommendations({ profile: 'Prudent', markets: sampleMarkets })
  assert.equal(prudent.riskLevel, 'faible')
  assert.ok(prudent.selections.length <= 3)
  assert.equal(prudent.recommended.market, 'Double chance')

  const agressif = buildProfileRecommendations({ profile: 'Agressif', markets: sampleMarkets })
  assert.equal(agressif.riskLevel, 'élevé')
  assert.ok(agressif.selections.some((item) => item.odds >= 1.8))

  const buteurs = buildProfileRecommendations({
    profile: 'Spécialiste Buteurs',
    markets: sampleMarkets,
  })
  assert.ok(buteurs.selections.length >= 1)
  assert.ok(
    buteurs.selections.every((item) =>
      /but|buteur|marque|btts|total|over|under/i.test(`${item.market} ${item.selection}`),
    ),
  )

  const buts = buildProfileRecommendations({
    profile: 'Spécialiste Buts (+2,5 / BTTS)',
    markets: sampleMarkets,
  })
  assert.ok(buts.selections.some((item) => /plus de 2[.,]5|btts|deux équipes/i.test(`${item.market} ${item.selection}`)))

  const combines = buildProfileRecommendations({ profile: 'Combinés', markets: sampleMarkets })
  assert.equal(combines.riskLevel, 'moyen')
  assert.ok(combines.selections.length >= 2 && combines.selections.length <= 4)

  const simples = buildProfileRecommendations({ profile: 'Paris Simples', markets: sampleMarkets })
  assert.equal(simples.selections.length, 1)
  assert.equal(simples.recommended.probabilityPct, 82)
})

test('repli local Pro : rapport complet, profil actif et value bets calibrés', () => {
  const report = buildLocalProAnalysisFallback({
    match: { home: 'Arsenal', away: 'Chelsea', competition: 'Premier League', sport: 'football' },
    markets: sampleMarkets,
    profile: 'Équilibré',
    strategy: { name: 'Pro', rules: 'analyse critique' },
    context: {
      competition: 'Premier League',
      home: 'Arsenal',
      away: 'Chelsea',
      probabilities: { home: 0.64, draw: 0.22, away: 0.14 },
      expected: { homeGoals: 1.9, awayGoals: 1.1, totalGoals: 3 },
      goals: { over25: 0.58, bttsYes: 0.56 },
      prediction: {
        meta: { home: 'Arsenal', away: 'Chelsea' },
        result: { home: 0.64, draw: 0.22, away: 0.14 },
        expected: { homeGoals: 1.9, awayGoals: 1.1, totalGoals: 3 },
        goals: { over25: 0.58, bttsYes: 0.56 },
      },
    },
  })
  assert.equal(report.profile, 'Équilibré')
  assert.equal(report.fallback, true)
  assert.ok(report.selection_label)
  assert.ok(report.selected_market_id)
  assert.ok(report.odds > 1)
  assert.ok(report.reasoning.includes('Équilibré'))
  assert.ok(report.teams_analysis.home.strengths.length > 0)
  assert.ok(report.teams_analysis.away.weaknesses.length > 0)
  assert.ok(report.probable_scenarios.length >= 2)
  assert.ok(report.value_bets.length >= 1)
  assert.ok(report.value_bets.every((bet) => bet.odds > 1 && bet.market && bet.selection))
  assert.ok(report.traps_to_avoid.length >= 2)
  assert.ok(report.missing_data.some((item) => /Repli local/i.test(item)))
  assert.ok(report.context_and_tournament_factors.length >= 2)
})

test('repli local Audit IA : toujours un audit complet sans erreur technique', () => {
  const audit = buildLocalHistoryAuditFallback(
    { total: 10, won: 6, lost: 4, pending: 0, winRate: 60, avgWinningOdds: 1.72 },
    [
      { status: 'won', label: 'Ticket A' },
      { status: 'lost', label: 'Ticket B' },
    ],
    'u1',
  )
  assert.equal(audit.provider, 'Repli local')
  assert.equal(audit.fallback, true)
  assert.ok(audit.summary)
  assert.ok(audit.strengths.length > 0)
  assert.ok(audit.recurringMistakes.length > 0)
  assert.ok(audit.advice)
  assert.doesNotMatch(JSON.stringify(audit), /Failed to send|FunctionsFetchError/)
})

test('aiAdvisor : erreur réseau/CORS → repli local Pro et Audit, jamais de message technique', async () => {
  const calls = []
  setSupabaseClientForTests({
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, body: options.body })
        return {
          data: null,
          error: new Error('Failed to send a request to the Edge Function'),
        }
      },
    },
  })
  try {
    const profile = 'Spécialiste Buts (+2,5 / BTTS)'
    const report = await analyzeMatchWithSupabaseAI({
      match: {
        id: 'm1',
        home: 'Arsenal',
        away: 'Chelsea',
        sport: 'football',
        leagueName: 'Premier League',
        competition: 'Premier League',
      },
      markets: sampleMarkets,
      profile,
      bettorProfile: profile,
      context: {
        competition: 'Premier League',
        tournament: false,
        prediction: {
          meta: { home: 'Arsenal', away: 'Chelsea' },
          result: { home: 0.64, draw: 0.22, away: 0.14 },
          expected: { homeGoals: 1.9, awayGoals: 1.1, totalGoals: 3 },
          goals: { over25: 0.58, bttsYes: 0.56 },
        },
      },
    })
    assert.equal(report.fallback, true)
    assert.equal(report.provider_used, 'Repli local')
    assert.equal(report.analysis_data.profile, profile)
    assert.ok(report.analysis_data.selection_label)
    assert.ok(report.analysis_data.value_bets.length > 0)
    assert.doesNotMatch(JSON.stringify(report), /Failed to send a request|FunctionsFetchError/)
    assert.equal(calls[0].body.bettor_profile, profile)

    const audit = await auditHistoryWithAI(
      { total: 8, won: 5, lost: 3, pending: 0, winRate: 62.5 },
      [{ status: 'won', label: 'Ticket' }],
      'u1',
    )
    assert.equal(audit.fallback, true)
    assert.equal(audit.provider, 'Repli local')
    assert.ok(audit.strengths.length > 0)
    assert.doesNotMatch(JSON.stringify(audit), /Failed to send a request|FunctionsFetchError/)
  } finally {
    setSupabaseClientForTests(null)
  }
})

const finishedMatches = [
  { id: 'done-1', status: 'finished', home: 'Arsenal', away: 'Chelsea', score: { home: 2, away: 1 }, halfScore: { home: 1, away: 0 } },
  { id: 'done-2', status: 'finished', home: 'Real Madrid', away: 'Sevilla', score: { home: 0, away: 0 }, halfScore: { home: 0, away: 0 } },
  { id: 'live-1', status: 'live', home: 'Inter', away: 'Milan', score: { home: 1, away: 1 } },
]

const pick = (matchId, home, away, market, selection) => ({
  matchId,
  home,
  away,
  market,
  selection,
  odds: 1.8,
})

test('buildLiveDynamicHistory : fusion sans doublon, won/lost immédiat et persistance', () => {
  const today = new Date().toISOString().slice(0, 10)
  const archived = [
    {
      historyId: `${today}|today-dup`,
      id: 'today-dup',
      date: today,
      sport: 'football',
      label: 'Doublon archive',
      status: 'pending',
      picks: [pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Arsenal')],
    },
    {
      historyId: '2026-12-18|archived-lost',
      id: 'archived-lost',
      date: '2026-12-18',
      sport: 'football',
      label: 'Archive perdue',
      status: 'lost',
      picks: [pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Chelsea')],
    },
  ]
  const todayCombos = [
    {
      id: 'today-dup',
      sport: 'football',
      label: 'Doublon du jour',
      status: 'pending',
      picks: [pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Arsenal')],
    },
    {
      id: 'today-won',
      sport: 'football',
      label: 'Gagnant du jour',
      status: 'pending',
      picks: [
        pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Arsenal'),
        pick('done-2', 'Real Madrid', 'Sevilla', 'Total buts', 'Moins de 2,5 buts'),
      ],
    },
    {
      id: 'today-lost',
      sport: 'football',
      label: 'Perdant immédiat',
      status: 'pending',
      picks: [
        pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Chelsea'),
        pick('live-1', 'Inter', 'Milan', '1X2', 'Victoire Inter'),
      ],
    },
  ]
  const userCombos = [
    {
      id: 'local-user-1',
      historyId: 'user-local-user-1',
      isUserCombo: true,
      sport: 'football',
      label: 'Mon ticket',
      status: 'pending',
      picks: [pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Chelsea')],
    },
  ]
  const persisted = []
  const recorded = []
  const live = buildLiveDynamicHistory({
    archivedCombos: archived,
    todayCombos,
    userCombos,
    finishedMatches,
    persistUserCombo: (combo) => persisted.push(combo),
    recordLesson: (lesson) => recorded.push(lesson),
  })

  // Doublon archive/jour fusionné : 2 archives + 2 nouveaux du jour + 1 ticket.
  assert.equal(live.combos.length, 5)
  assert.equal(new Set(live.combos.map((combo) => combo.historyId)).size, live.combos.length)
  assert.equal(live.combos.filter((combo) => combo.id === 'today-dup').length, 1)

  const byId = new Map(live.combos.map((combo) => [combo.id, combo]))
  assert.equal(byId.get('today-won').status, 'won')
  assert.equal(byId.get('today-won').picks.every((item) => item.evaluation.status === 'won'), true)
  assert.equal(byId.get('today-lost').status, 'lost')
  // Perdu dès qu'une sélection est perdue, même si l'autre est en cours.
  assert.equal(byId.get('today-lost').picks[1].evaluation.status, 'pending')
  assert.equal(byId.get('local-user-1').status, 'lost')

  assert.equal(live.changedUserCombos.length, 1)
  assert.equal(live.changedUserCombos[0].id, 'local-user-1')
  assert.equal(persisted.length, 1)
  assert.equal(persisted[0].status, 'lost')
  assert.ok(live.lessons.some((lesson) => lesson.outcome === 'won'))
  assert.ok(live.lessons.some((lesson) => lesson.outcome === 'lost'))
  assert.ok(recorded.length >= 2)
  assert.ok(live.summary.won >= 1 && live.summary.lost >= 1)
})

test('Admin stats : les compteurs intègrent les combinés du jour évalués en direct', () => {
  const todayCombo = {
    id: 'admin-today-1',
    sport: 'football',
    label: 'Combiné du jour admin',
    status: 'pending',
    picks: [pick('done-1', 'Arsenal', 'Chelsea', '1X2', 'Victoire Arsenal')],
  }
  const stats = aggregateAdminStats({
    history: [],
    todayCombos: [todayCombo],
    finishedMatches,
    userCombos: [],
  })
  assert.equal(stats.performance.global.total, 1)
  assert.equal(stats.performance.global.won, 1)
  assert.equal(stats.performance.global.winRate, 100)
}) 

test('Analyse/History : recommandations par profil, repli et Actualiser les scores branchés', async () => {
  const analyse = await read('src/pages/Analyse.jsx')
  assert.match(analyse, /buildProfileRecommendations/)
  assert.match(analyse, /profileRecommendation/)
  assert.match(analyse, /Recommandation immédiate/)
  assert.match(analyse, /changeBettorProfile/)
  assert.match(analyse, /buildLocalProAnalysisFallback/)
  assert.match(analyse, /prediction: predictionContext/)
  assert.match(analyse, /profile: profile\.id/)
  assert.match(analyse, /bettorProfile: profile\.id/)
  assert.match(analyse, /review=\{postMatchReview\}/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /buildLiveDynamicHistory/)
  assert.match(history, /Actualiser les scores/)
  assert.match(history, /recordPostMatchLesson/)
  assert.match(history, /persistUserCombo/)
  assert.match(history, /loadPrevisions\(\)/)

  const adminStats = await read('src/lib/adminStats.js')
  assert.match(adminStats, /buildLiveDynamicHistory/)
  assert.match(adminStats, /todayCombos/)
  assert.match(adminStats, /finishedMatches/)

  const admin = await read('src/pages/Admin.jsx')
  assert.match(admin, /todayCombos/)
  assert.match(admin, /finishedMatches/)
})

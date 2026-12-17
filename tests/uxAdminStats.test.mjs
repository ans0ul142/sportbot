import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { aggregateAdminStats } from '../src/lib/adminStats.js'
import {
  buildSafe50ShareLinks,
  buildSafe50ShareText,
} from '../src/lib/share.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('bandeau « Combiné personnalisé » : dans Dashboard, juste après Analyse par match', async () => {
  const dashboard = await read('src/pages/Dashboard.jsx')
  const analyse = await read('src/pages/Analyse.jsx')

  assert.doesNotMatch(analyse, /Combiné personnalisé|Génère un combiné sur mesure|dashboard\/pronos|Bandeau Combiné/)
  assert.match(dashboard, /Analyse par match/)
  assert.match(dashboard, /Combiné personnalisé/)
  assert.match(dashboard, /Génère un combiné sur mesure à partir de tes ligues et de ton profil de parieur\./)
  assert.match(dashboard, /to="\/dashboard\/pronos"/)
  assert.match(dashboard, /<\s*Flame[^>]*\/>\s*Générer/)

  const analysisIndex = dashboard.indexOf('Analyse par match')
  const bannerIndex = dashboard.indexOf('Bandeau Combiné personnalisé')
  const filtersIndex = dashboard.indexOf('{/* Filtres */}')
  const gridIndex = dashboard.indexOf('{/* Grille de combinés')
  assert.ok(analysisIndex > 0 && bannerIndex > 0 && filtersIndex > 0 && gridIndex > 0)
  assert.ok(analysisIndex < bannerIndex, 'bandeau après Analyse par match')
  assert.ok(bannerIndex < filtersIndex, 'bandeau juste après la carte Analyse par match')
  assert.ok(bannerIndex < gridIndex, 'bandeau avant la grille des combinés')
  const between = dashboard.slice(analysisIndex, bannerIndex)
  assert.doesNotMatch(between, /Filtres|Grille de combinés|Bandeau/)
})

test('partage Safe 50 : résumé 1xBet tronqué à 15 matchs et liens WhatsApp / Telegram', () => {
  const picks = Array.from({ length: 50 }, (_, index) => ({
    matchId: `safe-m-${index + 1}`,
    home: `Home ${index + 1}`,
    away: `Away ${index + 1}`,
    market: index % 3 === 0 ? '1N2' : index % 3 === 1 ? 'Total buts' : 'Double chance',
    selection:
      index % 3 === 0
        ? `Victoire Home ${index + 1}`
        : index % 3 === 1
          ? 'Moins de (4.5) buts'
          : '1X',
    odds: 1.2,
    probability: 0.8,
  }))
  const combo = {
    id: 'safe-50',
    label: 'COMBINÉ SÉCURISÉ 50 (1.10–1.30)',
    totalOdds: 9123.45,
    picks,
  }
  const text = buildSafe50ShareText(combo, { origin: 'https://sportbot-nine.vercel.app' })
  assert.match(text, /50 matchs · cote totale cumulée : 9123\.45/)
  assert.match(text, /Home 1 – Away 1/)
  assert.match(text, /Home 15 – Away 15/)
  assert.doesNotMatch(text, /Home 16 – Away 16/)
  assert.match(text, /… et 35 autres sélections/)
  assert.match(text, /Cote totale : 9123\.45/)
  assert.match(text, /https:\/\/sportbot-nine\.vercel\.app\/dashboard\/pronos/)
  assert.match(text, /^50 matchs/m)

  const links = buildSafe50ShareLinks(combo)
  assert.match(links.whatsapp, /^https:\/\/wa\.me\/\?text=/)
  assert.match(links.telegram, /^https:\/\/t\.me\/share\/url\?url=/)
  assert.match(decodeURIComponent(links.telegram), /dashboard\/pronos/)
  assert.match(decodeURIComponent(links.telegram), /… et 35 autres sélections/)
  assert.match(decodeURIComponent(links.whatsapp), /cote totale cumulée : 9123\.45/)
  assert.equal(links.url, 'https://sportbot-nine.vercel.app/dashboard/pronos')
})

test('agrégats Admin : performance vérifiée, règles, disciplines, IA et revenus', () => {
  const history = [
    { id: 'f1', sport: 'football', status: 'won', totalOdds: 2.1 },
    { id: 'f2', sport: 'football', status: 'won', totalOdds: 3.1 },
    { id: 'f3', sport: 'football', status: 'lost', totalOdds: 2.5 },
    { id: 'f4', sport: 'football', status: 'pending', totalOdds: 2.2 },
    { id: 'b1', sport: 'basketball', status: 'won', totalOdds: 1.9 },
    { id: 'b2', sport: 'basketball', status: 'lost', totalOdds: 2.4 },
    { id: 's1', sport: 'strategie-1xbet', status: 'won', totalOdds: 3.4, label: 'STRATÉGIE SAFE 5', ruleId: 'safe-5' },
    { id: 's2', sport: 'strategie-1xbet', status: 'lost', totalOdds: 4.1, label: 'STRATÉGIE FUN 5', ruleId: 'fun-5' },
    { id: 's3', sport: 'strategie-1xbet', status: 'won', totalOdds: 2.8, label: 'STRATÉGIE R4.1 · 5', ruleId: 'rule-4.1', ruleCode: '4.1', ruleLabel: 'Touches -> 1X2' },
    { id: 's4', sport: 'strategie-1xbet', status: 'pending', totalOdds: 2.9, label: 'STRATÉGIE R1.2 · 5', ruleId: 'rule-1.2', ruleCode: '1.2', ruleLabel: 'Les deux équipes vont marquer -> Oui [Temps réglementaire]' },
  ]
  const userCombos = [
    { id: 'u1', sport: 'football', label: 'Ticket 1xBet personnalisé', status: 'lost', totalOdds: 2.0, providerUsed: 'Calibration 1xBet' },
    { id: 'u2', sport: 'strategie-1xbet', label: 'COMBINÉ SÉCURISÉ 50 · Football', status: 'won', totalOdds: 5.5, providerUsed: 'Moteur Mega Safe 50' },
  ]
  const aiAnalyses = [
    { provider_used: 'deepseek-chat' },
    { provider_used: 'DeepSeek' },
    { provider_used: 'deepseek' },
    { provider_used: 'groq' },
    { provider_used: 'Groq' },
    { provider_used: 'openrouter' },
    { provider_used: 'mistral' },
    { provider_used: 'Mistral Small (Direct Free)' },
    { provider_used: 'Mistral / Qwen Free (OpenRouter)' },
    { provider_used: 'Gemini Flash Free' },
    { provider_used: 'OpenAI OSS Free (OpenRouter)' },
  ]
  const profiles = [
    { id: 'p1', full_name: 'Awa Parrain', email: 'awa@example.com' },
    { id: 'p2', full_name: 'Moussa', email: 'moussa@example.com' },
    { id: 'p3', full_name: 'Fatou', email: 'fatou@example.com' },
    { id: 'p4', full_name: 'Yao', email: 'yao@example.com' },
  ]
  const subscriptions = [
    { user_id: 'p2', plan_id: 'monthly', amount: 7500, expires_at: '2027-01-01' },
    { user_id: 'p3', plan_id: 'weekly', amount: 2250, expires_at: '2027-01-01' },
  ]
  const payments = [
    { amount_fcfa: 7500, payment_method: 'wave', status: 'approved' },
    { amount_fcfa: 2250, payment_method: 'orange', status: 'completed' },
    { amount_fcfa: 7500, payment_method: 'mtn', status: 'pending' },
    { amount_fcfa: 2250, payment_method: 'moov', status: 'paid' },
    { amount_fcfa: 7500, payment_method: 'wave', status: 'rejected' },
  ]
  const commissions = [
    { partner_id: 'p1', referred_user_id: 'p2', amount: 1875, status: 'pending' },
    { partner_id: 'p1', referred_user_id: 'p2', amount: 1875, status: 'paid' },
    { partner_id: 'p4', referred_user_id: 'p3', amount: 563, status: 'pending' },
  ]

  const stats = aggregateAdminStats({
    history,
    userCombos,
    aiAnalyses,
    profiles,
    subscriptions,
    payments,
    commissions,
    totalProfiles: 10,
  })

  // Global : 4 gagnés, 4 perdus, 3 en attente ; cote moyenne gagnante = (2.1+3.1+1.9+3.4+2.8+5.5)/6 ≈ 3.13
  assert.equal(stats.performance.global.total, 12)
  assert.equal(stats.performance.global.won, 6)
  assert.equal(stats.performance.global.lost, 4)
  assert.equal(stats.performance.global.pending, 2)
  assert.equal(stats.performance.global.winRate, 60)
  assert.equal(stats.performance.global.avgWinningOdds, 3.13)

  // Stratégie : SAFE 5, FUN 5, Safe 50 et règles 1.1–4.3.
  assert.equal(stats.performance.strategy.summary.total, 5)
  assert.equal(stats.performance.strategy.safe5.won, 1)
  assert.equal(stats.performance.strategy.fun5.lost, 1)
  assert.equal(stats.performance.strategy.safe50.won, 1)
  assert.equal(stats.performance.strategy.rules.length, 14)
  assert.equal(stats.performance.strategy.rules.find((r) => r.code === '4.1').won, 1)
  assert.equal(stats.performance.strategy.rules.find((r) => r.code === '1.2').pending, 1)
  assert.equal(stats.performance.strategy.rules.find((r) => r.code === '3.1').total, 0)

  // Classement par discipline : football 2/3, basket 1/2.
  const football = stats.performance.byDiscipline.find((d) => d.sport === 'football')
  const basketball = stats.performance.byDiscipline.find((d) => d.sport === 'basketball')
  assert.equal(football.won, 2)
  assert.equal(football.lost, 2)
  assert.equal(football.pending, 1)
  assert.equal(football.winRate, 50)
  assert.equal(basketball.won, 1)
  assert.equal(basketball.winRate, 50)
  assert.equal(stats.performance.byDiscipline[0].sport, 'football')
  assert.equal(stats.performance.byDiscipline.length, 5)

  // IA & tickets.
  assert.equal(stats.ai.analysesTotal, 11)
  assert.deepEqual(
    Object.fromEntries(stats.ai.providers.map((p) => [p.name, p.count])),
    { Mistral: 2, Qwen: 1, OpenRouter: 2, Groq: 2, Gemini: 1, DeepSeek: 3, Autre: 0 },
  )
  assert.equal(stats.ai.ticketsTotal, 2)
  assert.equal(stats.ai.safe50Total, 1)
  assert.equal(stats.ai.personalizedTotal, 1)

  // Revenus & affiliation.
  assert.equal(stats.revenue.collectedTotal, 12000)
  assert.equal(stats.revenue.paidPaymentsCount, 3)
  assert.equal(stats.revenue.pendingPaymentsTotal, 7500)
  assert.deepEqual(
    Object.fromEntries(stats.revenue.paymentMethods.map((m) => [m.name, m.amount])),
    { Wave: 7500, 'Orange Money': 2250, MTN: 0, Moov: 2250 },
  )
  assert.equal(stats.revenue.registeredTotal, 10)
  assert.equal(stats.revenue.activeSubscribers, 2)
  assert.equal(stats.revenue.activeSubscriptionsCount, 2)
  assert.equal(stats.revenue.conversionRate, 20)
  assert.equal(stats.revenue.commissionsTotal, 4313)
  assert.equal(stats.revenue.commissionsPaid, 1875)
  assert.equal(stats.revenue.commissionsPending, 2438)
  assert.equal(stats.revenue.topReferrers[0].name, 'Awa Parrain')
  assert.equal(stats.revenue.topReferrers[0].total, 3750)
  assert.equal(stats.revenue.topReferrers[0].referred, 1)
  assert.equal(stats.revenue.topReferrers[1].name, 'Yao')
})

test('Admin : onglet Combinés supprimé, Statistiques complètes et migration RLS admin', async () => {
  const admin = await read('src/pages/Admin.jsx')
  const statsLib = await read('src/lib/adminStats.js')
  const migration = await read('supabase/migrations/20261217120000_admin_stats_user_combos.sql')

  assert.doesNotMatch(admin, /id: 'combos'/)
  assert.doesNotMatch(admin, /tab === 'combos'/)
  assert.doesNotMatch(admin, /from '\.\.\/data\/combos'/)
  assert.doesNotMatch(admin, /combos\.slice/)
  assert.match(admin, /id: 'stats', label: 'Statistiques'/)
  assert.match(admin, /aggregateAdminStats/)
  assert.match(admin, /<AdminStats/)
  assert.match(admin, /Statistiques globales/)
  assert.match(admin, /Performance Pronostics/)
  assert.match(admin, /Règles 1\.1 à 4\.3/)
  assert.match(admin, /Safe 5/)
  assert.match(admin, /Fun 5/)
  assert.match(admin, /Classement de réussite par discipline/)
  assert.match(admin, /Activité IA/)
  assert.match(admin, /Mistral/)
  assert.match(admin, /Qwen/)
  assert.match(admin, /DeepSeek/)
  assert.match(admin, /Groq/)
  assert.match(admin, /OpenRouter/)
  assert.match(admin, /Gemini/)
  assert.match(admin, /Revenus, Abonnements/)
  assert.match(admin, /Wave/)
  assert.match(admin, /Orange Money/)
  assert.match(admin, /MTN/)
  assert.match(admin, /Moov/)
  assert.match(admin, /Top parrains/)
  assert.match(admin, /Taux de conversion|Conversion inscrits/)
  assert.match(admin, /ai_analyses/)
  assert.match(admin, /user_combos/)
  assert.match(admin, /payment_transactions/)
  assert.match(admin, /affiliate_commissions/)

  // Bibliothèque d'agrégation : sources réelles demandées.
  assert.match(statsLib, /summarizeHistory/)
  assert.match(statsLib, /strategyRuleId/)
  assert.match(statsLib, /STRATEGY_RULE_CATALOG/)
  assert.match(statsLib, /normalizeAiProvider/)
  assert.match(statsLib, /normalizePaymentMethod/)
  assert.match(statsLib, /isSafe50Combo/)

  // Les admins peuvent lire les tickets personnels pour les agrégats.
  assert.match(migration, /user_combos_admin_select/)
  assert.match(migration, /public\.is_admin\(\)/)
})

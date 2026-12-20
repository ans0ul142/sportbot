/**
 * Agrégats de la console Admin — fonctions pures, testables sans réseau.
 *
 * Sources :
 *   · /data/history.json (combinés vérifiés) + public.user_combos ;
 *   · public.ai_analyses ;
 *   · public.profiles, subscriptions, payment_transactions, affiliate_commissions.
 */
import { buildLiveDynamicHistory, summarizeHistory } from './comboHistory.js'
import { strategyRuleId } from './historyFilters.js'
import { STRATEGY_RULE_CATALOG } from './bettingStrategy.js'
import { SPORTS } from '../data/sports.js'

export const AI_PROVIDERS = ['Mistral', 'Qwen', 'OpenRouter', 'Groq', 'Gemini', 'DeepSeek', 'Autre']
export const PAYMENT_METHODS = ['Wave', 'Orange Money', 'MTN', 'Moov']

const round1 = (value) => Math.round(Number(value) * 10) / 10
const round2 = (value) => Math.round(Number(value) * 100) / 100
const number = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export function normalizeAiProvider(value) {
  const raw = String(value || '').toLowerCase()
  if (raw.includes('deepseek')) return 'DeepSeek'
  if (raw.includes('qwen')) return 'Qwen'
  if (raw.includes('mistral')) return 'Mistral'
  if (raw.includes('gemini')) return 'Gemini'
  if (raw.includes('groq')) return 'Groq'
  if (raw.includes('openrouter') || raw.includes('open router') || raw.includes('openai')) {
    return 'OpenRouter'
  }
  return 'Autre'
}

export function normalizePaymentMethod(value) {
  const raw = String(value || '').toLowerCase()
  if (raw.includes('wave')) return 'Wave'
  if (raw.includes('orange')) return 'Orange Money'
  if (raw.includes('mtn')) return 'MTN'
  if (raw.includes('moov')) return 'Moov'
  return 'Autre'
}

const isPaidPayment = (payment) =>
  ['approved', 'completed', 'paid'].includes(String(payment?.status || '').toLowerCase())

export const isSafe50Combo = (combo) => {
  if (!combo) return false
  return (
    combo.ruleId === 'safe-50' ||
    /S[ÉE]CURIS[ÉE] 50/i.test(String(combo.label || '')) ||
    /safe 50|mega safe/i.test(String(combo.providerUsed || combo.provider_used || ''))
  )
}

/** Classement de réussite par discipline (5 sports). */
function disciplineRanking(allCombos) {
  return SPORTS.map((sport) => {
    const summary = summarizeHistory(allCombos.filter((combo) => combo?.sport === sport.id))
    return { sport: sport.id, name: sport.name, ...summary }
  }).sort((a, b) => b.winRate - a.winRate || b.won - a.won || a.name.localeCompare(b.name))
}

/** Détail Stratégie 1xBet : SAFE 5, FUN 5, Safe 50, règles 1.1–4.3. */
function strategyBreakdown(allCombos) {
  const strategyCombos = allCombos.filter((combo) => combo?.sport === 'strategie-1xbet')
  const groups = new Map(
    STRATEGY_RULE_CATALOG.map((rule) => [
      rule.code,
      { code: rule.code, marketLabel: rule.marketLabel, combos: [] },
    ]),
  )
  let other = []

  for (const combo of strategyCombos) {
    const id = strategyRuleId(combo)
    const code = id?.startsWith('rule-') ? id.slice('rule-'.length) : null
    if (code && groups.has(code)) groups.get(code).combos.push(combo)
    else if (id !== 'safe-5' && id !== 'fun-5' && id !== 'safe-50') other = [...other, combo]
  }

  const rules = [...groups.values()].map((group) => ({
    code: group.code,
    marketLabel: group.marketLabel,
    ...summarizeHistory(group.combos),
  }))

  return {
    summary: summarizeHistory(strategyCombos),
    safe5: summarizeHistory(
      strategyCombos.filter((combo) => strategyRuleId(combo) === 'safe-5'),
    ),
    fun5: summarizeHistory(
      strategyCombos.filter((combo) => strategyRuleId(combo) === 'fun-5'),
    ),
    safe50: summarizeHistory(
      strategyCombos.filter((combo) => strategyRuleId(combo) === 'safe-50'),
    ),
    rules,
    other: summarizeHistory(other),
  }
}

/** Analyse IA + tickets utilisateurs. */
function aiActivity(aiAnalyses, userCombos) {
  const providerCounts = Object.fromEntries(AI_PROVIDERS.map((name) => [name, 0]))
  for (const analysis of aiAnalyses) {
    providerCounts[normalizeAiProvider(analysis?.provider_used || analysis?.providerUsed)] += 1
  }
  const safe50Total = userCombos.filter(isSafe50Combo).length
  return {
    analysesTotal: aiAnalyses.length,
    providers: AI_PROVIDERS.map((name) => ({ name, count: providerCounts[name] })),
    ticketsTotal: userCombos.length,
    personalizedTotal: Math.max(0, userCombos.length - safe50Total),
    safe50Total,
  }
}

/** Revenus, conversion, moyens de paiement et parrainage. */
function revenueActivity(profiles, subscriptions, payments, commissions, totalProfiles) {
  const paidPayments = payments.filter(isPaidPayment)
  const methodMap = new Map(
    [...PAYMENT_METHODS, 'Autre'].map((name) => [name, { name, count: 0, amount: 0 }]),
  )
  for (const payment of paidPayments) {
    const method = normalizePaymentMethod(payment?.payment_method)
    const entry = methodMap.get(method)
    entry.count += 1
    entry.amount += number(payment?.amount_fcfa ?? payment?.amount)
  }

  const activeSubscriptions = subscriptions || []
  const activeUserIds = new Set(
    activeSubscriptions.map((sub) => sub?.user_id).filter(Boolean),
  )
  const registered = Number.isFinite(Number(totalProfiles))
    ? Number(totalProfiles)
    : profiles.length

  const commissionTotals = { total: 0, paid: 0, pending: 0, cancelled: 0 }
  const referrerMap = new Map()
  for (const commission of commissions) {
    const amount = number(commission?.amount)
    const status = String(commission?.status || 'pending').toLowerCase()
    commissionTotals.total += amount
    if (status === 'paid') commissionTotals.paid += amount
    else if (status === 'cancelled') commissionTotals.cancelled += amount
    else commissionTotals.pending += amount

    const partnerId = commission?.partner_id
    if (!partnerId) continue
    const entry = referrerMap.get(partnerId) || {
      partnerId,
      total: 0,
      pending: 0,
      paid: 0,
      count: 0,
      referred: new Set(),
    }
    entry.total += amount
    entry.count += 1
    if (commission?.referred_user_id) entry.referred.add(commission.referred_user_id)
    if (status === 'paid') entry.paid += amount
    else if (status !== 'cancelled') entry.pending += amount
    referrerMap.set(partnerId, entry)
  }

  const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]))
  const topReferrers = [...referrerMap.values()]
    .sort((a, b) => b.total - a.total || b.count - a.count)
    .slice(0, 5)
    .map((entry) => {
      const profile = profileById.get(entry.partnerId)
      return {
        ...entry,
        referred: entry.referred.size,
        name: profile?.full_name || profile?.email || `Parrain ${String(entry.partnerId).slice(0, 8)}`,
        email: profile?.email || '',
      }
    })

  return {
    collectedTotal: paidPayments.reduce(
      (acc, payment) => acc + number(payment?.amount_fcfa ?? payment?.amount),
      0,
    ),
    paidPaymentsCount: paidPayments.length,
    pendingPaymentsTotal: payments
      .filter((payment) => String(payment?.status || '').toLowerCase() === 'pending')
      .reduce((acc, payment) => acc + number(payment?.amount_fcfa ?? payment?.amount), 0),
    paymentMethods: [...methodMap.values()].filter(
      (entry) => entry.count > 0 || PAYMENT_METHODS.includes(entry.name),
    ),
    registeredTotal: registered,
    activeSubscribers: activeUserIds.size,
    activeSubscriptionsCount: activeSubscriptions.length,
    activeSubscriptionRevenue: activeSubscriptions.reduce(
      (acc, sub) => acc + number(sub?.amount),
      0,
    ),
    conversionRate: registered
      ? round1((activeUserIds.size / registered) * 100)
      : 0,
    commissionsTotal: round2(commissionTotals.total),
    commissionsPaid: round2(commissionTotals.paid),
    commissionsPending: round2(commissionTotals.pending),
    commissionsCancelled: round2(commissionTotals.cancelled),
    commissionsCount: commissions.length,
    topReferrers,
  }
}

/**
 * Agrège toutes les métriques Admin.
 * @param {{history?:Array,userCombos?:Array,aiAnalyses?:Array,profiles?:Array,subscriptions?:Array,payments?:Array,commissions?:Array,totalProfiles?:number}} input
 */
export function aggregateAdminStats({
  history = [],
  userCombos = [],
  todayCombos = [],
  finishedMatches = [],
  aiAnalyses = [],
  profiles = [],
  subscriptions = [],
  payments = [],
  commissions = [],
  totalProfiles,
} = {}) {
  const staticCombos = Array.isArray(history) ? history : []
  const userTickets = Array.isArray(userCombos) ? userCombos : []
  // Les archivés + les 67 combinés du jour + les tickets personnels sont
  // fusionnés et évalués en direct dès que des matchs sont terminés.
  const dynamic = buildLiveDynamicHistory({
    archivedCombos: staticCombos,
    todayCombos: Array.isArray(todayCombos) ? todayCombos : [],
    userCombos: userTickets,
    finishedMatches: Array.isArray(finishedMatches) ? finishedMatches : [],
  })
  const allCombos = dynamic.combos

  return {
    performance: {
      global: summarizeHistory(allCombos),
      strategy: strategyBreakdown(allCombos),
      byDiscipline: disciplineRanking(allCombos),
    },
    ai: aiActivity(Array.isArray(aiAnalyses) ? aiAnalyses : [], userTickets),
    revenue: revenueActivity(
      Array.isArray(profiles) ? profiles : [],
      Array.isArray(subscriptions) ? subscriptions : [],
      Array.isArray(payments) ? payments : [],
      Array.isArray(commissions) ? commissions : [],
      totalProfiles ?? (Array.isArray(profiles) ? profiles.length : 0),
    ),
  }
}

export default aggregateAdminStats

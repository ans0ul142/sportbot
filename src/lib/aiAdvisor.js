import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase.js'
import { calibrateOdd } from './bettingStrategy.js'
import { analyzeWorldMatch } from './strategyBoard.js'
import {
  buildLocalTeamsAnalysis,
  buildProfileRecommendations,
  resolveProfile,
} from './profileRecommendations.js'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const requireAdvisor = () => {
  if (!supabase) {
    throw new Error('Service IA indisponible : configuration Supabase manquante.')
  }
  return supabase
}

const throwAdvisorError = (error) => {
  if (!error) return
  throw error instanceof Error ? error : new Error(error?.message || 'Service IA indisponible.')
}

const MIN_AI_ODDS = 1.4

const resolveOddsFloor = (minOdds, strategy) => {
  const requested = Number.isFinite(Number(minOdds))
    ? Number(minOdds)
    : Number.isFinite(Number(strategy?.minOdds))
      ? Number(strategy.minOdds)
      : 1.45
  return Math.max(MIN_AI_ODDS, requested)
}

/**
 * Analyse un match via l'action standardisée `analyze_match`.
 * Les marchés sous le plancher (1,40 minimum, 1,45 par défaut) sont écartés.
 */
const toError = (value, fallback = 'Edge Function IA inaccessible.') => {
  if (value instanceof Error) return value
  const message =
    typeof value === 'string'
      ? value
      : value?.message || value?.error_description || value?.error || fallback
  return new Error(message || fallback)
}

/**
 * Appelle l'Edge Function avec repli fetch direct (apikey + Authorization).
 * Le premier échec (FunctionsFetchError/CORS) n'est jamais exposé tel quel.
 */
async function invokeAdvisor(body, client = supabase) {
  if (!client?.functions?.invoke) {
    throw new Error('Service IA indisponible : configuration Supabase manquante.')
  }
  let firstError = null
  try {
    const { data, error } = await client.functions.invoke('sports-ai-advisor', { body })
    if (!error && data) return data
    firstError = error || new Error('Réponse IA vide.')
  } catch (error) {
    firstError = error
  }

  const baseUrl = String(SUPABASE_URL || client?.supabaseUrl || '').replace(/\/+$/, '')
  const anonKey = SUPABASE_ANON_KEY || client?.supabaseKey || ''
  if (!baseUrl || typeof fetch !== 'function') {
    throw toError(firstError)
  }

  let token = anonKey
  try {
    const session = await client?.auth?.getSession?.()
    token = session?.data?.session?.access_token || anonKey
  } catch {
    /* session indisponible : apikey seule */
  }

  let response
  try {
    response = await fetch(`${baseUrl}/functions/v1/sports-ai-advisor`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    })
  } catch (error) {
    throw toError(error || firstError)
  }

  let parsed = null
  const text = await response.text().catch(() => '')
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }
  if (!response.ok) {
    throw new Error(parsed?.error || `Edge Function HTTP ${response.status}`)
  }
  if (!parsed) throw new Error('Réponse IA vide.')
  return parsed
}

/** Repli local déterministe et complet du Rapport IA Pro. */
export function buildLocalProAnalysisFallback({
  match = {},
  markets = [],
  strategy = {},
  profile = 'Équilibré',
  bettorProfile,
  context = {},
} = {}) {
  match = match || {}
  context = context && typeof context === 'object' ? context : {}
  const activeProfile = resolveProfile(bettorProfile || profile || context.profile || 'Équilibré')
  const home = match?.home || context.home || 'Domicile'
  const away = match?.away || context.away || 'Extérieur'
  const competition = match?.competition || match?.leagueName || context.competition || 'Compétition'
  const tournament = Boolean(context.tournament) ||
    /world cup|coupe du monde|\bcan\b|afcon|\beuro\b|champions league|ligue des champions|\bcopa\b|nations league/i.test(
      competition,
    )
  const prediction = context.prediction || null
  const availableMarkets = Array.isArray(markets) && markets.length
    ? markets
    : Array.isArray(prediction?.topPicks)
      ? prediction.topPicks
      : []
  const recommendation = buildProfileRecommendations({
    prediction,
    profile: activeProfile,
    markets: availableMarkets,
  })
  const fallbackMarket = {
    id: 'local-fallback-market',
    market: '1X2',
    selection: `Victoire ${home}`,
    odds: 1.55,
    probability: 55,
  }
  const main = recommendation.recommended || {
    ...fallbackMarket,
    probability: 0.55,
    probabilityPct: 55,
    calibratedOdds: 1.55,
    riskLevel: recommendation.riskLevel,
  }
  const selections = recommendation.selections.length
    ? recommendation.selections
    : [main]
  const valueBets = selections.slice(0, 4).map((selection) => ({
    market: selection.market,
    selection: selection.selection,
    odds: selection.odds,
    confidence: selection.probabilityPct,
    recommended: Boolean(selection.recommended),
    reasoning: `Profil ${activeProfile} : cote 1xBet calibrée ${selection.odds}, probabilité estimée ${selection.probabilityPct} %.`,
  }))

  const teams_analysis = buildLocalTeamsAnalysis({
    prediction,
    context: { ...context, home, away },
    match,
  })

  const probabilities = prediction?.result || context.probabilities || {}
  const expected = prediction?.expected || context.expected || {}
  const homeP = Math.round((Number(probabilities.home) || 0) * 100)
  const awayP = Math.round((Number(probabilities.away) || 0) * 100)
  const expectedTotal = Number(
    expected.totalGoals ?? expected.total ?? prediction?.meta?.lambdaTotal ?? NaN,
  )
  const contextFactors = [
    tournament
      ? 'Compétition internationale : pression psychologique, expérience tournoi et gestion émotionnelle.'
      : `Contexte de compétition : ${competition}.`,
    'Fatigue et rotations à surveiller selon le calendrier.',
    'Coups de pied arrêtés et gestion des temps faibles à intégrer.',
    `Profil actif : ${activeProfile} — ${recommendation.advice}`,
  ]
  const probableScenarios = [
    homeP >= 50
      ? `Scénario principal : ${home} prend le contrôle à domicile (${homeP} % de victoire estimée).`
      : `Scénario principal : match ouvert, ${away} capable de répondre à l'extérieur (${awayP} %).`,
    Number.isFinite(expectedTotal)
      ? `Scénario de rythme : ${expectedTotal.toFixed(2)} but(s) attendu(s), à confronter au total réel.`
      : 'Scénario de rythme : observer la maîtrise des temps faibles et les transitions.',
    activeProfile === 'Agressif'
      ? 'Scénario alternatif : recherche de valeur sur une cote plus élevée, sans garantie.'
      : 'Scénario alternatif : match verrouillé, privilégier la patience et les marchés à forte probabilité.',
  ]
  const traps = [
    activeProfile === 'Agressif'
      ? 'Éviter de surcharger le ticket : une cote élevée ne compense pas un manque de value.'
      : 'Éviter les cotes très élevées sans justification statistique.',
    'Se méfier des marchés BTTS/total en cas de rotation ou de match sans enjeu.',
    'Ne jamais considérer une sélection comme sûre ou garantie : le repli local est une lecture critique.',
  ]
  if (activeProfile === 'Paris Simples') {
    traps.push('Ne pas transformer la sélection simple en combiné artificiel.')
  }
  const missing_data = [
    ...(Array.isArray(context.missing_data) ? context.missing_data : []),
    'Repli local : pas d’appel LLM disponible, lecture fondée sur les projections et les marchés fournis.',
  ]

  return {
    selected_market_id: main.id || 'local-fallback-market',
    selection_label: main.selection,
    odds: Number(main.odds) || 1.55,
    confidence: Number(main.probabilityPct ?? Math.round((Number(main.probability) || 0.55) * 100)),
    risk_level: recommendation.riskLevel,
    reasoning: `${recommendation.reasoning} ${recommendation.advice}`,
    profile: activeProfile,
    teams_analysis,
    context_and_tournament_factors: contextFactors,
    probable_scenarios: probableScenarios,
    value_bets: valueBets,
    traps_to_avoid: traps,
    missing_data,
    fallback: true,
    provider_used: 'Repli local',
  }
}

/** Repli local déterministe et complet de l'Audit IA des performances. */
export function buildLocalHistoryAuditFallback(
  summary = {},
  recentCombos = [],
  userId = 'local',
) {
  const total = Number(summary?.total) || 0
  const won = Number(summary?.won) || 0
  const lost = Number(summary?.lost) || 0
  const pending = Number(summary?.pending) || 0
  const settled = won + lost
  const winRate = Number.isFinite(Number(summary?.winRate))
    ? Number(summary.winRate)
    : settled
      ? Math.round((won / settled) * 1000) / 10
      : 0
  const recent = Array.isArray(recentCombos) ? recentCombos : []
  const recentSettled = recent.filter((combo) => ['won', 'lost'].includes(combo?.status))
  const recentWon = recentSettled.filter((combo) => combo.status === 'won').length
  const recentLost = recentSettled.filter((combo) => combo.status === 'lost').length
  const avgOdds = Number(summary?.avgWinningOdds) || 0

  const strengths = []
  const recurringMistakes = []
  if (total === 0) {
    strengths.push('Aucun historique évalué : la base est vierge, ce qui évite tout biais de surconfiance.')
    recurringMistakes.push('Pas encore assez de résultats vérifiés pour calibrer les marchés.')
  } else {
    if (winRate >= 55) strengths.push(`Taux de réussite solide : ${winRate} % sur ${settled} combiné(s) évalué(s).`)
    else if (winRate >= 45) strengths.push(`Taux de réussite équilibré : ${winRate} % — base perfectible.`)
    else strengths.push(`Taux de réussite perfectible (${winRate} %) : la prudence reste de mise.`)
    if (won > 0) strengths.push(`${won} combiné(s) gagné(s) sur ${total} suivi(s).`)
    if (avgOdds > 1.6) strengths.push(`Cote moyenne gagnante intéressante : ${avgOdds}.`)
    if (recentWon > 0) strengths.push(`${recentWon} ticket(s) récent(s) gagné(s) sur les ${recentSettled.length} derniers résultats.`)
    if (pending > 0) strengths.push(`${pending} ticket(s) en attente : la couverture reste active.`)

    if (lost > 0) recurringMistakes.push(`${lost} combiné(s) perdu(s) : revoir les marchés à cote élevée et les sélections trop corrélées.`)
    if (recentLost > 0) recurringMistakes.push(`${recentLost} perte(s) récente(s) : analyser les marchés BTTS/total et les matchs sans enjeu.`)
    if (pending > settled && total > 0) recurringMistakes.push('Trop de paris en attente : privilégier des marchés à échéance proche.')
    if (!recurringMistakes.length) recurringMistakes.push('Surveiller les marchés qui sous-performent malgré un bon taux global.')
  }

  let advice = 'Continuer avec une mise réduite et une sélection par match.'
  if (winRate >= 60) advice = 'Maintenir la discipline actuelle, sans augmenter excessivement les mises ni les cotes.'
  else if (winRate < 40) advice = 'Réduire les combinés à cotes élevées et privilégier 2 à 3 sélections à forte probabilité.'
  else if (pending > settled) advice = 'Attendre la résolution des tickets en cours avant d’empiler de nouveaux combinés.'
  else advice = 'Équilibrer les marchés : privilégier les plus fiables et limiter les paris à faible valeur.'

  const summaryText = total === 0
    ? 'Aucun combiné évalué pour le moment : l’audit local recommande de commencer avec des mises réduites et de suivre les résultats avant d’ajuster la stratégie.'
    : `${total} combiné(s) suivi(s), ${won} gagné(s), ${lost} perdu(s), ${pending} en attente — taux de réussite ${winRate} %. Audit local déterministe : les marchés les plus fiables doivent être privilégiés, les marchés pièges limités.`

  const analysis = {
    summary: summaryText,
    strengths,
    recurring_mistakes: recurringMistakes,
    adjustment_advice: advice,
    confidence: total ? Math.min(95, Math.max(35, Math.round(winRate || 50))) : 40,
  }
  return {
    provider: 'Repli local',
    analysis,
    strengths,
    weaknesses: recurringMistakes,
    recurringMistakes,
    advice,
    summary: summaryText,
    cached: false,
    fallback: true,
    userId,
  }
}

export async function analyzeMatchWithSupabaseAI({
  match,
  markets = [],
  strategy = {},
  minOdds,
  profile,
  bettorProfile,
  context,
} = {}) {
  const floor = resolveOddsFloor(minOdds, strategy)
  const eligibleMarkets = (markets || []).filter(
    (market) => Number(market?.odds) >= floor,
  )
  if (eligibleMarkets.length === 0) {
    throw new Error('Aucun marché disponible ne respecte la cote minimale de cette stratégie.')
  }
  const home = match?.home || match?.homeTeam || 'Domicile'
  const away = match?.away || match?.awayTeam || 'Extérieur'
  const activeProfile = bettorProfile || profile || context?.profile || 'Équilibré'
  const body = {
    action: 'analyze_match',
    match: {
      id: match?.id || `${home}-${away}`,
      name: `${home} vs ${away}`,
      discipline: match?.sport || match?.discipline || 'football',
      league: match?.leagueName || match?.league || match?.competition || '',
      competition: match?.competition || match?.leagueName || match?.league || '',
      date: match?.date || match?.kickoffISO || '',
      stats: match?.stats || {},
    },
    available_markets: eligibleMarkets,
    bettor_profile: activeProfile,
    context: context && typeof context === 'object' ? context : {},
    strategy: {
      name: strategy?.name || 'analyze-match',
      rules: strategy?.rules || '',
    },
  }
  try {
    return await invokeAdvisor(body, supabase)
  } catch (error) {
    // Repli local riche : l'utilisateur obtient toujours son Rapport IA Pro,
    // même si l'Edge Function est inaccessible (CORS, réseau, 5xx).
    return {
      provider_used: 'Repli local',
      analysis_data: buildLocalProAnalysisFallback({
        match,
        markets: eligibleMarkets,
        strategy,
        profile: activeProfile,
        bettorProfile: activeProfile,
        context,
      }),
      fallback: true,
      error: null,
    }
  }
}

export async function verifyStrategyMatchWithAI({
  match,
  rule = {},
  context = {},
  availableMarkets,
  marketAvailable,
  userId,
} = {}) {
  const client = requireAdvisor()
  const home = match?.home || match?.homeTeam || 'Domicile'
  const away = match?.away || match?.awayTeam || 'Extérieur'
  const code = rule?.code || rule?.rule_code || ''
  const { data, error } = await client.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'verify_strategy_match',
      match: {
        id: match?.id || `${home}-${away}`,
        name: match?.name || `${home} vs ${away}`,
        home,
        away,
        sport: match?.sport || 'football',
        league: match?.leagueName || match?.league || match?.competition || '',
        competition: match?.competition || match?.leagueName || match?.league || '',
        date: match?.date || match?.kickoffISO || '',
      },
      rule: {
        code,
        rule_code: code,
        marketLabel: rule?.marketLabel || rule?.label || '',
        selection: rule?.selection || rule?.tip || '',
        odds: Number(rule?.odds) || 0,
        aiScore: rule?.aiScore ?? null,
      },
      context: context && typeof context === 'object' ? context : {},
      market_available: marketAvailable !== false,
      available_markets: Array.isArray(availableMarkets) ? availableMarkets : undefined,
      user_id: userId || 'local',
    },
  })
  throwAdvisorError(error)
  const raw = data?.verification || data?.result || data?.analysis_data || data || {}
  const aiScore = Number.isFinite(Number(raw.ai_score ?? raw.aiScore))
    ? Math.max(0, Math.min(100, Math.round(Number(raw.ai_score ?? raw.aiScore))))
    : 0
  const tier =
    raw.tier ||
    raw.aiTier ||
    (aiScore >= 80 ? 'high-confidence' : aiScore >= 60 ? 'standard' : 'low')
  const palier =
    raw.palier ||
    (tier === 'high-confidence'
      ? 'Haute Confiance'
      : tier === 'standard'
        ? 'Standard'
        : 'Surveillance')
  const targetOddsMin = Number(raw.target_odds_min ?? raw.targetOddsMin ?? 1.5)
  return {
    ...raw,
    provider: data?.provider_used || raw.provider_used || 'IA',
    marketAssigned:
      raw.market_assigned ?? raw.marketAssigned ?? data?.market_assigned ?? marketAvailable !== false,
    aiScore,
    tier,
    palier,
    riskLevel: raw.risk_level || raw.riskLevel || (aiScore >= 80 ? 'faible' : aiScore >= 60 ? 'moyen' : 'élevé'),
    palierConfirmed:
      raw.palier_confirmed ??
      raw.palierConfirmed ??
      (tier === 'high-confidence' ? Number(rule?.odds) >= 1.5 : tier === 'standard'),
    targetOddsMin,
    oddsOk: raw.odds_ok ?? raw.oddsOk ?? (Number(rule?.odds) >= targetOddsMin),
    reasoning: raw.reasoning || '',
    missingData: raw.missing_data || raw.missingData || [],
  }
}

const normalizeProbs = (match, prediction) => {
  const raw = prediction?.probs || match?.probs || {}
  const home = clamp(Number(raw.home) || 0.43, 0.05, 0.9)
  const draw = clamp(Number(raw.draw) || 0.27, 0.05, 0.6)
  const away = clamp(Number(raw.away) || 0.3, 0.05, 0.9)
  const total = home + draw + away
  return { home: home / total, draw: draw / total, away: away / total }
}

const predictionFor = (match) => {
  if (match?.prediction?.probs) return match.prediction
  if (match?.home && match?.away) {
    try {
      return analyzeWorldMatch(match)?.prediction || null
    } catch {
      return null
    }
  }
  return null
}

/** Marchés live calibrés 1xBet pour le match en cours. */
function liveMarkets(match) {
  const prediction = predictionFor(match)
  const probs = normalizeProbs(match, prediction)
  const minute = clamp(Number(match.minute) || 0, 0, 90)
  const remainingFactor = clamp((90 - minute) / 90, 0.05, 1)
  const home = match.home || 'Domicile'
  const away = match.away || 'Extérieur'

  return [
    {
      id: 'live-1x2-home',
      market: 'Résultat final',
      label: `Victoire ${home}`,
      selection: `Victoire ${home}`,
      odds: calibrateOdd(probs.home, 0.045),
      probability: Math.round(probs.home * 100),
    },
    {
      id: 'live-1x2-draw',
      market: 'Résultat final',
      label: 'Match nul',
      selection: 'Match nul',
      odds: calibrateOdd(probs.draw, 0.045),
      probability: Math.round(probs.draw * 100),
    },
    {
      id: 'live-1x2-away',
      market: 'Résultat final',
      label: `Victoire ${away}`,
      selection: `Victoire ${away}`,
      odds: calibrateOdd(probs.away, 0.045),
      probability: Math.round(probs.away * 100),
    },
    {
      id: 'live-next-goal-home',
      market: 'Prochain but',
      label: `${home} marque le prochain but`,
      selection: `${home} marque le prochain but`,
      odds: calibrateOdd(clamp(probs.home + 0.08, 0.2, 0.8), 0.065),
      probability: Math.round(clamp(probs.home + 0.08, 0.2, 0.8) * 100),
    },
    {
      id: 'live-next-goal-away',
      market: 'Prochain but',
      label: `${away} marque le prochain but`,
      selection: `${away} marque le prochain but`,
      odds: calibrateOdd(clamp(probs.away + 0.05, 0.15, 0.75), 0.065),
      probability: Math.round(clamp(probs.away + 0.05, 0.15, 0.75) * 100),
    },
    {
      id: 'live-total-remaining',
      market: 'Total buts restants',
      label: 'Plus de 0,5 but restant',
      selection: 'Plus de 0,5 but restant',
      odds: calibrateOdd(clamp(0.82 - remainingFactor * 0.25, 0.4, 0.88), 0.045),
      probability: Math.round(clamp(0.82 - remainingFactor * 0.25, 0.4, 0.88) * 100),
    },
  ]
}

/**
 * Audit IA de l'historique : points forts, erreurs récurrentes et conseil.
 * L'identifiant de cache est quotidien pour éviter de rappeler le LLM.
 */
export async function auditHistoryWithAI(summary, recentCombos = [], userId = 'local') {
  const cacheId = `audit-history-${userId || 'local'}-${Date.now()}`
  const recent = (recentCombos || []).slice(0, 10).map((combo) => ({
    date: combo.date,
    label: combo.label,
    sport: combo.sport,
    status: combo.status,
    totalOdds: combo.totalOdds,
    picks: (combo.picks || []).map((pick) => ({
      match: `${pick.home} – ${pick.away}`,
      selection: pick.selection,
      odds: pick.odds,
      status: pick.evaluation?.status || pick.status,
    })),
  }))
  const auditContext = {
    winRate: summary?.winRate ?? 0,
    avgWinningOdds: summary?.avgWinningOdds ?? 0,
    total: summary?.total ?? 0,
    won: summary?.won ?? 0,
    lost: summary?.lost ?? 0,
    pending: summary?.pending ?? 0,
    recent_combos: recent,
  }

  const body = {
    action: 'audit_history',
    audit_context: auditContext,
    match: {
      id: cacheId,
      name: 'Audit des performances historiques',
      discipline: 'general',
      league: 'Kôrô Kalkul',
      stats: auditContext,
    },
    available_markets: [
      { id: 'audit', label: 'Audit global', odds: 1.45 },
    ],
    strategy: {
      name: 'audit-history',
      rules:
        'Analyser objectivement le taux de réussite, les disciplines performantes, les erreurs récurrentes et proposer un ajustement concret.',
    },
  }

  try {
    const data = await invokeAdvisor(body, supabase)
    const analysis = data?.analysis_data || data || {}
    return {
      provider: data?.provider_used || 'IA',
      analysis,
      strengths: analysis.strengths || [],
      weaknesses: analysis.weaknesses || analysis.recurring_mistakes || [],
      recurringMistakes: analysis.recurring_mistakes || analysis.weaknesses || [],
      advice: analysis.adjustment_advice || analysis.advice || analysis.reasoning || '',
      summary: analysis.summary || analysis.reasoning || '',
      cached: Boolean(data?.cached),
    }
  } catch (error) {
    // Repli local riche : jamais de message technique « Failed to send… »
    return buildLocalHistoryAuditFallback(summary, recentCombos, userId)
  }
}

/**
 * Avis IA express sur un match en direct.
 * Retourne le pari live suggéré, sa cote calibrée 1xBet et une explication courte.
 */
export async function analyzeLiveMatchWithAI(match) {
  requireAdvisor()
  if (!match?.home || !match?.away) {
    throw new Error('Match incomplet pour le Flash IA.')
  }
  const score = `${match.score?.home ?? 0}-${match.score?.away ?? 0}`
  const minute = match.minute || 0
  const markets = liveMarkets(match)
  const matchId = `live-${match.id || `${match.home}-${match.away}`}-${minute}-${score}`

  const { data, error } = await supabase.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'analyze_live',
      live_context: {
        score,
        minute,
        home: match.home,
        away: match.away,
        leagueName: match.leagueName || '',
        sport: match.sport || 'football',
      },
      match: {
        id: matchId,
        name: `${match.home} vs ${match.away}`,
        discipline: match.sport || 'football',
        league: match.leagueName || '',
        date: new Date().toISOString(),
        stats: {
          score: match.score || { home: 0, away: 0 },
          minute,
          status: 'live',
          sport: match.sport || 'football',
        },
      },
      available_markets: markets,
      strategy: {
        name: 'live-flash',
        rules: 'Choisir un seul pari live pertinent parmi les marchés fournis et expliquer en 2 phrases maximum.',
      },
    },
  })
  throwAdvisorError(error)
  const analysis = data?.analysis_data || {}
  const selected =
    markets.find((market) => market.id === analysis.selected_market_id) ||
    markets.find((market) => market.label === analysis.selection_label) ||
    markets[0]
  return {
    provider: data?.provider_used || 'IA',
    marketId: selected?.id || analysis.selected_market_id || 'live-1x2-home',
    market: selected?.market || 'Résultat final',
    selection: analysis.selection_label || selected?.label || selected?.selection || 'Victoire domicile',
    odds: Number(analysis.odds) || selected?.odds || 1.45,
    confidence: Number(analysis.confidence) || selected?.probability || 0,
    explanation: analysis.reasoning || 'Avis IA live express.',
    error: null,
  }
}

/**
 * Filtre IA silencieux du Combiné Sécurisé 50.
 * Envoie les candidats pré-filtrés à l'Edge Function, récupère uniquement
 * les identifiants retenus + leur ordre, et ne renvoie jamais de commentaire.
 * En cas d'échec IA, renvoie la liste pré-filtrée telle quelle (aucun blocage).
 */
export async function deepFilterSafe50WithAI(
  candidates = [],
  { scope = 'multi', sport = null } = {},
) {
  const list = Array.isArray(candidates) ? candidates.slice(0, 50) : []
  if (!list.length) return []
  const byId = new Map(
    list.map((candidate) => [String(candidate.matchId || candidate.match_id || candidate.id || ''), candidate]),
  )
  const payload = list.map((candidate) => ({
    match_id: String(candidate.matchId || candidate.match_id || candidate.id || ''),
    home: candidate.home || '',
    away: candidate.away || '',
    sport: candidate.sport || 'football',
    competition: candidate.competition || candidate.leagueName || '',
    market: candidate.market || '',
    selection: candidate.selection || '',
    probability: Math.round((Number(candidate.probability) || 0) * 1000) / 1000,
    odds: Number(candidate.odds) || 0,
    kickoffISO: candidate.kickoffISO || '',
  }))
  try {
    const data = await invokeAdvisor({
      action: 'filter_safe50_events',
      candidates: payload,
      scope,
      sport,
      strategy: {
        name: 'safe-50',
        rules:
          'Filtrer les matchs pièges (enjeu, dynamique, rotation, derby) et classer les sélections les plus solides. Aucun commentaire affiché.',
      },
    })
    const selections = Array.isArray(data?.selections) ? data.selections : []
    const ordered = []
    const seen = new Set()
    for (const item of selections) {
      const id = String(item?.match_id || item?.matchId || item?.id || '')
      if (!id || seen.has(id) || !byId.has(id)) continue
      if (item?.keep === false) continue
      seen.add(id)
      ordered.push(byId.get(id))
    }
    return ordered.length ? ordered : list
  } catch {
    return list
  }
}

/**
 * Radar IA : scanne jusqu'à 12 matchs visibles et renvoie les 3 meilleures
 * opportunités individuelles du jour, avec leurs cotes calibrées 1xBet.
 */
export async function scanTopMatchesWithAI(matches, sportName = 'Multi-sport') {
  requireAdvisor()
  const pool = (matches || []).slice(0, 12)
  if (pool.length === 0) throw new Error('Aucun match visible à scanner.')

  const candidates = pool.map((match) => {
    const prediction = predictionFor(match)
    const probs = normalizeProbs(match, prediction)
    const home = match.home || 'Domicile'
    const away = match.away || 'Extérieur'
    const markets = [
      {
        id: `${match.id}-1x2-home`,
        market: '1X2',
        label: `Victoire ${home}`,
        selection: home,
        odds: calibrateOdd(probs.home, 0.045),
        probability: Math.round(probs.home * 100),
      },
      {
        id: `${match.id}-1x2-away`,
        market: '1X2',
        label: `Victoire ${away}`,
        selection: away,
        odds: calibrateOdd(probs.away, 0.045),
        probability: Math.round(probs.away * 100),
      },
      {
        id: `${match.id}-over25`,
        market: 'Total buts 2.5',
        label: 'Plus de 2,5 buts',
        selection: 'Plus de 2,5 buts',
        odds: calibrateOdd(0.52, 0.045),
        probability: 52,
      },
      {
        id: `${match.id}-btts`,
        market: 'Les deux équipes marquent',
        label: 'Les deux équipes marquent : Oui',
        selection: 'Oui',
        odds: calibrateOdd(0.56, 0.045),
        probability: 56,
      },
    ]
    return {
      id: match.id,
      name: `${home} vs ${away}`,
      home,
      away,
      leagueName: match.leagueName || '',
      kickoff: match.kickoff || '',
      probability: Math.round(Math.max(probs.home, probs.draw, probs.away) * 100),
      markets,
    }
  })

  const { data, error } = await supabase.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'scan_matches',
      discipline: sportName || 'Multi-sport',
      matches_list: candidates,
      strategy: {
        name: 'radar-top3',
        rules:
          'Sélectionner exactement les 3 meilleures opportunités individuelles parmi les marchés fournis. Une seule sélection par match, cotes 1xBet calibrées.',
      },
    },
  })
  throwAdvisorError(error)

  const selections = data?.combo_data?.selections || data?.selections || []
  const suggestions = []
  for (const selection of selections) {
    const entry =
      candidates.find((candidate) => String(candidate.id) === String(selection.match_id)) ||
      candidates.find((candidate) => candidate.name === selection.match_name)
    if (!entry) continue
    const market =
      entry.markets.find((item) => item.id === selection.market_id) ||
      entry.markets.find((item) => item.label === selection.selection) ||
      entry.markets[0]
    suggestions.push({
      matchId: entry.id,
      home: entry.home,
      away: entry.away,
      matchName: entry.name,
      leagueName: entry.leagueName,
      kickoff: entry.kickoff,
      marketId: market?.id,
      market: market?.market || '1X2',
      selection: selection.selection || market?.label || market?.selection,
      label: selection.selection || market?.label || market?.selection,
      odds: Number(selection.odds) || market?.odds || 1.45,
      confidence: Number(selection.confidence) || market?.probability || 0,
      reasoning: selection.reasoning || selection.reason || '',
    })
    if (suggestions.length >= 3) break
  }

  return {
    provider: data?.provider_used || 'IA',
    suggestions,
    advice: data?.combo_data?.global_advice || data?.global_advice || '',
  }
}

/**
 * Génère un ticket combiné 1xBet (3 à 5 matchs) pour une discipline donnée
 */
export async function generateComboWithSupabaseAI({
  discipline,
  matches = [],
  strategy = {},
  minOdds,
} = {}) {
  const client = requireAdvisor()
  const floor = resolveOddsFloor(minOdds, strategy)
  const candidates = (matches || [])
    .filter(
      (m) =>
        !discipline ||
        String(m.sport || m.discipline || '').toLowerCase() === String(discipline).toLowerCase(),
    )
    .map((m) => {
      const home = m.home || m.homeTeam || 'Domicile'
      const away = m.away || m.awayTeam || 'Extérieur'
      return {
        id: m.id || `${home}-${away}`,
        name: `${home} vs ${away}`,
        markets: (m.markets || []).filter(
          (market) => Number(market?.odds) >= floor,
        ),
      }
    })
    .filter((m) => m.markets.length > 0)
    .slice(0, 15)

  const { data, error } = await client.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'generate_combo',
      discipline,
      matches_list: candidates,
      strategy: {
        name: strategy?.name || 'generate-combo',
        rules: strategy?.rules || '',
      },
    },
  })
  throwAdvisorError(error)
  return data
}

/**
 * Enregistre un bilan post-match (ou un combiné évalué) via l'Edge Function.
 * Les leçons sont écrites dans public.ai_learning_notes (service_role).
 */
export async function recordPostMatchLesson({
  review = null,
  match = null,
  lessons = null,
  outcome = null,
  combo = null,
  userId = 'local',
} = {}) {
  const client = requireAdvisor()
  const body = {
    action: 'record_post_match_lesson',
    review: review || null,
    match: match || null,
    lessons: Array.isArray(lessons) ? lessons : null,
    outcome: outcome || combo?.status || review?.outcome || null,
    combo: combo
      ? {
          id: combo.id || combo.historyId || '',
          sport: combo.sport || 'football',
          label: combo.label || '',
          status: combo.status || outcome || '',
          totalOdds: Number(combo.totalOdds) || null,
          picks: (combo.picks || []).map((pick) => ({
            matchId: pick.matchId,
            market: pick.market,
            selection: pick.selection,
            status: pick.evaluation?.status || pick.status || combo.status || '',
            odds: Number(pick.odds) || null,
            leagueName: pick.leagueName || pick.competition || '',
          })),
        }
      : null,
    user_id: userId || 'local',
  }
  return invokeAdvisor(body, client)
}

/** Alias explicite pour les appels issus du bilan post-match. */
export async function recordPostMatchLessonWithAI(args = {}) {
  return recordPostMatchLesson(args)
}

/** Récupère les directives de calibration apprises des évaluations réelles. */
export async function getLearningContext({ discipline, limit = 200 } = {}) {
  const client = requireAdvisor()
  const data = await invokeAdvisor(
    {
      action: 'get_learning_context',
      discipline: discipline || null,
      limit,
    },
    client,
  )
  return data?.learning_context || data || {}
}

export async function getLearningContextWithAI(args = {}) {
  return getLearningContext(args)
}

/** Alias court de vérification d'un marché Stratégie. */
export async function verifyStrategyMatch(args = {}) {
  return verifyStrategyMatchWithAI(args)
}

/** Alias historique conservé pour compatibilité. */
export async function generateDisciplineComboWithAI(args = {}) {
  return generateComboWithSupabaseAI(args)
}

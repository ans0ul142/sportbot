import { supabase } from './supabase.js'
import { calibrateOdd } from './bettingStrategy.js'
import { analyzeWorldMatch } from './strategyBoard.js'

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
export async function analyzeMatchWithSupabaseAI({
  match,
  markets = [],
  strategy = {},
  minOdds,
  profile,
  bettorProfile,
  context,
} = {}) {
  const client = requireAdvisor()
  const floor = resolveOddsFloor(minOdds, strategy)
  const eligibleMarkets = (markets || []).filter(
    (market) => Number(market?.odds) >= floor,
  )
  if (eligibleMarkets.length === 0) {
    throw new Error('Aucun marché disponible ne respecte la cote minimale de cette stratégie.')
  }
  const home = match?.home || match?.homeTeam || 'Domicile'
  const away = match?.away || match?.awayTeam || 'Extérieur'
  const { data, error } = await client.functions.invoke('sports-ai-advisor', {
    body: {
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
      bettor_profile: bettorProfile || profile || '',
      context: context && typeof context === 'object' ? context : {},
      strategy: {
        name: strategy?.name || 'analyze-match',
        rules: strategy?.rules || '',
      },
    },
  })
  throwAdvisorError(error)
  return data
}

/**
 * Audit IA d'un marché de règle Stratégie 1xBet (3 étapes) :
 * marché attribué, score contextuel /100, palier Standard / Haute Confiance.
 */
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
  requireAdvisor()
  // Identifiant unique par audit : le cache public n'est jamais partagé entre
  // utilisateurs (et l'Edge Function ignore le cache pour les match_id audit-*).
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

  const { data, error } = await supabase.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'audit_history',
      audit_context: auditContext,
      match: {
        id: cacheId,
        name: 'Audit des performances historiques',
        discipline: 'general',
        league: 'Sportbot',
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
    },
  })
  throwAdvisorError(error)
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
  const { data, error } = await client.functions.invoke('sports-ai-advisor', { body })
  throwAdvisorError(error)
  return data
}

/** Alias explicite pour les appels issus du bilan post-match. */
export async function recordPostMatchLessonWithAI(args = {}) {
  return recordPostMatchLesson(args)
}

/** Récupère les directives de calibration apprises des évaluations réelles. */
export async function getLearningContext({ discipline, limit = 200 } = {}) {
  const client = requireAdvisor()
  const { data, error } = await client.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'get_learning_context',
      discipline: discipline || null,
      limit,
    },
  })
  throwAdvisorError(error)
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

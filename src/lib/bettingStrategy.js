/**
 * ============================================================================
 *  STRATÉGIE PARI FOOTBALL — cotes calibrées 1xBet + 4 catégories (14 règles actives)
 * ============================================================================
 *  Module pur : probabilités Poisson/Dixon-Coles → cotes avec marge bookmaker
 *  (~5,5 %) → scores exacts TR / 1re MT / 2e MT → signaux de la stratégie,
 *  avec taux de réussite estimé et niveau (ultra-safe / safe).
 *
 *  Correspondance officielle des 13 règles actives :
 *    1. +1,5 but 2e MT          ← 3-2 favori ≤ 18
 *    2. +0,5 but 1re MT         ← 0-0 TR ≥ 3
 *    3. +2,5 buts TR            ← 2-2 ≤ 10
 *    4. BTTS                    ← 2-2 ≤ 13
 *    5. +1,5 buts TR            ← 1-0, 0-0, 0-1 tous ≥ 10
 *    6. -3,5 buts TR            ← plus petite cote exacte ≤ 5
 *    7. But dans chaque MT      ← 0-0 1re MT ≥ 4
 *    8. Nul au moins une MT     ← cote nulle identique 1re MT / TR
 *    9A. Touches                ← victoire du favori offensif (attaque/possession)
 *    9B. Tirs au but            ← victoire du favori (tirs cadrés projetés)
 *    9C. Dégagements de but     ← victoire de l’outsider (pression subie)
 *    12. Score chaque MT        ← DC12 ≥ 1,5 puis 2-2 2e MT ≥ 19
 *    13. Une équipe +1,5 but    ← Total -2,5 1re MT ≥ 1,15
 *    14. Tableau 0-0            ← informatif uniquement, jamais en combiné
 * ============================================================================
 */
import { marketsFromMatrix, scoreMatrix } from './prediction.js'

export const BOOKMAKER_MARGIN = 0.045
export const STATS_MARGIN = 0.065
export const EXACT_SCORE_MARGIN = 0.085
export const MIN_ONE_XBET_ODDS = 1.45
export const ACTIVE_STRATEGY_RULES = 14
export const STRATEGY_RULES = 15 // 14 règles actives + le Tableau 0-0 informatif
export const ULTRA_SAFE_THRESHOLD = 80
export const SAFE_THRESHOLD = 60

/** Pondération du score contextuel IA /100 (architecture en 3 étapes). */
export const AI_SCORE_WEIGHTS = {
  base: 50,
  stake: 20,
  tactical: 20,
  calendar: 10,
  trap: 25,
}

export const AI_TIER_THRESHOLDS = { high: 80, standard: 60 }

/** Décalage standard par discipline pour la Catégorie 3 (réduit de 1 en Haute Confiance). */
export const STAT_DISCIPLINE_D = { corners: 2, fouls: 3, touches: 4 }

const normalizeToken = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.:]+/g, '_')
    .replace(/^_+|_+$/g, '')

/** Alias de marchés acceptés pour la vérification préalable (étape 1). */
export const STRATEGY_MARKET_ALIASES = {
  '1.1': ['1.1', 'r1.1', 'tr:over25', 'over25', 'total_over_2_5', 'total:over25'],
  '1.2': ['1.2', 'r1.2', 'tr:btts', 'btts', 'btts_yes', 'les_deux_equipes_vont_marquer'],
  '1.3': ['1.3', 'r1.3', 'tr:over15', 'over15', 'total_over_1_5', 'total:over15'],
  '1.4': ['1.4', 'r1.4', 'tr:under35', 'under35', 'total_under_3_5', 'total:under35'],
  '1.5': ['1.5', 'r1.5', 'ht2:over15', 'second_half_over15', '2e_mi_temps_total_plus_de_1_5'],
  '2.1': ['2.1', 'r2.1', 'ht1:over05', 'over05_ht1', '1re_mi_temps_total_plus_de_0_5'],
  '2.2': ['2.2', 'r2.2', 'halves:goal', 'goal_each_half', 'but_dans_chaque_mi_temps'],
  '2.3': ['2.3', 'r2.3', 'halves:draw', 'draw_at_least_one_half', 'nul_au_moins_une_mi_temps'],
  '3.1': ['3.1', 'r3.1', 'stat:touches', 'touches', 'touches_total', 'stat:touches:total'],
  '3.2': ['3.2', 'r3.2', 'stat:fouls', 'fouls', 'fautes', 'stat:fouls:total'],
  '3.3': ['3.3', 'r3.3', 'stat:corners', 'corners', 'stat:corners:total'],
  '4.1': ['4.1', 'r4.1', 'stat:touches:1x2', 'touches_1x2', 'touches:1x2'],
  '4.2': ['4.2', 'r4.2', 'stat:shots:1x2', 'shots_1x2', 'tirs_cadres_1x2'],
  '4.3': ['4.3', 'r4.3', 'stat:clearances:1x2', 'clearances_1x2', 'degagements_1x2'],
}

const marketAliases = (code) => {
  const base = [...(STRATEGY_MARKET_ALIASES[code] || [code])]
  const spec = STRATEGY_RULE_CATALOG.find((rule) => rule.code === code)
  if (spec?.marketLabel) base.push(spec.marketLabel)
  if (spec?.selection) base.push(spec.selection)
  return base.map(normalizeToken)
}

/**
 * Résout les marchés disponibles/attribués.
 * - tableau = liste blanche des marchés attribués au match ;
 * - objet = carte marché -> booléen / { available } (les clés absentes restent disponibles).
 */
export function resolveMarketAvailability(prediction = {}, options = {}) {
  const listSources = [
    options.availableMarkets,
    options.marketsAvailable,
    options.assignedMarkets,
    options.marketAvailability,
    prediction?.available_markets,
    prediction?.availableMarkets,
    prediction?.assigned_markets,
    prediction?.assignedMarkets,
    prediction?.markets_available,
  ]
  const mapSources = [
    options.marketAvailability && !Array.isArray(options.marketAvailability) ? options.marketAvailability : null,
    options.marketsAvailability,
    prediction?.market_availability,
    prediction?.marketAvailability,
    prediction?.availableMarkets && !Array.isArray(prediction.availableMarkets) ? prediction.availableMarkets : null,
    prediction?.markets && typeof prediction.markets === 'object' && !Array.isArray(prediction.markets)
      ? prediction.markets
      : null,
  ]
  const mapSource = mapSources.find((value) => value && typeof value === 'object' && !Array.isArray(value))
  const listSource = listSources.find((value) => Array.isArray(value))

  if (mapSource) {
    const tokens = new Set(Object.keys(mapSource).map(normalizeToken))
    return {
      mode: 'map',
      tokens,
      mapSource,
      isAvailable: (code) => {
        const entries = Object.entries(mapSource)
        for (const alias of marketAliases(code)) {
          const found = entries.find(([key]) => normalizeToken(key) === alias)
          if (!found) continue
          const value = found[1]
          if (value === false || value === null) return false
          if (value && typeof value === 'object') {
            if (value.available === false || value.assigned === false) return false
            if (String(value.status || '').toLowerCase() === 'unavailable') return false
          }
          return true
        }
        return true
      },
    }
  }
  if (listSource) {
    const tokens = new Set(
      listSource.map((item) =>
        normalizeToken(
          typeof item === 'string'
            ? item
            : item?.code || item?.id || item?.market || item?.label || item?.name || '',
        ),
      ),
    )
    return {
      mode: 'list',
      tokens,
      isAvailable: (code) => marketAliases(code).some((alias) => tokens.has(alias)),
    }
  }
  return { mode: 'all', tokens: new Set(), isAvailable: () => true }
}

const aiValuePoints = (value, max) => {
  if (value === true) return max
  if (value === false || value == null || value === '') return 0
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0
    return clamp(value <= 1 ? value * max : value, 0, max)
  }
  if (typeof value === 'string') {
    const text = value.toLowerCase()
    if (/(high|fort|strong|good|oui|yes|true|derby|final|europe|titre|maintien)/.test(text)) return max
    if (/(medium|moyen|average|normal)/.test(text)) return max * 0.5
    return 0
  }
  return 0
}

const AI_FIELDS = {
  stake: ['stake', 'enjeu', 'importance', 'pressure', 'knockout', 'elimination', 'eliminationDirecte', 'final', 'title', 'titleRace', 'titre', 'europe', 'european', 'europeen', 'relegation', 'maintien', 'maintenance', 'derby', 'rivalry', 'rivalite', 'mustWin', 'qualification', 'playoff', 'cupFinal', 'coupe', 'topMatch'],
  tactical: ['tactical', 'tactique', 'tactics', 'form', 'forme', 'formIndex', 'bonneForme', 'momentum', 'tacticalEdge', 'goodForm', 'xgEdge', 'styleEdge', 'pressing', 'qualiteTactique'],
  calendar: ['home', 'homeAdvantage', 'avantageDomicile', 'domicile', 'isHome', 'rest', 'rested', 'repos', 'calendar', 'calendrier', 'calendarAdvantage', 'schedule', 'scheduleAdvantage', 'homeCrowd', 'frais'],
  trap: ['trap', 'piege', 'noStake', 'sansEnjeu', 'deadRubber', 'rotation', 'rotationBeforeCup', 'rotationAvantCoupe', 'cupRotation', 'motivationLow', 'peuMotivation', 'tired', 'fatigue', 'trapMatch'],
}

export function computeAiScoreBreakdown(context = {}) {
  const ctx = context && typeof context === 'object' ? context : {}
  const categoryPoints = (keys, max) =>
    Math.max(0, ...keys.map((key) => aiValuePoints(ctx[key], max)))
  const stake = categoryPoints(AI_FIELDS.stake, AI_SCORE_WEIGHTS.stake)
  const tactical = categoryPoints(AI_FIELDS.tactical, AI_SCORE_WEIGHTS.tactical)
  const calendar = categoryPoints(AI_FIELDS.calendar, AI_SCORE_WEIGHTS.calendar)
  const trap = categoryPoints(AI_FIELDS.trap, AI_SCORE_WEIGHTS.trap)
  const score = clamp(
    Math.round(AI_SCORE_WEIGHTS.base + stake + tactical + calendar - trap),
    0,
    100,
  )
  return {
    score,
    breakdown: {
      base: AI_SCORE_WEIGHTS.base,
      stake,
      tactical,
      calendar,
      trap,
    },
    tier: score >= AI_TIER_THRESHOLDS.high ? 'high-confidence' : score >= AI_TIER_THRESHOLDS.standard ? 'standard' : 'low',
    palier: score >= AI_TIER_THRESHOLDS.high ? 'Haute Confiance' : score >= AI_TIER_THRESHOLDS.standard ? 'Standard' : 'Surveillance',
  }
}

/** Score contextuel IA /100 (base 50 + enjeu 20 + tactique 20 + calendrier 10 - piège 25). */
export function computeAiScore(context = {}) {
  return computeAiScoreBreakdown(context).score
}

/** Catalogue exact des 4 catégories et des 14 règles actives 1xBet. */
export const STRATEGY_RULE_CATALOG = [
  { code: '1.1', category: 1, marketLabel: 'Total -> Total Plus de (2.5) [Temps réglementaire]', selection: 'Total Plus de (2.5)' },
  { code: '1.2', category: 1, marketLabel: 'Les deux équipes vont marquer -> Oui [Temps réglementaire]', selection: 'Oui' },
  { code: '1.3', category: 1, marketLabel: 'Total -> Total Plus de (1.5) [Temps réglementaire]', selection: 'Total Plus de (1.5)' },
  { code: '1.4', category: 1, marketLabel: 'Total -> Total Moins de (3.5) [Temps réglementaire]', selection: 'Total Moins de (3.5)' },
  { code: '1.5', category: 1, marketLabel: '2ème Mi-temps -> Total Plus de (1.5)', selection: 'Total Plus de (1.5)' },
  { code: '2.1', category: 2, marketLabel: '1ère Mi-temps -> Total Plus de (0.5)', selection: 'Total Plus de (0.5)' },
  { code: '2.2', category: 2, marketLabel: 'But dans chaque mi-temps -> Oui', selection: 'Oui' },
  { code: '2.3', category: 2, marketLabel: 'Match nul dans au moins une mi-temps -> Oui', selection: 'Oui' },
  { code: '3.1', category: 3, marketLabel: 'Touches -> Total (Temps réglementaire)', selection: 'Total Plus ou Moins de (L ± 2)' },
  { code: '3.2', category: 3, marketLabel: 'Fautes -> Total (Temps réglementaire)', selection: 'Total Plus ou Moins de (L ± 2)' },
  { code: '3.3', category: 3, marketLabel: 'Corners -> Total (Temps réglementaire)', selection: 'Total Plus ou Moins de (L ± 2)' },
  { code: '4.1', category: 4, marketLabel: 'Touches -> 1X2', selection: 'V1 ou V2' },
  { code: '4.2', category: 4, marketLabel: 'Tirs cadrés -> 1X2', selection: 'V1 ou V2' },
  { code: '4.3', category: 4, marketLabel: 'Dégagements de but -> 1X2', selection: 'V1 ou V2 (inversé)' },
]

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round2 = (value) => Math.round(value * 100) / 100
const percentage = (probability) => Math.round(clamp(Number(probability) || 0, 0, 1) * 100)

/** Cote 1xBet à partir d'une probabilité (marge incluse, plancher réaliste). */
export function calibrateOdd(probability, margin = BOOKMAKER_MARGIN, { min = MIN_ONE_XBET_ODDS } = {}) {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0) return 1000
  const safeMargin = clamp(Number(margin) || 0, 0, 0.5)
  return Math.max(min, round2((1 - safeMargin) / p))
}

/** Matrice de cotes exactes `home-away` jusqu'à 6 buts par équipe. */
export function exactScoreOdds(lambdaHome, lambdaAway, margin = EXACT_SCORE_MARGIN) {
  const home = clamp(Number(lambdaHome) || 0, 0.05, 6)
  const away = clamp(Number(lambdaAway) || 0, 0.05, 6)
  const matrix = scoreMatrix(home, away)
  const odds = {}

  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      odds[`${i}-${j}`] = calibrateOdd(matrix[i]?.[j] || 0, margin)
    }
  }

  return odds
}

function safestOdd(odds) {
  return Math.min(...Object.values(odds || {}).filter((value) => Number.isFinite(value)))
}

function minDrawOdd(odds) {
  return Math.min(odds['0-0'], odds['1-1'], odds['2-2'])
}

function levelFor(successRate) {
  if (successRate >= ULTRA_SAFE_THRESHOLD) return 'ultra-safe'
  if (successRate >= SAFE_THRESHOLD) return 'safe'
  return 'low'
}

function tableTipFor(zeroZeroOdd) {
  if (zeroZeroOdd >= 2 && zeroZeroOdd <= 5) return '-2,5 buts'
  if (zeroZeroOdd >= 6 && zeroZeroOdd <= 9) return '-3,5 buts'
  if (zeroZeroOdd >= 10 && zeroZeroOdd <= 17) return '+1,5 buts'
  if (zeroZeroOdd >= 18 && zeroZeroOdd <= 25) return '+2,5 buts'
  if (zeroZeroOdd > 25) return '+2,5 buts et plus'
  return null
}

function probabilityForTip(tip, markets) {
  const goals = markets.tr.goals
  if (tip === '-2,5 buts') return 1 - goals.over25
  if (tip === '-3,5 buts') return 1 - goals.over35
  if (tip === '+1,5 buts') return goals.over15
  if (tip === '+2,5 buts' || tip === '+2,5 buts et plus') return goals.over25
  return 0
}

/** Les 3 issues « Score dans chaque mi-temps » : 1<2, 1=2, 1>2. */
function halvesOutcomeProbabilities(firstMarkets, secondMarkets) {
  let less = 0
  let equal = 0
  let greater = 0
  for (const [firstTotal, firstP] of Object.entries(firstMarkets.totals)) {
    for (const [secondTotal, secondP] of Object.entries(secondMarkets.totals)) {
      const a = Number(firstTotal)
      const b = Number(secondTotal)
      const p = firstP * secondP
      if (a < b) less += p
      else if (a > b) greater += p
      else equal += p
    }
  }
  const total = less + equal + greater || 1
  return {
    less: less / total,
    equal: equal / total,
    greater: greater / total,
  }
}

/** Construit toutes les cotes et les 14 règles actives + tableau 0-0 pour un match. */
export function buildBettingStrategy(prediction, options = {}) {
  const { margin = BOOKMAKER_MARGIN, overrides = {} } = options || {}
  const expected = prediction?.expectedGoals || prediction?.expected || {}
  const lambdaHome =
    Number(prediction?.meta?.lambdaH) || Number(expected.homeGoals ?? expected.home) || 1.35
  const lambdaAway =
    Number(prediction?.meta?.lambdaA) || Number(expected.awayGoals ?? expected.away) || 1.1
  const firstHalfShare = clamp(Number(prediction?.meta?.firstHalfShare) || 0.45, 0.35, 0.55)

  const tr = exactScoreOdds(lambdaHome, lambdaAway, margin + 0.04)
  const ht1 = exactScoreOdds(
    lambdaHome * firstHalfShare,
    lambdaAway * firstHalfShare,
    margin + 0.04,
  )
  const ht2 = exactScoreOdds(
    lambdaHome * (1 - firstHalfShare),
    lambdaAway * (1 - firstHalfShare),
    margin + 0.04,
  )

  const mainMargin = margin
  const statsMargin = margin + 0.02

  const trMarkets = marketsFromMatrix(scoreMatrix(lambdaHome, lambdaAway))
  const ht1Markets = marketsFromMatrix(
    scoreMatrix(lambdaHome * firstHalfShare, lambdaAway * firstHalfShare),
  )
  const ht2Markets = marketsFromMatrix(
    scoreMatrix(lambdaHome * (1 - firstHalfShare), lambdaAway * (1 - firstHalfShare)),
  )

  const favoriteHome = lambdaHome >= lambdaAway
  const outsiderName = favoriteHome
    ? prediction?.meta?.away || prediction?.away || 'outsider'
    : prediction?.meta?.home || prediction?.home || 'outsider'

  // Favori offensif (attaque/possession projetée) et favori des tirs cadrés.
  const offenseFavoriteHome = lambdaHome >= lambdaAway
  const offenseFavoriteName = offenseFavoriteHome
    ? prediction?.meta?.home || prediction?.home || 'favori offensif'
    : prediction?.meta?.away || prediction?.away || 'favori offensif'
  const homeShotsOnTarget = Number(
    expected.homeShotsOnTarget ?? prediction?.expected?.homeShotsOnTarget,
  )
  const awayShotsOnTarget = Number(
    expected.awayShotsOnTarget ?? prediction?.expected?.awayShotsOnTarget,
  )
  const shotsAvailable =
    Number.isFinite(homeShotsOnTarget) &&
    Number.isFinite(awayShotsOnTarget) &&
    homeShotsOnTarget + awayShotsOnTarget > 0
  const shotsFavoriteHome = shotsAvailable
    ? homeShotsOnTarget >= awayShotsOnTarget
    : favoriteHome
  const shotsFavoriteName = shotsFavoriteHome
    ? prediction?.meta?.home || prediction?.home || 'favori'
    : prediction?.meta?.away || prediction?.away || 'favori'

  const favoriteScore = favoriteHome ? '3-2' : '2-3'
  const overridesMap = overrides || {}

  // Architecture de décision en 3 étapes :
  // 1) marché attribué + seuils ; 2) score contextuel IA /100 ; 3) palier.
  const mergeContext = (...sources) =>
    sources.reduce(
      (acc, source) =>
        source && typeof source === 'object' && !Array.isArray(source)
          ? { ...acc, ...source }
          : acc,
      {},
    )
  const aiContext = mergeContext(
    prediction?.context,
    prediction?.aiContext,
    prediction?.ai_context,
    options.context,
    options.aiContext,
    options.ai_context,
  )
  const availability = resolveMarketAvailability(prediction, options)
  const marketAvailable = (code) => availability.isAvailable(code)
  const rawAiScore =
    options.aiScore ?? options.ai_score ?? prediction?.aiScore ?? prediction?.ai_score
  const aiFromContext = computeAiScoreBreakdown(aiContext)
  const aiScore = Number.isFinite(Number(rawAiScore))
    ? clamp(Math.round(Number(rawAiScore)), 0, 100)
    : aiFromContext.score
  const aiBreakdown = Number.isFinite(Number(rawAiScore))
    ? { override: true, base: AI_SCORE_WEIGHTS.base, stake: 0, tactical: 0, calendar: 0, trap: 0 }
    : aiFromContext.breakdown
  const aiTier =
    aiScore >= AI_TIER_THRESHOLDS.high
      ? 'high-confidence'
      : aiScore >= AI_TIER_THRESHOLDS.standard
        ? 'standard'
        : 'low'
  const palier =
    aiScore >= AI_TIER_THRESHOLDS.high
      ? 'Haute Confiance'
      : aiScore >= AI_TIER_THRESHOLDS.standard
        ? 'Standard'
        : 'Surveillance'
  const highConfidence = aiScore >= AI_TIER_THRESHOLDS.high

  const odd = (key, fallback) => {
    const raw = overridesMap[key]
    const value = Number(raw)
    return Number.isFinite(value) && value > 1 ? value : fallback
  }

  const resolveMap = (map, prefix) =>
    Object.fromEntries(
      Object.entries(map).map(([score, value]) => [score, odd(`${prefix}:${score}`, value)]),
    )
  const trResolved = resolveMap(tr, 'tr')
  const ht1Resolved = resolveMap(ht1, 'ht1')

  const trOdd = (score) => trResolved[score]
  const ht1Odd = (score) => ht1Resolved[score]
  const ht2Odd = (score) => odd(`ht2:${score}`, ht2[score])

  const doubleChance12 =
    prediction?.doubleChance?.[12] ??
    (prediction?.probs ? 1 - prediction.probs.draw : 0.7)
  const dc12Odd = odd('dc12', calibrateOdd(doubleChance12, mainMargin))
  const ht1Under25 = odd('ht1Under25', calibrateOdd(1 - ht1Markets.goals.over25, statsMargin))

  const trZeroZero = trOdd('0-0')
  const favorite32 = odd('tr:3-2', tr[favoriteScore])
  const trTwoTwo = trOdd('2-2')
  const trOneZero = trOdd('1-0')
  const trZeroOne = trOdd('0-1')
  const ht1ZeroZero = ht1Odd('0-0')
  const ht2TwoTwo = ht2Odd('2-2')
  const minTr = safestOdd(trResolved)

  const over15Tr = odd('tr:over15', calibrateOdd(trMarkets.goals.over15, mainMargin))
  const over25Tr = odd('tr:over25', calibrateOdd(trMarkets.goals.over25, mainMargin))
  const under35Tr = odd('tr:under35', calibrateOdd(1 - trMarkets.goals.over35, mainMargin))
  const bttsOdd = odd('tr:btts', calibrateOdd(trMarkets.goals.bttsYes, mainMargin))
  const over15Second = odd('ht2:over15', calibrateOdd(ht2Markets.goals.over15, statsMargin))
  const over05FirstProbability = 1 - (ht1Markets.totals[0] || 0)
  const over05First = odd('ht1:over05', calibrateOdd(over05FirstProbability, statsMargin))
  const goalEachHalfProbability =
    (1 - (ht1Markets.totals[0] || 0)) * (1 - (ht2Markets.totals[0] || 0))
  const goalEachHalf = odd('halves:goal', calibrateOdd(goalEachHalfProbability, statsMargin))
  const drawAtLeastOneHalfProbability =
    1 - (1 - ht1Markets.result.draw) * (1 - ht2Markets.result.draw)
  const drawAtLeastOneHalf = odd(
    'halves:draw',
    calibrateOdd(drawAtLeastOneHalfProbability, statsMargin),
  )

  const teamOver15Probability = (() => {
    const matrix = scoreMatrix(lambdaHome, lambdaAway)
    let atLeastOne = 0
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        if (i >= 2 || j >= 2) atLeastOne += matrix[i][j]
      }
    }
    return clamp(atLeastOne, 0, 1)
  })()
  const teamOver15 = odd('tr:teamOver15', calibrateOdd(teamOver15Probability, statsMargin))

  const tableTip = tableTipFor(trZeroZero)
  const tableProbability = tableTip
    ? probabilityForTip(tableTip, {
        tr: { goals: trMarkets.goals },
      })
    : 0

  const CATEGORY_NAMES = {
    1: 'Scores exacts 1xBet (Temps réglementaire)',
    2: 'Scores exacts 1xBet (1ère mi-temps & Hybrides)',
    3: 'Marchés statistiques 1xBet en Totaux (Résistance la plus faible)',
    4: 'Marchés statistiques 1xBet en 1X2',
  }

  const minEntry = (map) =>
    Object.entries(map || {})
      .filter(([, value]) => Number.isFinite(Number(value)))
      .sort((a, b) => Number(a[1]) - Number(b[1]))[0] || ['0-0', 1000]

  const [minTrKey, minTrValue] = minEntry(trResolved)
  const [minHt1Key] = minEntry(ht1Resolved)
  const favoriteExactOdd = odd(`tr:${favoriteScore}`, tr[favoriteScore])

  const normalCdf = (z) => 1 / (1 + Math.exp(-1.702 * z))
  const formatLine = (value) => String(Math.round(Number(value) * 10) / 10)
  const probabilityOver = (mu, line, sigma) => 1 - normalCdf((line - mu) / sigma)

  const homePossession = Number(
    prediction?.stats?.homePossession ??
      prediction?.inputStats?.home?.possession ??
      prediction?.homePossession,
  )
  const homeTouches =
    Number(expected.homeTouches ?? prediction?.stats?.homeTouches) ||
    (Number.isFinite(homePossession)
      ? homePossession * 10
      : 400 + (lambdaHome - lambdaAway) * 25)
  const awayTouches =
    Number(expected.awayTouches ?? prediction?.stats?.awayTouches) ||
    (Number.isFinite(homePossession)
      ? (100 - homePossession) * 10
      : 400 - (lambdaHome - lambdaAway) * 25)
  const homeFouls = Number(expected.homeFouls ?? prediction?.fouls?.home) || 11.5
  const awayFouls = Number(expected.awayFouls ?? prediction?.fouls?.away) || 11.5
  const homeCorners = Number(expected.homeCorners ?? prediction?.corners?.home) || 5
  const awayCorners = Number(expected.awayCorners ?? prediction?.corners?.away) || 5

  const statRule = ({ code, key, label, homeValue, awayValue, sigma, D }) => {
    const total = homeValue + awayValue
    const disciplineD = Number(D) || STAT_DISCIPLINE_D[key] || 2
    const appliedShift = highConfidence ? Math.max(1, disciplineD - 1) : disciplineD
    const pivotOverride = Number(
      overridesMap[`stat:${key}:pivot`] ??
        overridesMap[`${key}:pivot`] ??
        overridesMap[`${key}:line`],
    )
    const pivot = Number.isFinite(pivotOverride) && pivotOverride > 0
      ? pivotOverride
      : Math.floor(total) + 0.5
    const overProbability = probabilityOver(total, pivot, sigma)
    const overOverride = overridesMap[`stat:${key}:over`] ?? overridesMap[`${key}:over`] ?? overridesMap[`stat:${key}:a`]
    const underOverride = overridesMap[`stat:${key}:under`] ?? overridesMap[`${key}:under`] ?? overridesMap[`stat:${key}:b`]
    const a = odd(`stat:${key}:over`, Number.isFinite(Number(overOverride)) ? Number(overOverride) : calibrateOdd(overProbability, statsMargin))
    const b = odd(`stat:${key}:under`, Number.isFinite(Number(underOverride)) ? Number(underOverride) : calibrateOdd(1 - overProbability, statsMargin))
    const difference = Math.abs(a - b)
    const overSelected = a < b
    const line = overSelected ? pivot - appliedShift : pivot + appliedShift
    const selectedProbability = overSelected
      ? probabilityOver(total, line, sigma)
      : 1 - probabilityOver(total, line, sigma)
    const selection = `${overSelected ? 'Total Plus de' : 'Total Moins de'} (${formatLine(line)})`
    return {
      category: 3,
      code,
      marketLabel: `${label} -> Total (Temps réglementaire)`,
      selection,
      odds: odd(`stat:${key}:total`, calibrateOdd(selectedProbability, statsMargin)),
      successRate: percentage(selectedProbability),
      triggered: difference <= 0.1 + 1e-9 && marketAvailable(code),
      triggerInfo: {
        pivot,
        a,
        b,
        difference,
        threshold: 0.1,
        shift: appliedShift,
        disciplineD,
        highConfidence,
        marketAvailable: marketAvailable(code),
        projection: Math.round(total * 100) / 100,
      },
      stat: label,
    }
  }

  const offenseSide = offenseFavoriteHome ? 'home' : 'away'
  const offenseSelection = offenseSide === 'home' ? 'V1' : 'V2'
  const offenseProbability = offenseFavoriteHome
    ? trMarkets.result.home
    : trMarkets.result.away
  const invertedSelection = offenseFavoriteHome ? 'V2' : 'V1'
  const invertedProbability = offenseFavoriteHome
    ? trMarkets.result.away
    : trMarkets.result.home

  const jointOver25BttsProbability = (() => {
    const matrix = scoreMatrix(lambdaHome, lambdaAway)
    let probability = 0
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        if (i + j > 2.5 && i > 0 && j > 0) probability += matrix[i][j]
      }
    }
    return clamp(probability, 0, 1)
  })()
  const firstHalfOver1Probability = clamp(
    1 - ((ht1Markets.totals[0] || 0) + (ht1Markets.totals[1] || 0)),
    0,
    1,
  )

  const statOneX2 = ({ code, key, label, selection, probability, inverted }) => ({
    category: 4,
    code,
    marketLabel: `${label} -> 1X2`,
    selection,
    odds: odd(`stat:${key}:1x2`, calibrateOdd(probability, mainMargin)),
    successRate: percentage(probability),
    triggered: marketAvailable(code),
    triggerInfo: {
      offenseSide,
      offenseTeam: offenseFavoriteName,
      selectionSide: selection === 'V1' ? 'home' : 'away',
      inverted: Boolean(inverted),
      marketAvailable: marketAvailable(code),
    },
    stat: label,
  })

  const rawSignals = [
    {
      category: 1,
      code: '1.1',
      marketLabel: 'Total -> Total Plus de (2.5) [Temps réglementaire]',
      selection: 'Total Plus de (2.5)',
      odds: over25Tr,
      baseOdds: over25Tr,
      successRate: percentage(trMarkets.goals.over25),
      triggered: trTwoTwo <= 10 && marketAvailable('1.1'),
      triggerInfo: { score: '2:2', odd: trTwoTwo, threshold: 10, marketAvailable: marketAvailable('1.1') },
    },
    {
      category: 1,
      code: '1.2',
      marketLabel: 'Les deux équipes vont marquer -> Oui [Temps réglementaire]',
      selection: 'Oui',
      odds: bttsOdd,
      baseOdds: bttsOdd,
      successRate: percentage(trMarkets.goals.bttsYes),
      triggered: trTwoTwo <= 13 && marketAvailable('1.2'),
      triggerInfo: { score: '2:2', odd: trTwoTwo, threshold: 13, marketAvailable: marketAvailable('1.2') },
    },
    {
      category: 1,
      code: '1.3',
      marketLabel: 'Total -> Total Plus de (1.5) [Temps réglementaire]',
      selection: 'Total Plus de (1.5)',
      odds: over15Tr,
      baseOdds: over15Tr,
      successRate: percentage(trMarkets.goals.over15),
      triggered: trZeroZero >= 10 && trOneZero >= 10 && trZeroOne >= 10 && marketAvailable('1.3'),
      triggerInfo: {
        zeroZero: trZeroZero,
        oneZero: trOneZero,
        zeroOne: trZeroOne,
        threshold: 10,
        marketAvailable: marketAvailable('1.3'),
      },
    },
    {
      category: 1,
      code: '1.4',
      marketLabel: 'Total -> Total Moins de (3.5) [Temps réglementaire]',
      selection: 'Total Moins de (3.5)',
      odds: under35Tr,
      baseOdds: under35Tr,
      successRate: percentage(1 - trMarkets.goals.over35),
      triggered: minTrValue <= 5 && marketAvailable('1.4'),
      triggerInfo: {
        minScore: minTrKey,
        minOdd: minTrValue,
        threshold: 5,
        marketAvailable: marketAvailable('1.4'),
      },
    },
    {
      category: 1,
      code: '1.5',
      marketLabel: '2ème Mi-temps -> Total Plus de (1.5)',
      selection: 'Total Plus de (1.5)',
      odds: over15Second,
      baseOdds: over15Second,
      successRate: percentage(ht2Markets.goals.over15),
      triggered: favoriteExactOdd <= 18 && marketAvailable('1.5'),
      triggerInfo: {
        favoriteScore,
        odd: favoriteExactOdd,
        threshold: 18,
        marketAvailable: marketAvailable('1.5'),
      },
    },
    {
      category: 2,
      code: '2.1',
      marketLabel: '1ère Mi-temps -> Total Plus de (0.5)',
      selection: 'Total Plus de (0.5)',
      odds: over05First,
      baseOdds: over05First,
      successRate: percentage(over05FirstProbability),
      triggered: ht1ZeroZero >= 3 && marketAvailable('2.1'),
      triggerInfo: { score: '0:0', odd: ht1ZeroZero, threshold: 3, marketAvailable: marketAvailable('2.1') },
    },
    {
      category: 2,
      code: '2.2',
      marketLabel: 'But dans chaque mi-temps -> Oui',
      selection: 'Oui',
      odds: goalEachHalf,
      baseOdds: goalEachHalf,
      successRate: percentage(goalEachHalfProbability),
      triggered: ht1ZeroZero >= 4 && marketAvailable('2.2'),
      triggerInfo: { score: '0:0', odd: ht1ZeroZero, threshold: 4, marketAvailable: marketAvailable('2.2') },
    },
    {
      category: 2,
      code: '2.3',
      marketLabel: 'Match nul dans au moins une mi-temps -> Oui',
      selection: 'Oui',
      odds: drawAtLeastOneHalf,
      baseOdds: drawAtLeastOneHalf,
      successRate: percentage(drawAtLeastOneHalfProbability),
      triggered:
        ['0-0', '1-1', '2-2'].includes(minHt1Key) &&
        ['0-0', '1-1', '2-2'].includes(minTrKey) &&
        marketAvailable('2.3'),
      triggerInfo: {
        minHt1Score: minHt1Key,
        minTrScore: minTrKey,
        allowed: ['0-0', '1-1', '2-2'],
        marketAvailable: marketAvailable('2.3'),
      },
    },
    statRule({
      code: '3.1',
      key: 'touches',
      label: 'Touches',
      homeValue: homeTouches,
      awayValue: awayTouches,
      sigma: 55,
      D: STAT_DISCIPLINE_D.touches,
    }),
    statRule({
      code: '3.2',
      key: 'fouls',
      label: 'Fautes',
      homeValue: homeFouls,
      awayValue: awayFouls,
      sigma: 4,
      D: STAT_DISCIPLINE_D.fouls,
    }),
    statRule({
      code: '3.3',
      key: 'corners',
      label: 'Corners',
      homeValue: homeCorners,
      awayValue: awayCorners,
      sigma: 2.6,
      D: STAT_DISCIPLINE_D.corners,
    }),
    statOneX2({
      code: '4.1',
      key: 'touches',
      label: 'Touches',
      selection: offenseSelection,
      probability: offenseProbability,
      inverted: false,
    }),
    statOneX2({
      code: '4.2',
      key: 'shots',
      label: 'Tirs cadrés',
      selection: offenseSelection,
      probability: offenseProbability,
      inverted: false,
    }),
    statOneX2({
      code: '4.3',
      key: 'clearances',
      label: 'Dégagements de but',
      selection: invertedSelection,
      probability: invertedProbability,
      inverted: true,
    }),
  ]

  const highConfidenceVariants = {
    '1.1': {
      marketLabel: 'Total -> Total Plus de (2.5) & BTTS Oui [Temps réglementaire]',
      selection: 'Total Plus de (2.5) & BTTS Oui',
      odds: odd('tr:over25_btts', calibrateOdd(jointOver25BttsProbability, mainMargin)),
      successRate: percentage(jointOver25BttsProbability),
    },
    '1.3': {
      marketLabel: 'Total -> Total Plus de (2.5) [Temps réglementaire]',
      selection: 'Total Plus de (2.5)',
      odds: over25Tr,
      successRate: percentage(trMarkets.goals.over25),
    },
    '1.4': {
      marketLabel: 'Total -> Total Moins de (2.5) [Temps réglementaire]',
      selection: 'Total Moins de (2.5)',
      odds: odd('tr:under25', calibrateOdd(1 - trMarkets.goals.over25, mainMargin)),
      successRate: percentage(1 - trMarkets.goals.over25),
    },
    '2.1': {
      marketLabel: '1ère Mi-temps - Total Plus de (1.0)',
      selection: 'Total Plus de (1.0)',
      odds: odd('ht1:over10', calibrateOdd(firstHalfOver1Probability, statsMargin)),
      successRate: percentage(firstHalfOver1Probability),
    },
    '2.3': {
      marketLabel: '1ère Mi-temps - Match nul (X)',
      selection: 'X',
      odds: odd('ht1:draw', calibrateOdd(ht1Markets.result.draw, statsMargin)),
      successRate: percentage(ht1Markets.result.draw),
    },
  }

  const activeSignals = rawSignals.map((signal, index) => {
    const variant =
      highConfidence && Number(signal.baseOdds) < MIN_ONE_XBET_ODDS
        ? highConfidenceVariants[signal.code] || null
        : null
    return {
      ...signal,
      ...(variant || {}),
      ...(variant
        ? {
            variant: true,
            baseSelection: signal.selection,
            baseOdds: signal.baseOdds,
            triggerInfo: {
              ...signal.triggerInfo,
              variant: true,
              baseSelection: signal.selection,
              baseOdds: signal.baseOdds,
            },
          }
        : {}),
      id: index + 1,
      rule: index + 1,
      ruleName: CATEGORY_NAMES[signal.category],
      tip: variant?.selection || signal.selection,
      label: variant?.marketLabel || signal.marketLabel,
      stat: signal.stat || '',
      comboEligible: true,
    }
  })

  const tableSignal = {
    id: 15,
    rule: 15,
    category: 0,
    code: '0-0',
    ruleName: 'Tableau 0-0 informatif',
    marketLabel: 'Tableau Score 0-0 (TR)',
    selection: tableTip,
    tip: tableTip,
    label: 'Tableau Score 0-0 (TR)',
    odds: trZeroZero,
    successRate: percentage(tableProbability),
    triggered: Boolean(tableTip),
    triggerInfo: { zeroZeroOdd: trZeroZero, marketAvailable: true },
    marketAvailable: true,
    stat: '',
    comboEligible: false,
  }

  const signals = [...activeSignals, tableSignal].map((signal) => ({
    ...signal,
    aiScore,
    aiBreakdown,
    aiTier,
    palier,
    highConfidence,
    marketAvailable:
      signal.marketAvailable ?? signal.triggerInfo?.marketAvailable ?? true,
    marketAssigned:
      signal.marketAvailable ?? signal.triggerInfo?.marketAvailable ?? true,
    level:
      signal.successRate >= ULTRA_SAFE_THRESHOLD
        ? 'ultra-safe'
        : signal.successRate >= SAFE_THRESHOLD
          ? 'safe'
          : 'low',
    successRate: Math.round(clamp(Number(signal.successRate) || 0, 0, 100)),
    comboEligible: signal.comboEligible !== false,
  }))

  return {
    margin,
    aiScore,
    aiBreakdown,
    aiTier,
    palier,
    highConfidence,
    context: aiContext,
    marketAvailability: { mode: availability.mode, tokens: [...availability.tokens] },
    lambdas: { home: lambdaHome, away: lambdaAway, firstHalfShare },
    exactScores: { tr, ht1, ht2 },
    markets: { tr: trMarkets, ht1: ht1Markets, ht2: ht2Markets },
    favoriteHome,
    signals,
    validatedSignals: signals.filter((signal) => signal.triggered),
    qualifiedSignals: signals.filter(
      (signal) =>
        signal.triggered && signal.successRate >= SAFE_THRESHOLD && signal.comboEligible,
    ),
    tableZeroZero: [
      { range: '2 – 5', tip: '-2,5 buts' },
      { range: '6 – 9', tip: '-3,5 buts' },
      { range: '10 – 17', tip: '+1,5 buts' },
      { range: '18 – 25', tip: '+2,5 buts' },
      { range: '26+', tip: '+2,5 buts et plus' },
    ],
  }
}

/**
 * Analyse préalable obligatoire d'un match : 13 règles actives + tableau 0-0,
 * taux de réussite et niveau (`ultra-safe` >= 80 %, `safe` >= 60 %). Le tableau
 * 0-0 reste informatif mais n'est jamais éligible à un combiné.
 */
export function analyzeMatchForStrategy(fixture, options = {}) {
  const strategy = buildBettingStrategy(fixture, options)
  return {
    ...strategy,
    match: {
      home: fixture?.home,
      away: fixture?.away,
      leagueName: fixture?.leagueName,
      kickoffISO: fixture?.kickoffISO,
    },
    ultraSafeSignals: strategy.signals.filter(
      (signal) =>
        signal.triggered &&
        signal.comboEligible &&
        signal.successRate >= ULTRA_SAFE_THRESHOLD,
    ),
    safeSignals: strategy.signals.filter(
      (signal) =>
        signal.triggered &&
        signal.comboEligible &&
        signal.successRate >= SAFE_THRESHOLD &&
        signal.successRate < ULTRA_SAFE_THRESHOLD,
    ),
  }
}

/** Sélections issues uniquement des 14 règles actives, pour un seuil donné. */
export function strategyPicksFor(fixture, { threshold = SAFE_THRESHOLD } = {}) {
  const analysis = analyzeMatchForStrategy(fixture)
  return analysis.signals
    .filter(
      (signal) =>
        signal.triggered &&
        signal.comboEligible &&
        signal.successRate >= threshold,
    )
    .sort((a, b) => b.successRate - a.successRate)
    .map((signal) => ({
      matchId: fixture.fixtureId || fixture.id,
      matchup: `${fixture.home} – ${fixture.away}`,
      home: fixture.home,
      away: fixture.away,
      kickoffISO: fixture.kickoffISO,
      leagueName: fixture.leagueName,
      market: `Stratégie 1xBet · R${signal.code}`,
      selection: signal.selection || signal.tip,
      odds: signal.odds || 1.01,
      confidence: signal.successRate,
      successRate: signal.successRate,
      level: signal.level,
      rule: signal.id,
      code: signal.code,
      category: signal.category || null,
      ruleName: signal.ruleName || null,
      marketLabel: signal.marketLabel || signal.label,
      ruleLabel: signal.label,
      tip: signal.tip,
      status: 'pending',
    }))
}

export default analyzeMatchForStrategy

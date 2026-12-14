/**
 * ============================================================================
 *  STRATÉGIE PARI FOOTBALL — cotes calibrées 1xBet + 13 règles actives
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
export const ACTIVE_STRATEGY_RULES = 13
export const STRATEGY_RULES = 14 // 13 règles actives + le Tableau 0-0 informatif
export const ULTRA_SAFE_THRESHOLD = 80
export const SAFE_THRESHOLD = 60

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

/** Construit toutes les cotes et les 12 signaux pour un match. */
export function buildBettingStrategy(prediction, { margin = BOOKMAKER_MARGIN, overrides = {} } = {}) {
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

  const firstLower = ht2TwoTwo >= 19
  const halvesOutcomes = halvesOutcomeProbabilities(ht1Markets, ht2Markets)
  const halfChoices = [
    { key: 'less', label: '1 < 2', probability: halvesOutcomes.less },
    { key: 'equal', label: '1 = 2', probability: halvesOutcomes.equal },
    { key: 'greater', label: '1 > 2', probability: halvesOutcomes.greater },
  ].map((choice) => ({
    ...choice,
    successRate: percentage(choice.probability),
    odds: calibrateOdd(choice.probability, statsMargin),
  }))
  const bestHalfChoice = [...halfChoices].sort(
    (a, b) => b.probability - a.probability || a.key.localeCompare(b.key),
  )[0]
  const halfDirectionHint = firstLower
    ? '2-2 2e MT ≥ 19 → 1 < 2 favorisé'
    : '2-2 2e MT < 19 → 1 > 2 favorisé'
  const lowScoringHint =
    trMarkets.goals.over25 < 0.42 ? ' · match fermé → 1 = 2 favorisé' : ''
  const offenseFavoriteWinProbability = offenseFavoriteHome
    ? trMarkets.result.home
    : trMarkets.result.away
  const shotsFavoriteWinProbability = shotsFavoriteHome
    ? trMarkets.result.home
    : trMarkets.result.away
  const outsiderWinProbability = favoriteHome
    ? trMarkets.result.away
    : trMarkets.result.home

  const signals = [
    {
      id: 1,
      label: '+1,5 but en 2e mi-temps',
      rule: 'Score exact 3-2 (favori) ≤ 18',
      triggered: favorite32 <= 18,
      tip: '+1,5 but 2e mi-temps',
      odds: over15Second,
      successRate: percentage(ht2Markets.goals.over15),
    },
    {
      id: 2,
      label: '+0,5 but en 1re mi-temps',
      rule: 'Score exact 0-0 (TR) ≥ 3',
      triggered: trZeroZero >= 3,
      tip: '+0,5 but 1re mi-temps',
      odds: over05First,
      successRate: percentage(over05FirstProbability),
    },
    {
      id: 3,
      label: '+2,5 buts temps réglementaire',
      rule: 'Score exact 2-2 ≤ 10',
      triggered: trTwoTwo <= 10,
      tip: '+2,5 buts TR',
      odds: over25Tr,
      successRate: percentage(trMarkets.goals.over25),
    },
    {
      id: 4,
      label: 'Les 2 équipes marquent (BTTS)',
      rule: 'Score exact 2-2 ≤ 13',
      triggered: trTwoTwo <= 13,
      tip: 'Les 2 équipes marquent',
      odds: bttsOdd,
      successRate: percentage(trMarkets.goals.bttsYes),
    },
    {
      id: 5,
      label: '+1,5 buts temps réglementaire',
      rule: 'Cotes 1-0, 0-0 et 0-1 toutes ≥ 10',
      triggered: trOneZero >= 10 && trZeroZero >= 10 && trZeroOne >= 10,
      tip: '+1,5 buts TR',
      odds: over15Tr,
      successRate: percentage(trMarkets.goals.over15),
    },
    {
      id: 6,
      label: '-3,5 buts temps réglementaire',
      rule: 'Plus petite cote de tous les scores exacts ≤ 5',
      triggered: minTr <= 5,
      tip: '-3,5 buts TR',
      odds: under35Tr,
      successRate: percentage(1 - trMarkets.goals.over35),
    },
    {
      id: 7,
      label: 'But dans chaque mi-temps',
      rule: 'Score exact 0-0 en 1re mi-temps ≥ 4',
      triggered: ht1ZeroZero >= 4,
      tip: 'But dans chaque mi-temps',
      odds: goalEachHalf,
      successRate: percentage(goalEachHalfProbability),
    },
    {
      id: 8,
      label: 'Nul au moins dans une mi-temps',
      rule: 'Plus petite cote d’un score nul identique en 1re MT et TR',
      triggered:
        Math.abs(minDrawOdd(ht1Resolved) - minDrawOdd(trResolved)) < 0.01,
      tip: 'Nul au moins dans une mi-temps',
      odds: drawAtLeastOneHalf,
      successRate: percentage(drawAtLeastOneHalfProbability),
    },
    {
      id: 9,
      code: '9A',
      label: 'Touches — Victoire du favori offensif',
      rule: 'Attaque/possession projetée : V1 si domicile offensif, V2 si extérieur offensif',
      triggered: true,
      tip: `Victoire ${offenseFavoriteName}`,
      odds: odd('tr:touches', calibrateOdd(offenseFavoriteWinProbability, mainMargin)),
      successRate: percentage(offenseFavoriteWinProbability),
      stat: 'attaque / possession projetée',
    },
    {
      id: 10,
      code: '9B',
      label: 'Tirs au but (tirs cadrés) — Victoire du favori',
      rule: 'Tirs cadrés projetés : V1 ou V2 selon le favori du match',
      triggered: true,
      tip: `Victoire ${shotsFavoriteName}`,
      odds: odd('tr:shots', calibrateOdd(shotsFavoriteWinProbability, mainMargin)),
      successRate: percentage(shotsFavoriteWinProbability),
      stat: 'tirs cadrés projetés',
    },
    {
      id: 11,
      code: '9C',
      label: 'Dégagements de but (6 mètres) — Victoire de l’outsider',
      rule: 'Pression offensive subie : V2 si domicile favori, V1 si extérieur favori',
      triggered: true,
      tip: `Victoire ${outsiderName}`,
      odds: odd('tr:outsider', calibrateOdd(outsiderWinProbability, mainMargin)),
      successRate: percentage(outsiderWinProbability),
      stat: 'pression offensive subie',
    },
    {
      id: 12,
      label: 'Score dans chaque mi-temps',
      rule: `Double chance 12 ≥ 1,5 et 2-2 2e MT ≥ 19 → 1 < 2 ; 2-2 2e MT < 19 → 1 > 2 ; équilibre faible en buts → 1 = 2 (${halfDirectionHint}${lowScoringHint})`,
      triggered: dc12Odd >= 1.5 || ht2TwoTwo >= 19,
      tip: `Score dans chaque mi-temps : ${bestHalfChoice.label}`,
      odds: bestHalfChoice.odds,
      successRate: bestHalfChoice.successRate,
      bestOutcome: bestHalfChoice.label,
      options: halfChoices,
    },
    {
      id: 13,
      label: 'Au moins une équipe marque +1,5 but (TR)',
      rule: 'Cote Total -2,5 buts (1re MT) ≥ 1,15',
      triggered: ht1Under25 >= 1.15,
      tip: 'Au moins une équipe +1,5 but (TR)',
      odds: teamOver15,
      successRate: percentage(teamOver15Probability),
    },
    {
      id: 14,
      code: '0-0',
      label: 'Tableau Score 0-0 (TR)',
      rule: 'Cote 0-0 : 2–5 → -2,5 | 6–9 → -3,5 | 10–17 → +1,5 | 18–25 → +2,5 | 26+ → +2,5+',
      triggered: Boolean(tableTip),
      tip: tableTip,
      odds: trZeroZero,
      successRate: percentage(tableProbability),
    },
  ].map((signal) => ({
    ...signal,
    successRate: clamp(Math.round(signal.successRate), 0, 100),
    level: levelFor(signal.successRate),
    // Le tableau complet (id 14) reste affiché à titre informatif, mais est
    // totalement exclu des combinés Stratégie, quelle que soit la cote.
    comboEligible: signal.id !== 14,
  }))

  return {
    margin,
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

/** Sélections issues uniquement des 13 règles actives, pour un seuil donné. */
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
      market: `Stratégie 1xBet · R${signal.id}`,
      selection: signal.tip,
      odds: signal.odds || 1.01,
      confidence: signal.successRate,
      successRate: signal.successRate,
      level: signal.level,
      rule: signal.id,
      ruleLabel: signal.label,
      tip: signal.tip,
      status: 'pending',
    }))
}

export default analyzeMatchForStrategy

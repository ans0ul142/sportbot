/**
 * ============================================================================
 *  STRATÉGIE PARI FOOTBALL — cotes calibrées 1xBet + 12 règles
 * ============================================================================
 *  Module pur : probabilités Poisson/Dixon-Coles → cotes avec marge bookmaker
 *  (~5,5 %) → scores exacts TR / 1re MT / 2e MT → signaux de la stratégie,
 *  avec taux de réussite estimé et niveau (ultra-safe / safe).
 *
 *  Correspondance officielle des 12 règles :
 *    1. +1,5 but 2e MT          ← 3-2 favori ≤ 18
 *    2. +0,5 but 1re MT         ← 0-0 TR ≥ 3
 *    3. +2,5 buts TR            ← 2-2 ≤ 10
 *    4. BTTS                    ← 2-2 ≤ 13
 *    5. +1,5 buts TR            ← 1-0, 0-0, 0-1 tous ≥ 10
 *    6. -3,5 buts TR            ← plus petite cote exacte ≤ 5
 *    7. But dans chaque MT      ← 0-0 1re MT ≥ 4
 *    8. Nul au moins une MT     ← cote nulle identique 1re MT / TR
 *    9. 3 options de victoires  ← favori offensif / favori / outsider
 *    10. Score chaque MT        ← DC12 ≥ 1,5 puis 2-2 2e MT ≥ 19
 *    11. Une équipe +1,5 but    ← Total -2,5 1re MT ≥ 1,15
 *    12. Tableau 0-0            ← intervalle de cote 0-0 TR
 * ============================================================================
 */
import { marketsFromMatrix, scoreMatrix } from './prediction.js'

export const BOOKMAKER_MARGIN = 0.055
export const STRATEGY_RULES = 12
export const ULTRA_SAFE_THRESHOLD = 80
export const SAFE_THRESHOLD = 60
/** Règle 12 : seules les tranches 0-0 à partir de 18 entrent dans les combinés. */
export const TABLE_ZERO_ZERO_MIN_ODD = 18

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round2 = (value) => Math.round(value * 100) / 100
const percentage = (probability) => Math.round(clamp(Number(probability) || 0, 0, 1) * 100)

/** Cote bookmaker à partir d'une probabilité (marge incluse). */
export function calibrateOdd(probability, margin = BOOKMAKER_MARGIN) {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0) return 1000
  const safeMargin = clamp(Number(margin) || 0, 0, 0.5)
  return Math.max(1.01, round2((1 - safeMargin) / p))
}

/** Matrice de cotes exactes `home-away` jusqu'à 6 buts par équipe. */
export function exactScoreOdds(lambdaHome, lambdaAway, margin = BOOKMAKER_MARGIN) {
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

/** Probabilité que la 1re MT ait moins (ou plus) de buts que la 2e. */
function halvesDirectionProbability(firstMarkets, secondMarkets, firstLower) {
  let probability = 0
  for (const [firstTotal, firstP] of Object.entries(firstMarkets.totals)) {
    for (const [secondTotal, secondP] of Object.entries(secondMarkets.totals)) {
      const a = Number(firstTotal)
      const b = Number(secondTotal)
      if (firstLower ? a < b : a > b) probability += firstP * secondP
    }
  }
  return clamp(probability, 0, 1)
}

/** Construit toutes les cotes et les 12 signaux pour un match. */
export function buildBettingStrategy(prediction, { margin = BOOKMAKER_MARGIN, overrides = {} } = {}) {
  const expected = prediction?.expectedGoals || prediction?.expected || {}
  const lambdaHome =
    Number(prediction?.meta?.lambdaH) || Number(expected.homeGoals ?? expected.home) || 1.35
  const lambdaAway =
    Number(prediction?.meta?.lambdaA) || Number(expected.awayGoals ?? expected.away) || 1.1
  const firstHalfShare = clamp(Number(prediction?.meta?.firstHalfShare) || 0.45, 0.35, 0.55)

  const tr = exactScoreOdds(lambdaHome, lambdaAway, margin)
  const ht1 = exactScoreOdds(lambdaHome * firstHalfShare, lambdaAway * firstHalfShare, margin)
  const ht2 = exactScoreOdds(
    lambdaHome * (1 - firstHalfShare),
    lambdaAway * (1 - firstHalfShare),
    margin,
  )

  const trMarkets = marketsFromMatrix(scoreMatrix(lambdaHome, lambdaAway))
  const ht1Markets = marketsFromMatrix(
    scoreMatrix(lambdaHome * firstHalfShare, lambdaAway * firstHalfShare),
  )
  const ht2Markets = marketsFromMatrix(
    scoreMatrix(lambdaHome * (1 - firstHalfShare), lambdaAway * (1 - firstHalfShare)),
  )

  const favoriteHome = lambdaHome >= lambdaAway
  const favoriteName = favoriteHome
    ? prediction?.meta?.home || prediction?.home || 'favori'
    : prediction?.meta?.away || prediction?.away || 'favori'
  const outsiderName = favoriteHome
    ? prediction?.meta?.away || prediction?.away || 'outsider'
    : prediction?.meta?.home || prediction?.home || 'outsider'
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
  const dc12Odd = odd('dc12', calibrateOdd(doubleChance12, margin))
  const ht1Under25 = odd('ht1Under25', calibrateOdd(1 - ht1Markets.goals.over25, margin))

  const trZeroZero = trOdd('0-0')
  const favorite32 = odd('tr:3-2', tr[favoriteScore])
  const trTwoTwo = trOdd('2-2')
  const trOneZero = trOdd('1-0')
  const trZeroOne = trOdd('0-1')
  const ht1ZeroZero = ht1Odd('0-0')
  const ht2TwoTwo = ht2Odd('2-2')
  const minTr = safestOdd(trResolved)

  const over15Tr = odd('tr:over15', calibrateOdd(trMarkets.goals.over15, margin))
  const over25Tr = odd('tr:over25', calibrateOdd(trMarkets.goals.over25, margin))
  const under35Tr = odd('tr:under35', calibrateOdd(1 - trMarkets.goals.over35, margin))
  const bttsOdd = odd('tr:btts', calibrateOdd(trMarkets.goals.bttsYes, margin))
  const over15Second = odd('ht2:over15', calibrateOdd(ht2Markets.goals.over15, margin))
  const over05FirstProbability = 1 - (ht1Markets.totals[0] || 0)
  const over05First = odd('ht1:over05', calibrateOdd(over05FirstProbability, margin))
  const goalEachHalfProbability =
    (1 - (ht1Markets.totals[0] || 0)) * (1 - (ht2Markets.totals[0] || 0))
  const goalEachHalf = odd('halves:goal', calibrateOdd(goalEachHalfProbability, margin))
  const drawAtLeastOneHalfProbability =
    1 - (1 - ht1Markets.result.draw) * (1 - ht2Markets.result.draw)
  const drawAtLeastOneHalf = odd(
    'halves:draw',
    calibrateOdd(drawAtLeastOneHalfProbability, margin),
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
  const teamOver15 = odd('tr:teamOver15', calibrateOdd(teamOver15Probability, margin))

  const tableTip = tableTipFor(trZeroZero)
  const tableProbability = tableTip
    ? probabilityForTip(tableTip, {
        tr: { goals: trMarkets.goals },
      })
    : 0

  const firstLower = ht2TwoTwo >= 19
  const directionProbability = halvesDirectionProbability(ht1Markets, ht2Markets, firstLower)
  const favoriteWinProbability = favoriteHome
    ? trMarkets.result.home
    : trMarkets.result.away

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
      label: '3 Options de Victoires',
      rule: 'Touches (V favori offensif) · Tirs au but (V favori) · Dégagement de but (V outsider)',
      triggered: true,
      tip: `Victoire ${favoriteName}`,
      odds: odd('tr:favoriteWin', calibrateOdd(favoriteWinProbability, margin)),
      successRate: percentage(favoriteWinProbability),
      options: [
        { label: 'Touches', selection: `Victoire ${favoriteName} (favori offensif)` },
        { label: 'Tirs au but', selection: `Victoire ${favoriteName} (favori)` },
        { label: 'Dégagement de but', selection: `Victoire ${outsiderName} (outsider)` },
      ],
    },
    {
      id: 10,
      label: 'Score dans chaque mi-temps',
      rule: 'Double chance 12 ≥ 1,5 puis 2-2 en 2e MT ≥ 19 → 1re < 2e, sinon 1re > 2e',
      triggered: dc12Odd >= 1.5 || ht2TwoTwo >= 19,
      tip: firstLower ? '1re MT < 2e MT' : '1re MT > 2e MT',
      odds: odd('ht2:2-2', ht2TwoTwo),
      successRate: percentage(directionProbability),
    },
    {
      id: 11,
      label: 'Au moins une équipe marque +1,5 but (TR)',
      rule: 'Cote Total -2,5 buts (1re MT) ≥ 1,15',
      triggered: ht1Under25 >= 1.15,
      tip: 'Au moins une équipe +1,5 but (TR)',
      odds: teamOver15,
      successRate: percentage(teamOver15Probability),
    },
    {
      id: 12,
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
    // Le tableau complet reste affiché, mais la règle 12 n'entre dans les
    // combinés Stratégie qu'à partir de la tranche +2,5 buts (cote 0-0 ≥ 18).
    comboEligible:
      signal.id === 12 ? Number(signal.odds) >= TABLE_ZERO_ZERO_MIN_ODD : true,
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
 * Analyse préalable obligatoire d'un match : 12 règles, taux de réussite et
 * niveau (`ultra-safe` >= 80 %, `safe` >= 60 %).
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

/** Sélections issues uniquement des 12 règles, pour un seuil donné. */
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

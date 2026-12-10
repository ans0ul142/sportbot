/**
 * ============================================================================
 *  STRATÉGIE PARI FOOTBALL — cotes calibrées type 1xBet + 12 règles
 * ============================================================================
 *  Module pur : probabilités Poisson/Dixon-Coles → cotes avec marge bookmaker
 *  (~5,5 %) → scores exacts TR / 1re MT / 2e MT → signaux de la stratégie.
 *
 *  Aucun réseau, aucun DOM : utilisable dans l'analyseur, les combinés et les
 *  tests.
 * ============================================================================
 */
import { marketsFromMatrix, scoreMatrix } from './prediction.js'

export const BOOKMAKER_MARGIN = 0.055
export const STRATEGY_RULES = 12

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round2 = (value) => Math.round(value * 100) / 100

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

/** Construit les cotes et évalue les 12 règles de la stratégie. */
export function buildBettingStrategy(prediction, { margin = BOOKMAKER_MARGIN, overrides = {} } = {}) {
  const expected = prediction?.expectedGoals || prediction?.expected || {}
  const lambdaHome =
    Number(prediction?.meta?.lambdaH) ||
    Number(expected.homeGoals ?? expected.home) ||
    1.35
  const lambdaAway =
    Number(prediction?.meta?.lambdaA) ||
    Number(expected.awayGoals ?? expected.away) ||
    1.1
  const firstHalfShare = clamp(
    Number(prediction?.meta?.firstHalfShare) || 0.45,
    0.35,
    0.55,
  )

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
  const favoriteScore = favoriteHome ? '3-2' : '2-3'
  const overridesMap = overrides || {}

  const odd = (key, fallback) => {
    const raw = overridesMap[key]
    const value = Number(raw)
    return Number.isFinite(value) && value > 1 ? value : fallback
  }

  const trOdd = (score) => odd(`tr:${score}`, tr[score])
  const ht1Odd = (score) => odd(`ht1:${score}`, ht1[score])
  const ht2Odd = (score) => odd(`ht2:${score}`, ht2[score])

  // Cartes avec les éventuelles cotes saisies manuellement (pour les minima).
  const resolveMap = (map, prefix) =>
    Object.fromEntries(
      Object.entries(map).map(([score, value]) => [score, odd(`${prefix}:${score}`, value)]),
    )
  const trResolved = resolveMap(tr, 'tr')
  const ht1Resolved = resolveMap(ht1, 'ht1')

  const doubleChance12 =
    prediction?.doubleChance?.[12] ??
    (prediction?.probs ? 1 - prediction.probs.draw : 0.7)
  const dc12Odd = odd(
    'dc12',
    calibrateOdd(doubleChance12, margin),
  )
  const ht1Under25 = odd(
    'ht1Under25',
    calibrateOdd(1 - ht1Markets.goals.over25, margin),
  )

  const trZeroZero = trOdd('0-0')
  const favorite32 = odd('tr:3-2', tr[favoriteScore])
  const trTwoTwo = trOdd('2-2')
  const trOneZero = trOdd('1-0')
  const trZeroOne = trOdd('0-1')
  const ht1ZeroZero = ht1Odd('0-0')
  const ht2TwoTwo = ht2Odd('2-2')
  const minTr = safestOdd(trResolved)

  const over15Tr = odd(
    'tr:over15',
    calibrateOdd(trMarkets.goals.over15, margin),
  )
  const over25Tr = odd(
    'tr:over25',
    calibrateOdd(trMarkets.goals.over25, margin),
  )
  const under35Tr = odd(
    'tr:under35',
    calibrateOdd(1 - trMarkets.goals.over35, margin),
  )
  const bttsOdd = odd(
    'tr:btts',
    calibrateOdd(trMarkets.goals.bttsYes, margin),
  )
  const over15Second = odd(
    'ht2:over15',
    calibrateOdd(ht2Markets.goals.over15, margin),
  )
  const over15First = odd(
    'ht1:over15',
    calibrateOdd(ht1Markets.goals.over15, margin),
  )

  const drawAtLeastOneHalfProbability =
    1 - (1 - ht1Markets.result.draw) * (1 - ht2Markets.result.draw)
  const drawAtLeastOneHalfOdd = odd(
    'halves:draw',
    calibrateOdd(drawAtLeastOneHalfProbability, margin),
  )

  const teamOver15 = (() => {
    const matrix = scoreMatrix(lambdaHome, lambdaAway)
    let atLeastOne = 0
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        if (i >= 2 || j >= 2) atLeastOne += matrix[i][j]
      }
    }
    return odd('tr:teamOver15', calibrateOdd(atLeastOne, margin))
  })()

  const signals = []

  // 1. Tableau score 0-0 (TR)
  let tableTip = null
  if (trZeroZero >= 2 && trZeroZero <= 5) tableTip = '-2,5 buts'
  else if (trZeroZero >= 6 && trZeroZero <= 9) tableTip = '-3,5 buts'
  else if (trZeroZero >= 10 && trZeroZero <= 17) tableTip = '+1,5 buts'
  else if (trZeroZero >= 18 && trZeroZero <= 25) tableTip = '+2,5 buts'
  else if (trZeroZero > 25) tableTip = '+2,5 buts et plus'
  signals.push({
    id: 1,
    label: 'Tableau Score 0-0 (TR)',
    rule: 'Cote 0-0 TR : 2–5 → -2,5 | 6–9 → -3,5 | 10–17 → +1,5 | 18–25 → +2,5 | 26+ → +2,5+',
    triggered: Boolean(tableTip),
    tip: tableTip,
    odds: trZeroZero,
  })

  // 2. +1,5 but 2e mi-temps
  signals.push({
    id: 2,
    label: '+1,5 but en 2e mi-temps',
    rule: 'Cote score exact 3-2 favori ≤ 18',
    triggered: favorite32 <= 18,
    tip: '+1,5 but 2e mi-temps',
    odds: over15Second,
  })

  // 3. +0,5 but 1re mi-temps
  const over05Ht1 = odd(
    'ht1:over05',
    calibrateOdd(ht1Markets.goals.over15 ? 1 - ht1Markets.goals.over15 : 0.5, margin),
  )
  signals.push({
    id: 3,
    label: '+0,5 but en 1re mi-temps',
    rule: 'Cote score exact 0-0 (TR) ≥ 3',
    triggered: trZeroZero >= 3,
    tip: '+0,5 but 1re mi-temps',
    odds: over05Ht1,
  })

  // 4. +2,5 buts TR
  signals.push({
    id: 4,
    label: '+2,5 buts temps réglementaire',
    rule: 'Cote score exact 2-2 ≤ 10',
    triggered: trTwoTwo <= 10,
    tip: '+2,5 buts TR',
    odds: over25Tr,
  })

  // 5. BTTS
  signals.push({
    id: 5,
    label: 'Les 2 équipes marquent',
    rule: 'Cote score exact 2-2 ≤ 13',
    triggered: trTwoTwo <= 13,
    tip: 'Les 2 équipes marquent',
    odds: bttsOdd,
  })

  // 6. +1,5 buts TR
  signals.push({
    id: 6,
    label: '+1,5 buts temps réglementaire',
    rule: 'Cotes 1-0, 0-0 et 0-1 toutes ≥ 10',
    triggered: trOneZero >= 10 && trZeroZero >= 10 && trZeroOne >= 10,
    tip: '+1,5 buts TR',
    odds: over15Tr,
  })

  // 7. -3,5 buts TR
  signals.push({
    id: 7,
    label: '-3,5 buts temps réglementaire',
    rule: 'Plus petite cote de tous les scores exacts ≤ 5',
    triggered: minTr <= 5,
    tip: '-3,5 buts TR',
    odds: under35Tr,
  })

  // 8. But dans chaque mi-temps
  signals.push({
    id: 8,
    label: 'But dans chaque mi-temps',
    rule: 'Cote score exact 0-0 en 1re mi-temps ≥ 4',
    triggered: ht1ZeroZero >= 4,
    tip: 'But dans chaque mi-temps',
    odds: odd(
      'halves:goal',
      calibrateOdd(
        (1 - ht1Markets.totals[0]) * (1 - ht2Markets.totals[0]),
        margin,
      ),
    ),
  })

  // 9. Nul au moins dans une mi-temps
  const ht1MinDraw = minDrawOdd(ht1Resolved)
  const trMinDraw = minDrawOdd(trResolved)
  signals.push({
    id: 9,
    label: 'Nul au moins dans une mi-temps',
    rule: 'Plus petite cote d’un score nul identique en 1re MT et TR',
    triggered: Math.abs(ht1MinDraw - trMinDraw) < 0.01,
    tip: 'Nul au moins dans une mi-temps',
    odds: drawAtLeastOneHalfOdd,
  })

  // 10. Score dans chaque mi-temps
  const firstLower = ht2TwoTwo >= 19
  signals.push({
    id: 10,
    label: 'Score dans chaque mi-temps',
    rule: 'Double chance 12 ≥ 1,5 ; 2-2 en 2e MT ≥ 19 → 1re < 2e, sinon 1re > 2e',
    triggered: dc12Odd >= 1.5,
    tip: firstLower ? '1re MT < 2e MT' : '1re MT > 2e MT',
    odds: ht2TwoTwo,
  })

  // 11. Au moins une équipe +1,5 but (TR)
  signals.push({
    id: 11,
    label: 'Au moins une équipe marque +1,5 but (TR)',
    rule: 'Cote Total -2,5 buts (1re MT) ≥ 1,15',
    triggered: ht1Under25 >= 1.15,
    tip: 'Au moins une équipe +1,5 but (TR)',
    odds: teamOver15,
  })

  // 12. Trois options de victoires
  signals.push({
    id: 12,
    label: '3 Options de victoires',
    rule: 'Touches (V favori offensif) · Tirs au but (V favori) · Dégagement de but (V outsider)',
    triggered: true,
    tip: favoriteHome
      ? 'Touches / Tirs au but : victoire favori · Dégagement : outsider'
      : 'Touches / Tirs au but : victoire favori (extérieur) · Dégagement : outsider',
    odds: null,
    options: [
      { label: 'Touches', selection: `Victoire ${favoriteHome ? prediction?.meta?.home || 'favori' : prediction?.meta?.away || 'favori'} ` },
      { label: 'Tirs au but', selection: `Victoire ${favoriteHome ? prediction?.meta?.home || 'favori' : prediction?.meta?.away || 'favori'}` },
      { label: 'Dégagement de but', selection: `Victoire ${favoriteHome ? prediction?.meta?.away || 'outsider' : prediction?.meta?.home || 'outsider'}` },
    ],
  })

  return {
    margin,
    lambdas: { home: lambdaHome, away: lambdaAway, firstHalfShare },
    exactScores: { tr, ht1, ht2 },
    markets: { tr: trMarkets, ht1: ht1Markets, ht2: ht2Markets },
    favoriteHome,
    signals,
    validatedSignals: signals.filter((signal) => signal.triggered),
    tableZeroZero: [
      { range: '2 – 5', tip: '-2,5 buts' },
      { range: '6 – 9', tip: '-3,5 buts' },
      { range: '10 – 17', tip: '+1,5 buts' },
      { range: '18 – 25', tip: '+2,5 buts' },
      { range: '26+', tip: '+2,5 buts et plus' },
    ],
  }
}

/** Signaux prêts pour un combiné (tip, cote calibrée, règle). */
export function strategyPicksFor(prediction, signalIds = [], options = {}) {
  const strategy = buildBettingStrategy(prediction, options)
  return signalIds
    .map((id) => strategy.signals.find((signal) => signal.id === id && signal.triggered))
    .filter(Boolean)
    .map((signal) => ({
      matchId: prediction.fixtureId || prediction.id,
      matchup: `${prediction.home} – ${prediction.away}`,
      home: prediction.home,
      away: prediction.away,
      kickoffISO: prediction.kickoffISO,
      leagueName: prediction.leagueName,
      market: `Stratégie 1xBet · R${signal.id}`,
      selection: signal.tip,
      odds: signal.odds || 1.01,
      confidence: Math.round(clamp(1 / (signal.odds || 2), 0.05, 0.95) * 100),
      rule: signal.id,
      ruleLabel: signal.label,
      tip: signal.tip,
    }))
}

export default buildBettingStrategy

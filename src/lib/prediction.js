/**
 * ============================================================================
 *  MOTEUR DE PRÉDICTION — modèle statistique local (aucune dépendance)
 * ============================================================================
 *  Principe :
 *    1. On estime les buts attendus (λ) de chaque équipe à partir d'un mélange
 *       buts réels / xG, corrigé par la défense adverse, l'avantage du terrain,
 *       les absences et l'enjeu.
 *    2. Une matrice de Poisson bivariée (correction Dixon-Coles sur les petits
 *       scores) donne toutes les probabilités 1N2, Over/Under et BTTS.
 *    3. Les marchés de volume (fautes, tirs, corners, cartons) sont modélisés
 *       par une binomiale négative (sur-dispersion des comptages réels).
 *    4. Chaque marché reçoit un indice de confiance calculé à partir de la
 *       complétude des données et de l'écart de la probabilité à 50 %.
 *
 *  Toutes les fonctions sont pures : mêmes entrées → mêmes sorties.
 * ============================================================================
 */

/** Moyenne de buts par équipe et par match (référence grands championnats). */
export const LEAGUE_AVG_GOALS = 1.35

const MAX_GOALS = 10

/* ------------------------------------------------------------------ maths */

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

const toNumber = (value, fallback) => {
  if (value === '' || value === null || value === undefined) return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const LG_CACHE = [0]
function lnGamma(z) {
  // Algorithme de Lanczos (g = 7, n = 9)
  const g = 7
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z)
  z -= 1
  let x = c[0]
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i)
  const t = z + g + 0.5
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x)
}

function lnFactorial(n) {
  if (n < 0) return 0
  if (LG_CACHE[n] !== undefined) return LG_CACHE[n]
  LG_CACHE[n] = lnGamma(n + 1)
  return LG_CACHE[n]
}

/** P(X = k) pour une loi de Poisson. */
export function poissonPmf(k, lambda) {
  if (lambda <= 0) return k === 0 ? 1 : 0
  return Math.exp(-lambda + k * Math.log(lambda) - lnFactorial(k))
}

/**
 * P(X = k) pour une binomiale négative de moyenne `mu` et de variance
 * `mu * dispersion`. Avec dispersion = 1 on retrouve la loi de Poisson.
 */
export function negBinomialPmf(k, mu, dispersion = 1) {
  if (dispersion <= 1.0001) return poissonPmf(k, mu)
  const r = mu / (dispersion - 1)
  const p = r / (r + mu)
  return Math.exp(
    lnGamma(k + r) - lnGamma(r) - lnFactorial(k) + r * Math.log(p) + k * Math.log(1 - p),
  )
}

/**
 * Probabilité Over/Under pour une ligne « x.5 ».
 * Renvoie { over, under, push } en fractions (0 → 1).
 */
export function overUnder(mu, line, dispersion = 1) {
  const threshold = Math.floor(line) // pour 24.5 → over = X >= 25
  let cdf = 0
  for (let k = 0; k <= threshold; k++) cdf += negBinomialPmf(k, mu, dispersion)
  cdf = clamp(cdf, 0, 1)
  return { over: 1 - cdf, under: cdf, push: 0 }
}

/* ------------------------------------------------------- probabilités buts */

/**
 * Matrice de probabilités de score exact avec correction Dixon-Coles
 * (les scores 0-0, 1-0, 0-1 et 1-1 sont légèrement réévalués).
 */
export function scoreMatrix(lambdaHome, lambdaAway, rho = -0.11) {
  const m = []
  for (let i = 0; i <= MAX_GOALS; i++) {
    m[i] = []
    for (let j = 0; j <= MAX_GOALS; j++) {
      let p = poissonPmf(i, lambdaHome) * poissonPmf(j, lambdaAway)
      if (i === 0 && j === 0) p *= 1 - lambdaHome * lambdaAway * rho
      else if (i === 0 && j === 1) p *= 1 + lambdaHome * rho
      else if (i === 1 && j === 0) p *= 1 + lambdaAway * rho
      else if (i === 1 && j === 1) p *= 1 - rho
      m[i][j] = Math.max(p, 0)
    }
  }
  // Normalisation (la correction peut faire dévier la somme de 1)
  let sum = 0
  for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) sum += m[i][j]
  for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) m[i][j] /= sum
  return m
}

/** Toutes les issues dérivées de la matrice de scores. */
export function marketsFromMatrix(m) {
  let home = 0
  let draw = 0
  let away = 0
  const totals = {} // total de buts → probabilité
  let bttsYes = 0
  const exact = []

  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      const p = m[i][j]
      if (i > j) home += p
      else if (i === j) draw += p
      else away += p
      const t = i + j
      totals[t] = (totals[t] || 0) + p
      if (i > 0 && j > 0) bttsYes += p
      exact.push({ home: i, away: j, p })
    }
  }

  const over = (line) => {
    let acc = 0
    for (const [t, p] of Object.entries(totals)) if (Number(t) > line) acc += p
    return clamp(acc, 0, 1)
  }

  exact.sort((a, b) => b.p - a.p)

  return {
    result: { home, draw, away },
    doubleChance: {
      '1X': home + draw,
      '12': home + away,
      X2: draw + away,
    },
    goals: {
      over15: over(1.5),
      over25: over(2.5),
      over35: over(3.5),
      bttsYes,
      bttsNo: 1 - bttsYes,
    },
    totals,
    topScores: exact.slice(0, 5),
    allScores: exact,
  }
}

/** Répartition des buts entre les deux mi-temps (Poisson indépendant). */
export function halfTimeMarkets(lambdaTotal, firstHalfShare) {
  const l1 = lambdaTotal * firstHalfShare
  const l2 = lambdaTotal * (1 - firstHalfShare)
  const MAX = 8
  const p1 = []
  const p2 = []
  let s1 = 0
  let s2 = 0
  for (let k = 0; k <= MAX; k++) {
    p1[k] = poissonPmf(k, l1)
    p2[k] = poissonPmf(k, l2)
    s1 += p1[k]
    s2 += p2[k]
  }
  // Renormalisation : la troncature à 8 buts laisse une queue résiduelle,
  // qu'on répartit proportionnellement pour garantir un total de 100 %.
  for (let k = 0; k <= MAX; k++) {
    p1[k] /= s1
    p2[k] /= s2
  }

  let firstMore = 0
  let secondMore = 0
  let equal = 0
  for (let a = 0; a <= MAX; a++) {
    for (let b = 0; b <= MAX; b++) {
      const p = p1[a] * p2[b]
      if (a > b) firstMore += p
      else if (b > a) secondMore += p
      else equal += p
    }
  }
  return {
    lambdaFirst: l1,
    lambdaSecond: l2,
    firstMore,
    secondMore,
    equal,
  }
}

/* --------------------------------------------------------------- confiance */

/**
 * Indice de confiance 0-100 : complétude des données, écart à 50 %
 * et pénalité de variance selon la famille de marché.
 */
function confidence(probability, dataScore, variancePenalty = 0) {
  const edge = Math.abs(probability - 0.5) * 2 // 0 → 1
  const raw = 38 + 30 * dataScore + 18 * edge - variancePenalty
  return Math.round(clamp(raw, 20, 90))
}

/* ------------------------------------------------------------ normalisation */

const REFEREE = {
  faible: { fouls: 0.92, cards: 0.8, label: 'Arbitre permissif' },
  moyenne: { fouls: 1, cards: 1, label: 'Arbitre moyen' },
  elevee: { fouls: 1.09, cards: 1.24, label: 'Arbitre sévère' },
}

const INTENSITY = {
  normal: { fouls: 1, goals: 1, cards: 1, label: 'Match normal' },
  derby: { fouls: 1.13, goals: 0.96, cards: 1.12, label: 'Derby' },
  decisif: { fouls: 1.08, goals: 0.97, cards: 1.06, label: 'Match décisif' },
}

const ABSENCES = {
  aucune: { attack: 1, defence: 1, label: 'Effectif complet' },
  un: { attack: 0.93, defence: 1.05, label: '1 titulaire absent' },
  plusieurs: { attack: 0.85, defence: 1.13, label: 'Plusieurs titulaires absents' },
}

/** Lignes « x.5 » autour d'une moyenne (3 paliers utiles). */
function linesAround(mu, step = 2) {
  const center = Math.floor(mu) + 0.5
  return [center - step, center, center + step]
}

/* ============================== API PRINCIPALE ============================ */

/**
 * Calcule toutes les prédictions.
 *
 * @param {object} input
 *   teams: { home, away, competition }
 *   stats: { home: {...}, away: {...} } avec goalsFor, goalsAgainst, xg, xga,
 *          foulsCommitted, foulsWon, shots, corners (moyennes par match)
 *   referee: 'faible' | 'moyenne' | 'elevee'
 *   intensity: 'normal' | 'derby' | 'decisif'
 *   absences: { home: 'aucune'|'un'|'plusieurs', away: idem }
 */
export function predictMatch(input) {
  const { teams = {}, stats = {}, referee = 'moyenne', intensity = 'normal', absences = {} } = input
  const home = stats.home || {}
  const away = stats.away || {}

  const H = {
    goalsFor: toNumber(home.goalsFor, LEAGUE_AVG_GOALS),
    goalsAgainst: toNumber(home.goalsAgainst, LEAGUE_AVG_GOALS),
    xg: toNumber(home.xg, null),
    xga: toNumber(home.xga, null),
    foulsCommitted: toNumber(home.foulsCommitted, 11.5),
    foulsWon: toNumber(home.foulsWon, 11.5),
    shots: toNumber(home.shots, 12.5),
    corners: toNumber(home.corners, 5),
  }
  const A = {
    goalsFor: toNumber(away.goalsFor, LEAGUE_AVG_GOALS),
    goalsAgainst: toNumber(away.goalsAgainst, LEAGUE_AVG_GOALS),
    xg: toNumber(away.xg, null),
    xga: toNumber(away.xga, null),
    foulsCommitted: toNumber(away.foulsCommitted, 11.5),
    foulsWon: toNumber(away.foulsWon, 11.5),
    shots: toNumber(away.shots, 12.5),
    corners: toNumber(away.corners, 5),
  }

  /* ---- 1. Complétude des données (0 → 1) ---- */
  const filled = ['goalsFor', 'goalsAgainst', 'xg', 'xga', 'foulsCommitted', 'foulsWon', 'shots', 'corners']
  let provided = 0
  let expected = 0
  for (const side of [home, away]) {
    for (const key of filled) {
      expected++
      if (side[key] !== '' && side[key] !== null && side[key] !== undefined) provided++
    }
  }
  const dataScore = expected === 0 ? 0 : provided / expected

  /* ---- 2. Buts attendus ---- */
  const hasXgH = H.xg !== null
  const hasXgA = A.xg !== null

  const attackH = hasXgH ? 0.6 * H.goalsFor + 0.4 * H.xg : H.goalsFor
  const attackA = hasXgA ? 0.6 * A.goalsFor + 0.4 * A.xg : A.goalsFor
  const defenceH = H.xga !== null ? 0.6 * H.goalsAgainst + 0.4 * H.xga : H.goalsAgainst
  const defenceA = A.xga !== null ? 0.6 * A.goalsAgainst + 0.4 * A.xga : A.goalsAgainst

  const absH = ABSENCES[absences.home] || ABSENCES.aucune
  const absA = ABSENCES[absences.away] || ABSENCES.aucune
  const inten = INTENSITY[intensity] || INTENSITY.normal
  const ref = REFEREE[referee] || REFEREE.moyenne

  const HOME_ADV = 1.1
  const AWAY_ADV = 0.96

  /**
   * Régression vers la moyenne (shrinkage).
   * Sans elle, un favori cumule « bonne attaque × mauvaise défense adverse »
   * et le modèle produit des probabilités irréalistes (80 % +). L'exposant
   * 0,82 compresse les écarts, comme le font les modèles de bookmakers.
   */
  const SHRINK = 0.82
  const shrink = (ratio) => Math.pow(Math.max(ratio, 0.05), SHRINK)

  let lambdaH =
    LEAGUE_AVG_GOALS *
    shrink(((attackH * absH.attack) / LEAGUE_AVG_GOALS) * ((defenceA * absA.defence) / LEAGUE_AVG_GOALS)) *
    HOME_ADV
  let lambdaA =
    LEAGUE_AVG_GOALS *
    shrink(((attackA * absA.attack) / LEAGUE_AVG_GOALS) * ((defenceH * absH.defence) / LEAGUE_AVG_GOALS)) *
    AWAY_ADV

  lambdaH *= inten.goals
  lambdaA *= inten.goals
  // Bornes : aucun modèle crédible ne descend sous 0,2 ni ne dépasse 3,8 buts
  // attendus pour une équipe, même sur des statistiques extrêmes.
  lambdaH = clamp(lambdaH, 0.2, 3.8)
  lambdaA = clamp(lambdaA, 0.2, 3.8)

  const lambdaTotal = lambdaH + lambdaA

  /* ---- 3. Marchés buts ---- */
  const matrix = scoreMatrix(lambdaH, lambdaA)
  const markets = marketsFromMatrix(matrix)

  const firstHalfShare = intensity === 'derby' ? 0.43 : intensity === 'decisif' ? 0.44 : 0.46
  const halves = halfTimeMarkets(lambdaTotal, firstHalfShare)

  /* ---- 4. Fautes ---- */
  const foulsH = H.foulsCommitted * inten.fouls * ref.fouls
  const foulsA = A.foulsCommitted * inten.fouls * ref.fouls
  const foulsTotal = foulsH + foulsA
  const foulsLines = linesAround(foulsTotal, 3).map((line) => ({
    line,
    ...overUnder(foulsTotal, line, 1.28),
  }))

  /* ---- 5. Tirs / tirs cadrés ---- */
  const shotBoostH = clamp(Math.pow(attackH / LEAGUE_AVG_GOALS, 0.55), 0.8, 1.3)
  const shotBoostA = clamp(Math.pow(attackA / LEAGUE_AVG_GOALS, 0.55), 0.8, 1.3)
  const shotsH = H.shots * shotBoostH * (intensity === 'derby' ? 1.04 : 1)
  const shotsA = A.shots * shotBoostA * (intensity === 'derby' ? 1.04 : 1)
  const shotsTotal = shotsH + shotsA
  const shotsOnTargetH = shotsH * (0.34 + (hasXgH ? 0.03 : 0))
  const shotsOnTargetA = shotsA * (0.34 + (hasXgA ? 0.03 : 0))
  const shotsOnTargetTotal = shotsOnTargetH + shotsOnTargetA

  const shotsLines = linesAround(shotsTotal, 3).map((line) => ({
    line,
    ...overUnder(shotsTotal, line, 1.2),
  }))
  const sotLines = linesAround(shotsOnTargetTotal, 2).map((line) => ({
    line,
    ...overUnder(shotsOnTargetTotal, line, 1.2),
  }))

  /* ---- 6. Corners ---- */
  const cornerBoostH = clamp(Math.pow(attackH / LEAGUE_AVG_GOALS, 0.5), 0.75, 1.3)
  const cornerBoostA = clamp(Math.pow(attackA / LEAGUE_AVG_GOALS, 0.5), 0.75, 1.3)
  const cornersH = H.corners * cornerBoostH * (intensity === 'derby' ? 1.05 : 1)
  const cornersA = A.corners * cornerBoostA * (intensity === 'derby' ? 1.05 : 1)
  const cornersTotal = cornersH + cornersA
  const cornersLines = [8.5, 9.5, 10.5].map((line) => ({
    line,
    ...overUnder(cornersTotal, line, 1.12),
  }))

  /* ---- 7. Cartons ---- */
  const cardsBase = foulsTotal * 0.165 * ref.cards * inten.cards
  const homeFoulShare = foulsTotal > 0 ? foulsH / foulsTotal : 0.5
  const cardsH = cardsBase * homeFoulShare
  const cardsA = cardsBase * (1 - homeFoulShare)
  const cardsTotal = cardsH + cardsA
  const cardsLines = [3.5, 4.5, 5.5].map((line) => ({
    line,
    ...overUnder(cardsTotal, line, 1.15),
  }))
  const redCardProb = clamp(
    0.055 * ref.cards * (intensity === 'derby' ? 1.45 : intensity === 'decisif' ? 1.2 : 1),
    0.01,
    0.3,
  )

  /* ---- 8. Indices de confiance ---- */
  const conf = {
    result: confidence(Math.max(markets.result.home, markets.result.draw, markets.result.away), dataScore, 0),
    goals: confidence(Math.abs(markets.goals.over25 - 0.5) * 2, dataScore, 4),
    halves: confidence(Math.max(halves.firstMore, halves.secondMore), dataScore, 12),
    fouls: confidence(Math.max(...foulsLines.map((l) => l.over)), dataScore, 10),
    shots: confidence(Math.max(...shotsLines.map((l) => l.over)), dataScore, 8),
    corners: confidence(Math.max(...cornersLines.map((l) => l.over)), dataScore, 12),
    cards: confidence(Math.max(...cardsLines.map((l) => l.over)), dataScore, 16),
  }
  conf.global = Math.round(
    (conf.result * 0.24 +
      conf.goals * 0.22 +
      conf.fouls * 0.14 +
      conf.shots * 0.14 +
      conf.corners * 0.12 +
      conf.cards * 0.08 +
      conf.halves * 0.06) *
      1,
  )

  /* ---- 9. Facteurs clés ---- */
  const factors = []
  const diffAttack = attackH - attackA
  const diffDefence = defenceH - defenceA

  if (Math.abs(diffAttack) > 0.25) {
    const better = diffAttack > 0 ? teams.home || 'Domicile' : teams.away || 'Extérieur'
    factors.push({
      type: 'plus',
      text: `${better} possède la meilleure attaque du duel (${Math.abs(diffAttack).toFixed(2)} but/match d'écart).`,
    })
  }
  if (Math.abs(diffDefence) > 0.25) {
    const solid = diffDefence < 0 ? teams.home || 'Domicile' : teams.away || 'Extérieur'
    factors.push({
      type: 'plus',
      text: `${solid} encaisse ${Math.abs(diffDefence).toFixed(2)} but/match de moins que son adversaire.`,
    })
  }
  if (hasXgH || hasXgA) {
    const gapH = hasXgH ? H.goalsFor - H.xg : 0
    const gapA = hasXgA ? A.goalsFor - A.xg : 0
    if (Math.abs(gapH) > 0.25) {
      factors.push({
        type: gapH > 0 ? 'minus' : 'plus',
        text:
          gapH > 0
            ? `${teams.home || 'Domicile'} marque plus que ses xG (+${gapH.toFixed(2)}) : réussite probablement non durable.`
            : `${teams.home || 'Domicile'} sous-performe ses xG (${gapH.toFixed(2)}) : régression positive attendue.`,
      })
    }
    if (Math.abs(gapA) > 0.25) {
      factors.push({
        type: gapA > 0 ? 'minus' : 'plus',
        text:
          gapA > 0
            ? `${teams.away || 'Extérieur'} surperforme ses xG (+${gapA.toFixed(2)}).`
            : `${teams.away || 'Extérieur'} sous-performe ses xG (${gapA.toFixed(2)}).`,
      })
    }
  }
  if (absH !== ABSENCES.aucune) {
    factors.push({ type: 'minus', text: `${teams.home || 'Domicile'} : ${absH.label.toLowerCase()} — attaque et assise défensive dégradées.` })
  }
  if (absA !== ABSENCES.aucune) {
    factors.push({ type: 'minus', text: `${teams.away || 'Extérieur'} : ${absA.label.toLowerCase()} — attaque et assise défensive dégradées.` })
  }
  if (referee !== 'moyenne') {
    factors.push({
      type: referee === 'elevee' ? 'minus' : 'plus',
      text: `${ref.label} : volume de fautes et de cartons ${referee === 'elevee' ? 'revu à la hausse' : 'revu à la baisse'}.`,
    })
  }
  if (intensity !== 'normal') {
    factors.push({
      type: 'info',
      text: `${inten.label} : intensité et engagement supérieurs, buts légèrement revus à la baisse.`,
    })
  }
  factors.push({
    type: 'plus',
    text: `Avantage du terrain appliqué : +12 % de buts attendus pour ${teams.home || 'le domicile'}.`,
  })
  if (dataScore < 0.5) {
    factors.push({
      type: 'minus',
      text: `Données partielles (${Math.round(dataScore * 100)} % des statistiques renseignées) : complétez xG, fautes et tirs pour fiabiliser.`,
    })
  }

  /* ---- 10. Limites de fiabilité ---- */
  const limits = [
    'Le modèle suppose des buts indépendants entre les deux équipes : les scénarios de fin de match (équipe qui pousse, bloc bas) ne sont pas simulés.',
    'Les moyennes de saison masquent la dynamique récente : une série de 3 matchs pèse autant qu’un début de saison réussi.',
    'Les absences sont traitées comme un pourcentage forfaitaire, sans distinction de poste ni de qualité du remplaçant.',
    'Les marchés de volume (fautes, tirs, corners, cartons) dépendent fortement du scénario : une équipe menée 2-0 tire et commet plus de fautes.',
    'Aucune donnée de blessure en temps réel, de météo, d’arbitre désigné ou de mouvement de cotes n’est intégrée.',
    'Les probabilités sont des estimations, pas des certitudes : une issue à 70 % échoue trois fois sur dix.',
  ]

  /* ---- 11. Résultat ---- */
  return {
    meta: {
      home: teams.home || 'Domicile',
      away: teams.away || 'Extérieur',
      competition: teams.competition || 'Compétition',
      referee,
      intensity,
      absences,
      dataScore,
      lambdaH,
      lambdaA,
      lambdaTotal,
      firstHalfShare,
    },
    expected: {
      homeGoals: lambdaH,
      awayGoals: lambdaA,
      totalGoals: lambdaTotal,
      homeShots: shotsH,
      awayShots: shotsA,
      homeShotsOnTarget: shotsOnTargetH,
      awayShotsOnTarget: shotsOnTargetA,
      homeCorners: cornersH,
      awayCorners: cornersA,
      homeFouls: foulsH,
      awayFouls: foulsA,
    },
    result: markets.result,
    doubleChance: markets.doubleChance,
    goals: markets.goals,
    topScores: markets.topScores,
    halves,
    fouls: { total: foulsTotal, home: foulsH, away: foulsA, lines: foulsLines },
    shots: {
      total: shotsTotal,
      home: shotsH,
      away: shotsA,
      onTargetTotal: shotsOnTargetTotal,
      onTargetHome: shotsOnTargetH,
      onTargetAway: shotsOnTargetA,
      lines: shotsLines,
      onTargetLines: sotLines,
    },
    corners: { total: cornersTotal, home: cornersH, away: cornersA, lines: cornersLines },
    cards: { total: cardsTotal, home: cardsH, away: cardsA, lines: cardsLines, redProb: redCardProb },
    confidence: conf,
    factors,
    limits,
  }
}

/* ===================== INVERSION DES COTES DU MARCHÉ ==================== */

/**
 * Retrouve les buts attendus (λ) les plus compatibles avec une cote 1X2.
 * Recherche sur grille : on minimise l'écart entre les probabilités du modèle
 * et les probabilités implicites du bookmaker (marge retirée).
 *
 * Utile quand on n'a pas les statistiques d'une équipe :
 * le marché lui-même devient l'estimation de force.
 */
export function lambdasFromOdds(odds) {
  const inv = [1 / odds.home, 1 / odds.draw, 1 / odds.away].map((v) => (Number.isFinite(v) ? v : 0))
  const total = inv.reduce((a, b) => a + b, 0) || 1
  const implied = {
    home: inv[0] / total,
    draw: inv[1] / total,
    away: inv[2] / total,
  }

  let best = { lambdaH: 1.4, lambdaA: 1.1, error: Infinity }
  for (let lh = 0.2; lh <= 3.6001; lh += 0.1) {
    for (let la = 0.2; la <= 3.6001; la += 0.1) {
      const m = marketsFromMatrix(scoreMatrix(lh, la))
      const error =
        (m.result.home - implied.home) ** 2 +
        (m.result.draw - implied.draw) ** 2 +
        (m.result.away - implied.away) ** 2
      if (error < best.error) best = { lambdaH: lh, lambdaA: la, error }
    }
  }

  return { ...best, implied }
}

/**
 * Prédiction complète à partir des seules cotes du marché.
 * Renvoie la même structure de marchés que `predictMatch` (sans les marchés
 * de volume, qui exigent des statistiques de fautes / tirs / corners).
 */
export function predictFromOdds({ home, away, competition, odds }) {
  const { lambdaH, lambdaA, implied, error } = lambdasFromOdds(odds)
  const matrix = scoreMatrix(lambdaH, lambdaA)
  const markets = marketsFromMatrix(matrix)

  // Confiance : d'autant plus haute que le modèle colle au marché.
  const fit = clamp(1 - Math.sqrt(error), 0, 1)
  const edge = Math.abs(markets.result.home - 0.5) * 2
  const confidence = Math.round(clamp(45 + 25 * fit + 15 * edge, 35, 85))

  return {
    meta: { home, away, competition, lambdaH, lambdaA, implied, fit },
    expected: { homeGoals: lambdaH, awayGoals: lambdaA, totalGoals: lambdaH + lambdaA },
    result: markets.result,
    doubleChance: markets.doubleChance,
    goals: markets.goals,
    topScores: markets.topScores,
    confidence,
  }
}

/** Libellé de niveau pour un indice de confiance. */export function confidenceLevel(value) {
  if (value >= 70) return { label: 'Élevée', color: '#2ECC71' }
  if (value >= 55) return { label: 'Moyenne', color: '#F2B01E' }
  return { label: 'Faible', color: '#8A8FA0' }
}

/** Couleur d'une probabilité (barres et badges). */
export function probabilityLevel(p) {
  if (p >= 0.65) return { label: 'Élevée', color: '#2ECC71' }
  if (p >= 0.45) return { label: 'Moyenne', color: '#F2B01E' }
  return { label: 'Faible', color: '#E53935' }
}

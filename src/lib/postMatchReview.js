/**
 * Bilan comparatif post-match : confronte les projections de l'analyse
 * (1N2, double chance, total, BTTS, pari IA) au score final réel.
 * Module pur + persistance locale des leçons.
 */

export const AI_LESSONS_KEY = 'sportbot:ai_lessons'
const AI_LESSONS_MAX = 100

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const round2 = (value) => Math.round(Number(value) * 100) / 100

const fmtNumber = (value, digits = 2) => {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(digits) : '—'
}

const pct = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number * 100) : 0
}

const normText = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const asNumber = (value) => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Extrait le score final et le score de mi-temps d'un match world/fixture. */
export function extractFinalScore(match = {}) {
  const score = match?.score || match?.finalScore || match?.result?.score || match?.result
  if (!score || typeof score !== 'object') return null
  const home = asNumber(score.home ?? score.homeScore ?? score.home_goals ?? score.local)
  const away = asNumber(score.away ?? score.awayScore ?? score.away_goals ?? score.visiteur)
  if (home === null || away === null) return null
  const half = match?.halfScore || match?.htScore || match?.halftime || match?.half || {}
  const halfHome = asNumber(half.home ?? half.homeScore ?? match?.halfHome)
  const halfAway = asNumber(half.away ?? half.awayScore ?? match?.halfAway)
  return {
    home,
    away,
    total: home + away,
    halfHome: halfHome === null ? null : halfHome,
    halfAway: halfAway === null ? null : halfAway,
    hasHalf: halfHome !== null && halfAway !== null,
  }
}

export function outcomeOf(home, away) {
  if (home > away) return 'home'
  if (home < away) return 'away'
  return 'draw'
}

const OUTCOME_LABELS = {
  home: 'Victoire Domicile',
  draw: 'Match nul',
  away: 'Victoire Extérieur',
}

const DOUBLE_CHANCE_COVERS = {
  '1X': ['home', 'draw'],
  '12': ['home', 'away'],
  'X2': ['draw', 'away'],
}

const halfLabel = (side, home, away) => {
  if (side === 'home') return "l'équipe domicile"
  if (side === 'away') return "l'équipe extérieure"
  return `${home} – ${away}`
}

/**
 * Évalue une sélection IA / marché contre le score réel.
 * Retourne { validated: true|false|null, detail }.
 */
export function evaluateSelection({
  marketId = '',
  market = '',
  selection = '',
  home = 'Domicile',
  away = 'Extérieur',
  score,
  halfScore,
} = {}) {
  if (!score) return { validated: null, detail: 'Score final indisponible.' }
  const finalHome = asNumber(score.home)
  const finalAway = asNumber(score.away)
  if (finalHome === null || finalAway === null) {
    return { validated: null, detail: 'Score final indisponible.' }
  }

  const text = normText(`${marketId} ${market} ${selection}`)
  const selectionText = normText(selection)
  const actual = outcomeOf(finalHome, finalAway)
  const actualTotal = finalHome + finalAway
  const halfHome = asNumber(halfScore?.home)
  const halfAway = asNumber(halfScore?.away)
  const hasHalf = halfHome !== null && halfAway !== null

  // Double chance (avant le 1N2 pour éviter le faux positif « 1X » / « X2 »).
  if (/double chance|\b1x\b|\b12\b|\bx2\b|ou nul|pas de nul/.test(text) && !/mi-temps|half/.test(text)) {
    let pick = null
    if (/\b1x\b|domicile ou nul/.test(text)) pick = '1X'
    else if (/\b12\b|pas de nul/.test(text)) pick = '12'
    else if (/\bx2\b|exterieur ou nul/.test(text)) pick = 'X2'
    if (pick) {
      const validated = DOUBLE_CHANCE_COVERS[pick].includes(actual)
      return {
        validated,
        detail: validated
          ? `Double chance ${pick} validée (${OUTCOME_LABELS[actual]} réelle)`
          : `Double chance ${pick} manquée (${OUTCOME_LABELS[actual]} réelle)`,
      }
    }
  }

  // BTTS.
  if (/btts|deux equipes|both teams|les deux marquent|les deux equipes marquent/.test(text)) {
    const both = finalHome > 0 && finalAway > 0
    const predictedYes = !/non|no\b|pas les deux|au moins une/.test(selectionText)
    const validated = predictedYes ? both : !both
    if (predictedYes) {
      return {
        validated,
        detail: both
          ? 'BTTS Oui validé'
          : `BTTS manqué : ${finalHome === 0 && finalAway > 0 ? "l'équipe domicile" : finalAway === 0 && finalHome > 0 ? "l'équipe extérieure" : 'les deux équipes'} n'a pas marqué`,
      }
    }
    return {
      validated,
      detail: both
        ? 'BTTS Non manqué : les deux équipes ont marqué'
        : "BTTS Non validé : au moins une équipe n'a pas marqué",
    }
  }

  // Total buts / points / sets / jeux.
  // La sélection est prioritaire sur le libellé du marché (ex. « Over/Under 2.5 » + « Plus de 2,5 »).
  const totalText = /(plus|moins|over|under)/.test(selectionText) ? selectionText : text
  const totalMatch = totalText.match(/(plus|moins|over|under)\s*(?:de\s*)?\(?\s*(\d+(?:[.,]\d+)?)/)
  if (totalMatch) {
    const over = /plus|over/.test(totalMatch[1])
    const line = Number(String(totalMatch[2]).replace(',', '.'))
    const baseTotal = /mi-temps|half/.test(text) && hasHalf ? halfHome + halfAway : actualTotal
    if (Number.isFinite(line)) {
      const validated = over ? baseTotal > line : baseTotal < line
      const label = over ? `Over ${line} buts` : `Under ${line} buts`
      return {
        validated,
        detail: `${label} ${validated ? 'validé' : 'manqué'} (${baseTotal} réels)`,
      }
    }
  }

  // 1N2 / résultat / vainqueur.
  if (
    /1x2|1n2|resultat|vainqueur|victoire|moneyline|issue/.test(text) ||
    /\b(v1|v2|x)\b/.test(selectionText) ||
    selectionText.includes(normText(home)) ||
    selectionText.includes(normText(away))
  ) {
    if (/mi-temps|half/.test(text) && hasHalf) {
      const halfOutcome = outcomeOf(halfHome, halfAway)
      if (/nul|draw|\bx\b/.test(text)) {
        return { validated: halfOutcome === 'draw', detail: halfOutcome === 'draw' ? 'Mi-temps nul validé' : 'Mi-temps nul manqué' }
      }
      return { validated: null, detail: 'Marché mi-temps non évalué.' }
    }
    let pick = null
    if (/\b(v1|1)\b/.test(selectionText) || /victoire domicile|home win|domicile/.test(text)) {
      pick = 'home'
    } else if (/\b(v2|2)\b/.test(selectionText) || /victoire exterieur|away win|exterieur/.test(text)) {
      pick = 'away'
    } else if (/nul|draw|\bx\b/.test(selectionText)) {
      pick = 'draw'
    } else if (selectionText.includes(normText(home))) {
      pick = 'home'
    } else if (selectionText.includes(normText(away))) {
      pick = 'away'
    }
    if (pick) {
      const validated = pick === actual
      return {
        validated,
        detail: validated
          ? `${OUTCOME_LABELS[pick]} validée`
          : `${OUTCOME_LABELS[pick]} manquée (${OUTCOME_LABELS[actual]} réelle)`,
      }
    }
  }

  return { validated: null, detail: 'Sélection non évaluable automatiquement.' }
}

/**
 * Construit le bilan comparatif Prédiction vs Réalité.
 * @param {{prediction?: object, match?: object, report?: object, aiReport?: object, selectedMarket?: object}} input
 */
export function buildPostMatchReview({
  prediction = null,
  match = null,
  report = null,
  aiReport = null,
  selectedMarket = null,
} = {}) {
  const score = extractFinalScore(match)
  const status = String(match?.status || '').toLowerCase()
  const finished = ['finished', 'post', 'ft', 'completed'].includes(status)
  if (!finished || !score || !prediction) {
    return {
      id: null,
      finished: false,
      items: [],
      strengths: [],
      gaps: [],
      lessons: [],
      score: score || null,
      halfScore: null,
    }
  }

  const home = prediction?.meta?.home || match?.home || 'Domicile'
  const away = prediction?.meta?.away || match?.away || 'Extérieur'
  const sport = prediction?.sport || match?.sport || 'football'
  const competition = prediction?.meta?.competition || match?.leagueName || match?.competition || ''
  const resultProbs = prediction?.result || prediction?.primary || {}
  const expected = prediction?.expected || {}
  const goals = prediction?.goals || {}
  const expectedGoals = prediction?.expectedGoals || prediction?.meta?.expectedGoals || {}
  const expectedTotal = Number(
    expected.totalGoals ??
      expectedGoals.totalGoals ??
      prediction?.meta?.lambdaTotal ??
      expected.total ??
      NaN,
  )
  const homeXg = Number(
    expected.homeGoals ?? expectedGoals.homeGoals ?? prediction?.meta?.lambdaH ?? NaN,
  )
  const awayXg = Number(
    expected.awayGoals ?? expectedGoals.awayGoals ?? prediction?.meta?.lambdaA ?? NaN,
  )
  const actual = outcomeOf(score.home, score.away)
  const items = []
  const strengths = []
  const gaps = []
  const add = (item) => {
    items.push(item)
    if (item.validated === true) strengths.push(item)
    else if (item.validated === false) gaps.push(item)
  }

  /* ---- 1N2 ---- */
  const homeP = Number(resultProbs.home)
  const drawP = Number(resultProbs.draw)
  const awayP = Number(resultProbs.away)
  if ([homeP, drawP, awayP].some((value) => Number.isFinite(value) && value > 0)) {
    const probs = { home: homeP || 0, draw: drawP || 0, away: awayP || 0 }
    const best = Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0]
    const validated = best === actual
    const probability = probs[best]
    const detail = validated
      ? `${OUTCOME_LABELS[best]} validée (${pct(probability)} % estimés)`
      : `${OUTCOME_LABELS[best]} manquée (${pct(probability)} % estimés, ${OUTCOME_LABELS[actual]} réelle)`
    add({
      key: '1N2',
      market: '1N2',
      selection: best,
      label: OUTCOME_LABELS[best],
      probability,
      projected: best,
      actual,
      validated,
      detail,
    })
  }

  /* ---- Double chance ---- */
  const dc = prediction?.doubleChance
  if (dc && typeof dc === 'object') {
    const entries = Object.entries(dc).filter(([, value]) => Number.isFinite(Number(value)))
    if (entries.length) {
      const [best, probability] = entries.sort((a, b) => Number(b[1]) - Number(a[1]))[0]
      const covered = DOUBLE_CHANCE_COVERS[best] || []
      const validated = covered.includes(actual)
      const detail = validated
        ? `Double chance ${best} validée (${pct(probability)} % estimés)`
        : `Double chance ${best} manquée (${pct(probability)} % estimés)`
      add({
        key: 'double-chance',
        market: 'Double chance',
        selection: best,
        label: `Double chance ${best}`,
        probability: Number(probability),
        projected: best,
        actual,
        validated,
        detail,
      })
    }
  }

  /* ---- Total buts / points ---- */
  const totalP = Number(goals.over25)
  if (Number.isFinite(totalP) && totalP > 0) {
    const line = 2.5
    const projectOver = totalP >= 0.5
    const validated = projectOver ? score.total > line : score.total < line
    const label = projectOver ? `Over ${line} buts` : `Under ${line} buts`
    const projectedLabel = Number.isFinite(expectedTotal) ? fmtNumber(expectedTotal) : '—'
    const detail = `${label} ${validated ? 'validé' : 'manqué'} (${projectedLabel} buts projetés vs ${score.total} réels)`
    add({
      key: 'total',
      market: projectOver ? 'Over/Under 2.5' : 'Over/Under 2.5',
      selection: projectOver ? 'Over 2.5' : 'Under 2.5',
      label,
      probability: projectOver ? totalP : 1 - totalP,
      projected: Number.isFinite(expectedTotal) ? expectedTotal : null,
      actual: score.total,
      validated,
      detail,
    })
  } else {
    const totalPick = (prediction?.topPicks || []).find(
      (pick) => /total|buts|points|sets|jeux/i.test(`${pick?.market || ''} ${pick?.selection || ''}`),
    )
    const unit = expected.unit || (sport === 'football' ? 'buts' : '')
    const lineMatch = String(totalPick?.selection || '').match(/(\d+(?:[.,]\d+)?)/)
    const line = lineMatch ? Number(lineMatch[1].replace(',', '.')) : null
    const projectedOver = /plus|over/i.test(String(totalPick?.selection || ''))
    const hasLine = line !== null && Number.isFinite(line)
    const validated = hasLine
      ? projectedOver
        ? score.total > line
        : score.total < line
      : Number.isFinite(expectedTotal)
        ? score.total >= expectedTotal
        : null
    if (validated !== null) {
      const label = hasLine
        ? `${projectedOver ? 'Plus' : 'Moins'} de ${line} ${unit}`.trim()
        : `Total ${unit}`.trim()
      const projectedLabel = Number.isFinite(expectedTotal)
        ? fmtNumber(expectedTotal, sport === 'football' ? 2 : 1)
        : '—'
      const detail = `${label} ${validated ? 'validé' : 'manqué'} (${projectedLabel} ${unit || 'unités'} projetés vs ${score.total} réels)`
      add({
        key: 'total',
        market: totalPick?.market || 'Total',
        selection: totalPick?.selection || label,
        label,
        probability: Number(totalPick?.p) || null,
        projected: Number.isFinite(expectedTotal) ? expectedTotal : line,
        actual: score.total,
        validated,
        detail,
      })
    }
  }

  /* ---- BTTS ---- */
  const bttsYes = Number(goals.bttsYes)
  if (Number.isFinite(bttsYes) && bttsYes > 0) {
    const projectYes = bttsYes >= 0.5
    const both = score.home > 0 && score.away > 0
    const validated = projectYes ? both : !both
    let detail = ''
    if (projectYes) {
      if (both) {
        detail = `BTTS Oui validé (${pct(bttsYes)} % estimés)`
      } else {
        const side = score.home === 0 ? 'home' : 'away'
        const xg = side === 'home' ? homeXg : awayXg
        detail = `BTTS manqué : ${halfLabel(side, home, away)} n'a pas marqué${
          Number.isFinite(xg) ? ` malgré ${fmtNumber(xg)} xG` : ''
        }`
      }
    } else {
      detail = both
        ? 'BTTS Non manqué : les deux équipes ont marqué'
        : `BTTS Non validé (${pct(1 - bttsYes)} % estimés)`
    }
    add({
      key: 'btts',
      market: 'Les deux équipes marquent',
      selection: projectYes ? 'Oui' : 'Non',
      label: projectYes ? 'BTTS Oui' : 'BTTS Non',
      probability: projectYes ? bttsYes : 1 - bttsYes,
      projected: projectYes,
      actual: both,
      validated,
      detail,
    })
  }

  /* ---- Pari principal IA (selected_market_id) ---- */
  const ai =
    report?.analysis_data || report?.report || report || aiReport?.analysis_data || aiReport || {}
  const aiSelection =
    ai?.selection_label || ai?.selection || ai?.selected_selection || selectedMarket?.selection || ''
  const aiMarketId =
    ai?.selected_market_id ||
    ai?.selectedMarketId ||
    ai?.market_id ||
    selectedMarket?.marketId ||
    selectedMarket?.market ||
    ''
  const aiMarket =
    ai?.market || ai?.market_type || selectedMarket?.market || ''
  const aiOdds = Number(ai?.odds ?? selectedMarket?.odds)
  let recommendation = null
  if (aiSelection || aiMarketId) {
    recommendation = {
      selection: aiSelection,
      marketId: aiMarketId,
      market: aiMarket,
      odds: Number.isFinite(aiOdds) && aiOdds > 0 ? aiOdds : null,
      source: 'selected_market_id',
    }
  } else if (prediction?.topPicks?.[0]) {
    const top = prediction.topPicks[0]
    recommendation = {
      selection: top.selection || '',
      marketId: top.market || '',
      market: top.market || '',
      odds: Number.isFinite(Number(top.odds)) ? Number(top.odds) : null,
      source: 'top_pick',
    }
  }
  if (recommendation?.selection || recommendation?.marketId) {
    const evaluation = evaluateSelection({
      marketId: recommendation.marketId,
      market: recommendation.market,
      selection: recommendation.selection,
      home,
      away,
      score,
      halfScore: score.hasHalf ? { home: score.halfHome, away: score.halfAway } : null,
    })
    const won = evaluation.validated === true
    const lost = evaluation.validated === false
    const oddsText = recommendation.odds ? ` @ ${recommendation.odds}` : ''
    const detail = won
      ? `Pari principal IA gagné : ${recommendation.selection || recommendation.marketId}${oddsText}`
      : lost
        ? `Pari principal IA perdu : ${recommendation.selection || recommendation.marketId}${oddsText}`
        : `Pari principal IA non évalué : ${recommendation.selection || recommendation.marketId}`
    add({
      key: 'ai',
      market: 'Pari principal IA',
      selection: recommendation.selection || recommendation.marketId,
      label: won ? 'Pari principal IA gagné' : lost ? 'Pari principal IA perdu' : 'Pari principal IA',
      probability: Number.isFinite(Number(ai?.confidence)) ? Number(ai.confidence) / 100 : null,
      projected: recommendation.selection || recommendation.marketId,
      actual,
      validated: won ? true : lost ? false : null,
      detail,
      source: recommendation.source,
      selectedMarketId: recommendation.marketId,
      evaluation: evaluation.detail,
    })
  }

  const scoreLabel = `${score.home} - ${score.away}`
  const halfLabelText = score.hasHalf ? `Mi-temps : ${score.halfHome} - ${score.halfAway}` : ''
  const lessons = [
    ...gaps.map((item) => `${item.market} : ${item.detail}`),
    ...strengths.map((item) => `${item.market} : ${item.detail}`),
  ]

  return {
    id: `${match?.id || `${home}-${away}`}|${scoreLabel}`,
    finished: true,
    matchId: match?.id || null,
    sport,
    competition,
    home,
    away,
    score: { home: score.home, away: score.away },
    halfScore: score.hasHalf ? { home: score.halfHome, away: score.halfAway } : null,
    banner: `Match terminé · Score final : ${scoreLabel}`,
    halfTimeText: halfLabelText,
    selectedMarketId: recommendation?.marketId || '',
    selection: recommendation?.selection || '',
    outcome: actual,
    items,
    strengths,
    gaps,
    lessons,
    generatedAt: new Date().toISOString(),
  }
}

export function readAiLessons() {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(AI_LESSONS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Enregistre le bilan dans localStorage (dédupliqué par match + score). */
export function saveAiLessons(review) {
  if (!review?.id || typeof localStorage === 'undefined') return null
  const entry = {
    id: review.id,
    at: new Date().toISOString(),
    matchId: review.matchId,
    home: review.home,
    away: review.away,
    sport: review.sport,
    competition: review.competition,
    score: review.score,
    halfScore: review.halfScore,
    selectedMarketId: review.selectedMarketId,
    selection: review.selection,
    strengths: review.strengths || [],
    gaps: review.gaps || [],
    lessons: review.lessons || [],
  }
  try {
    const list = readAiLessons().filter((item) => item?.id !== entry.id)
    localStorage.setItem(AI_LESSONS_KEY, JSON.stringify([entry, ...list].slice(0, AI_LESSONS_MAX)))
    return entry
  } catch {
    return null
  }
}

export default buildPostMatchReview

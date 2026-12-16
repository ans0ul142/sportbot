/**
 * Archivage et vérification automatique des combinés.
 * Module pur : reçoit les scores finaux (ESPN / TheSportsDB) et évalue chaque
 * sélection sans réseau.
 */
import { normalizeTeamName } from './predictions.js'

const finishedStatuses = new Set(['finished', 'post', 'ft', 'completed'])
const resultKey = (home, away) =>
  `${normalizeTeamName(home)}|${normalizeTeamName(away)}`

const asScore = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function normalizeResult(result) {
  if (!result) return null
  const score = result.score || result
  const home = asScore(score.home ?? score.homeScore ?? score.home_goals)
  const away = asScore(score.away ?? score.awayScore ?? score.away_goals)
  const half = result.halfScore || result.halftime || result.half
  const halfHome = asScore(half?.home ?? half?.homeScore ?? result.halfHome)
  const halfAway = asScore(half?.away ?? half?.awayScore ?? result.halfAway)
  return {
    home,
    away,
    halfHome,
    halfAway,
    status: String(result.status || '').toLowerCase(),
    finished:
      finishedStatuses.has(String(result.status || '').toLowerCase()) ||
      (home !== null && away !== null && result.status !== 'live'),
    raw: result,
  }
}

function selectionSide(selection, home, away) {
  const text = String(selection || '').toLowerCase()
  if (/nul|draw/.test(text) && !/au moins|mi-temps/.test(text)) return 'draw'
  if (home && text.includes(String(home).toLowerCase())) return 'home'
  if (away && text.includes(String(away).toLowerCase())) return 'away'
  if (/équipe 1|equipe 1|victoire domicile|domicile gagne|^1$/.test(text)) return 'home'
  if (/équipe 2|equipe 2|victoire extérieur|victoire exterieur|extérieur gagne|exterieur gagne|^2$/.test(text)) return 'away'
  if (/^x$/.test(text)) return 'draw'
  return null
}

/** Évalue une sélection face à un score final. */
export function evaluateSelection(pick, rawResult) {
  const result = normalizeResult(rawResult)
  if (!result || !result.finished || result.home === null || result.away === null) {
    return { status: 'pending', reason: 'Résultat non disponible ou match en cours.' }
  }

  const home = result.home
  const away = result.away
  const total = home + away
  const selection = String(pick?.selection || '')
  const market = `${pick?.market || ''} ${pick?.ruleLabel || ''}`
  const lower = selection.toLowerCase()
  const side = selectionSide(selection, pick?.home, pick?.away)
  const halfAvailable = result.halfHome !== null && result.halfAway !== null

  // Score dans chaque mi-temps (Règle 12).
  if (/score dans chaque|mi-temps.*[<>=]/.test(`${market} ${lower}`)) {
    if (!halfAvailable) return { status: 'pending', reason: 'Score à la mi-temps indisponible.' }
    const relation = lower.includes('1 = 2')
      ? '='
      : lower.includes('1 > 2')
        ? '>'
        : lower.includes('1 < 2')
          ? '<'
          : null
    if (!relation) return { status: 'pending', reason: 'Issue mi-temps illisible.' }
    const actual =
      result.halfHome < result.halfAway
        ? '<'
        : result.halfHome > result.halfAway
          ? '>'
          : '='
    return {
      status: actual === relation ? 'won' : 'lost',
      actual: `${result.halfHome}-${result.halfAway}`,
      expected: `1 ${relation} 2`,
    }
  }

  // Total buts / points.
  if (/total|plus de|moins de|over\/under/.test(market.toLowerCase()) || /^plus de|^moins de/.test(lower)) {
    const lineMatch = selection.match(/(\d+(?:[.,]\d+)?)/)
    const line = Number(lineMatch?.[1]?.replace(',', '.') ?? 2.5)
    if (!Number.isFinite(line)) return { status: 'pending', reason: 'Ligne totale illisible.' }
    const isOver = /plus|over|\+/.test(lower)
    const won = isOver ? total > line : total < line
    return { status: won ? 'won' : 'lost', actual: String(total), expected: `${isOver ? '>' : '<'} ${line}` }
  }

  // BTTS.
  if (/deux équipes|btts/.test(market.toLowerCase())) {
    const btts = home > 0 && away > 0
    const wantsYes = /oui|marquent/.test(lower) && !/ne marque/.test(lower)
    return {
      status: btts === wantsYes ? 'won' : 'lost',
      actual: `${home}-${away}`,
      expected: wantsYes ? 'Oui' : 'Non',
    }
  }

  // Double chance / 1X / 12 / X2.
  if (/double chance|1x|12|x2|ou nul/.test(`${market} ${lower}`)) {
    const actual =
      home > away ? '1' : away > home ? '2' : 'X'
    let wanted = side === 'home' ? '1' : side === 'away' ? '2' : 'X'
    if (/1x|domicile ou nul/.test(lower)) wanted = '1X'
    else if (/12|pas de nul/.test(lower)) wanted = '12'
    else if (/x2|extérieur ou nul/.test(lower)) wanted = 'X2'
    const won =
      wanted === '1X'
        ? home >= away
        : wanted === '12'
          ? home !== away
          : wanted === 'X2'
            ? away >= home
            : wanted === actual
    return { status: won ? 'won' : 'lost', actual, expected: wanted }
  }

  // 1N2.
  if (/1x2|1n2|résultat|resultat|vainqueur|issue|victoire/.test(market.toLowerCase())) {
    const actual = home > away ? 'home' : away > home ? 'away' : 'draw'
    if (!side) return { status: 'pending', reason: 'Issue 1N2 illisible.' }
    return { status: actual === side ? 'won' : 'lost', actual, expected: side }
  }

  // Score exact.
  const exact = selection.match(/(\d+)\s*[-–]\s*(\d+)/)
  if (/score exact/.test(market.toLowerCase()) && exact) {
    const won = home === Number(exact[1]) && away === Number(exact[2])
    return { status: won ? 'won' : 'lost', actual: `${home}-${away}`, expected: selection }
  }

  // Équipe +1,5 buts.
  const teamLine = selection.match(/(?:plus de|\+)\s*(\d+[.,]\d+)/)
  if (teamLine && /équipe|equipe|marque/.test(lower)) {
    const line = Number(teamLine[1].replace(',', '.'))
    const score = side === 'home' ? home : side === 'away' ? away : Math.max(home, away)
    return { status: score > line ? 'won' : 'lost', actual: String(score), expected: `> ${line}` }
  }

  return { status: 'pending', reason: 'Marché non évaluable avec le score final.' }
}

/** Évalue un combiné complet. */
export function evaluateCombo(combo, results = {}) {
  const picks = (combo?.picks || []).map((pick) => {
    const result =
      results[pick.matchId] ||
      results[resultKey(pick.home, pick.away)] ||
      null
    return { ...pick, evaluation: evaluateSelection(pick, result) }
  })
  const anyLost = picks.some((pick) => pick.evaluation.status === 'lost')
  const anyPending = picks.some((pick) => pick.evaluation.status === 'pending')
  const status = anyLost ? 'lost' : anyPending ? 'pending' : 'won'
  return { ...combo, picks, status, settledAt: status === 'pending' ? null : new Date().toISOString() }
}

export function archiveCombos(combos, { date = new Date().toISOString().slice(0, 10) } = {}) {
  return (combos || []).map((combo) => ({
    historyId: `${date}|${combo.id}`,
    id: combo.id,
    date,
    sport: combo.sport,
    label: combo.label,
    styleKey: combo.styleKey,
    totalOdds: combo.totalOdds,
    confidence: combo.confidence,
    picks: (combo.picks || []).map((pick) => ({
      matchId: pick.matchId,
      home: pick.home,
      away: pick.away,
      kickoff: pick.kickoff,
      leagueName: pick.leagueName,
      market: pick.market,
      selection: pick.selection,
      odds: pick.odds,
      status: 'pending',
      evaluation: { status: 'pending' },
    })),
    status: 'pending',
    archivedAt: new Date().toISOString(),
  }))
}

/** Met à jour l'archive avec les résultats, conserve 30 jours / 500 combinés. */
export function updateHistory(history, results = {}, { now = new Date(), retentionDays = 30, maxCombos = 500 } = {}) {
  const existing = Array.isArray(history?.combos) ? history.combos : []
  const updated = existing.map((combo) => evaluateCombo(combo, results))
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000
  const kept = updated
    .filter((combo) => {
      const date = new Date(`${combo.date}T12:00:00Z`).getTime()
      return Number.isNaN(date) || date >= cutoff
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, maxCombos)
  return { generatedAt: now.toISOString(), combos: kept }
}

/** Ajoute les nouveaux combinés sans doublon historique. */
export function appendHistory(history, combos, { date = new Date().toISOString().slice(0, 10) } = {}) {
  const existing = Array.isArray(history?.combos) ? history.combos : []
  const ids = new Set(existing.map((combo) => combo.historyId))
  const additions = archiveCombos(combos, { date }).filter((combo) => !ids.has(combo.historyId))
  return { ...history, combos: [...additions, ...existing] }
}

export function summarizeHistory(combos = []) {
  const list = Array.isArray(combos) ? combos : []
  const won = list.filter((combo) => combo.status === 'won')
  const lost = list.filter((combo) => combo.status === 'lost')
  const pending = list.filter((combo) => combo.status === 'pending')
  const settled = won.length + lost.length
  const avgWinningOdds = won.length
    ? Math.round((won.reduce((acc, combo) => acc + Number(combo.totalOdds || 0), 0) / won.length) * 100) / 100
    : 0
  return {
    total: list.length,
    won: won.length,
    lost: lost.length,
    pending: pending.length,
    winRate: settled ? Math.round((won.length / settled) * 1000) / 10 : 0,
    avgWinningOdds,
  }
}

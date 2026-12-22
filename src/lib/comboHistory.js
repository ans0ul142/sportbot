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
  if (/^v1$|équipe 1|equipe 1|victoire domicile|domicile gagne|^1$/.test(text)) return 'home'
  if (/^v2$|équipe 2|equipe 2|victoire extérieur|victoire exterieur|extérieur gagne|exterieur gagne|^2$/.test(text)) return 'away'
  if (/^(x|n|nul|draw)$/.test(text)) return 'draw'
  return null
}

/** Décompose les mi-temps à partir du score final et du score à la pause. */
function halfBreakdown(result) {
  if (result.halfHome === null || result.halfAway === null) return null
  return {
    firstHome: result.halfHome,
    firstAway: result.halfAway,
    secondHome: result.home - result.halfHome,
    secondAway: result.away - result.halfAway,
  }
}

/** Code de la nouvelle nomenclature 1xBet (1.1 … 4.3), avec repli sur les intitulés. */
function newStrategyCode(pick) {
  const explicit = String(pick?.code || '').trim()
  if (/^[1-4]\.[1-5]$/.test(explicit)) return explicit
  const text = `${pick?.market || ''} ${pick?.ruleLabel || ''} ${pick?.selection || ''}`.toLowerCase()
  if (/touches\s*->\s*1x2|touches\s*->\s*1x2/.test(text)) return '4.1'
  if (/tirs cadr[ée]s\s*->\s*1x2/.test(text)) return '4.2'
  if (/d[ée]gagements? de but\s*->\s*1x2/.test(text)) return '4.3'
  if (/touches\s*->\s*total/.test(text)) return '3.1'
  if (/fautes\s*->\s*total/.test(text)) return '3.2'
  if (/corners\s*->\s*total/.test(text)) return '3.3'
  if (/match nul dans au moins une mi-temps/.test(text)) return '2.3'
  if (/but dans chaque mi-temps/.test(text)) return '2.2'
  if (/1[èe]re mi-temps.*0[,.]5|total plus de \(0[,.]5\)/.test(text)) return '2.1'
  if (/2[èe]me mi-temps|2e mi-temps/.test(text) && /1[,.]5/.test(text)) return '1.5'
  if (/total moins de \(3[,.]5\)/.test(text)) return '1.4'
  if (/total plus de \(1[,.]5\)/.test(text)) return '1.3'
  if (/les deux équipes vont marquer/.test(text)) return '1.2'
  if (/total plus de \(2[,.]5\)/.test(text)) return '1.1'
  return null
}

/** Identifie la règle 1xBet d'un pick (champ `rule` ou libellé historique). */
function strategyRuleFor(pick) {
  const newCode = newStrategyCode(pick)
  if (newCode) return newCode
  const numeric = Number(pick?.rule)
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 13) return numeric
  const code = String(pick?.rule ?? '').trim().toUpperCase()
  if (/^9[ABC]$/.test(code)) return 9

  const marker = `${pick?.market || ''} ${pick?.ruleLabel || ''}`
  // Sans champ `rule`, on n'infère une règle que pour un pick explicitement
  // marqué Stratégie 1xBet : un « Moins de 2,5 buts » générique ne doit pas
  // être évalué comme la règle 3.
  if (!/stratégie|strategie|1xbet|\br\d+[a-z]?\b|touches|tirs cadr|dégagement|degage/i.test(marker)) {
    return null
  }

  const text = `${marker} ${pick?.selection || ''}`.toLowerCase()
  if (/touches|tirs cadr|dégagement|degage/.test(text)) return 9
  if (/score dans chaque|1re mt\s*[<>=]/.test(text)) return 12
  if (/2e mi-temps/.test(text) && /1,5/.test(text)) return 1
  if (/1re mi-temps/.test(text) && /0,5/.test(text)) return 2
  if (/2,5 buts/.test(text)) return 3
  if (/les 2 équipes marquent|btts/.test(text)) return 4
  if (/au moins une équipe.*1,5/.test(text)) return 13
  if (/1,5 buts?/.test(text) && /(tr|temps réglementaire)/.test(text)) return 5
  if (/-3,5 buts/.test(text)) return 6
  if (/but dans chaque mi-temps/.test(text)) return 7
  if (/nul au moins dans une mi-temps/.test(text)) return 8
  return null
}

/**
 * Évalue une sélection Stratégie 1xBet à partir du score final.
 * Les marchés statistiques (touches, tirs cadrés, dégagements) restent pending :
 * les résultats publics exploités ici ne fournissent pas ces statistiques.
 */
function evaluateStrategyRule(pick, result) {
  const rule = strategyRuleFor(pick)
  if (!rule) return null

  const home = result.home
  const away = result.away
  const total = home + away
  const half = halfBreakdown(result)
  const actual = `${home}-${away}`
  const pending = (reason) => ({ status: 'pending', actual, reason })

  if (typeof rule === 'string' && /^[1-4]\./.test(rule)) {
    if (rule.startsWith('3.') || rule.startsWith('4.')) {
      return pending('Statistiques post-match indisponibles.')
    }
    if (['1.5', '2.1', '2.2', '2.3'].includes(rule) && !half) {
      return pending('Score à la mi-temps indisponible.')
    }
    switch (rule) {
      case '1.1':
        return { status: total > 2.5 ? 'won' : 'lost', actual, expected: 'TR > 2,5 buts' }
      case '1.2':
        return { status: home > 0 && away > 0 ? 'won' : 'lost', actual, expected: 'BTTS' }
      case '1.3':
        return { status: total > 1.5 ? 'won' : 'lost', actual, expected: 'TR > 1,5 buts' }
      case '1.4':
        return { status: total < 3.5 ? 'won' : 'lost', actual, expected: 'TR < 3,5 buts' }
      case '1.5': {
        const second = half.secondHome + half.secondAway
        return { status: second > 1.5 ? 'won' : 'lost', actual, expected: '2e MT > 1,5 but' }
      }
      case '2.1': {
        const first = half.firstHome + half.firstAway
        return { status: first > 0.5 ? 'won' : 'lost', actual, expected: '1re MT > 0,5 but' }
      }
      case '2.2': {
        const first = half.firstHome + half.firstAway
        const second = half.secondHome + half.secondAway
        return {
          status: first > 0 && second > 0 ? 'won' : 'lost',
          actual,
          expected: 'but dans chaque mi-temps',
        }
      }
      case '2.3': {
        const firstDraw = half.firstHome === half.firstAway
        const secondDraw = half.secondHome === half.secondAway
        return {
          status: firstDraw || secondDraw ? 'won' : 'lost',
          actual,
          expected: 'nul dans au moins une mi-temps',
        }
      }
      default:
        return null
    }
  }

  if (rule === 9 || rule === 10 || rule === 11) {
    return pending('Statistiques post-match indisponibles.')
  }
  if ([1, 2, 7, 8, 12].includes(rule) && !half) {
    return pending('Score à la mi-temps indisponible.')
  }

  switch (rule) {
    case 1: {
      const second = half.secondHome + half.secondAway
      return { status: second > 1.5 ? 'won' : 'lost', actual, expected: '2e MT > 1,5 but' }
    }
    case 2: {
      const first = half.firstHome + half.firstAway
      return { status: first > 0.5 ? 'won' : 'lost', actual, expected: '1re MT > 0,5 but' }
    }
    case 3:
      return { status: total > 2.5 ? 'won' : 'lost', actual, expected: 'TR > 2,5 buts' }
    case 4:
      return { status: home > 0 && away > 0 ? 'won' : 'lost', actual, expected: 'BTTS' }
    case 5:
      return { status: total > 1.5 ? 'won' : 'lost', actual, expected: 'TR > 1,5 buts' }
    case 6:
      return { status: total < 3.5 ? 'won' : 'lost', actual, expected: 'TR < 3,5 buts' }
    case 7: {
      const first = half.firstHome + half.firstAway
      const second = half.secondHome + half.secondAway
      return {
        status: first > 0 && second > 0 ? 'won' : 'lost',
        actual,
        expected: 'but dans chaque mi-temps',
      }
    }
    case 8: {
      const firstDraw = half.firstHome === half.firstAway
      const secondDraw = half.secondHome === half.secondAway
      return {
        status: firstDraw || secondDraw ? 'won' : 'lost',
        actual,
        expected: 'nul dans au moins une mi-temps',
      }
    }
    case 12: {
      const lower = String(pick?.selection || '').toLowerCase()
      const relation = /1\s*=\s*2/.test(lower)
        ? '='
        : /1\s*>\s*2/.test(lower)
          ? '>'
          : /1\s*<\s*2/.test(lower)
            ? '<'
            : /1re mt\s*<\s*2e mt/.test(lower)
              ? '<'
              : /1re mt\s*>\s*2e mt/.test(lower)
                ? '>'
                : /1re mt\s*=\s*2e mt/.test(lower)
                  ? '='
                  : null
      if (!relation) return null
      const actualRelation =
        half.firstHome < half.firstAway
          ? '<'
          : half.firstHome > half.firstAway
            ? '>'
            : '='
      return {
        status: actualRelation === relation ? 'won' : 'lost',
        actual: `${half.firstHome}-${half.firstAway}`,
        expected: `1 ${relation} 2`,
      }
    }
    case 13:
      return {
        status: Math.max(home, away) > 1.5 ? 'won' : 'lost',
        actual,
        expected: 'une équipe > 1,5 but',
      }
    default:
      return null
  }
}

/** Évalue une sélection face à un score final. */
export function evaluateSelection(pick, rawResult) {
  const result = normalizeResult(rawResult)
  if (!result || !result.finished || result.home === null || result.away === null) {
    return { status: 'pending', reason: 'Résultat non disponible ou match en cours.' }
  }

  const strategyResult = evaluateStrategyRule(pick, result)
  if (strategyResult) return strategyResult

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

  // 1re mi-temps (V1 / X / V2).
  if (
    /1re mt|mi-temps|half/.test(market.toLowerCase()) &&
    !/score dans chaque/.test(market.toLowerCase())
  ) {
    if (!halfAvailable) return { status: 'pending', reason: 'Score à la mi-temps indisponible.' }
    if (!side) return { status: 'pending', reason: 'Issue mi-temps illisible.' }
    const actual = result.halfHome > result.halfAway ? 'home' : result.halfHome < result.halfAway ? 'away' : 'draw'
    return { status: actual === side ? 'won' : 'lost', actual: `${result.halfHome}-${result.halfAway}`, expected: side }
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
    ruleId: combo.ruleId || null,
    ruleLabel: combo.ruleLabel || null,
    rule: combo.rule ?? null,
    ruleCode: combo.ruleCode || null,
    strategy: combo.strategy === true || combo.sport === 'strategie-1xbet',
    averageSuccessRate: combo.averageSuccessRate ?? combo.confidence ?? null,
    qualified: combo.qualified ?? null,
    stake: combo.stake ?? null,
    tagline: combo.tagline || '',
    totalOdds: combo.totalOdds,
    confidence: combo.confidence,
    picks: (combo.picks || []).map((pick) => ({
      matchId: pick.matchId,
      home: pick.home,
      away: pick.away,
      kickoff: pick.kickoff || pick.kickoffISO || pick.date || '',
      kickoffISO: pick.kickoffISO || pick.date || pick.kickoff || '',
      date: pick.date || pick.kickoffISO || pick.kickoff || '',
      startTime: pick.startTime || pick.kickoffISO || pick.kickoff || '',
      leagueId: pick.leagueId || null,
      leagueName: pick.leagueName || '',
      competition: pick.competition || pick.leagueName || '',
      market: pick.market,
      selection: pick.selection,
      odds: pick.odds,
      confidence: pick.confidence ?? null,
      successRate: pick.successRate ?? null,
      level: pick.level || null,
      rule: pick.rule ?? null,
      ruleId: pick.ruleId || null,
      ruleLabel: pick.ruleLabel || '',
      code: pick.code || null,
      category: pick.category ?? null,
      ruleName: pick.ruleName || null,
      marketLabel: pick.marketLabel || '',
      triggerInfo: pick.triggerInfo || null,
      aiScore: pick.aiScore ?? pick.ai_score ?? null,
      aiTier: pick.aiTier || pick.ai_tier || null,
      palier: pick.palier || null,
      highConfidence: Boolean(pick.highConfidence),
      variant: Boolean(pick.variant),
      baseOdds: pick.baseOdds ?? null,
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

/** Normalise un marché pour les statistiques de réussite réelle. */
/**
 * Historique 100 % dynamique : fusionne archives + combinés du jour + tickets
 * personnels, puis évalue chaque sélection face aux matchs terminés.
 * Les tickets personnels modifiés et les leçons peuvent être persistés via
 * les callbacks optionnels (Histoire/Admin).
 */
export function buildLiveDynamicHistory({
  archivedCombos = [],
  todayCombos = [],
  userCombos = [],
  finishedMatches = [],
  persistUserCombo = null,
  recordLesson = null,
} = {}) {
  const archived = Array.isArray(archivedCombos) ? archivedCombos : []
  const today = Array.isArray(todayCombos) ? todayCombos : []
  const users = Array.isArray(userCombos) ? userCombos : []
  const finished = Array.isArray(finishedMatches)
    ? finishedMatches
    : finishedMatches?.matches || []
  const now = new Date()
  const todayDate = now.toISOString().slice(0, 10)

  /* ---- Fusion sans doublon : archives, jour, tickets personnels ---- */
  const byHistoryId = new Map()
  const archivedIds = new Set()
  const archivedList = []
  for (const combo of archived) {
    if (!combo) continue
    const date = combo.date || ''
    const key = combo.historyId || `${date}|${combo.id || combo.label || ''}`
    if (byHistoryId.has(key)) continue
    const normalized = { ...combo, historyId: key, source: combo.source || 'archive' }
    byHistoryId.set(key, normalized)
    archivedIds.add(key)
    archivedIds.add(`${date}|${combo.id || combo.label || ''}`)
    archivedList.push(normalized)
  }
  const todayList = []
  const todayIds = new Set()
  for (const combo of today) {
    if (!combo) continue
    const date = combo.date || todayDate
    const key = combo.historyId || `${date}|${combo.id || combo.label || ''}`
    const idKey = `${date}|${combo.id || combo.label || ''}`
    if (byHistoryId.has(key) || archivedIds.has(key) || archivedIds.has(idKey)) continue
    if (todayIds.has(idKey)) continue
    const normalized = {
      ...combo,
      historyId: key,
      date,
      source: 'today',
      generated: combo.generated !== false,
    }
    byHistoryId.set(key, normalized)
    todayList.push(normalized)
    todayIds.add(idKey)
  }
  const userList = []
  for (const combo of users) {
    if (!combo) continue
    const key = combo.historyId || `user-${combo.id || combo.label || ''}`
    if (byHistoryId.has(key)) continue
    const normalized = {
      ...combo,
      historyId: key,
      source: 'user',
      isUserCombo: combo.isUserCombo !== false,
    }
    byHistoryId.set(key, normalized)
    userList.push(normalized)
  }

  /* ---- Index des résultats finaux ---- */
  const byId = new Map()
  const byPair = new Map()
  for (const match of finished) {
    if (!match || match.status !== 'finished') continue
    const home = Number(match.score?.home)
    const away = Number(match.score?.away)
    if (!Number.isFinite(home) || !Number.isFinite(away)) continue
    const normalizedMatch = {
      ...match,
      status: 'finished',
      score: { home, away },
      halfScore: match.halfScore || match.htScore || match.halftime || null,
    }
    if (match.id) byId.set(String(match.id), normalizedMatch)
    byPair.set(resultKey(match.home, match.away), normalizedMatch)
  }
  const findResult = (pick) => {
    if (pick?.matchId && byId.has(String(pick.matchId))) return byId.get(String(pick.matchId))
    return byPair.get(resultKey(pick?.home, pick?.away)) || null
  }

  const ordered = [...userList, ...todayList, ...archivedList]
  const changedUserCombos = []
  const changedCombos = []
  const lessons = []

  const evaluated = ordered.map((combo) => {
    const previousStatus = combo.status
    const picks = (combo.picks || []).map((pick) => {
      const result = findResult(pick)
      if (!result) {
        return {
          ...pick,
          evaluation: pick.evaluation || { status: 'pending' },
        }
      }
      const evaluation = evaluateSelection(
        { ...pick, home: pick.home || result.home, away: pick.away || result.away },
        {
          status: 'finished',
          score: result.score,
          halfScore: result.halfScore || null,
        },
      )
      return {
        ...pick,
        // Données de match pour la carte structurée (score central, détail
        // mi-temps/périodes, pays et écussons) — sans écraser le statut de la
        // sélection.
        matchStatus: 'finished',
        score: result.score,
        halfScore: result.halfScore || null,
        country: pick.country || result.country || null,
        homeBadge: pick.homeBadge || result.homeBadge || result.homeLogo || null,
        awayBadge: pick.awayBadge || result.awayBadge || result.awayLogo || null,
        evaluation: {
          status: evaluation.status,
          actual: `${result.score.home}-${result.score.away}`,
          expected: evaluation.expected,
          reason: evaluation.reason,
        },
      }
    })
    const anyLost = picks.some((pick) => pick.evaluation?.status === 'lost')
    const allWon =
      picks.length > 0 && picks.every((pick) => pick.evaluation?.status === 'won')
    let status
    if (anyLost) status = 'lost'
    else if (allWon) status = 'won'
    else if (['won', 'lost'].includes(previousStatus)) status = previousStatus
    else status = 'pending'

    const next = {
      ...combo,
      picks,
      status,
      settledAt:
        status === 'pending'
          ? null
          : combo.settledAt || new Date().toISOString(),
    }
    const previousPicks = JSON.stringify((combo.picks || []).map((pick) => pick.evaluation || null))
    const nextPicks = JSON.stringify(picks.map((pick) => pick.evaluation || null))
    const changed = previousStatus !== status || previousPicks !== nextPicks
    if (changed) {
      changedCombos.push(next)
      if (combo.source === 'user' || combo.isUserCombo) changedUserCombos.push(next)
      if (
        ['won', 'lost'].includes(status) &&
        !['won', 'lost'].includes(previousStatus)
      ) {
        lessons.push({
          comboId: combo.id || combo.historyId,
          historyId: next.historyId,
          outcome: status,
          combo: next,
        })
      }
    }
    return next
  })

  for (const combo of changedUserCombos) {
    if (typeof persistUserCombo === 'function') {
      try {
        const pending = persistUserCombo(combo)
        pending?.catch?.(() => {})
      } catch {
        /* la persistance ne doit jamais bloquer l'affichage */
      }
    }
  }
  for (const lesson of lessons) {
    if (typeof recordLesson === 'function') {
      try {
        const pending = recordLesson(lesson)
        pending?.catch?.(() => {})
      } catch {
        /* idem */
      }
    }
  }

  return {
    combos: evaluated,
    generatedAt: now.toISOString(),
    summary: summarizeHistory(evaluated),
    changedCombos,
    changedUserCombos,
    lessons,
    counts: {
      archived: archivedList.length,
      today: todayList.length,
      user: userList.length,
      merged: evaluated.length,
      finished: finished.length,
    },
  }
}

export function marketTypeKey(market = '', selection = '') {
  const rawMarket = String(market || '').toLowerCase()
  const text = `${rawMarket} ${String(selection || '').toLowerCase()}`
  if (/^strat|stratégie|strategie/.test(rawMarket)) return 'Stratégie 1xBet'
  if (/btts|deux équipes|deux equipes|both teams|les deux marquent/.test(text)) {
    return 'Les deux équipes marquent'
  }
  if (/double chance|\b1x\b|\b12\b|\bx2\b|ou nul|pas de nul/.test(text)) return 'Double chance'
  if (/over\/under|plus de|moins de|total|buts|points|sets|jeux/.test(text)) {
    return 'Over/Under 2.5'
  }
  if (/1x2|1n2|résultat|resultat|vainqueur|issue|victoire|moneyline/.test(text)) return '1X2'
  return String(market || 'Autre').trim() || 'Autre'
}

/** Taux de réussite réel par type de marché (uniquement les picks évalués). */
export function marketWinRatesFromHistory(combos = []) {
  const stats = new Map()
  for (const combo of Array.isArray(combos) ? combos : []) {
    for (const pick of combo?.picks || []) {
      const outcome = pick?.evaluation?.status || pick?.status || combo?.status
      if (!['won', 'lost'].includes(outcome)) continue
      const key = marketTypeKey(pick.market, pick.selection)
      const current = stats.get(key) || { market: key, total: 0, won: 0, lost: 0, winRate: 0 }
      current.total += 1
      if (outcome === 'won') current.won += 1
      else current.lost += 1
      current.winRate = Math.round((current.won / current.total) * 1000) / 10
      stats.set(key, current)
    }
  }
  return Object.fromEntries(stats)
}

/**
 * Pondération légère des marchés pour la génération des combinés.
 * Un marché à 100 % de réussite réelle pèse 1,15 ; à 0 % il pèse 0,85.
 */
export function marketWeightsFromHistory(combos = []) {
  const rates = marketWinRatesFromHistory(combos)
  const weights = {}
  for (const [market, item] of Object.entries(rates)) {
    if (!item.total) continue
    const raw = 0.85 + (item.winRate / 100) * 0.3
    weights[market] = Math.round(Math.min(1.15, Math.max(0.85, raw)) * 100) / 100
  }
  return weights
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

/**
 * Construction du tableau « Stratégie Pro 1xBet » à partir des matchs du jour.
 * Module pur : aucun réseau, utilisable par la page et les tests.
 */
import { analyzeMatchForStrategy } from './bettingStrategy.js'
import {
  buildStrategyCombos,
  createSelectionTracking,
  isSelectionBlocked,
  recordSelection,
} from './dailyCombos.js'
import { predictMatch } from './prediction.js'
import { estimateMatchStats } from './teamStats.js'
import { buildOddsComparison } from './odds.js'

const round2 = (value) => Math.round(Number(value) * 100) / 100

/** Prépare les statistiques et la prédiction complète d'un match mondial. */
export function analyzeWorldMatch(match) {
  if (!match?.home || !match?.away) return null
  const stats =
    match.prediction?.inputStats?.home && match.prediction?.inputStats?.away
      ? match.prediction.inputStats
      : estimateMatchStats({
          home: match.home,
          away: match.away,
          competition: match.leagueName || '',
          sport: 'football',
        }).stats

  const prediction = predictMatch({
    teams: { home: match.home, away: match.away, competition: match.leagueName || '' },
    stats,
    referee: 'moyenne',
    intensity: 'normal',
    absences: { home: 'aucune', away: 'aucune' },
  })

  const enriched = {
    ...prediction,
    sport: 'football',
    fixtureId: match.id,
    home: match.home,
    away: match.away,
    leagueName: match.leagueName || '',
    kickoffISO: match.kickoffISO,
    expectedGoals: prediction.expected,
    probs: {
      home: prediction.result.home,
      draw: prediction.result.draw,
      away: prediction.result.away,
      over25: prediction.goals.over25,
      btts: prediction.goals.bttsYes,
    },
  }

  return {
    match,
    prediction: enriched,
    analysis: analyzeMatchForStrategy(enriched),
  }
}

/** Tous les signaux validés des 13 règles actives, avec leur match. */
export function collectStrategySignals(analyses) {
  const signals = []
  for (const entry of analyses || []) {
    for (const signal of entry?.analysis?.signals || []) {
      if (!signal.triggered || !signal.comboEligible) continue
      signals.push({
        match: entry.match,
        analysis: entry.analysis,
        signal,
        rule: signal.id,
        code: signal.code || String(signal.id),
        category: signal.category || null,
        ruleName: signal.ruleName || null,
        marketLabel: signal.marketLabel || signal.label,
        label: signal.label || signal.marketLabel,
        tip: signal.tip || signal.selection,
        selection: signal.selection || signal.tip,
        odds: signal.odds,
        successRate: signal.successRate,
        level: signal.level,
        condition: signal.rule,
        triggerInfo: signal.triggerInfo || null,
        aiScore: signal.aiScore ?? null,
        aiTier: signal.aiTier || null,
        palier: signal.palier || null,
        highConfidence: Boolean(signal.highConfidence),
        variant: Boolean(signal.variant),
        baseOdds: signal.baseOdds ?? null,
        options: signal.options || null,
        bestOutcome: signal.bestOutcome || null,
      })
    }
  }
  return signals.sort((a, b) => b.successRate - a.successRate)
}

/** Regroupe les signaux par règle, de la plus fréquente à la moins fréquente. */
export function groupSignalsByRule(signals) {
  const groups = new Map()
  for (const signal of signals || []) {
    const current = groups.get(signal.rule) || {
      rule: signal.rule,
      code: signal.code,
      category: signal.category || null,
      ruleName: signal.ruleName || null,
      marketLabel: signal.marketLabel || signal.label,
      label: signal.label,
      signals: [],
    }
    current.signals.push(signal)
    groups.set(signal.rule, current)
  }
  return [...groups.values()].sort((a, b) => b.signals.length - a.signals.length)
}

function toPick(signal) {
  const liveOdds = signal.match?.odds
  let realOdd = null
  if (liveOdds && /^4\./.test(String(signal.code || ''))) {
    const side = signal.triggerInfo?.selectionSide
    if (side === 'home') realOdd = liveOdds.home
    else if (side === 'away') realOdd = liveOdds.away
  }
  return {
    matchId: signal.match?.id || `${signal.match?.home}-${signal.match?.away}`,
    home: signal.match?.home,
    away: signal.match?.away,
    kickoff: signal.match?.kickoff || '',
    kickoffISO: signal.match?.kickoffISO || '',
    date: signal.match?.kickoffISO || signal.match?.kickoff || '',
    startTime: signal.match?.kickoffISO || signal.match?.kickoff || '',
    leagueId: signal.match?.leagueId || null,
    leagueName: signal.match?.leagueName || '',
    competition: signal.match?.leagueName || '',
    market: `R${signal.code} · ${signal.label}`,
    selection: signal.tip,
    tip: signal.tip,
    odds: round2(signal.odds),
    successRate: signal.successRate,
    level: signal.level,
    rule: signal.rule,
    code: signal.code,
    category: signal.category || null,
    ruleName: signal.ruleName || null,
    marketLabel: signal.marketLabel || signal.label,
    ruleLabel: signal.label,
    triggerInfo: signal.triggerInfo || null,
    aiScore: signal.aiScore ?? null,
    aiTier: signal.aiTier || null,
    palier: signal.palier || null,
    highConfidence: Boolean(signal.highConfidence),
    variant: Boolean(signal.variant),
    baseOdds: signal.baseOdds ?? null,
    oddsComparison: buildOddsComparison({
      probability: signal.successRate / 100,
      marketOdd: realOdd || signal.odds,
      market: `R${signal.code}`,
      selection: signal.tip,
      source: realOdd ? 'ESPN (cote réelle)' : 'Calibration 1xBet',
      observedAt: realOdd && liveOdds?.observedAt ? liveOdds.observedAt : new Date(),
    }),
    status: 'pending',
  }
}

/** Un combiné de 5 matchs pour chaque règle suffisamment représentée. */
export function buildRuleCombos(signals, tracking = createSelectionTracking()) {
  const groups = groupSignalsByRule(signals)
  const combos = []

  for (const group of groups) {
    const used = new Set()
    const picks = []
    const ordered = [...group.signals].sort((a, b) => {
      const aId = a.match?.id || `${a.match?.home}-${a.match?.away}`
      const bId = b.match?.id || `${b.match?.home}-${b.match?.away}`
      const aCount = tracking.usedMatchCounts.get(aId) || 0
      const bCount = tracking.usedMatchCounts.get(bId) || 0
      if (aCount !== bCount) return aCount - bCount
      return b.successRate - a.successRate
    })
    for (const signal of ordered) {
      if (picks.length >= 5) break
      const matchId = signal.match?.id || `${signal.match?.home}-${signal.match?.away}`
      if (used.has(matchId)) continue
      const pick = toPick(signal)
      if (isSelectionBlocked(tracking, { ...pick, matchId })) continue
      used.add(matchId)
      picks.push(pick)
      recordSelection(tracking, { ...pick, matchId })
    }
    if (picks.length < 5) continue

    const totalOdds = round2(picks.reduce((acc, pick) => acc * pick.odds, 1))
    const averageSuccessRate = Math.round(
      picks.reduce((acc, pick) => acc + pick.successRate, 0) / picks.length,
    )
    combos.push({
      id: `strategie-rule-${group.code}`,
      sport: 'football',
      label: `STRATÉGIE R${group.code} · 5`,
      styleKey: 'agressif',
      tagline: `${group.signals.length} matchs valident ${group.label}`,
      confidence: averageSuccessRate,
      averageSuccessRate,
      totalOdds,
      status: 'pending',
      stake: 2000,
      generated: true,
      fallback: false,
      strategy: true,
      rule: group.rule,
      ruleCode: group.code,
      ruleLabel: group.label,
      picks,
    })
  }

  return combos
}

/** Combinés SAFE 5 / FUN 5 à partir des mêmes prédictions. */
export function buildSafeFunCombos(analyses) {
  const predictions = (analyses || []).map((entry) => entry.prediction).filter(Boolean)
  return buildStrategyCombos(predictions)
}

/** Tableau complet : analyses, signaux, groupes et combinés. */
export function buildStrategyBoard(matches) {
  const analyses = (matches || []).map(analyzeWorldMatch).filter(Boolean)
  const signals = collectStrategySignals(analyses)
  return {
    analyses,
    signals,
    groups: groupSignalsByRule(signals),
    ruleCombos: buildRuleCombos(signals),
    safeFunCombos: buildSafeFunCombos(analyses),
  }
}

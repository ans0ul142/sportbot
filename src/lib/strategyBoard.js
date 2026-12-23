/**
 * Construction du tableau « Stratégie Pro 1xBet » à partir des matchs du jour.
 * Module pur : aucun réseau, utilisable par la page et les tests.
 */
import { analyzeMatchForStrategy } from './bettingStrategy.js'
import { predictMatch } from './prediction.js'
import { estimateMatchStats } from './teamStats.js'
import { isRealPrediction } from './realPrediction.js'
import { ruleValue } from './strategyOdds.js'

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
      over15: prediction.goals.over15,
      over25: prediction.goals.over25,
      over35: prediction.goals.over35,
      btts: prediction.goals.bttsYes,
    },
  }

  return {
    match,
    prediction: enriched,
    analysis: analyzeMatchForStrategy(enriched),
  }
}

/**
 * Match avec vraies statistiques : les règles se déclenchent sur les buts,
 * corners et fautes attendus, comme lors de la vérification des cotes minimum.
 */
export function analyzeRealMatch(match) {
  const { prediction } = match
  const volumes = prediction.volumes || {}
  const analysis = analyzeMatchForStrategy({
    ...prediction,
    home: match.home,
    away: match.away,
    expectedGoals: {
      ...prediction.expectedGoals,
      homeCorners: volumes.corners?.home,
      awayCorners: volumes.corners?.away,
      homeFouls: volumes.fouls?.home,
      awayFouls: volumes.fouls?.away,
    },
  })
  return {
    match,
    prediction,
    analysis: {
      ...analysis,
      signals: analysis.signals.map((signal) => ({ ...signal, value: ruleValue(signal, prediction) })),
    },
  }
}

/** Tous les signaux validés des 13 règles actives, avec leur match. */
export function collectStrategySignals(analyses) {
  const signals = []
  for (const entry of analyses || []) {
    for (const signal of entry?.analysis?.signals || []) {
      if (!signal.triggered || !signal.comboEligible) continue
      // Total des touches : la règle part de la ligne 1xBet, que l'on n'a pas.
      if (signal.code === '3.1') continue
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
        // Probabilité vérifiée et cote minimum ; null = rien de vérifiable.
        value: signal.value || null,
      })
    }
  }
  return signals.sort(
    (a, b) =>
      (b.value?.probability ?? 0) - (a.value?.probability ?? 0) || b.successRate - a.successRate,
  )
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

/** Tableau complet : analyses, signaux, groupes et combinés. */
export function buildStrategyBoard(matches) {
  const analyses = (matches || [])
    .map((match) => (isRealPrediction(match?.prediction) ? analyzeRealMatch(match) : analyzeWorldMatch(match)))
    .filter(Boolean)
  const signals = collectStrategySignals(analyses)
  return {
    analyses,
    signals,
    groups: groupSignalsByRule(signals),
  }
}

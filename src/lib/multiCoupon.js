/**
 * Coupon combiné unique « Analyse Pro (Max 15) ».
 * Tous les marchés disponibles sont explorés, filtrés à cote > 1,50, et le
 * meilleur pari de chaque match est retenu. Plafond strict : 15 matchs.
 */
import { analyzeMatchForStrategy, calibrateOdd } from './bettingStrategy.js'
import { buildOddsComparison } from './odds.js'

export const MAX_MULTI_MATCHES = 15
export const MIN_MULTI_ODDS = 1.5

const round2 = (value) => Math.round(Number(value) * 100) / 100

function addCandidate(list, market, selection, probability, odds) {
  const p = Number(probability)
  const o = Number(odds)
  if (!Number.isFinite(p) || p <= 0 || p >= 1) return
  if (!Number.isFinite(o) || o <= MIN_MULTI_ODDS) return
  list.push({ market, selection, probability: p, odds: round2(o) })
}

/** Tous les marchés football dont la cote calibrée dépasse 1,50. */
export function footballMarketCandidates(prediction) {
  const candidates = []
  const { result, doubleChance, goals, halves, fouls, shots, corners, cards } = prediction || {}

  if (result) {
    for (const [selection, probability] of [
      [`Victoire ${prediction.meta?.home || 'domicile'}`, result.home],
      ['Match nul', result.draw],
      [`Victoire ${prediction.meta?.away || 'extérieur'}`, result.away],
    ]) {
      addCandidate(candidates, '1N2', selection, probability, calibrateOdd(probability))
    }
  }

  if (doubleChance) {
    for (const [selection, probability] of [
      ['1X — domicile ou nul', doubleChance['1X']],
      ['12 — pas de nul', doubleChance['12']],
      ['X2 — extérieur ou nul', doubleChance.X2],
    ]) {
      addCandidate(candidates, 'Double chance', selection, probability, calibrateOdd(probability))
    }
  }

  if (goals) {
    for (const [line, over, under] of [
      [1.5, goals.over15, 1 - goals.over15],
      [2.5, goals.over25, 1 - goals.over25],
      [3.5, goals.over35, 1 - goals.over35],
    ]) {
      if (Number.isFinite(over)) {
        addCandidate(candidates, `Total buts ${line}`, `Plus de ${line} buts`, over, calibrateOdd(over))
        addCandidate(candidates, `Total buts ${line}`, `Moins de ${line} buts`, under, calibrateOdd(under))
      }
    }
    addCandidate(candidates, 'BTTS', 'Les 2 équipes marquent', goals.bttsYes, calibrateOdd(goals.bttsYes))
    addCandidate(candidates, 'BTTS', 'Au moins une équipe ne marque pas', goals.bttsNo, calibrateOdd(goals.bttsNo))
  }

  if (halves) {
    addCandidate(candidates, 'Mi-temps', '1re MT < 2e MT', halves.secondMore, calibrateOdd(halves.secondMore))
    addCandidate(candidates, 'Mi-temps', '1re MT > 2e MT', halves.firstMore, calibrateOdd(halves.firstMore))
  }

  // Handicap -1 : somme exacte des scores gagnés par 2 buts ou plus.
  if (Array.isArray(prediction?.allScores)) {
    const winBy2 = (side) =>
      prediction.allScores.reduce((sum, { home, away, p }) => ((side === 'home' ? home - away : away - home) >= 2 ? sum + p : sum), 0)
    for (const [side, name] of [['home', prediction.meta?.home || 'domicile'], ['away', prediction.meta?.away || 'extérieur']]) {
      const probability = winBy2(side)
      addCandidate(candidates, 'Handicap', `Handicap -1,5 ${name}`, probability, calibrateOdd(probability))
    }
  }

  for (const [group, source, label] of [
    ['Corners', corners, 'corners'],
    ['Fautes', fouls, 'fautes'],
    ['Tirs', shots, 'tirs'],
    ['Cartons', cards, 'cartons'],
  ]) {
    for (const line of source?.lines || []) {
      if (Number.isFinite(line.over)) {
        addCandidate(candidates, group, `Plus de ${line.line} ${label}`, line.over, calibrateOdd(line.over))
        addCandidate(candidates, group, `Moins de ${line.line} ${label}`, line.under, calibrateOdd(line.under))
      }
    }
  }

  return candidates
}

/** Marchés génériques pour les autres sports (sections du moteur). */
export function genericMarketCandidates(prediction) {
  const candidates = []
  for (const section of prediction?.sections || []) {
    for (const row of section.rows || []) {
      if (row.kind === 'prob' && Number.isFinite(row.p)) {
        const selection = `${row.label}${row.value ? ` ${row.value}` : ''}`.trim()
        addCandidate(candidates, section.title, selection, row.p, calibrateOdd(row.p))
      }
      if (row.kind === 'ou' && Number.isFinite(row.over)) {
        addCandidate(
          candidates,
          section.title,
          `Plus de ${row.line}${row.unit ? ` ${row.unit}` : ''}`,
          row.over,
          calibrateOdd(row.over),
        )
        addCandidate(
          candidates,
          section.title,
          `Moins de ${row.line}${row.unit ? ` ${row.unit}` : ''}`,
          row.under,
          calibrateOdd(row.under),
        )
      }
    }
  }
  return candidates
}

/** Meilleur pari (probabilité la plus haute) avec cote > 1,50. */
export function bestMultiMarket(prediction, { sport = 'football', strategy: withStrategy = true } = {}) {
  const markets =
    sport === 'football' ? footballMarketCandidates(prediction) : genericMarketCandidates(prediction)
  // `strategy: false` : marchés calculés sur de vraies données uniquement.
  const strategy = sport === 'football' && withStrategy ? analyzeMatchForStrategy(prediction) : null

  for (const signal of strategy?.signals || []) {
    if (!signal.triggered || !signal.comboEligible) continue
    if (!Number.isFinite(Number(signal.odds)) || Number(signal.odds) <= MIN_MULTI_ODDS) continue
    markets.push({
      market: `Stratégie 1xBet · R${signal.code || signal.id}`,
      selection: signal.tip,
      probability: signal.successRate / 100,
      odds: round2(signal.odds),
    })
  }

  if (!markets.length) return null
  return markets.sort(
    (a, b) => b.probability - a.probability || b.odds - a.odds,
  )[0]
}

/** Construit le coupon unique final (≤ 15 matchs). */
export function buildMultiCoupon(entries, { selectedIds = null } = {}) {
  const wanted = selectedIds ? new Set(selectedIds) : null
  const used = new Set()
  const picks = []

  for (const entry of entries || []) {
    if (picks.length >= MAX_MULTI_MATCHES) break
    const match = entry?.match
    const matchId = match?.id || `${match?.home}-${match?.away}`
    if (!match || used.has(matchId)) continue
    if (wanted && !wanted.has(matchId)) continue
    const best = entry.best
    if (!best) continue
    used.add(matchId)
    picks.push({
      matchId,
      home: match.home,
      away: match.away,
      kickoff: match.kickoff,
      kickoffISO: match.kickoffISO || match.date || '',
      date: match.date || match.kickoffISO || match.kickoff || '',
      startTime: match.startTime || match.kickoffISO || match.kickoff || '',
      leagueId: match.leagueId || null,
      leagueName: match.leagueName || '',
      competition: match.leagueName || match.competition || '',
      market: best.market,
      selection: best.selection,
      odds: best.odds,
      probability: best.probability,
      oddsComparison: buildOddsComparison({
        probability: best.probability,
        marketOdd: best.odds,
        market: best.market,
        selection: best.selection,
        source: 'Calibration marché',
        observedAt: new Date(),
      }),
      status: 'pending',
    })
  }

  const totalOdds = picks.length
    ? round2(picks.reduce((acc, pick) => acc * pick.odds, 1))
    : 0
  const averageProbability = picks.length
    ? Math.round((picks.reduce((acc, pick) => acc + pick.probability, 0) / picks.length) * 100)
    : 0

  return {
    id: 'multi-15',
    label: 'COUPON MAX 15',
    sport: 'football',
    picks,
    totalOdds,
    averageProbability,
    count: picks.length,
    max: MAX_MULTI_MATCHES,
    minOdds: MIN_MULTI_ODDS,
    generated: true,
    fallback: false,
  }
}

/**
 * Générateur « Mega Safe 50 » — sélections 1xBet à cotes 1.10–1.30.
 *
 * Football : fenêtre 48 h ; autres sports : fenêtre 72 h. Une seule sélection
 * par match, parmi 1N2 / Double chance / Total, en retenant l'issue la plus
 * probable dont la cote calibrée 1xBet (marge 4,5 %) reste dans la fourchette.
 */
import { overUnder } from './prediction.js'
import { analyzeWorldMatch } from './strategyBoard.js'
import { predictFixtureForSport } from './predictions.js'
import { fetchWorldMatches } from './api.js'

const MARGIN = 0.045

const upcoming = (match) => match && match.status !== 'finished'

const kickoffMs = (match) => {
  const parsed = Date.parse(match?.kickoffISO || match?.kickoff || '')
  return Number.isFinite(parsed) ? parsed : null
}

const secureOdd = (probability) => {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0) return Infinity
  return Math.round((1 / (p * (1 + MARGIN))) * 100) / 100
}

const candidate = ({
  match,
  market,
  selection,
  probability,
  minOdds,
  maxOdds,
  line = null,
}) => {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0 || p >= 1) return null
  const odds = secureOdd(p)
  if (odds < minOdds || odds > maxOdds) return null
  return {
    matchId: match.id || match.fixtureId || `${match.home}-${match.away}`,
    home: match.home,
    away: match.away,
    kickoffISO: match.kickoffISO || match.date || '',
    date: match.date || match.kickoffISO || match.kickoff || '',
    startTime: match.startTime || match.kickoffISO || match.kickoff || '',
    kickoff: match.kickoff || '',
    leagueId: match.leagueId || null,
    leagueName: match.leagueName || '',
    competition: match.leagueName || match.competition || '',
    sport: match.sport || 'football',
    market,
    marketLabel: market,
    selection,
    tip: selection,
    line,
    probability: p,
    successRate: Math.round(p * 100),
    odds,
    status: 'pending',
  }
}

const footCandidates = (match, analysis, options) => {
  const prediction = analysis?.prediction || analysis
  if (!prediction) return []
  const result = prediction.result || prediction.probs || {}
  const dc = prediction.doubleChance || {
    '1X': (result.home || 0) + (result.draw || 0),
    X2: (result.away || 0) + (result.draw || 0),
    '12': 1 - (result.draw || 0),
  }
  const list = []

  list.push(
    candidate({ match, market: '1N2', selection: `Victoire ${match.home}`, probability: result.home, ...options }),
    candidate({ match, market: '1N2', selection: 'Match nul', probability: result.draw, ...options }),
    candidate({ match, market: '1N2', selection: `Victoire ${match.away}`, probability: result.away, ...options }),
    candidate({ match, market: 'Double chance', selection: '1X', probability: dc['1X'], ...options }),
    candidate({ match, market: 'Double chance', selection: 'X2', probability: dc.X2, ...options }),
    candidate({ match, market: 'Double chance', selection: '12', probability: dc['12'], ...options }),
  )

  const total = Number(
    prediction.expected?.totalGoals ??
      prediction.meta?.lambdaTotal ??
      prediction.expected?.total ??
      (Number(result.home) || 0) * 2,
  )
  if (Number.isFinite(total) && total > 0) {
    for (const line of [1.5, 2.5, 3.5, 4.5]) {
      const { over, under } = overUnder(total, line)
      list.push(
        candidate({
          match,
          market: 'Total buts',
          selection: `Plus de (${line}) buts`,
          probability: over,
          line,
          ...options,
        }),
        candidate({
          match,
          market: 'Total buts',
          selection: `Moins de (${line}) buts`,
          probability: under,
          line,
          ...options,
        }),
      )
    }
  }
  return list.filter(Boolean)
}

const otherCandidates = (match, prediction, options) => {
  if (!prediction) return []
  const probs = prediction.probs || prediction.result || {}
  const home = Number(probs.home) || 0
  const draw = Number(probs.draw) || 0
  const away = Number(probs.away) || 0
  const list = [
    candidate({ match, market: '1N2', selection: `Victoire ${match.home}`, probability: home, ...options }),
    candidate({ match, market: '1N2', selection: `Victoire ${match.away}`, probability: away, ...options }),
    candidate({ match, market: 'Double chance', selection: '1X', probability: home + draw, ...options }),
    candidate({ match, market: 'Double chance', selection: 'X2', probability: away + draw, ...options }),
  ].filter(Boolean)

  const expected = prediction.expected || {}
  const unit = expected.unit || 'points'
  const total = Number(
    unit === 'sets'
      ? expected.secondary?.value ?? expected.total
      : expected.total ?? expected.points,
  )
  if (Number.isFinite(total) && total > 0) {
    const lines =
      unit === 'buts'
        ? [1.5, 2.5, 3.5, 4.5]
        : [total - 12, total - 6, total, total + 6, total + 12].map(
            (value) => Math.round(value * 2) / 2,
          )
    const market = unit === 'buts' ? 'Total buts' : 'Total points'
    for (const line of lines) {
      const { over, under } = overUnder(total, line)
      list.push(
        candidate({
          match,
          market,
          selection: `Plus de (${line}) ${unit === 'buts' ? 'buts' : 'points'}`,
          probability: over,
          line,
          ...options,
        }),
        candidate({
          match,
          market,
          selection: `Moins de (${line}) ${unit === 'buts' ? 'buts' : 'points'}`,
          probability: under,
          line,
          ...options,
        }),
      )
    }
  }
  return list.filter(Boolean)
}

/**
 * Construit un combiné sécurisé jusqu'à 50 matchs.
 * @param {Array} matches matchs candidats (world fixtures)
 * @param {{maxPicks?:number,minOdds?:number,maxOdds?:number,now?:number}} options
 */
export function buildSafe50Combo(
  matches,
  { maxPicks = 50, minOdds = 1.1, maxOdds = 1.3, now = Date.now() } = {},
) {
  const options = { minOdds, maxOdds }
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now()
  const selected = []

  for (const match of matches || []) {
    if (!upcoming(match)) continue
    const sport = match.sport || 'football'
    const kickoff = kickoffMs(match)
    if (kickoff === null) continue
    const windowHours = sport === 'football' ? 48 : 72
    if (kickoff > nowMs + windowHours * 3600 * 1000) continue
    if (kickoff < nowMs - 12 * 3600 * 1000) continue

    let prediction = null
    try {
      prediction = sport === 'football'
        ? analyzeWorldMatch(match)?.prediction
        : predictFixtureForSport(match, { sport })
    } catch {
      prediction = null
    }
    if (!prediction) continue

    const candidates =
      sport === 'football'
        ? footCandidates(match, prediction, options)
        : otherCandidates(match, prediction, options)
    if (candidates.length === 0) continue
    const safest = [...candidates].sort(
      (a, b) => b.probability - a.probability || a.odds - b.odds,
    )[0]
    if (safest) selected.push(safest)
  }

  const picks = [...selected]
    .sort((a, b) => b.probability - a.probability || a.odds - b.odds)
    .slice(0, Math.max(1, maxPicks))
  const totalOdds = picks.length
    ? Math.round(picks.reduce((acc, pick) => acc * pick.odds, 1) * 100) / 100
    : 0
  const averageProbability = picks.length
    ? picks.reduce((acc, pick) => acc + pick.probability, 0) / picks.length
    : 0

  return {
    id: 'safe-50',
    sport: 'strategie-1xbet',
    label: `COMBINÉ SÉCURISÉ 50 (${minOdds.toFixed(2)}–${maxOdds.toFixed(2)})`,
    strategy: true,
    ruleId: 'safe-50',
    ruleLabel: 'Combiné Sécurisé 50',
    picks,
    count: picks.length,
    maxPicks,
    totalOdds,
    averageProbability: Math.round(averageProbability * 1000) / 10,
    averageSuccessRate: Math.round(averageProbability * 100),
    averageSuccessRatePct: Math.round(averageProbability * 100),
    stake: 1000,
    generated: true,
  }
}

/** Charge à la demande les matchs multi-jours (foot 2 j, autres 3 j). */
export async function loadSafe50Matches({ force = true } = {}) {
  const data = await fetchWorldMatches({ days: 3, force })
  return data.matches || []
}

export default buildSafe50Combo

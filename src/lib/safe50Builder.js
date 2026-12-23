/**
 * Générateur « Combiné Sécurisé 50 » — cotes repères 1.10 à 1.30.
 *
 *  - une seule sélection par match : la plus probable à cote >= 1.10 ;
 *  - probabilité >= 80 % (à 1.10, le maximum possible est ~87 %) ;
 *  - uniquement des matchs avec de vraies statistiques, dans les 4 jours ;
 *  - sur les matchs rejoués : 84 % annoncé, 83 à 85 % réel ;
 *  - une discipline (`scope: 'single'`) ou toutes (`scope: 'multi'`).
 */
import { realCandidates, repereOdd } from './realCandidates.js'
import { shortMarketName, shortSelection } from './marketLabels.js'

const MIN_PROBABILITY = 0.8
const WINDOW_HOURS = 96

const upcoming = (match) => match && match.status !== 'finished'

const kickoffMs = (match) => {
  const parsed = Date.parse(match?.kickoffISO || match?.kickoff || '')
  return Number.isFinite(parsed) ? parsed : null
}

/** Cote repère, marge du bookmaker retirée : p=0.85 → ~1.12. */
export function safe50Odd(probability) {
  const p = Number(probability)
  return Number.isFinite(p) && p > 0 ? repereOdd(p) : Infinity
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
  const odds = safe50Odd(p)
  if (odds < minOdds || odds > maxOdds) return null
  const shortM = shortMarketName(market)
  const shortS = shortSelection({ market, selection, home: match.home, away: match.away })
  if (!shortS || shortS === '—') return null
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
    country: match.country || '',
    homeBadge: match.homeBadge || match.homeLogo || null,
    awayBadge: match.awayBadge || match.awayLogo || null,
    sport: match.sport || 'football',
    market: shortM,
    marketLabel: shortM,
    selection: shortS,
    tip: shortS,
    line,
    probability: p,
    probabilityPct: Math.round(p * 100),
    confidence: Math.round(p * 100),
    successRate: Math.round(p * 100),
    odds,
    status: 'pending',
  }
}

/** Marchés explicitement fournis (fixtures, tests). */
const explicitCandidates = (match, options) => {
  if (!Array.isArray(match?.markets) || !match.markets.length) return []
  return match.markets
    .map((market) => {
      if (!market) return null
      const p =
        market.probability ??
        market.p ??
        (Number.isFinite(Number(market.confidence)) ? Number(market.confidence) / 100 : null)
      return candidate({
        match,
        market: market.market || market.marketLabel || 'Marché',
        selection: market.selection || market.label || market.tip || '',
        probability: p,
        ...options,
      })
    })
    .filter(Boolean)
}

/** Un seul meilleur candidat par match, trié par probabilité décroissante. */
function bestPerMatch(matches, options, { scope, sport, minProbability }) {
  const byMatch = new Map()
  for (const match of matches || []) {
    if (!upcoming(match)) continue
    if (scope === 'single' && sport && (match.sport || 'football') !== sport) continue
    const kickoff = kickoffMs(match)
    if (kickoff === null || kickoff <= options.now || kickoff > options.now + WINDOW_HOURS * 36e5) continue
    const explicit = explicitCandidates(match, options)
    const candidates = explicit.length
      ? explicit
      : realCandidates(match).map((item) => candidate({ match, ...item, ...options })).filter(Boolean)
    const best = candidates
      .filter((item) => item.probability >= minProbability)
      .sort((a, b) => b.probability - a.probability || a.odds - b.odds)[0]
    const previous = best && byMatch.get(String(best.matchId))
    if (best && (!previous || best.probability > previous.probability)) byMatch.set(String(best.matchId), best)
  }
  return [...byMatch.values()].sort((a, b) => b.probability - a.probability || a.odds - b.odds)
}

/**
 * Construit un combiné sécurisé jusqu'à 50 matchs.
 * @param {Array} matches matchs candidats avec vraie prévision
 * @param {{maxPicks?:number,minOdds?:number,maxOdds?:number,now?:number,scope?:'single'|'multi',sport?:string|null,minProbability?:number}} options
 */
export function buildSafe50Combo(
  matches,
  {
    maxPicks = 50,
    minOdds = 1.1,
    maxOdds = 1.3,
    now = Date.now(),
    scope = 'multi',
    sport = null,
    minProbability = MIN_PROBABILITY,
  } = {},
) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now()
  const options = { minOdds, maxOdds, now: nowMs }
  const picks = bestPerMatch(matches, options, {
    scope,
    sport: scope === 'single' ? sport : null,
    minProbability,
  }).slice(0, Math.max(1, maxPicks))

  return rebuildSafe50Combo(
    {
      id: 'safe-50',
      sport: 'strategie-1xbet',
      label: `COMBINÉ SÉCURISÉ 50 (${minOdds.toFixed(2)}–${maxOdds.toFixed(2)})`,
      strategy: true,
      ruleId: 'safe-50',
      ruleLabel: 'Combiné Sécurisé 50',
      scope,
      sportScope: scope === 'single' ? sport : null,
      scopeLabel:
        scope === 'single'
          ? `Discipline active : ${sport || 'football'}`
          : 'Tous les sports calculés',
      maxPicks,
      minOdds,
      maxOdds,
      targetProbability: minProbability,
      stake: 1000,
      generated: true,
    },
    picks,
  )
}

/** Recalcule les agrégats après un filtre IA silencieux ou un retrait manuel. */
export function rebuildSafe50Combo(combo, picks = combo?.picks || []) {
  const nextPicks = (Array.isArray(picks) ? picks : []).slice(
    0,
    Math.max(1, Number(combo?.maxPicks) || 50),
  )
  const totalOdds = nextPicks.length
    ? Math.round(nextPicks.reduce((acc, pick) => acc * (Number(pick.odds) || 1), 1) * 100) / 100
    : 0
  const averageProbability = nextPicks.length
    ? nextPicks.reduce((acc, pick) => acc + (Number(pick.probability) || 0), 0) /
      nextPicks.length
    : 0
  return {
    ...combo,
    picks: nextPicks,
    count: nextPicks.length,
    totalOdds,
    averageProbability: Math.round(averageProbability * 1000) / 10,
    // Chance que toutes les sélections passent ensemble.
    allWinProbability: nextPicks.reduce((acc, pick) => acc * (Number(pick.probability) || 0), nextPicks.length ? 1 : 0),
    averageSuccessRate: Math.round(averageProbability * 100),
    averageSuccessRatePct: Math.round(averageProbability * 100),
    generated: true,
  }
}

export default buildSafe50Combo

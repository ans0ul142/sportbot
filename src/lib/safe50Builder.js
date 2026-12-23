/**
 * Générateur « Combiné Sécurisé 50 » — 50 matchs, cote repère jamais sous 1.10.
 *
 *  - une seule sélection par match : la plus probable à cote >= 1.10 ;
 *  - pas de limite de jours fixe : la période s'allonge jusqu'à réunir 50
 *    matchs à 80 % ou plus (le calendrier calculé va jusqu'à 14 jours) ;
 *  - s'il en manque encore, on complète à 75 % puis 70 % (cote jusqu'à ~1.36) ;
 *  - uniquement des matchs avec de vraies statistiques ;
 *  - une discipline (`scope: 'single'`) ou toutes (`scope: 'multi'`).
 */
import { realCandidates, repereOdd } from './realCandidates.js'
import { shortMarketName, shortSelection } from './marketLabels.js'

const DAY = 24 * 36e5
/** Calendrier disponible dans les prévisions de la nuit. */
export const SAFE50_MAX_DAYS = 14
/** Paliers de probabilité : on ne descend que s'il manque des matchs. */
const PROBABILITY_STEPS = [0.8, 0.75, 0.7]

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
  if (odds < minOdds || (maxOdds && odds > maxOdds)) return null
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
function bestPerMatch(matches, options, { scope, sport, minProbability, days }) {
  const byMatch = new Map()
  for (const match of matches || []) {
    if (!upcoming(match)) continue
    if (scope === 'single' && sport && (match.sport || 'football') !== sport) continue
    const kickoff = kickoffMs(match)
    if (kickoff === null || kickoff <= options.now || kickoff > options.now + days * DAY) continue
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

/** Plus courte période (puis plus haute probabilité) qui réunit `target` matchs. */
function gather(matches, options, { scope, sport, target, maxDays, steps }) {
  let found = { picks: [], days: maxDays, minProbability: steps.at(-1) }
  for (const minProbability of steps) {
    // Un palier plus bas ne sert que si toute la période ne suffit pas.
    for (let days = minProbability === steps[0] ? 1 : maxDays; days <= maxDays; days++) {
      const picks = bestPerMatch(matches, options, { scope, sport, minProbability, days })
      found = { picks, days, minProbability }
      if (picks.length >= target) return found
    }
  }
  return found
}

/**
 * Complète la sélection à 50 après l'avis de l'IA : elle peut écarter un match
 * au profit d'un autre, jamais réduire le combiné.
 */
export function refillSafe50(kept, base, target = 50) {
  const ids = new Set(kept.map((pick) => String(pick.matchId)))
  const extra = [...(base.reserve || []), ...base.picks].filter((pick) => !ids.has(String(pick.matchId)))
  return [...kept, ...extra].slice(0, Math.min(target, base.picks.length))
}

/**
 * Construit un combiné sécurisé de 50 matchs.
 * @param {Array} matches matchs candidats avec vraie prévision
 * @param {{maxPicks?:number,minOdds?:number,maxOdds?:number,now?:number,scope?:'single'|'multi',sport?:string|null,maxDays?:number}} options
 */
export function buildSafe50Combo(
  matches,
  {
    maxPicks = 50,
    minOdds = 1.1,
    maxOdds = null,
    now = Date.now(),
    scope = 'multi',
    sport = null,
    maxDays = SAFE50_MAX_DAYS,
    steps = PROBABILITY_STEPS,
  } = {},
) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now()
  const options = { minOdds, maxOdds, now: nowMs }
  const target = Math.max(1, maxPicks)
  const filter = { scope, sport: scope === 'single' ? sport : null }
  const found = gather(matches, options, { ...filter, target, maxDays, steps })
  const picks = found.picks.slice(0, target)
  const chosen = new Set(picks.map((pick) => pick.matchId))
  // Remplaçants de même niveau, du plus proche au plus lointain.
  const reserve = bestPerMatch(matches, options, { ...filter, minProbability: found.minProbability, days: maxDays })
    .filter((pick) => !chosen.has(pick.matchId))
    .sort((a, b) => Date.parse(a.kickoffISO) - Date.parse(b.kickoffISO))

  return rebuildSafe50Combo(
    {
      id: 'safe-50',
      sport: 'strategie-1xbet',
      label: `COMBINÉ SÉCURISÉ 50 (${minOdds.toFixed(2)} et +)`,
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
      targetProbability: found.minProbability,
      days: found.days,
      reserve,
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

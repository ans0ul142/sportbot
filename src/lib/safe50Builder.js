/**
 * Générateur « Combiné Sécurisé 50 » — 1.10 à 1.30, haute probabilité (90 %+).
 *
 * Règles :
 *  - une seule sélection par match (la plus probable de l'événement) ;
 *  - cote 1xBet calibrée strictement dans [1.10, 1.30] ;
 *  - probabilité cible >= 90 %, repli >= 85 % si moins de 10 matchs atteignent
 *    90 % sur la fenêtre (48 h football / 72 h autres sports) ;
 *  - tous les marchés disponibles : 1X2, Double Chance, Totaux, BTTS, 1re MT,
 *    handicaps et sections du moteur multi-sport ;
 *  - deux périmètres : discipline active (`scope: 'single'`) ou 5 disciplines
 *    (`scope: 'multi'`), jusqu'à 50 matchs.
 *
 * La cote est construite à partir de la cote équitable majorée de la marge
 * 1xBet : `(1 + MARGIN) / probabilité`. Une probabilité de 90 % donne ~1.16.
 */
import { overUnder } from './prediction.js'
import { analyzeWorldMatch } from './strategyBoard.js'
import { predictFixtureForSport } from './predictions.js'
import { fetchWorldMatches } from './api.js'
import { shortMarketName, shortSelection } from './marketLabels.js'

const MARGIN = 0.045
const TARGET_PROBABILITY = 0.9
const FALLBACK_PROBABILITY = 0.85
const HIGH_COUNT = 10

const upcoming = (match) => match && match.status !== 'finished'

const kickoffMs = (match) => {
  const parsed = Date.parse(match?.kickoffISO || match?.kickoff || '')
  return Number.isFinite(parsed) ? parsed : null
}

/** Cote 1xBet calibrée : cote équitable + marge, ex. p=0.90 → ~1.16. */
export function safe50Odd(probability) {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0) return Infinity
  return Math.round(((1 + MARGIN) / p) * 100) / 100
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

  // 1X2 : V1 / X / V2
  list.push(
    candidate({ match, market: '1X2', selection: 'V1', probability: result.home, ...options }),
    candidate({ match, market: '1X2', selection: 'X', probability: result.draw, ...options }),
    candidate({ match, market: '1X2', selection: 'V2', probability: result.away, ...options }),
    candidate({ match, market: 'Double chance', selection: '1X', probability: dc['1X'], ...options }),
    candidate({ match, market: 'Double chance', selection: 'X2', probability: dc.X2, ...options }),
    candidate({ match, market: 'Double chance', selection: '12', probability: dc['12'], ...options }),
  )

  // Total buts : Plus/Moins de (0.5 … 4.5)
  const total = Number(
    prediction.expected?.totalGoals ??
      prediction.meta?.lambdaTotal ??
      prediction.expected?.total ??
      (Number(result.home) || 0) * 2,
  )
  if (Number.isFinite(total) && total > 0) {
    for (const line of [0.5, 1.5, 2.5, 3.5, 4.5]) {
      const { over, under } = overUnder(total, line)
      list.push(
        candidate({
          match,
          market: 'Total',
          selection: `Plus de (${line})`,
          probability: over,
          line,
          ...options,
        }),
        candidate({
          match,
          market: 'Total',
          selection: `Moins de (${line})`,
          probability: under,
          line,
          ...options,
        }),
      )
    }
  }

  // BTTS
  const bttsYes = Number(prediction.goals?.bttsYes)
  if (Number.isFinite(bttsYes)) {
    list.push(
      candidate({ match, market: 'BTTS', selection: 'Oui', probability: bttsYes, ...options }),
      candidate({ match, market: 'BTTS', selection: 'Non', probability: 1 - bttsYes, ...options }),
    )
  }

  // 1re mi-temps : V1 / X / V2
  const halves = prediction.halves || {}
  list.push(
    candidate({ match, market: '1re MT', selection: 'V1', probability: halves.firstMore, ...options }),
    candidate({ match, market: '1re MT', selection: 'X', probability: halves.equal, ...options }),
    candidate({ match, market: '1re MT', selection: 'V2', probability: halves.secondMore, ...options }),
  )
  return list.filter(Boolean)
}

/** Tous les marchés d'un sport à 2 issues (sections du moteur multi-sport). */
const otherCandidates = (match, prediction, options) => {
  if (!prediction) return []
  const probs = prediction.probs || prediction.result || {}
  const home = Number(probs.home) || 0
  const draw = Number(probs.draw) || 0
  const away = Number(probs.away) || 0
  const list = [
    candidate({ match, market: '1X2', selection: 'V1', probability: home, ...options }),
    candidate({ match, market: '1X2', selection: 'V2', probability: away, ...options }),
  ]
  if (draw > 0.01) {
    list.push(
      candidate({ match, market: '1X2', selection: 'X', probability: draw, ...options }),
      candidate({ match, market: 'Double chance', selection: '1X', probability: home + draw, ...options }),
      candidate({ match, market: 'Double chance', selection: 'X2', probability: away + draw, ...options }),
      candidate({ match, market: 'Double chance', selection: '12', probability: home + away, ...options }),
    )
  }

  // Toutes les sections disponibles : Vainqueur, Handicap, Totaux, Périodes…
  for (const section of prediction.markets || []) {
    const market = section.pickLabel || section.title || 'Marché'
    for (const row of section.rows || []) {
      if (row.kind === 'ou') {
        const over = Number(row.over)
        const under = Number(row.under)
        if (!Number.isFinite(over) || !Number.isFinite(under)) continue
        const unit = row.unit ? ` ${row.unit}` : ''
        const line = row.line
        list.push(
          candidate({
            match,
            market,
            selection: `Plus de (${line})${unit}`,
            probability: over,
            line,
            ...options,
          }),
          candidate({
            match,
            market,
            selection: `Moins de (${line})${unit}`,
            probability: under,
            line,
            ...options,
          }),
        )
      } else if (row.kind === 'prob') {
        // Le marché « Les deux équipes marquent » est parfois rangé dans la
        // section Buts : on le rattache à BTTS pour un libellé propre.
        const rowMarket = /deux équipes|btts|les deux marquent/i.test(String(row.label || ''))
          ? 'BTTS'
          : market
        list.push(
          candidate({
            match,
            market: rowMarket,
            selection: row.value ? `${row.label} (${row.value})` : row.label,
            probability: row.p,
            ...options,
          }),
        )
      }
    }
  }

  // Repli Totals si le moteur n'a pas fourni de sections « total ».
  if (!(prediction.markets || []).some((section) => /total/i.test(`${section.title} ${section.pickLabel}`))) {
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
          ? [0.5, 1.5, 2.5, 3.5, 4.5]
          : [total - 12, total - 6, total, total + 6, total + 12].map(
              (value) => Math.round(value * 2) / 2,
            )
      for (const line of lines) {
        const { over, under } = overUnder(total, line)
        list.push(
          candidate({ match, market: 'Total', selection: `Plus de (${line})`, probability: over, line, ...options }),
          candidate({ match, market: 'Total', selection: `Moins de (${line})`, probability: under, line, ...options }),
        )
      }
    }
  }
  return list.filter(Boolean)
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
function bestPerMatch(matches, options, { scope, sport, minProbability, fallbackProbability }) {
  const byMatch = new Map()
  for (const match of matches || []) {
    if (!upcoming(match)) continue
    const matchSport = match.sport || 'football'
    if (scope === 'single' && sport && matchSport !== sport) continue
    const kickoff = kickoffMs(match)
    if (kickoff === null) continue
    const windowHours = matchSport === 'football' ? 48 : 72
    if (kickoff > options.now + windowHours * 3600 * 1000) continue
    if (kickoff < options.now - 12 * 3600 * 1000) continue

    let candidates = explicitCandidates(match, options)
    if (!candidates.length) {
      let prediction = null
      try {
        prediction =
          matchSport === 'football'
            ? analyzeWorldMatch(match)?.prediction
            : predictFixtureForSport(match, { sport: matchSport })
      } catch {
        prediction = null
      }
      if (!prediction) continue
      candidates =
        matchSport === 'football'
          ? footCandidates(match, prediction, options)
          : otherCandidates(match, prediction, options)
    }
    const eligible = candidates
      .filter((item) => item.probability >= fallbackProbability)
      .sort((a, b) => b.probability - a.probability || a.odds - b.odds)
    const safest = eligible[0]
    if (!safest) continue
    const id = String(safest.matchId)
    const previous = byMatch.get(id)
    if (!previous || safest.probability > previous.probability) byMatch.set(id, safest)
  }
  return [...byMatch.values()].sort(
    (a, b) => b.probability - a.probability || a.odds - b.odds,
  )
}

/**
 * Construit un combiné sécurisé jusqu'à 50 matchs.
 * @param {Array} matches matchs candidats (world fixtures)
 * @param {{maxPicks?:number,minOdds?:number,maxOdds?:number,now?:number,scope?:'single'|'multi',sport?:string|null,minProbability?:number,fallbackProbability?:number,highCount?:number}} options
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
    minProbability = TARGET_PROBABILITY,
    fallbackProbability = FALLBACK_PROBABILITY,
    highCount = HIGH_COUNT,
  } = {},
) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now()
  const options = { minOdds, maxOdds, now: nowMs }
  const allBest = bestPerMatch(matches, options, {
    scope,
    sport: scope === 'single' ? sport : null,
    minProbability,
    fallbackProbability,
  })
  const high = allBest.filter((pick) => pick.probability >= minProbability)
  const fallback = allBest.filter(
    (pick) => pick.probability >= fallbackProbability && pick.probability < minProbability,
  )
  // Cible 90 % : si au moins 10 matchs l'atteignent, on ne garde qu'eux.
  // Sinon on complète avec les 85–90 % les plus proches, sans jamais descendre
  // sous 85 %.
  const pool = high.length >= highCount ? high : [...high, ...fallback]
  const picks = pool
    .sort((a, b) => b.probability - a.probability || a.odds - b.odds)
    .slice(0, Math.max(1, maxPicks))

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
          : 'Multi-discipline (5 sports)',
      maxPicks,
      minOdds,
      maxOdds,
      targetProbability: minProbability,
      fallbackProbability,
      highCount,
      fallbackUsed: high.length < highCount,
      highProbabilityCount: high.length,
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
    averageSuccessRate: Math.round(averageProbability * 100),
    averageSuccessRatePct: Math.round(averageProbability * 100),
    generated: true,
  }
}

/** Charge à la demande les matchs multi-jours (J-1 + J + J+1). */
export async function loadSafe50Matches({ force = true, days = 3, includeYesterday = true } = {}) {
  const data = await fetchWorldMatches({ days, force, includeYesterday })
  return data.matches || []
}

export default buildSafe50Combo

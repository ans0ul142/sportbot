/**
 * Paris possibles d'un match réel, tous sports calculés (football, NBA, NHL).
 * Utilisé par le Combiné sécurisé, le combiné personnalisé et le Radar.
 */
import { expandPrediction, isRealPrediction, realFootballMatches } from './realPrediction.js'
import { canonicalTeamKey, teamKey } from './footballTeams.js'
import { fixturesForSport } from './previsions.js'

const HOUR = 36e5

/** Cote repère réaliste : marge de 4,5 % retirée, sans plancher artificiel. */
export const repereOdd = (p) => Math.max(1.01, Math.round((0.955 / p) * 100) / 100)

const overFrom = (totals, line) =>
  Object.entries(totals).reduce((sum, [goals, p]) => (Number(goals) > line ? sum + p : sum), 0)

/** Matchs à venir avec une vraie prévision : football + ligues contrôlées. */
export function realMatches(previsions, { now = Date.now(), days = 4, sport = null } = {}) {
  const others = ['basketball', 'hockey'].flatMap((id) =>
    fixturesForSport(previsions, id)
      .filter((prediction) => {
        const kickoff = Date.parse(prediction.kickoffISO)
        return prediction.source === 'espn' && kickoff > now && kickoff <= now + days * 24 * HOUR
      })
      .map((prediction) => ({
        id: prediction.fixtureId,
        sport: id,
        home: prediction.home,
        away: prediction.away,
        leagueId: prediction.leagueId,
        leagueName: prediction.leagueName,
        country: prediction.country || '',
        kickoffISO: prediction.kickoffISO,
        kickoff: '',
        status: 'upcoming',
        prediction,
      })),
  )
  return [...realFootballMatches(previsions, { now, days }), ...others]
    .filter((match) => !sport || match.sport === sport)
    .sort((a, b) => a.kickoffISO.localeCompare(b.kickoffISO))
}

/** Tous les paris d'un match avec leur probabilité ; [] sans vraie prévision. */
export function realCandidates(match) {
  const prediction = match?.prediction
  const list = []
  const add = (market, selection, probability) => {
    if (probability > 0.02 && probability < 0.98) {
      list.push({ market, selection, probability, odds: repereOdd(probability) })
    }
  }
  if (isRealPrediction(prediction)) {
    const full = expandPrediction(prediction)
    add('1X2', 'V1', full.result.home)
    add('1X2', 'V2', full.result.away)
    for (const code of ['1X', '12', 'X2']) add('Double chance', code, full.doubleChance[code])
    for (const line of [0.5, 1.5, 2.5]) add('Total', `Plus de (${line})`, overFrom(full.totals, line))
    // « Moins de 3,5 » exclu : 76 % de réussite réelle pour 83 % annoncés.
    for (const line of [2.5, 4.5]) add('Total', `Moins de (${line})`, 1 - overFrom(full.totals, line))
    add('BTTS', 'Oui', full.goals.bttsYes)
    add('BTTS', 'Non', full.goals.bttsNo)
    return list
  }
  if (prediction?.source !== 'espn') return []
  for (const section of prediction.markets || []) {
    for (const row of section.rows || []) {
      if (row.kind === 'ou') {
        const unit = row.unit ? ` ${row.unit}` : ''
        add(section.pickLabel, `Plus de (${row.line})${unit}`, row.over)
        add(section.pickLabel, `Moins de (${row.line})${unit}`, row.under)
      } else add('1X2', row.value === '1' ? 'V1' : 'V2', row.p)
    }
  }
  return list
}

const clubKey = (name) => canonicalTeamKey(name) || teamKey(name)
const isClubMatch = (match, club) => [match.home, match.away].some((name) => clubKey(name) === clubKey(club))

/**
 * Matchs pour un combiné personnalisé : 5 jours en général, 14 jours pour les
 * compétitions suivies et le club préféré (trêves, calendriers espacés).
 */
export function matchesForPreferences(previsions, { sport, leagues = [], club = null, now = Date.now() }) {
  const soon = now + 5 * 24 * HOUR
  return realMatches(previsions, { sport, now, days: 14 }).filter(
    (match) =>
      Date.parse(match.kickoffISO) <= soon || leagues.includes(match.leagueName) || (club && isClubMatch(match, club)),
  )
}

/**
 * Combiné personnalisé : un pari par match, au plus près de la cote visée par
 * le profil. `seed` fait tourner les matchs (« Régénérer »). Les compétitions
 * suivies passent d'abord (complétées par les autres s'il manque des matchs) et
 * le prochain match du club préféré est toujours retenu.
 */
export function buildCustomPicks(matches, { picks: count, threshold, targetOdds }, seed = 0, { leagues = [], club = null } = {}) {
  const entries = (matches || [])
    .map((match) => {
      const best = realCandidates(match)
        .filter((item) => item.probability >= threshold)
        .sort((a, b) => Math.abs(a.odds - targetOdds) - Math.abs(b.odds - targetOdds))[0]
      return best ? { match, best } : null
    })
    .filter(Boolean)
    .sort((a, b) => Math.abs(a.best.odds - targetOdds) - Math.abs(b.best.odds - targetOdds))
  const mine = club
    ? entries
        .filter(({ match }) => isClubMatch(match, club))
        .sort((a, b) => a.match.kickoffISO.localeCompare(b.match.kickoffISO))
        .slice(0, 1)
    : []
  const rest = entries.filter((entry) => !mine.includes(entry))
  const rotate = (list, need) => {
    const offset = list.length ? (seed * Math.max(1, need)) % list.length : 0
    return [...list.slice(offset), ...list.slice(0, offset)]
  }
  const followed = rest.filter(({ match }) => leagues.includes(match.leagueName))
  const others = rest.filter((entry) => !followed.includes(entry))
  const need = count - mine.length
  return [...mine, ...rotate(followed, need), ...rotate(others, need)].slice(0, count).map(({ match, best }) => ({
    matchId: match.id,
    home: match.home,
    away: match.away,
    kickoff: match.kickoff,
    kickoffISO: match.kickoffISO,
    leagueName: match.leagueName,
    competition: match.leagueName,
    country: match.country,
    sport: match.sport,
    market: best.market,
    selection: best.selection,
    odds: best.odds,
    confidence: Math.round(best.probability * 100),
    probability: best.probability,
    status: 'pending',
  }))
}

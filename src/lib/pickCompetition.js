/** Résolution uniforme de la compétition d'une sélection (pick). */
import { matchById } from '../data/matches.js'
import { leagueById } from '../data/leagues.js'

export function competitionOf(pick) {
  if (!pick) return ''
  if (pick.competition) return String(pick.competition)
  if (pick.leagueName) return String(pick.leagueName)
  if (pick.league) return String(pick.league)
  const match = matchById(pick.matchId)
  if (match?.leagueName) return String(match.leagueName)
  const league = leagueById(match?.leagueId || pick.leagueId)
  return league?.name || ''
}

export function withCompetition(pick) {
  if (!pick) return pick
  const competition = competitionOf(pick)
  return {
    ...pick,
    competition,
    leagueName: pick.leagueName || competition,
  }
}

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

export function kickoffOf(pick) {
  if (!pick) return ''
  const match = matchById(pick.matchId)
  return (
    pick.date ||
    pick.kickoffISO ||
    pick.startTime ||
    pick.kickoff ||
    match?.kickoffISO ||
    match?.date ||
    match?.kickoff ||
    ''
  )
}

export function withCompetition(pick) {
  if (!pick) return pick
  const competition = competitionOf(pick)
  const kickoff = kickoffOf(pick)
  return {
    ...pick,
    competition,
    leagueName: pick.leagueName || competition,
    kickoff: pick.kickoff || kickoff,
    kickoffISO: pick.kickoffISO || kickoff,
    date: pick.date || kickoff,
    startTime: pick.startTime || kickoff,
  }
}

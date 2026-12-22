/**
 * Prédicats partagés de fraîcheur des matchs : un match d'hier ne doit jamais
 * être proposé comme « À venir » ni dans une sélection, et un match terminé
 * doit exposer son score final.
 */
export function matchKickoffMs(match) {
  const raw = match?.kickoffISO || match?.date || match?.startTime || match?.kickoffISO || ''
  if (!raw) return null
  const parsed = Date.parse(raw)
  return Number.isFinite(parsed) ? parsed : null
}

/** « À venir » strict : status upcoming ET coup d'envoi futur. */
export function isFutureUpcomingMatch(match, now = Date.now()) {
  if (!match || match.status !== 'upcoming') return false
  const kickoff = matchKickoffMs(match)
  return kickoff !== null && kickoff > now
}

export function isLiveMatch(match) {
  return match?.status === 'live'
}

export function isFinishedMatch(match) {
  return match?.status === 'finished'
}

/** Un match peut encore être proposé dans un pronostic : uniquement à venir. */
export function isSelectableMatch(match, now = Date.now()) {
  return isFutureUpcomingMatch(match, now)
}

export const isFutureUpcoming = isFutureUpcomingMatch

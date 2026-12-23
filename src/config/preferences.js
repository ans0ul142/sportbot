/** Préférences du parieur : options communes au questionnaire et au profil. */
import { leagues } from '../data/leagues.js'
import { matchesBySport } from '../data/matches.js'

export const BETTOR_PROFILES = [
  { id: 'prudent', label: 'Prudent', desc: 'Petites cotes, hautes probabilités', emoji: '🛡️' },
  { id: 'equilibre', label: 'Équilibré', desc: 'Le bon ratio risque / gain', emoji: '⚖️' },
  { id: 'audacieux', label: 'Audacieux', desc: 'Grosses cotes, gros frissons', emoji: '🔥' },
]

export const DEFAULT_PROFILE = 'equilibre'
export const profileLabel = (id) => (BETTOR_PROFILES.find((item) => item.id === id) || BETTOR_PROFILES[1]).label

/** Compétitions proposées pour un sport. */
export const leaguesForSport = (sportId) => leagues.filter((league) => league.sport === sportId)

/** Noms des compétitions suivies pour un sport ; vide = toutes. */
export const followedLeagueNames = (ids = [], sportId) =>
  leaguesForSport(sportId).filter((league) => (ids || []).includes(league.id)).map((league) => league.name)

/** Équipes / joueurs du jour pour un sport donné. */
export const participantsFor = (sportId) => {
  const names = matchesBySport(sportId).flatMap((m) => [m.home, m.away])
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'fr'))
}

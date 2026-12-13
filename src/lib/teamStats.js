/**
 * ============================================================================
 *  PROFILS STATISTIQUES D'ÉQUIPES AVANT-MATCH
 * ============================================================================
 *  · normalisation des profils issus de sources publiques ;
 *  · estimation déterministe et différenciée quand aucune source ne répond ;
 *  · conversion vers les champs du formulaire de l'analyseur.
 *
 *  Aucun réseau ici : le proxy `/api/team-stats` et le script nocturne
 *  utilisent ces fonctions pures.
 * ============================================================================
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round = (value, digits = 2) => Number(Number(value).toFixed(digits))

const COMPETITION_STRENGTH = {
  'uefa champions': 1.12,
  'premier league': 1.1,
  'la liga': 1.08,
  'serie a': 1.06,
  bundesliga: 1.06,
  'ligue 1': 1.04,
  eredivisie: 1.02,
  'primeira liga': 1.0,
  'ligue 1 côte d’ivoire': 0.95,
  'ligue 1 cameroun': 0.94,
  'ligue 1 algérie': 0.95,
  botola: 0.94,
  'ligue 1 tunisie': 0.94,
  'saudi pro league': 1.0,
  mls: 0.96,
  brasileirão: 1.04,
  'liga profesional': 1.03,
  'liga mx': 0.99,
}

/** Hash stable et rapide pour dériver des profils reproductibles. */
export function hashString(value) {
  let hash = 2166136261
  const text = String(value || '')
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function normalizeTeamKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function competitionStrength(competition) {
  const key = normalizeTeamKey(competition)
  for (const [needle, value] of Object.entries(COMPETITION_STRENGTH)) {
    if (key.includes(normalizeTeamKey(needle))) return value
  }
  return 0.98
}

/** Profil complet normalisé. */
export function normalizeTeamProfile(raw = {}) {
  const goalsFor = Number(
    raw.goalsFor ?? raw.goalsForPerMatch ?? raw.scored ?? raw.butsPour ?? 1.35,
  )
  const goalsAgainst = Number(
    raw.goalsAgainst ?? raw.goalsAgainstPerMatch ?? raw.conceded ?? raw.butsContre ?? 1.35,
  )
  const xg = Number(raw.xg ?? raw.expectedGoals ?? goalsFor * 0.98)
  const xga = Number(raw.xga ?? raw.expectedGoalsAgainst ?? goalsAgainst * 0.98)
  const shots = Number(raw.shots ?? raw.tirs ?? xg * 7.2)
  const shotsOnTarget = Number(raw.shotsOnTarget ?? raw.tirsCadres ?? shots * 0.38)
  const corners = Number(raw.corners ?? xg * 3.4)
  const foulsCommitted = Number(raw.foulsCommitted ?? raw.fautes ?? 12)
  const foulsWon = Number(raw.foulsWon ?? raw.fautesSubies ?? 12)
  const over25 = Number(raw.over25 ?? raw.over25Pct ?? 0.52)
  const btts = Number(raw.btts ?? raw.bttsPct ?? 0.52)

  return {
    played: Math.max(3, Math.round(Number(raw.played ?? raw.matches ?? 6))),
    goalsFor: round(clamp(goalsFor, 0.2, 4.5)),
    goalsAgainst: round(clamp(goalsAgainst, 0.2, 4.5)),
    xg: round(clamp(xg, 0.15, 4.5)),
    xga: round(clamp(xga, 0.15, 4.5)),
    shots: round(clamp(shots, 5, 28)),
    shotsOnTarget: round(clamp(shotsOnTarget, 1.5, 12)),
    corners: round(clamp(corners, 1.5, 12)),
    foulsCommitted: round(clamp(foulsCommitted, 5, 22)),
    foulsWon: round(clamp(foulsWon, 5, 22)),
    over25: round(clamp(over25, 0.2, 0.85)),
    btts: round(clamp(btts, 0.2, 0.85)),
    firstHalfGoals: round(clamp(Number(raw.firstHalfGoals ?? goalsFor * 0.44), 0.1, 2.6)),
    secondHalfGoals: round(clamp(Number(raw.secondHalfGoals ?? goalsFor * 0.56), 0.1, 3)),
    last5: Array.isArray(raw.last5) ? raw.last5.slice(0, 5) : [],
    form: Number(raw.form ?? raw.forme ?? 50),
    source: raw.source || 'estimate',
  }
}

/**
 * Estime un profil crédible et différencié selon l'équipe, l'adversaire et le
 * niveau de compétition. Deux équipes différentes n'obtiennent pas les mêmes
 * moyennes, et un même match reste reproductible.
 */
export function estimateTeamStats({
  team = 'Équipe',
  opponent = 'Adversaire',
  competition = '',
  sport = 'football',
} = {}) {
  const teamHash = hashString(`${sport}|${team}`)
  const opponentHash = hashString(`${sport}|${opponent}`)
  const strength = competitionStrength(competition)
  const attack = (teamHash % 1000) / 1000
  const defence = (opponentHash % 1000) / 1000
  const relative = ((teamHash ^ opponentHash) % 1000) / 1000

  const goalsFor = (0.75 + attack * 1.55) * strength
  const goalsAgainst = (0.7 + defence * 1.5) / strength
  const xg = goalsFor * (0.9 + relative * 0.18)
  const xga = goalsAgainst * (0.9 + (1 - relative) * 0.16)
  const shots = 7.5 + attack * 9 + (1 - defence) * 2
  const shotsOnTarget = shots * (0.32 + relative * 0.12)
  const corners = 3.2 + attack * 4.2
  const foulsCommitted = 9.5 + defence * 5
  const foulsWon = 9.8 + attack * 4
  const over25 = 0.42 + (goalsFor + goalsAgainst - 2.1) * 0.1
  const btts = 0.4 + Math.min(goalsFor, goalsAgainst) * 0.08

  return normalizeTeamProfile({
    played: 8,
    goalsFor,
    goalsAgainst,
    xg,
    xga,
    shots,
    shotsOnTarget,
    corners,
    foulsCommitted,
    foulsWon,
    over25,
    btts,
    firstHalfGoals: goalsFor * (0.42 + relative * 0.06),
    secondHalfGoals: goalsFor * (0.54 + relative * 0.06),
    form: 35 + Math.round(attack * 55),
    source: 'estimate',
  })
}

/** Conversion d'un profil vers les champs du formulaire football. */
export function profileToFormStats(profile) {
  const p = normalizeTeamProfile(profile)
  return {
    goalsFor: p.goalsFor,
    goalsAgainst: p.goalsAgainst,
    xg: p.xg,
    xga: p.xga,
    foulsCommitted: p.foulsCommitted,
    foulsWon: p.foulsWon,
    shots: p.shots,
    corners: p.corners,
  }
}

/** Profils + champs de formulaire pour les deux équipes (football). */
export function estimateMatchStats({ home, away, competition = '', sport = 'football' } = {}) {
  const homeProfile = estimateTeamStats({ team: home, opponent: away, competition, sport })
  const awayProfile = estimateTeamStats({ team: away, opponent: home, competition, sport })
  return {
    profiles: { home: homeProfile, away: awayProfile },
    stats: {
      home: profileToFormStats(homeProfile),
      away: profileToFormStats(awayProfile),
    },
  }
}

/** Estimation des champs de formulaire pour les sports hors football. */
export function estimateSportMatchStats({ home, away, sport = 'basketball' } = {}) {
  const make = (team, opponent) => {
    const h = (hashString(`${sport}|${team}`) % 1000) / 1000
    const o = (hashString(`${sport}|${opponent}`) % 1000) / 1000
    const form = h * 0.7 + (1 - o) * 0.3
    if (sport === 'basketball') {
      return {
        pointsFor: round(102 + h * 22),
        pointsAgainst: round(101 + o * 20),
        pace: round(95 + h * 10),
        rebounds: round(39 + h * 9),
        assists: round(21 + h * 9),
      }
    }
    if (sport === 'volleyball') {
      return {
        pointsFor: round(20.5 + h * 3.5),
        pointsAgainst: round(20.5 + o * 3.5),
        aces: round(0.8 + h * 1.8),
        blocks: round(1.3 + o * 2.2),
        reception: round(48 + form * 14),
      }
    }
    if (sport === 'tennis') {
      return {
        servePointsWon: round(60 + h * 14),
        returnPointsWon: round(30 + o * 12),
        firstServe: round(58 + form * 12),
        doubleFaults: round(2 + (1 - h) * 5),
      }
    }
    return {
      goalsFor: round(2.4 + h * 1.6),
      goalsAgainst: round(2.4 + o * 1.5),
      shots: round(27 + form * 10),
      powerPlay: round(14 + h * 12),
      savePct: round(87 + o * 7),
    }
  }
  return { home: make(home, away), away: make(away, home) }
}

/** Cherche un profil par nom d'équipe (clé normalisée). */
export function findTeamProfile(profiles, name) {
  if (!profiles) return null
  const key = normalizeTeamKey(name)
  if (profiles[key]) return normalizeTeamProfile(profiles[key])
  for (const [profileName, profile] of Object.entries(profiles)) {
    if (normalizeTeamKey(profileName) === key) return normalizeTeamProfile(profile)
  }
  return null
}

/** Fusionne plusieurs profils en gardant les champs les plus complets. */
export function mergeTeamProfiles(...profiles) {
  const merged = {}
  for (const source of profiles) {
    if (!source) continue
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && value !== null && value !== '') merged[key] = value
    }
  }
  return normalizeTeamProfile(merged)
}

/** Résumé léger destiné à `previsions.json`. */
export function teamProfileSummary(profile) {
  const p = normalizeTeamProfile(profile)
  return {
    played: p.played,
    goalsFor: p.goalsFor,
    goalsAgainst: p.goalsAgainst,
    xg: p.xg,
    xga: p.xga,
    shots: p.shots,
    shotsOnTarget: p.shotsOnTarget,
    corners: p.corners,
    foulsCommitted: p.foulsCommitted,
    foulsWon: p.foulsWon,
    over25: p.over25,
    btts: p.btts,
    firstHalfGoals: p.firstHalfGoals,
    secondHalfGoals: p.secondHalfGoals,
    form: p.form,
    source: p.source,
  }
}

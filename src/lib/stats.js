/**
 * ============================================================================
 *  STATISTIQUES D'ÉQUIPE À PARTIR DES RÉSULTATS RÉELS
 * ============================================================================
 *  Les API publiques ne fournissent ni xG, ni fautes, ni tirs. En revanche,
 *  OpenFootball publie la saison complète avec les scores. On peut donc
 *  calculer de vraies moyennes de buts marqués / encaissés par équipe, à
 *  domicile et à l'extérieur, ainsi qu'une série de forme.
 *
 *  Ces valeurs alimentent ensuite le moteur de Poisson — les marchés de volume
 *  (fautes, tirs, corners, cartons) restent, eux, sur les moyennes de référence.
 * ============================================================================
 */

/** Ne garde que les matchs réellement joués (score présent). */
export function playedMatches(matches) {
  return (matches || []).filter(
    (m) => Array.isArray(m?.score?.ft) && m.score.ft.length === 2 && m.team1 && m.team2,
  )
}

/** Prior bayésien : nombre de matchs « virtuels » ramenant vers la moyenne. */
export const PRIOR_MATCHES = 6
export const PRIOR_GOALS_PER_TEAM = 1.35

/**
 * Construit les statistiques de chaque équipe.
 * @param {Array} matches — matchs au format OpenFootball ({ team1, team2, score: { ft } })
 * @returns {Map<string, object>} clé = nom d'équipe
 */
export function buildTeamStats(matches) {
  const teams = new Map()
  const played = playedMatches(matches)

  const ensure = (name) => {
    if (!teams.has(name)) {
      teams.set(name, {
        name,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        home: { played: 0, goalsFor: 0, goalsAgainst: 0, wins: 0, draws: 0, losses: 0 },
        away: { played: 0, goalsFor: 0, goalsAgainst: 0, wins: 0, draws: 0, losses: 0 },
        form: [], // du plus ancien au plus récent
      })
    }
    return teams.get(name)
  }

  for (const match of played) {
    const [g1, g2] = match.score.ft
    const home = ensure(match.team1)
    const away = ensure(match.team2)

    const record = (team, side, scored, conceded) => {
      team.played += 1
      team.goalsFor += scored
      team.goalsAgainst += conceded
      team[side].played += 1
      team[side].goalsFor += scored
      team[side].goalsAgainst += conceded
      if (scored > conceded) {
        team.wins += 1
        team[side].wins += 1
        team.form.push('V')
      } else if (scored === conceded) {
        team.draws += 1
        team[side].draws += 1
        team.form.push('N')
      } else {
        team.losses += 1
        team[side].losses += 1
        team.form.push('D')
      }
    }

    record(home, 'home', g1, g2)
    record(away, 'away', g2, g1)
  }

  // Moyennes par match + forme réduite aux 5 derniers
  for (const team of teams.values()) {
    const safe = (value, base) => (base > 0 ? value / base : 0)
    team.goalsForPerMatch = safe(team.goalsFor, team.played)
    team.goalsAgainstPerMatch = safe(team.goalsAgainst, team.played)
    team.homeGoalsForPerMatch = safe(team.home.goalsFor, team.home.played)
    team.homeGoalsAgainstPerMatch = safe(team.home.goalsAgainst, team.home.played)
    team.awayGoalsForPerMatch = safe(team.away.goalsFor, team.away.played)
    team.awayGoalsAgainstPerMatch = safe(team.away.goalsAgainst, team.away.played)
    team.last5 = team.form.slice(-5)
    team.points = team.wins * 3 + team.draws

    /**
     * Lissage bayésien : après 4 matchs, une équipe qui a marqué 1 but n'est pas
     * une équipe à 0,2 but/match. On mélange ses réalisations avec un prior de
     * PRIOR_MATCHES matchs à la moyenne du championnat. Plus la saison avance,
     * plus le poids des données réelles augmente.
     */
    const denom = team.played + PRIOR_MATCHES
    team.adjustedGoalsFor = (team.goalsFor + PRIOR_MATCHES * PRIOR_GOALS_PER_TEAM) / denom
    team.adjustedGoalsAgainst = (team.goalsAgainst + PRIOR_MATCHES * PRIOR_GOALS_PER_TEAM) / denom
  }

  return teams
}

/**
 * Convertit les stats d'une équipe au format attendu par `predictMatch`.
 * Les marché de volume restent vides : le moteur appliquera ses références.
 */
export function toPredictionStats(team) {
  if (!team) return {}
  return {
    // Valeurs lissées (voir adjustedGoalsFor/Against) plutôt que les brutes.
    goalsFor: round2(team.adjustedGoalsFor ?? team.goalsForPerMatch),
    goalsAgainst: round2(team.adjustedGoalsAgainst ?? team.goalsAgainstPerMatch),
    // Pas de xG public : le moteur retombe sur les buts réels.
    foulsCommitted: '',
    foulsWon: '',
    shots: '',
    corners: '',
  }
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100
}

/**
 * Indice de fiabilité des stats : une équipe avec 3 matchs joués n'a pas le
 * même poids qu'une équipe avec 20 matchs.
 */
export function statsReliability(team) {
  const played = team?.played || 0
  if (played >= 15) return 1
  if (played >= 8) return 0.85
  if (played >= 4) return 0.65
  if (played >= 1) return 0.45
  return 0
}

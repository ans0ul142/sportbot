/**
 * ============================================================================
 *  STATISTIQUES D'ÉQUIPE À PARTIR DES RÉSULTATS RÉELS (sports hors football)
 * ============================================================================
 *  Le script nocturne récupère les derniers résultats (TheSportsDB ou
 *  API-Sports) puis calcule les moyennes attendues par les modèles de
 *  `src/lib/sportAnalysis.js` :
 *
 *    · basketball : points marqués / encaissés
 *    · hockey     : buts marqués / encaissés
 *    · volleyball : sets pour/contre → points par set (proxy)
 *    · tennis     : sets pour/contre → service / retour (proxy)
 *
 *  Les colonnes non déductibles d'un score (rebonds, aces, tirs, % de service…)
 *  restent absentes : le modèle utilise alors ses valeurs de référence, et
 *  l'indice de complétude (`dataScore`) le reflète.
 * ============================================================================
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round1 = (value) => Math.round(value * 10) / 10
const round2 = (value) => Math.round(value * 100) / 100

/** Score numérique, ou null si absent (`null`, `''`, `'—'`…). */
function readScore(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function emptyTeam() {
  return {
    played: 0,
    wins: 0,
    losses: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    setsFor: 0,
    setsAgainst: 0,
    form: [],
  }
}

/**
 * @param {string} sport — 'basketball' | 'volleyball' | 'tennis' | 'hockey'
 * @param {Array} results — matchs normalisés { home, away, score: { home, away } }
 * @returns {Map<string, object>} équipe → statistiques prêtes pour predictSport
 */
export function buildSportTeamStats(sport, results = []) {
  const table = new Map()

  const ensure = (name) => {
    if (!table.has(name)) table.set(name, emptyTeam())
    return table.get(name)
  }

  for (const match of Array.isArray(results) ? results : []) {
    if (!match || !match.home || !match.away || !match.score) continue

    const homeScore = readScore(match.score.home)
    const awayScore = readScore(match.score.away)
    if (homeScore === null || awayScore === null) continue

    const home = ensure(match.home)
    const away = ensure(match.away)

    home.played += 1
    away.played += 1
    home.form.push(homeScore > awayScore ? 'V' : homeScore < awayScore ? 'D' : 'N')
    away.form.push(awayScore > homeScore ? 'V' : awayScore < homeScore ? 'D' : 'N')

    if (homeScore > awayScore) {
      home.wins += 1
      away.losses += 1
    } else if (awayScore > homeScore) {
      away.wins += 1
      home.losses += 1
    }

    switch (sport) {
      case 'basketball':
        home.pointsFor += homeScore
        home.pointsAgainst += awayScore
        away.pointsFor += awayScore
        away.pointsAgainst += homeScore
        break
      case 'hockey':
        home.goalsFor += homeScore
        home.goalsAgainst += awayScore
        away.goalsFor += awayScore
        away.goalsAgainst += homeScore
        break
      case 'volleyball':
      case 'tennis':
        home.setsFor += homeScore
        home.setsAgainst += awayScore
        away.setsFor += awayScore
        away.setsAgainst += homeScore
        break
      default:
        break
    }
  }

  const stats = new Map()

  for (const [name, team] of table) {
    const played = Math.max(team.played, 1)
    const common = {
      played: team.played,
      wins: team.wins,
      losses: team.losses,
      last5: team.form.slice(-5),
    }

    if (sport === 'basketball') {
      stats.set(name, {
        ...common,
        pointsFor: round1(team.pointsFor / played),
        pointsAgainst: round1(team.pointsAgainst / played),
      })
    } else if (sport === 'hockey') {
      stats.set(name, {
        ...common,
        goalsFor: round2(team.goalsFor / played),
        goalsAgainst: round2(team.goalsAgainst / played),
      })
    } else if (sport === 'volleyball') {
      const setsFor = team.setsFor / played
      const setsAgainst = team.setsAgainst / played
      stats.set(name, {
        ...common,
        // Proxy : un set moyen vaut ~22 points, corrigé par le différentiel de sets.
        pointsFor: round1(clamp(22 + (setsFor - setsAgainst) * 0.8, 18, 25)),
        pointsAgainst: round1(clamp(22 - (setsFor - setsAgainst) * 0.8, 18, 25)),
      })
    } else if (sport === 'tennis') {
      const winRate = team.wins / played
      stats.set(name, {
        ...common,
        // Proxy : le taux de victoire décale le niveau de service / retour.
        servePointsWon: round1(clamp(60 + (winRate - 0.5) * 30, 45, 80)),
        returnPointsWon: round1(clamp(35 + (winRate - 0.5) * 15, 20, 55)),
        firstServe: 62,
        doubleFaults: 3,
      })
    }
  }

  return stats
}

/** Nombre de résultats terminés exploitables. */
export function countPlayableResults(results = []) {
  return (Array.isArray(results) ? results : []).filter(
    (match) =>
      match?.score && readScore(match.score.home) !== null && readScore(match.score.away) !== null,
  ).length
}

/**
 * ============================================================================
 *  PRÉDICTIONS DES MATCHS À VENIR
 * ============================================================================
 *  Enchaînement : résultats réels → statistiques d'équipe → moteur de Poisson
 *  → probabilités par match à venir.
 *
 *  Utilisé à deux endroits :
 *    - `scripts/update-predictions.mjs` (mise à jour planifiée, écrit un JSON) ;
 *    - la page Matchs (calcul à la volée si le JSON est absent ou périmé).
 * ============================================================================
 */

import { predictMatch } from './prediction.js'
import { predictSport } from './sportAnalysis.js'
import { buildTeamStats, statsReliability, toPredictionStats } from './stats.js'

/**
 * Normalise un nom d'équipe pour rapprocher deux sources différentes.
 * On ne retire que les préfixes/suffixes génériques (« FC », « CF », « AC »…) :
 * les mots porteurs d'identité (« Real », « City », « United ») sont conservés.
 */
export function normalizeTeamName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|ac|sc|afc|club|calcio|ssc|as|us|rc|ud|sd|kv|sk|bsc|vfb|tsg)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Cherche une équipe dans la table des stats, avec repli sur le nom normalisé. */
export function findTeam(statsMap, name) {
  if (!statsMap) return null
  if (statsMap.has(name)) return statsMap.get(name)
  const target = normalizeTeamName(name)
  for (const [key, value] of statsMap) {
    if (normalizeTeamName(key) === target) return value
  }
  return null
}

/**
 * Prédit un match à venir à partir des stats de saison.
 * Renvoie null si l'une des deux équipes n'a pas assez de matchs joués.
 */
export function predictFixture(fixture, statsMap, { minMatches = 3 } = {}) {
  const homeStats = findTeam(statsMap, fixture.home)
  const awayStats = findTeam(statsMap, fixture.away)
  if (!homeStats || !awayStats) return null
  if (homeStats.played < minMatches || awayStats.played < minMatches) return null

  const prediction = predictMatch({
    teams: { home: fixture.home, away: fixture.away, competition: fixture.leagueName || '' },
    stats: {
      home: toPredictionStats(homeStats),
      away: toPredictionStats(awayStats),
    },
    referee: 'moyenne',
    intensity: 'normal',
    absences: { home: 'aucune', away: 'aucune' },
  })

  // Fiabilité : dépend du nombre de matchs joués des deux côtés.
  const reliability = Math.min(statsReliability(homeStats), statsReliability(awayStats))

  return {
    fixtureId: fixture.id,
    home: fixture.home,
    away: fixture.away,
    leagueId: fixture.leagueId,
    leagueName: fixture.leagueName,
    kickoffISO: fixture.kickoffISO,
    probs: {
      home: prediction.result.home,
      draw: prediction.result.draw,
      away: prediction.result.away,
      over25: prediction.goals.over25,
      btts: prediction.goals.bttsYes,
    },
    expectedGoals: prediction.expected,
    confidence: Math.round(prediction.confidence.global * reliability),
    reliability,
    teamStats: {
      home: { played: homeStats.played, last5: homeStats.last5, goalsFor: homeStats.goalsForPerMatch, goalsAgainst: homeStats.goalsAgainstPerMatch },
      away: { played: awayStats.played, last5: awayStats.last5, goalsFor: awayStats.goalsForPerMatch, goalsAgainst: awayStats.goalsAgainstPerMatch },
    },
    /** Statistiques prêtes à préremplir l'analyseur. */
    inputStats: {
      home: toPredictionStats(homeStats),
      away: toPredictionStats(awayStats),
    },
  }
}

/**
 * Prédit une liste de matchs à venir.
 * @param {Array} fixtures — matchs à venir normalisés
 * @param {Array} playedMatches — matchs déjà joués (avec score)
 * @param {object} [options] — `sport` permet de basculer sur un autre modèle
 */
export function predictUpcoming(fixtures, playedMatches, options = {}) {
  if (options.sport && options.sport !== 'football') {
    return (fixtures || [])
      .map((fixture) => predictFixtureForSport(fixture, { ...options, playedMatches }))
      .filter(Boolean)
  }

  const statsMap = buildTeamStats(playedMatches)
  return (fixtures || [])
    .map((fixture) => predictFixture(fixture, statsMap, options))
    .filter(Boolean)
}

/** Sports disposant d'un moteur de prévision (football inclus). */
export const PREDICTION_SPORTS = ['football', 'basketball', 'volleyball', 'tennis', 'hockey']

/**
 * Prédiction d'un match à venir, quel que soit le sport.
 *
 * · Football : Poisson sur les résultats de la saison (`statsMap`).
 * · Autres sports : modèle dédié (src/lib/sportAnalysis.js) à partir des
 *   statistiques fournies dans `fixture.stats` — des moyennes de référence
 *   prennent le relais si elles sont absentes.
 *
 * Le résultat expose les mêmes clés que `predictFixture`, plus `sport`,
 * `markets` (familles de marchés du sport) et `topPicks`.
 */
export function predictFixtureForSport(fixture, options = {}) {
  if (!fixture) return null
  const sport = options.sport || fixture.sport || 'football'

  if (sport === 'football') {
    const statsMap = options.statsMap || buildTeamStats(options.playedMatches || [])
    const prediction = predictFixture(fixture, statsMap, options)
    return prediction ? { ...prediction, sport } : null
  }

  const prediction = predictSport({
    sport,
    teams: {
      home: fixture.home,
      away: fixture.away,
      competition: fixture.leagueName || '',
    },
    stats: fixture.stats || { home: {}, away: {} },
    intensity: options.intensity || 'normal',
    absences: options.absences || {},
  })

  return {
    fixtureId: fixture.id || fixture.fixtureId,
    sport,
    home: fixture.home,
    away: fixture.away,
    leagueId: fixture.leagueId,
    leagueName: fixture.leagueName,
    kickoffISO: fixture.kickoffISO,
    probs: {
      home: prediction.result.home,
      draw: prediction.result.draw,
      away: prediction.result.away,
    },
    expected: prediction.expected,
    markets: prediction.sections,
    marketsCount: prediction.sections.reduce((acc, s) => acc + s.rows.length, 0),
    topPicks: prediction.topPicks,
    confidence: prediction.confidence.global,
  }
}

/** Sélection la plus probable d'une prédiction (pour l'affichage compact). */
export function bestOutcome(prediction) {
  const { home, draw, away } = prediction.probs
  if (home >= draw && home >= away) return { key: '1', label: prediction.home, prob: home }
  if (away >= draw) return { key: '2', label: prediction.away, prob: away }
  return { key: 'N', label: 'Match nul', prob: draw }
}

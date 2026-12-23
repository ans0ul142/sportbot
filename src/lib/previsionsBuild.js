/**
 * ============================================================================
 *  CONSTRUCTION DU FICHIER DE PRÉVISIONS MULTI-SPORT
 * ============================================================================
 *  Le script nocturne produit `public/data/previsions.json` avec :
 *
 *    · `bySport` : { football, basketball, volleyball, tennis, hockey }
 *        chaque sport → { leagues: { [leagueId]: { name, fixtures, … } }, totals }
 *
 *    · `leagues` : copie des ligues football (compatibilité avec les versions
 *      précédentes du fichier et de `src/lib/previsions.js`).
 *
 *  Fonctions pures : utilisées par le script ET par les tests (aucun réseau).
 * ============================================================================
 */
import { SPORT_IDS } from '../data/sports.js'

/** Réduit une prédiction aux champs utiles côté navigateur. */
export function compactPrediction(prediction) {
  if (!prediction) return null

  return {
    fixtureId: prediction.fixtureId,
    sport: prediction.sport,
    home: prediction.home,
    away: prediction.away,
    leagueId: prediction.leagueId,
    leagueName: prediction.leagueName,
    country: prediction.country || '',
    kickoffISO: prediction.kickoffISO,
    probs: prediction.probs,
    expected: prediction.expected || null,
    expectedGoals: prediction.expectedGoals || null,
    confidence: prediction.confidence,
    marketsCount: prediction.marketsCount ?? null,
    // Football : conserve les stats d'équipe (affichage Matchs) et les entrées
    // d'analyseur (préremplissage depuis la page Matchs).
    teamStats: prediction.teamStats || null,
    inputStats: prediction.inputStats || null,
    volumes: prediction.volumes || null,
    source: prediction.source || null,
    // Basket et hockey : lignes calculées avec l'écart réel mesuré.
    markets: prediction.sport !== 'football' && prediction.source === 'espn' ? prediction.markets : null,
  }
}

/** Bloc vide pour un sport. */
export function emptySportBlock() {
  return { leagues: {}, totals: { fixtures: 0, leagues: 0 } }
}

/**
 * Assemble le document final.
 *
 * @param {object} input
 *   generatedAt, season, source
 *   footballLeagues : { [leagueId]: { name, playedMatches, fixtures, … } }
 *   sportLeagues    : { basketball: { [leagueId]: entry }, … } (hors football)
 */
export function buildPrevisionsDocument({
  generatedAt = new Date().toISOString(),
  season = null,
  source = 'multi',
  footballLeagues = {},
  sportLeagues = {},
} = {}) {
  const bySport = Object.fromEntries(SPORT_IDS.map((sport) => [sport, emptySportBlock()]))

  bySport.football.leagues = { ...(footballLeagues || {}) }

  for (const [sport, leagues] of Object.entries(sportLeagues || {})) {
    if (!bySport[sport] || sport === 'football') continue
    for (const [leagueId, entry] of Object.entries(leagues || {})) {
      bySport[sport].leagues[leagueId] = entry
    }
  }

  const totals = { fixtures: 0, leagues: 0, bySport: {} }

  for (const sport of SPORT_IDS) {
    const block = bySport[sport]
    const entries = Object.values(block.leagues)
    block.totals.fixtures = entries.reduce(
      (acc, entry) => acc + (Array.isArray(entry?.fixtures) ? entry.fixtures.length : 0),
      0,
    )
    block.totals.leagues = entries.length

    totals.fixtures += block.totals.fixtures
    totals.leagues += block.totals.leagues
    totals.bySport[sport] = block.totals.fixtures
  }

  return {
    generatedAt,
    season,
    source,
    // Compatibilité : le navigateur historique lit `previsions.leagues`.
    leagues: bySport.football.leagues,
    bySport,
    totals,
  }
}

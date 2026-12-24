/**
 * Version publique des fichiers de la nuit : ce qu'un visiteur peut lire sur
 * le site et dans le dépôt GitHub. Les versions complètes sont dans Supabase
 * (`premium_data`), lisibles seulement avec un abonnement actif.
 */
import { FREE_COMBOS } from './access.js'

const MATCH_FIELDS = ['home', 'away', 'kickoff', 'kickoffISO', 'date', 'startTime', 'leagueId', 'leagueName', 'competition', 'country', 'sport']
const pickFields = (source, fields) =>
  Object.fromEntries(fields.filter((field) => source?.[field] !== undefined).map((field) => [field, source[field]]))

/** Match du combiné sans le pari : ni marché, ni sélection, ni cote, ni probabilité. */
const lockPick = (pick) => ({ ...pickFields(pick, MATCH_FIELDS), locked: true })

export function lockCombo(combo) {
  return {
    ...pickFields(combo, ['id', 'historyId', 'date', 'sport', 'label', 'styleKey', 'tagline', 'status', 'confidence', 'generated']),
    picks: (combo.picks || []).map(lockPick),
    locked: true,
  }
}

const lockFixture = (fixture) => ({
  ...pickFields(fixture, ['fixtureId', 'sport', 'home', 'away', 'leagueId', 'leagueName', 'country', 'kickoffISO']),
  locked: true,
})
const lockLeagues = (leagues) =>
  Object.fromEntries(
    Object.entries(leagues || {}).map(([id, league]) => [id, { ...league, fixtures: (league.fixtures || []).map(lockFixture) }]),
  )

export function publicPrevisions(doc) {
  return {
    ...pickFields(doc, ['generatedAt', 'season', 'source', 'totals', 'combosGeneratedAt']),
    restricted: true,
    leagues: lockLeagues(doc.leagues),
    bySport: Object.fromEntries(
      Object.entries(doc.bySport || {}).map(([sport, block]) => [sport, { ...block, leagues: lockLeagues(block.leagues) }]),
    ),
    combos: (doc.combos || []).map((combo, index) => (index < FREE_COMBOS ? combo : lockCombo(combo))),
  }
}

/** Résultats terminés complets ; paris en cours sans leur contenu. */
export function publicHistory(history) {
  return {
    ...history,
    restricted: true,
    combos: (history.combos || []).map((combo) => (['won', 'lost'].includes(combo.status) ? combo : lockCombo(combo))),
  }
}

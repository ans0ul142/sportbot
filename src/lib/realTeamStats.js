/**
 * Vraies moyennes de la saison pour préremplir le mode expert.
 * Football : 13 championnats ; NBA et NHL : scores de la saison. Pour toute
 * autre équipe : null, et les champs restent vides.
 */
import { seasonStart } from './footballData.js'
import { seasonAverages } from './footballPredictions.js'
import { loadFootballIndex, loadLeagueMatches } from './footballSheets.js'
import { resolveFixture } from './footballTeams.js'

const FOOTBALL_FIELDS = ['goalsFor', 'goalsAgainst', 'xg', 'xga', 'foulsCommitted', 'foulsWon', 'shots', 'corners']
const SCORE_LEAGUES = {
  basketball: { file: 'nba', fields: ['pointsFor', 'pointsAgainst'] },
  hockey: { file: 'nhl', fields: ['goalsFor', 'goalsAgainst'] },
}
const MIN_GAMES = 3
const pick = (source, fields) => Object.fromEntries(fields.map((field) => [field, source[field] ?? '']))
const enough = (home, away) => Math.min(home.played, away.played) >= MIN_GAMES

/** Uniquement les matchs joués avant l'affiche : pas de triche sur un match fini. */
export function footballFormStats(matches, { home, away, day }) {
  const season = matches.filter((match) => match.date >= seasonStart(day) && match.date < day)
  const [h, a] = [seasonAverages(season, home), seasonAverages(season, away)]
  if (!enough(h, a)) return null
  return { stats: { home: pick(h, FOOTBALL_FIELDS), away: pick(a, FOOTBALL_FIELDS) }, games: { home: h.played, away: a.played } }
}

export function scoreFormStats(days, { home, away, before }, fields) {
  const games = Object.values(days || {}).flat().filter((game) => Date.parse(game.date) < before)
  const average = (team) => {
    const list = games.filter((game) => game.home === team || game.away === team)
    const mean = (own) =>
      Math.round((list.reduce((sum, game) => sum + ((game.home === team) === own ? game.hg : game.ag), 0) / list.length) * 10) / 10
    return { played: list.length, [fields[0]]: mean(true), [fields[1]]: mean(false) }
  }
  const [h, a] = [average(home), average(away)]
  if (!enough(h, a)) return null
  return { stats: { home: pick(h, fields), away: pick(a, fields) }, games: { home: h.played, away: a.played } }
}

/** Charge les moyennes d'une affiche ; null si elles n'existent pas. */
export async function loadRealStats(match, sport = match?.sport || 'football') {
  try {
    const at = Date.parse(match?.kickoffISO)
    const kickoff = Number.isFinite(at) ? at : Date.now()
    if (sport === 'football') {
      const target = resolveFixture(match.home, match.away, (await loadFootballIndex()).leagues)
      if (!target) return null
      const day = new Date(kickoff).toISOString().slice(0, 10)
      return footballFormStats(await loadLeagueMatches(target.league), { ...target, day })
    }
    const league = SCORE_LEAGUES[sport]
    if (!league) return null
    const response = await fetch(`/data/scores/${league.file}.json`, { cache: 'no-cache' })
    if (!response.ok) return null
    return scoreFormStats((await response.json()).days, { home: match.home, away: match.away, before: kickoff }, league.fields)
  } catch {
    return null
  }
}

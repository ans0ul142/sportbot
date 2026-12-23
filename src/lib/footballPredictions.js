/** Prévisions football de la nuit, uniquement sur de vraies statistiques. */
import { seasonStart } from './footballData.js'
import { expectedGoals, fitStrengths, footballMarkets } from './footballModel.js'
import { resolveFixture, teamLabel } from './footballTeams.js'
import { expectedVolume } from './matchSheet.js'

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)
const round = (value) => (value === null ? '' : Math.round(value * 100) / 100)
const MIN_GAMES = 5

/** Moyennes réelles d'une équipe cette saison (préremplit aussi le mode expert). */
export function seasonAverages(matches, team) {
  const list = matches.filter((match) => match.home === team || match.away === team)
  const average = (homeKey, awayKey) =>
    round(mean(list.map((match) => (match.home === team ? match[homeKey] : match[awayKey])).filter((v) => v !== null && v !== undefined)))
  return {
    played: list.length,
    goalsFor: average('hg', 'ag'),
    goalsAgainst: average('ag', 'hg'),
    xg: average('hxg', 'axg'),
    xga: average('axg', 'hxg'),
    shots: average('hs', 'as'),
    corners: average('hc', 'ac'),
    foulsCommitted: average('hf', 'af'),
    foulsWon: average('af', 'hf'),
    source: 'football-data',
    last5: list.slice(-5).map((match) => {
      const diff = match.home === team ? match.hg - match.ag : match.ag - match.hg
      return diff > 0 ? 'V' : diff < 0 ? 'D' : 'N'
    }),
  }
}

const VOLUME_KEYS = { corners: ['hc', 'ac'], fouls: ['hf', 'af'], shots: ['hs', 'as'], onTarget: ['hst', 'ast'], cards: ['hy', 'ay'] }

/** Corners, fautes, tirs et cartons attendus ; null si trop peu de matchs. */
function volumesFor(season, { home, away }) {
  return Object.fromEntries(
    Object.entries(VOLUME_KEYS).map(([name, [h, a]]) => {
      const volume = expectedVolume(season, home, away, { h, a })
      return [name, volume && Object.fromEntries(Object.entries(volume).map(([key, value]) => [key, Math.round(value * 100) / 100]))]
    }),
  )
}

/** Identifiant stable d'une affiche : une seule réception par saison. */
export const footballFixtureId = (league, home, away, day) =>
  `fd-${league}-${seasonStart(day).slice(0, 4)}-${home}-${away}`.replace(/\s+/g, '_')

/**
 * @param {object} input
 *   index : public/data/foot/index.json ; matchesByLeague : { E0: [...] }
 *   world : matchs du flux mondial (complète les championnats sans calendrier)
 */
export function buildFootballPredictions({ index, matchesByLeague, world = [], now = new Date(), days = 14 }) {
  const today = now.toISOString().slice(0, 10)
  const last = new Date(now.getTime() + days * 864e5).toISOString().slice(0, 10)
  const fixtures = index.fixtures.filter((f) =>
    f.kickoff ? Date.parse(f.kickoff) > now.getTime() : f.date >= today,
  )
  const seen = new Set(fixtures.map((f) => `${f.home}|${f.away}`))
  for (const match of world) {
    if (match.status !== 'upcoming' || !match.kickoffISO || Date.parse(match.kickoffISO) <= now.getTime()) continue
    const found = resolveFixture(match.home, match.away, index.leagues)
    if (!found || seen.has(`${found.home}|${found.away}`)) continue
    seen.add(`${found.home}|${found.away}`)
    fixtures.push({ ...found, date: match.kickoffISO.slice(0, 10), kickoff: match.kickoffISO })
  }

  const strengths = {}
  const predictions = []
  for (const fixture of fixtures) {
    if (fixture.date > last) continue
    const league = index.leagues.find((item) => item.id === fixture.league)
    const matches = matchesByLeague[fixture.league]
    if (!league || !matches?.length) continue
    strengths[league.id] ??= fitStrengths(matches, { before: today })
    const goals = expectedGoals(strengths[league.id], fixture.home, fixture.away)
    const season = matches.filter((match) => match.date >= seasonStart(today))
    const home = seasonAverages(season, fixture.home)
    const away = seasonAverages(season, fixture.away)
    if (!goals || Math.min(home.played, away.played) < MIN_GAMES) continue

    const markets = footballMarkets(goals)
    const probs = {
      ...markets.result,
      over15: markets.goals.over15,
      over25: markets.goals.over25,
      btts: markets.goals.bttsYes,
      // Pas de +/-3,5 : sur les matchs rejoués, « Moins de 3,5 » gagnait
      // 6 points de moins qu'annoncé.
    }
    predictions.push({
      fixtureId: footballFixtureId(league.id, fixture.home, fixture.away, fixture.date),
      sport: 'football',
      home: teamLabel(fixture.home),
      away: teamLabel(fixture.away),
      leagueId: league.id,
      leagueName: league.name,
      country: league.country,
      kickoffISO: fixture.kickoff || `${fixture.date}T00:00:00`,
      probs,
      expectedGoals: { homeGoals: goals.home, awayGoals: goals.away, totalGoals: goals.home + goals.away },
      confidence: Math.round(Math.max(probs.home, probs.draw, probs.away) * 100),
      teamStats: { home, away },
      inputStats: { home, away },
      volumes: volumesFor(season, fixture),
      source: 'football-data',
    })
  }
  return predictions.sort((a, b) => a.kickoffISO.localeCompare(b.kickoffISO))
}

/**
 * Résultats des sélections football retrouvés dans les vraies données, quelle
 * que soit la source de l'affiche (nom et date au jour près, 3 jours de marge).
 */
export function footballResults(combos, { index, matchesByLeague }) {
  const results = {}
  for (const combo of combos || []) {
    for (const pick of combo?.picks || []) {
      const day = String(pick.kickoffISO || '').slice(0, 10)
      const sport = pick.sport || combo.sport
      if (!pick.matchId || !day || !['football', 'strategie-1xbet'].includes(sport)) continue
      const target = resolveFixture(pick.home, pick.away, index.leagues)
      const match = target && matchesByLeague[target.league]?.find(
        (item) =>
          item.home === target.home && item.away === target.away &&
          Math.abs(Date.parse(item.date) - Date.parse(day)) <= 3 * 864e5,
      )
      if (!match) continue
      results[pick.matchId] = {
        id: pick.matchId,
        status: 'finished',
        score: { home: match.hg, away: match.ag },
        halfScore: Number.isFinite(match.hhg) && Number.isFinite(match.hag) && match.hhg !== null ? { home: match.hhg, away: match.hag } : null,
      }
    }
  }
  return results
}

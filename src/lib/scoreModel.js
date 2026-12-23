/**
 * Basket et hockey : forces d'équipes estimées sur les vrais scores de la
 * saison, puis contrôle automatique. Un sport n'est publié que si ses
 * sélections passées ont tenu leurs promesses (`checkSport`).
 */
import { marketsFromMatrix, scoreMatrix } from './prediction.js'
import { fitStrengths } from './footballModel.js'

const DAY = 864e5
export const SPORT_SETTINGS = {
  basketball: { halfLifeDays: 60, xgWeight: 0, priorMatches: 8, iterations: 10 },
  hockey: { halfLifeDays: 90, xgWeight: 0, priorMatches: 15, iterations: 10 },
}
/** Écart-type de départ avant d'avoir assez de matchs pour le mesurer. */
const DEFAULT_SPREAD = { margin: 13.5, total: 19 }

function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail =
    0.3989423 * Math.exp((-z * z) / 2) *
    t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
  return z >= 0 ? 1 - tail : tail
}

const halfLine = (value) => Math.floor(value) + 0.5
const prob = (label, value, p) => ({ kind: 'prob', label, value, p })
const overUnder = (line, over, unit) => ({ kind: 'ou', line, over, under: 1 - over, unit })

/** Marchés publiables d'une affiche à partir des scores attendus. */
export function sportMarkets(sport, teams, expected, spread = DEFAULT_SPREAD) {
  const total = expected.home + expected.away
  if (sport === 'basketball') {
    const home = normalCdf((expected.home - expected.away) / spread.margin)
    return {
      probs: { home, draw: 0, away: 1 - home },
      markets: [
        { key: 'winner', pickLabel: 'Vainqueur', rows: [prob(`${teams.home} gagne`, '1', home), prob(`${teams.away} gagne`, '2', 1 - home)] },
        {
          key: 'total', pickLabel: 'Total points',
          rows: [-10, 0, 10].map((offset) => {
            const line = halfLine(total + offset)
            return overUnder(line, 1 - normalCdf((line - total) / spread.total), 'pts')
          }),
        },
      ],
    }
  }
  const mk = marketsFromMatrix(scoreMatrix(expected.home, expected.away, 0))
  // Prolongation : le nul est partagé selon la force relative, vers 50/50.
  const share = 0.5 + (expected.home / total - 0.5) * 0.5
  const home = mk.result.home + mk.result.draw * share
  const over = (line) => Object.entries(mk.totals).reduce((sum, [t, p]) => (Number(t) > line ? sum + p : sum), 0)
  return {
    probs: { home, draw: 0, away: 1 - home },
    markets: [
      {
        key: 'winner', pickLabel: 'Vainqueur',
        rows: [prob(`${teams.home} gagne (prolongation incluse)`, '1', home), prob(`${teams.away} gagne (prolongation incluse)`, '2', 1 - home)],
      },
      { key: 'goals', pickLabel: 'Total buts', rows: [4.5, 5.5, 6.5, 7.5].map((line) => overUnder(line, over(line), 'buts')) },
    ],
  }
}

/** Écarts réels autour des prévisions, mesurés match après match. */
function spreadOf(errors) {
  if (errors.length < 60) return DEFAULT_SPREAD
  const deviation = (key) => Math.sqrt(errors.reduce((sum, e) => sum + e[key] ** 2, 0) / errors.length)
  return { margin: deviation('margin'), total: deviation('total') }
}

/**
 * Rejoue la saison : chaque match est prévu avec le passé seulement.
 * Compare la probabilité annoncée des sélections retenues (≥ `minimum`)
 * à leur réussite réelle.
 */
export function checkSport(sport, matches, { minimum = 0.64, minHistory = 150 } = {}) {
  const list = [...matches].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const errors = []
  let bucket = null
  let strengths = null
  let picks = 0
  let announced = 0
  let won = 0
  list.forEach((match, position) => {
    const current = Math.floor(Date.parse(match.date) / (2 * DAY))
    if (current !== bucket) {
      bucket = current
      strengths = fitStrengths(list, { before: current * 2 * DAY, settings: SPORT_SETTINGS[sport] })
    }
    const expected = expectedScore(strengths, match.home, match.away)
    if (!expected) return
    const spread = spreadOf(errors)
    if (position >= minHistory) {
      for (const { rows } of sportMarkets(sport, match, expected, spread).markets) {
        for (const row of rows) {
          const total = match.hg + match.ag
          const options = row.kind === 'ou'
            ? [[row.over, total > row.line], [row.under, total < row.line]]
            : [[row.p, row.value === '1' ? match.hg > match.ag : match.ag > match.hg]]
          for (const [p, hit] of options) {
            if (p < minimum || p >= 0.98) continue
            picks += 1
            announced += p
            if (hit) won += 1
          }
        }
      }
    }
    errors.push({ margin: match.hg - match.ag - (expected.home - expected.away), total: match.hg + match.ag - (expected.home + expected.away) })
  })
  const result = {
    games: list.length,
    picks,
    announced: picks ? announced / picks : null,
    real: picks ? won / picks : null,
    spread: spreadOf(errors),
  }
  return { ...result, reliable: picks >= 150 && result.real >= result.announced - 0.03 }
}

/** Score attendu ; les bornes du football ne s'appliquent pas ici. */
export function expectedScore(strengths, home, away) {
  if (!strengths || !(home in strengths.attack) || !(away in strengths.attack)) return null
  return {
    home: strengths.baseHome * strengths.attack[home] * strengths.defence[away],
    away: strengths.baseAway * strengths.attack[away] * strengths.defence[home],
  }
}

/** Prévisions d'un sport contrôlé ; tableau vide si le contrôle échoue. */
export function buildSportPredictions({ sport, matches, fixtures, now = new Date(), minGames = 8 }) {
  const check = checkSport(sport, matches)
  if (!check.reliable) return { check, predictions: [] }
  const strengths = fitStrengths(matches, { before: now.getTime(), settings: SPORT_SETTINGS[sport] })
  const games = {}
  for (const match of matches) for (const team of [match.home, match.away]) games[team] = (games[team] || 0) + 1
  const predictions = []
  for (const fixture of fixtures) {
    const expected = expectedScore(strengths, fixture.home, fixture.away)
    if (!expected || Math.min(games[fixture.home] || 0, games[fixture.away] || 0) < minGames) continue
    const { probs, markets } = sportMarkets(sport, fixture, expected, check.spread)
    predictions.push({
      fixtureId: fixture.id,
      sport,
      home: fixture.home,
      away: fixture.away,
      leagueId: fixture.leagueId,
      leagueName: fixture.leagueName,
      country: fixture.country || '',
      kickoffISO: fixture.kickoffISO,
      probs,
      expected: { home: expected.home, away: expected.away, total: expected.home + expected.away, unit: sport === 'basketball' ? 'points' : 'buts' },
      markets,
      marketsCount: markets.reduce((sum, section) => sum + section.rows.length, 0),
      confidence: Math.round(Math.max(probs.home, probs.away) * 100),
      source: 'espn',
    })
  }
  return { check, predictions }
}

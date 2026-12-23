/**
 * ============================================================================
 *  FICHE DE MATCH — tout ce qu'il faut savoir avant le coup d'envoi
 * ============================================================================
 *  Entrée : les vrais matchs d'un championnat + une affiche.
 *  Sortie : verdict, chances, scénarios, indicateurs, contexte et limites.
 *  Aucun chiffre inventé : une donnée absente vaut `null` et la fiche le dit.
 * ============================================================================
 */
import { overUnder } from './prediction.js'
import { MODEL_SETTINGS, expectedGoals, fitStrengths, footballMarkets } from './footballModel.js'
import { seasonStart } from './footballData.js'
import { teamLabel } from './footballTeams.js'

const DAY = 864e5
const sum = (list) => list.reduce((total, value) => total + value, 0)
const mean = (list) => (list.length ? sum(list) / list.length : null)
const known = (value) => value !== null && value !== undefined

/** Pourcentages entiers dont la somme fait toujours 100. */
export function roundedPercents(values) {
  const result = values.map((value) => Math.floor(value * 100))
  const missing = 100 - sum(result)
  values
    .map((value, index) => ({ index, rest: value * 100 - result[index] }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, Math.max(0, missing))
    .forEach(({ index }) => (result[index] += 1))
  return result
}

/* ------------------------------------------------------------- contexte */

/** Classement calculé à partir des résultats de la saison. */
export function standings(matches) {
  const table = new Map()
  const row = (team) => {
    if (!table.has(team)) table.set(team, { team, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 })
    return table.get(team)
  }
  for (const { home, away, hg, ag } of matches) {
    for (const [team, scored, conceded] of [[home, hg, ag], [away, ag, hg]]) {
      const line = row(team)
      line.played += 1
      line.gf += scored
      line.ga += conceded
      if (scored > conceded) line.won += 1
      else if (scored === conceded) line.drawn += 1
      else line.lost += 1
      line.points += scored > conceded ? 3 : scored === conceded ? 1 : 0
    }
  }
  return [...table.values()]
    .sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.team.localeCompare(b.team))
    .map((line, index) => ({ ...line, rank: index + 1, diff: line.gf - line.ga }))
}

const outcomeFor = (match, team) => {
  const diff = match.home === team ? match.hg - match.ag : match.ag - match.hg
  return diff > 0 ? 'V' : diff < 0 ? 'D' : 'N'
}

/** Derniers matchs d'une équipe, du plus récent au plus ancien. */
export function recentForm(matches, team, count = 5) {
  return matches
    .filter((match) => match.home === team || match.away === team)
    .slice(-count)
    .reverse()
    .map((match) => ({
      date: match.date,
      atHome: match.home === team,
      opponent: teamLabel(match.home === team ? match.away : match.home),
      score: `${match.hg}-${match.ag}`,
      outcome: outcomeFor(match, team),
    }))
}

function venueRecord(matches, team, atHome) {
  const list = matches.filter((match) => (atHome ? match.home : match.away) === team)
  const count = (letter) => list.filter((match) => outcomeFor(match, team) === letter).length
  return {
    played: list.length,
    won: count('V'),
    drawn: count('N'),
    lost: count('D'),
    gf: sum(list.map((match) => (atHome ? match.hg : match.ag))),
    ga: sum(list.map((match) => (atHome ? match.ag : match.hg))),
  }
}

/** Confrontations directes connues (championnat, 3 saisons), récentes d'abord. */
export function headToHead(matches, home, away, count = 6) {
  return matches
    .filter((m) => (m.home === home && m.away === away) || (m.home === away && m.away === home))
    .slice(-count)
    .reverse()
    .map((m) => ({
      date: m.date,
      home: teamLabel(m.home),
      away: teamLabel(m.away),
      hg: m.hg,
      ag: m.ag,
      winner: m.hg === m.ag ? null : (m.hg > m.ag ? m.home : m.away) === home ? 'home' : 'away',
    }))
}

/* ----------------------------------------------------------- indicateurs */

/** Volumes de jeu : [clé, domicile, extérieur, libellé, unité]. */
const VOLUMES = [
  { key: 'corners', h: 'hc', a: 'ac', label: 'Corners' },
  { key: 'fouls', h: 'hf', a: 'af', label: 'Fautes' },
  { key: 'cards', h: 'hy', a: 'ay', label: 'Cartons jaunes' },
  { key: 'shots', h: 'hs', a: 'as', label: 'Tirs' },
  { key: 'onTarget', h: 'hst', a: 'ast', label: 'Tirs cadrés' },
]
const VOLUME_PRIOR = 6 // matchs « moyens » ajoutés à chaque équipe
const VOLUME_MIN = 4 // en dessous, on n'affiche rien

/**
 * Volume attendu : ce que l'équipe produit × ce que l'adversaire concède,
 * rapportés à la moyenne du championnat.
 */
export function expectedVolume(matches, home, away, { h, a }) {
  const list = matches.filter((match) => known(match[h]) && known(match[a]))
  const played = (team) => list.filter((match) => match.home === team || match.away === team)
  const homeList = played(home)
  const awayList = played(away)
  if (homeList.length < VOLUME_MIN || awayList.length < VOLUME_MIN) return null

  const baseHome = mean(list.map((match) => match[h]))
  const baseAway = mean(list.map((match) => match[a]))
  if (!baseHome || !baseAway) return null

  // Ratio « réel / attendu pour une équipe moyenne », ramené vers 1.
  const ratio = (rows, team, produced) => {
    let actual = VOLUME_PRIOR
    let expected = VOLUME_PRIOR
    for (const match of rows) {
      const homeSide = (match.home === team) === produced
      actual += homeSide ? match[h] / baseHome : match[a] / baseAway
      expected += 1
    }
    return actual / expected
  }
  const homeValue = baseHome * ratio(homeList, home, true) * ratio(awayList, away, false)
  const awayValue = baseAway * ratio(awayList, away, true) * ratio(homeList, home, false)

  const totals = list.map((match) => match[h] + match[a])
  const average = mean(totals)
  const variance = mean(totals.map((value) => (value - average) ** 2))
  return {
    home: homeValue,
    away: awayValue,
    total: homeValue + awayValue,
    average,
    dispersion: Math.max(1, variance / average),
  }
}

function volumeIndicators(matches, home, away) {
  return VOLUMES.map(({ key, label, h, a }) => {
    const volume = expectedVolume(matches, home, away, { h, a })
    if (!volume) return { key, label, available: false }
    const line = Math.floor(volume.total) + 0.5
    const step = volume.total > 15 ? 3 : 1
    return {
      key,
      label,
      available: true,
      home: volume.home,
      away: volume.away,
      total: volume.total,
      average: volume.average,
      lines: [line - step, line, line + step].map((value) => ({
        line: value,
        over: overUnder(volume.total, value, volume.dispersion).over,
      })),
    }
  })
}

/* ------------------------------------------------------------- scénarios */

/** Regroupe tous les scores possibles en 6 déroulés qui totalisent 100 %. */
export function buildScenarios(scores, home, away) {
  const groups = [
    { key: 'home-tight', test: (h, a) => h - a === 1, title: `${home} gagne sur le fil`, text: 'Un but d’écart : le match reste ouvert jusqu’au bout.' },
    { key: 'home-clear', test: (h, a) => h - a >= 2, title: `${home} gagne nettement`, text: 'Au moins deux buts d’écart : le domicile prend le dessus.' },
    { key: 'draw-low', test: (h, a) => h === a && h <= 1, title: 'Nul fermé', text: '0-0 ou 1-1 : peu d’occasions franches, personne ne lâche.' },
    { key: 'draw-high', test: (h, a) => h === a && h >= 2, title: 'Nul spectaculaire', text: 'Les deux attaques répondent coup pour coup.' },
    { key: 'away-tight', test: (h, a) => a - h === 1, title: `${away} gagne sur le fil`, text: 'Un but d’écart : l’extérieur fait le coup.' },
    { key: 'away-clear', test: (h, a) => a - h >= 2, title: `${away} gagne nettement`, text: 'Au moins deux buts d’écart : l’extérieur impose son jeu.' },
  ]
  return groups
    .map(({ test, ...group }) => {
      const list = scores.filter((score) => test(score.home, score.away)).sort((x, y) => y.p - x.p)
      return { ...group, p: sum(list.map((score) => score.p)), scores: list.slice(0, 3) }
    })
    .sort((x, y) => y.p - x.p)
}

/* --------------------------------------------------------------- verdict */

function buildVerdict({ home, away, chances, goals, over25 }) {
  const gap = chances.home - chances.away
  const leader = gap >= 0 ? home : away
  const other = gap >= 0 ? away : home
  const top = Math.max(chances.home, chances.away)
  const size = Math.abs(gap)
  let title
  if (size < 0.08) title = 'Match très équilibré, prudence'
  else if (top >= 0.6) title = `${leader} largement devant`
  else if (top >= 0.48) title = `Avantage ${leader}`
  else title = `Léger avantage ${leader}`

  const surprise = Math.min(chances.home, chances.away) + chances.draw
  const first =
    size < 0.08
      ? `Entre ${home} et ${away}, rien ne sépare vraiment les deux équipes.`
      : `${leader} part devant ${gap >= 0 ? 'à domicile' : 'même à l’extérieur'}, mais ne gagne pas dans ${Math.round(surprise * 100)} cas sur 100.`
  const second =
    over25 >= 0.58
      ? 'Les chiffres annoncent un match avec des buts.'
      : over25 <= 0.44
        ? 'Les chiffres annoncent un match plutôt fermé.'
        : 'Côté buts, ça peut aller dans les deux sens.'
  return { title, text: `${first} ${second}`, leader: size < 0.08 ? null : leader, other, goals }
}

/** Raisons chiffrées, tirées uniquement des données affichées. */
function buildReasons({ home, away, context }) {
  const reasons = []
  const scoring = ({ gf, played }) => {
    if (gf === 0) return 'aucun but marqué'
    const value = gf / played
    return `${value.toFixed(1).replace('.', ',')} ${value >= 2 ? 'buts marqués' : 'but marqué'} par match`
  }
  const { table } = context
  if (table.home && table.away) {
    const gap = Math.abs(table.home.points - table.away.points)
    if (gap >= 5) {
      const above = table.home.points > table.away.points ? home : away
      reasons.push(`${above} a ${gap} points de plus au classement.`)
    }
  }
  const { homeAtHome, awayAway } = context
  if (homeAtHome.played >= 4) {
    reasons.push(`${home} à domicile : ${homeAtHome.won} V, ${homeAtHome.drawn} N, ${homeAtHome.lost} D, ${scoring(homeAtHome)}.`)
  }
  if (awayAway.played >= 4) {
    reasons.push(`${away} à l’extérieur : ${awayAway.won} V, ${awayAway.drawn} N, ${awayAway.lost} D, ${scoring(awayAway)}.`)
  }
  for (const [name, form] of [[home, context.form.home], [away, context.form.away]]) {
    const wins = form.filter((match) => match.outcome === 'V').length
    const losses = form.filter((match) => match.outcome === 'D').length
    if (form.length === 5 && wins >= 4) reasons.push(`${name} est lancé : ${wins} victoires sur les 5 derniers matchs.`)
    if (form.length === 5 && losses >= 4) reasons.push(`${name} est en difficulté : ${losses} défaites sur les 5 derniers matchs.`)
  }
  return reasons.slice(0, 5)
}

/* ----------------------------------------------------------------- fiche */

/**
 * @param {object} input
 *   matches : matchs réels du championnat (3 saisons), du plus ancien au récent
 *   home, away : noms tels que dans la source statistique
 *   date : jour du match (AAAA-MM-JJ)
 */
export function buildMatchSheet({ matches, home, away, date }) {
  const day = String(date).slice(0, 10)
  const past = matches.filter((match) => match.date < day)
  const start = seasonStart(day)
  const season = past.filter((match) => match.date >= start)
  const homeName = teamLabel(home)
  const awayName = teamLabel(away)
  const played = (team) => season.filter((match) => match.home === team || match.away === team).length
  const games = { home: played(home), away: played(away) }

  const goals = expectedGoals(fitStrengths(past, { before: day }), home, away)
  if (!goals || Math.min(games.home, games.away) < 3) {
    return { ready: false, home: homeName, away: awayName, games }
  }

  const halves = season.filter((match) => known(match.hhg) && match.hg + match.ag > 0)
  const firstHalfShare = halves.length
    ? sum(halves.map((match) => match.hhg + match.hag)) / sum(halves.map((match) => match.hg + match.ag))
    : 0.45
  const markets = footballMarkets(goals, { settings: MODEL_SETTINGS, firstHalfShare })
  const chances = markets.result

  const table = standings(season)
  const context = {
    table: { home: table.find((row) => row.team === home) || null, away: table.find((row) => row.team === away) || null, size: table.length },
    form: { home: recentForm(season, home), away: recentForm(season, away) },
    homeAtHome: venueRecord(season, home, true),
    awayAway: venueRecord(season, away, false),
    headToHead: headToHead(past, home, away),
  }

  const result = matches.find(
    (match) => match.home === home && match.away === away && Math.abs(Date.parse(match.date) - Date.parse(day)) <= 2 * DAY,
  )
  const weakest = Math.min(games.home, games.away)
  const averageGoals = mean(season.map((match) => match.hg + match.ag))

  return {
    ready: true,
    home: homeName,
    away: awayName,
    games,
    chances,
    goals,
    averageGoals,
    verdict: buildVerdict({ home: homeName, away: awayName, chances, goals, over25: markets.goals.over25 }),
    reasons: buildReasons({ home: homeName, away: awayName, context }),
    scenarios: buildScenarios(markets.allScores, homeName, awayName),
    topScores: markets.topScores,
    goalMarkets: markets.goals,
    halves: markets.halves,
    volumes: volumeIndicators(season, home, away),
    context,
    data: {
      level: weakest >= 12 ? 'solide' : weakest >= 7 ? 'correcte' : 'limitée',
      seasonMatches: season.length,
      lastDate: past.at(-1)?.date || null,
      xg: season.some((match) => known(match.hxg)),
    },
    finalScore: result ? { home: result.hg, away: result.ag } : null,
  }
}

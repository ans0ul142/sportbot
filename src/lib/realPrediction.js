/**
 * Prévisions football réelles côté navigateur (fichier de la nuit) : liste des
 * matchs, marchés complets et probabilités en direct. Une affiche sans vraies
 * statistiques n'a pas de prévision : on ne la remplace jamais par une moyenne.
 */
import { poissonPmf, overUnder } from './prediction.js'
import { footballMarkets } from './footballModel.js'
import { canonicalTeamKey, teamKey } from './footballTeams.js'
import { fixturesForSport } from './previsions.js'

const HOUR = 36e5
const key = (name) => canonicalTeamKey(name) || teamKey(name)

export const isRealPrediction = (prediction) =>
  prediction?.sport === 'football' && Number(prediction?.expectedGoals?.homeGoals) > 0

const volumeLines = (volume, step) => {
  if (!volume) return null
  const center = Math.floor(volume.total) + 0.5
  return {
    ...volume,
    lines: [center - step, center, center + step].map((line) => {
      const { over, under } = overUnder(volume.total, line, volume.dispersion)
      return { line, over, under }
    }),
  }
}

/** Prévision compacte → tous les marchés (mêmes chiffres que la fiche). */
export function expandPrediction(prediction) {
  if (!isRealPrediction(prediction)) return null
  const goals = { home: prediction.expectedGoals.homeGoals, away: prediction.expectedGoals.awayGoals }
  const markets = footballMarkets(goals)
  const volumes = prediction.volumes || {}
  return {
    ...prediction,
    meta: { home: prediction.home, away: prediction.away, lambdaH: goals.home, lambdaA: goals.away },
    result: markets.result,
    doubleChance: markets.doubleChance,
    // +/-3,5 écarté : probabilités trop optimistes sur les matchs rejoués.
    goals: { ...markets.goals, over35: null },
    halves: markets.halves,
    allScores: markets.allScores,
    totals: markets.totals,
    corners: volumeLines(volumes.corners, 2),
    fouls: volumeLines(volumes.fouls, 4),
    shots: volumeLines(volumes.shots, 4),
    cards: volumeLines(volumes.cards, 1),
  }
}

/** Matchs à venir disposant d'une vraie prévision. */
export function realFootballMatches(previsions, { now = Date.now(), days = 5 } = {}) {
  return fixturesForSport(previsions, 'football')
    .filter((prediction) => {
      const kickoff = Date.parse(prediction.kickoffISO)
      return isRealPrediction(prediction) && kickoff > now && kickoff <= now + days * 24 * HOUR
    })
    .sort((a, b) => a.kickoffISO.localeCompare(b.kickoffISO))
    .map((prediction) => ({
      id: prediction.fixtureId,
      sport: 'football',
      home: prediction.home,
      away: prediction.away,
      leagueId: prediction.leagueId,
      leagueName: prediction.leagueName,
      country: prediction.country || '',
      kickoffISO: prediction.kickoffISO,
      kickoff: new Date(prediction.kickoffISO).toLocaleString('fr-FR', {
        weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
      }),
      status: 'upcoming',
      prediction,
    }))
}

/** Prévision d'un match du flux en direct (autres noms, même affiche). */
export function findRealPrediction(previsions, match) {
  if ((match?.sport || 'football') !== 'football') return null
  const at = Date.parse(match?.kickoffISO)
  return (
    fixturesForSport(previsions, 'football').find(
      (prediction) =>
        isRealPrediction(prediction) &&
        key(prediction.home) === key(match.home) &&
        key(prediction.away) === key(match.away) &&
        (!Number.isFinite(at) || Math.abs(Date.parse(prediction.kickoffISO) - at) <= 36 * HOUR),
    ) || null
  )
}

/** Minute jouée : « 67' », « 45'+2' », 55… ; null si illisible. */
export function liveMinute(value) {
  if (/^(ht|mi-temps|half)/i.test(String(value ?? ''))) return 45
  const minute = Number.parseInt(value, 10)
  return Number.isFinite(minute) && minute >= 0 ? Math.min(minute, 90) : null
}

/** Part des buts encore à venir : 45 % tombent avant la pause, 55 % après. */
function remainingShare(minute) {
  const share = minute <= 45 ? 0.55 + (0.45 * (45 - minute)) / 45 : (0.55 * (90 - minute)) / 45
  return Math.max(0.03, share) // temps additionnel
}

/**
 * Chances au vu du score et de la minute. Ne connaît ni les cartons rouges ni
 * la domination en cours. null sans vraie prévision ou sans minute lisible.
 */
export function liveChances(prediction, { score, minute } = {}) {
  const played = liveMinute(minute)
  const goalsHome = Number(score?.home ?? NaN)
  const goalsAway = Number(score?.away ?? NaN)
  if (!isRealPrediction(prediction) || played === null || !Number.isFinite(goalsHome) || !Number.isFinite(goalsAway)) return null
  const share = remainingShare(played)
  const left = { home: prediction.expectedGoals.homeGoals * share, away: prediction.expectedGoals.awayGoals * share }
  const result = { home: 0, draw: 0, away: 0 }
  for (let h = 0; h <= 8; h++) {
    for (let a = 0; a <= 8; a++) {
      const p = poissonPmf(h, left.home) * poissonPmf(a, left.away)
      const diff = goalsHome + h - (goalsAway + a)
      result[diff > 0 ? 'home' : diff < 0 ? 'away' : 'draw'] += p
    }
  }
  const sum = result.home + result.draw + result.away
  for (const side of Object.keys(result)) result[side] /= sum
  const total = left.home + left.away
  const another = 1 - Math.exp(-total)
  return {
    minute: played,
    result,
    anotherGoal: another,
    twoMoreGoals: 1 - Math.exp(-total) * (1 + total),
    nextGoal: { home: (another * left.home) / total, away: (another * left.away) / total },
  }
}

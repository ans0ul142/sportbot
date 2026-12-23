/**
 * ============================================================================
 *  MODÈLE FOOTBALL — forces d'équipes estimées sur de vrais résultats
 * ============================================================================
 *  1. Chaque match donne un « rendement » par équipe : mélange buts / xG.
 *  2. Attaque et défense de chaque équipe sont estimées ensemble (on tient
 *     compte de la force des adversaires rencontrés), les matchs récents
 *     pesant plus lourd que les anciens.
 *  3. Une équipe avec peu de matchs est ramenée vers la moyenne.
 *
 *  Mémoire et prudence réglées sur 2025-26, puis vérifiées sur 2026-27
 *  (contrôle refait à chaque mise à jour : `checkModel`). Fonctions pures.
 * ============================================================================
 */
import { halfTimeMarkets, marketsFromMatrix, scoreMatrix } from './prediction.js'

const DAY = 864e5

export const MODEL_SETTINGS = {
  halfLifeDays: 240, // un match vieux de 240 jours compte moitié moins
  xgWeight: 0.7, // part des xG face aux buts réels
  priorMatches: 4, // matchs « moyens » ajoutés à chaque équipe
  rho: -0.05, // correction Dixon-Coles des petits scores
  iterations: 12,
}

const time = (value) => (typeof value === 'number' ? value : Date.parse(value))
const has = (value) => value !== null && value !== undefined && Number.isFinite(Number(value))

/**
 * Estime les forces à partir des matchs joués avant `before`.
 * Match attendu : { date, home, away, hg, ag, hxg?, axg? }.
 */
export function fitStrengths(matches, { before = Infinity, settings = MODEL_SETTINGS } = {}) {
  const limit = time(before)
  const reference = Number.isFinite(limit) ? limit : Math.max(...matches.map((m) => time(m.date)), 0)
  const rows = []
  for (const match of matches) {
    const at = time(match.date)
    if (!(at < limit) || !has(match.hg) || !has(match.ag)) continue
    const weight = 0.5 ** ((reference - at) / DAY / settings.halfLifeDays)
    if (weight < 0.02) continue
    const mix = (goals, xg) =>
      has(xg) ? (1 - settings.xgWeight) * goals + settings.xgWeight * xg : goals
    rows.push({ home: match.home, away: match.away, h: mix(match.hg, match.hxg), a: mix(match.ag, match.axg), weight })
  }
  if (!rows.length) return null

  let sum = 0
  let homeGoals = 0
  let awayGoals = 0
  for (const row of rows) {
    sum += row.weight
    homeGoals += row.weight * row.h
    awayGoals += row.weight * row.a
  }
  const baseHome = homeGoals / sum
  const baseAway = awayGoals / sum
  const prior = settings.priorMatches * ((baseHome + baseAway) / 2)

  const attack = {}
  const defence = {}
  for (const row of rows) for (const team of [row.home, row.away]) attack[team] = defence[team] = 1

  for (let step = 0; step < settings.iterations; step++) {
    const scored = {}
    const expectedFor = {}
    const conceded = {}
    const expectedAgainst = {}
    const add = (map, key, value) => (map[key] = (map[key] || 0) + value)
    for (const { home, away, h, a, weight } of rows) {
      add(scored, home, weight * h)
      add(expectedFor, home, weight * baseHome * defence[away])
      add(scored, away, weight * a)
      add(expectedFor, away, weight * baseAway * defence[home])
    }
    for (const team of Object.keys(attack)) {
      attack[team] = (scored[team] + prior) / (expectedFor[team] + prior)
    }
    for (const { home, away, h, a, weight } of rows) {
      add(conceded, home, weight * a)
      add(expectedAgainst, home, weight * baseAway * attack[away])
      add(conceded, away, weight * h)
      add(expectedAgainst, away, weight * baseHome * attack[home])
    }
    for (const team of Object.keys(defence)) {
      defence[team] = (conceded[team] + prior) / (expectedAgainst[team] + prior)
    }
  }
  return { attack, defence, baseHome, baseAway }
}

/** Buts attendus d'une affiche ; null si une équipe est inconnue. */
export function expectedGoals(strengths, home, away) {
  if (!strengths || !(home in strengths.attack) || !(away in strengths.attack)) return null
  const clamp = (value) => Math.min(4.5, Math.max(0.15, value))
  return {
    home: clamp(strengths.baseHome * strengths.attack[home] * strengths.defence[away]),
    away: clamp(strengths.baseAway * strengths.attack[away] * strengths.defence[home]),
  }
}

/** Probabilités dérivées des buts attendus. */
export function footballMarkets(goals, { settings = MODEL_SETTINGS, firstHalfShare = 0.45 } = {}) {
  const markets = marketsFromMatrix(scoreMatrix(goals.home, goals.away, settings.rho))
  return { ...markets, halves: halfTimeMarkets(goals.home + goals.away, firstHalfShare) }
}

/**
 * Rejoue des matchs passés sans montrer le résultat au modèle.
 * Renvoie la part d'issues (1, N ou 2) correctement désignées.
 */
export function checkModel(matches, { from, settings = MODEL_SETTINGS } = {}) {
  let total = 0
  let correct = 0
  let bucket = null
  let strengths = null
  const start = time(from)
  for (const match of matches) {
    const at = time(match.date)
    if (at < start) continue
    // Forces recalculées tous les 3 jours, toujours avec le passé uniquement.
    const current = Math.floor(at / (3 * DAY))
    if (current !== bucket) {
      bucket = current
      strengths = fitStrengths(matches, { before: current * 3 * DAY, settings })
    }
    const goals = expectedGoals(strengths, match.home, match.away)
    if (!goals) continue
    const { home, draw, away } = footballMarkets(goals, { settings }).result
    const guess = home >= draw && home >= away ? 1 : away >= draw ? -1 : 0
    total += 1
    if (guess === Math.sign(match.hg - match.ag)) correct += 1
  }
  return { total, correct }
}

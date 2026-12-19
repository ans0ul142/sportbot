/**
 * ============================================================================
 *  GÉNÉRATION QUOTIDIENNE DES 67 COMBINÉS (13 familles × 5 sports + 2 stratégies)
 * ============================================================================
 *  Entrée : les prévisions réelles du jour, groupées par sport.
 *  Sortie : exactement 67 combinés (65 familles + 2 stratégies football).
 *
 *  Règles :
 *    · chaque sélection est triée par probabilité et cote équitable (1 / p) ;
 *    · un seul pari par match dans un combiné (pas de corrélation) ;
 *    · si un sport n'a pas assez de matchs pour une famille, on réutilise le
 *      combiné statique correspondant (src/data/combos.js) ;
 *    · si un sport n'a aucune prévision, ses 13 combinés viennent du statique.
 *
 *  Fonction pure : mêmes entrées → mêmes sorties (aucun réseau, aucun DOM).
 * ============================================================================
 */
import { withCompetition } from './pickCompetition.js'
import { matchById, matchesBySport } from '../data/matches.js'
import { SPORT_IDS, totalComboLabel } from '../data/sports.js'
import {
  analyzeMatchForStrategy,
  SAFE_THRESHOLD,
} from './bettingStrategy.js'
import { buildOddsComparison } from './odds.js'
import { marketTypeKey } from './comboHistory.js'

/** 13 familles, dans l'ordre d'affichage du dashboard. */
export const DAILY_FAMILIES = [
  {
    id: 'ultra-safe',
    label: 'ULTRA SAFE',
    styleKey: 'ultra-safe',
    tagline: 'Le pari de la journée, confiance maximale',
    stake: 5000,
    count: 1,
    sort: 'probability',
  },
  {
    id: 'safe',
    label: 'SAFE',
    styleKey: 'safe',
    tagline: 'Deux paris à haute probabilité',
    stake: 3000,
    count: 2,
    sort: 'probability',
  },
  {
    id: 'equilibre',
    label: 'EQUILIBRE',
    styleKey: 'equilibre',
    tagline: 'Le bon compromis cote / sécurité',
    stake: 3000,
    count: 3,
    sort: 'balanced',
    filter: (c) => c.p >= 0.4 && c.p <= 0.75,
  },
  {
    id: 'agressif',
    label: 'AGRESSIF',
    styleKey: 'agressif',
    tagline: 'Grosse cote, gros frisson',
    stake: 2000,
    count: 3,
    sort: 'probability',
    filter: (c) => c.odds >= 1.8,
  },
  {
    id: 'daily-combo',
    label: 'DAILY COMBO',
    styleKey: 'daily-combo',
    tagline: 'Le coupon de la chance',
    stake: 1000,
    count: 4,
    sort: 'odds',
  },
  {
    id: 'mycombi-1',
    label: 'MyCombi 1',
    styleKey: 'mycombi',
    tagline: 'Profil : match maîtrisé',
    stake: 2500,
    count: 2,
    sort: 'probability',
    filter: (c) => c.kind === 'winner',
  },
  {
    id: 'mycombi-2',
    label: 'MyCombi 2',
    styleKey: 'mycombi',
    tagline: 'Profil : favori à domicile',
    stake: 2000,
    count: 2,
    sort: 'probability',
    filter: (c) => c.kind === 'handicap' || c.kind === 'margin' || c.kind === 'periods',
  },
  {
    id: 'mycombi-3',
    label: 'MyCombi 3',
    styleKey: 'mycombi',
    tagline: 'Profil : rythme et total',
    stake: 1500,
    count: 3,
    sort: 'probability',
    filter: (c) => isTotalCandidate(c),
  },
  {
    id: 'mycombi-4',
    label: 'MyCombi 4',
    styleKey: 'mycombi',
    tagline: 'Profil : outsider solide',
    stake: 1500,
    count: 3,
    sort: 'probability',
    filter: (c) => c.odds >= 1.5 && c.odds <= 2.2,
  },
  {
    id: 'mycombi-5',
    label: 'MyCombi 5',
    styleKey: 'mycombi',
    tagline: 'Profil : value betting pure',
    stake: 1000,
    count: 3,
    sort: 'odds',
    filter: (c) => c.p <= 0.55,
  },
  {
    id: 'combine-ia',
    label: 'COMBINE IA',
    styleKey: 'ia',
    tagline: 'Sélection algorithmique premium',
    stake: 4000,
    count: 3,
    sort: 'confidence',
  },
  {
    id: 'coupon-fun',
    label: 'COUPON FUN',
    styleKey: 'ia',
    tagline: 'Le fun coupon : petit prix, grosse cote',
    stake: 500,
    count: 3,
    sort: 'odds',
    filter: (c) => isExactCandidate(c) || c.odds >= 2.5,
  },
  {
    id: 'total-match',
    label: null, // « BUTS MATCH », « POINTS MATCH », « SETS MATCH »…
    styleKey: 'ia',
    tagline: 'Le marché du total, sur mesure',
    stake: 3000,
    count: 2,
    sort: 'probability',
    filter: (c) => isTotalCandidate(c),
  },
]

/* ------------------------------------------------------------------ outils */

const round2 = (value) => Math.round(value * 100) / 100

const isTotalCandidate = (candidate) =>
  ['total', 'goals', 'buts', 'points', 'sets', 'games', 'jeux'].includes(candidate.kind) ||
  /total|buts|sets|jeux|points/i.test(candidate.market)

const isExactCandidate = (candidate) =>
  candidate.kind === 'margin' || /exact|écart|score/i.test(candidate.market)

/** Heure locale courte (« 21:00 ») depuis un ISO. */
function kickoffLabel(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

/** Cote équitable arrondie (1 / probabilité). */
const fairOdds = (probability) => Number((1 / probability).toFixed(2))

/**
 * Toutes les sélections possibles d'une prévision, avec probabilité et cote.
 * Les marchés détaillés (`markets`) sont prioritaires ; à défaut on retombe
 * sur les probabilités 1N2 / buts du moteur football.
 */
export function candidatesFromPrediction(prediction) {
  if (!prediction) return []

  const matchId = prediction.fixtureId || prediction.id
  if (!matchId || !prediction.home || !prediction.away) return []

  const sport = prediction.sport || 'football'
  const kickoff = kickoffLabel(prediction.kickoffISO)
  const candidates = []
  const seen = new Set()

  const add = (market, selection, probability, kind) => {
    const p = Number(probability)
    if (!Number.isFinite(p) || p <= 0.02 || p >= 0.98) return

    const label = String(selection || '').trim()
    if (!label) return

    const key = `${matchId}|${market}|${label}`
    if (seen.has(key)) return
    seen.add(key)

    candidates.push({
      matchId,
      sport,
      home: prediction.home,
      away: prediction.away,
      kickoff,
      kickoffISO: prediction.kickoffISO || '',
      date: prediction.kickoffISO || '',
      startTime: prediction.kickoffISO || '',
      leagueId: prediction.leagueId || null,
      leagueName: prediction.leagueName || '',
      market,
      selection: label,
      p,
      odds: fairOdds(p),
      confidence: Math.round(p * 100),
      predictionConfidence: Number(prediction.confidence) || 0,
      kind: kind || 'other',
    })
  }

  // 1. Marchés détaillés (basket, volley, tennis, hockey).
  for (const section of prediction.markets || []) {
    const market = section.pickLabel || section.title || 'Marché'

    for (const row of section.rows || []) {
      if (row.kind === 'ou') {
        const over = Number(row.over)
        const under = Number(row.under)
        if (!Number.isFinite(over) || !Number.isFinite(under)) continue
        const takeOver = over >= under
        const unit = row.unit ? ` ${row.unit}` : ''
        add(
          market,
          `${takeOver ? 'Plus' : 'Moins'} de ${row.line}${unit}`,
          takeOver ? over : under,
          section.key,
        )
      } else if (row.kind === 'prob') {
        add(
          market,
          row.value ? `${row.label} (${row.value})` : row.label,
          row.p,
          section.key,
        )
      }
    }
  }

  // 2. Repli sur les probabilités du moteur football.
  const probs = prediction.probs || {}
  if (Number.isFinite(Number(probs.home))) {
    add('1X2', prediction.home, probs.home, 'winner')
    add('1X2', 'Match nul', probs.draw, 'winner')
    add('1X2', prediction.away, probs.away, 'winner')

    const home = Number(probs.home)
    const draw = Number(probs.draw)
    const away = Number(probs.away)

    if (Number.isFinite(home) && Number.isFinite(draw) && draw > 0.01) {
      add('Double chance', `${prediction.home} ou nul`, home + draw, 'winner')
      add('Double chance', 'Pas de match nul', home + away, 'winner')
    }
    if (Number.isFinite(draw) && Number.isFinite(away) && draw > 0.01) {
      add('Double chance', `${prediction.away} ou nul`, draw + away, 'winner')
    }
  }

  if (Number.isFinite(Number(probs.over25))) {
    add('Over/Under 2.5', 'Plus de 2,5 buts', probs.over25, 'total')
    add('Over/Under 2.5', 'Moins de 2,5 buts', 1 - Number(probs.over25), 'total')
  }
  if (Number.isFinite(Number(probs.btts))) {
    add('Les deux équipes marquent', 'Oui', probs.btts, 'both')
    add('Les deux équipes marquent', 'Non', 1 - Number(probs.btts), 'both')
  }

  return candidates
}

const scoreOf = (candidate) =>
  Number.isFinite(candidate.weightedP) ? candidate.weightedP : candidate.p

const SORTERS = {
  probability: (a, b) =>
    scoreOf(b) - scoreOf(a) || b.odds - a.odds || a.matchId.localeCompare(b.matchId),
  odds: (a, b) => b.odds - a.odds || scoreOf(b) - scoreOf(a) || a.matchId.localeCompare(b.matchId),
  balanced: (a, b) =>
    Math.abs(scoreOf(a) - 0.62) - Math.abs(scoreOf(b) - 0.62) ||
    scoreOf(b) - scoreOf(a) ||
    a.matchId.localeCompare(b.matchId),
  confidence: (a, b) =>
    scoreOf(b) * 0.7 +
    (b.predictionConfidence / 100) * 0.3 -
    (scoreOf(a) * 0.7 + (a.predictionConfidence / 100) * 0.3) ||
    b.odds - a.odds ||
    a.matchId.localeCompare(b.matchId),
}

const MARKET_WEIGHT_ALIASES = {
  btts: 'Les deux équipes marquent',
  'both teams': 'Les deux équipes marquent',
  over25: 'Over/Under 2.5',
  'over/under': 'Over/Under 2.5',
  total: 'Over/Under 2.5',
  '1n2': '1X2',
  resultat: '1X2',
  'double_chance': 'Double chance',
}

const normalizeWeightKey = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim()

/** Pondération optionnelle d'un marché (0,5 à 1,5), 1 par défaut. */
function marketWeightFor(marketWeights, market, selection = '') {
  if (!marketWeights || typeof marketWeights !== 'object') return 1
  const keys = [
    market,
    marketTypeKey(market, selection),
    MARKET_WEIGHT_ALIASES[normalizeWeightKey(market)],
  ]
    .filter(Boolean)
    .map(normalizeWeightKey)
  for (const [rawKey, rawValue] of Object.entries(marketWeights)) {
    const key = normalizeWeightKey(rawKey)
    const aliased = normalizeWeightKey(MARKET_WEIGHT_ALIASES[key] || rawKey)
    if (!keys.includes(key) && !keys.includes(aliased)) continue
    const value = Number(rawValue)
    if (!Number.isFinite(value) || value <= 0) continue
    return Math.min(1.5, Math.max(0.5, value))
  }
  return 1
}


/** Suivi global des sélections d'une vague de combinés (diversification stricte). */
export function createSelectionTracking() {
  return {
    usedMatchCounts: new Map(),
    usedMatchMarkets: new Set(),
    usedMarketPairs: new Set(),
  }
}

const selectionPairKey = (candidate) => `${candidate.matchId}::${candidate.market}`
const selectionTripleKey = (candidate) =>
  `${candidate.matchId}::${candidate.market}::${candidate.selection}`

export function isSelectionBlocked(tracking, candidate) {
  if (!tracking || !candidate) return false
  return (
    tracking.usedMarketPairs?.has(selectionPairKey(candidate)) ||
    tracking.usedMatchMarkets?.has(selectionTripleKey(candidate))
  )
}

export function recordSelection(tracking, pick) {
  if (!tracking || !pick || !pick.matchId) return
  if (!tracking.usedMatchCounts) tracking.usedMatchCounts = new Map()
  if (!tracking.usedMatchMarkets) tracking.usedMatchMarkets = new Set()
  if (!tracking.usedMarketPairs) tracking.usedMarketPairs = new Set()
  tracking.usedMatchCounts.set(
    pick.matchId,
    (tracking.usedMatchCounts.get(pick.matchId) || 0) + 1,
  )
  tracking.usedMatchMarkets.add(selectionTripleKey(pick))
  tracking.usedMarketPairs.add(selectionPairKey(pick))
}

/** Sélectionne `count` candidats sur des matchs distincts. */
function pickDistinct(
  candidates,
  family,
  tracking = createSelectionTracking(),
  marketWeights = null,
) {
  const filter = family.filter || (() => true)
  const sorter = SORTERS[family.sort] || SORTERS.probability
  const usedMatches = new Set()
  const picks = []

  const weightedCandidates = candidates.map((candidate) => ({
    ...candidate,
    weightedP: Math.min(
      1,
      Math.max(0, candidate.p * marketWeightFor(marketWeights, candidate.market, candidate.selection)),
    ),
  }))
  const ordered = [...weightedCandidates]
    .filter(filter)
    .sort((a, b) => {
      // Règle 1 : priorité aux matchs encore non utilisés dans la vague.
      const aCount = tracking.usedMatchCounts.get(a.matchId) || 0
      const bCount = tracking.usedMatchCounts.get(b.matchId) || 0
      if (aCount !== bCount) return aCount - bCount
      // Règle 2 : un couple déjà attribué passe après les alternatives.
      const aBlocked = isSelectionBlocked(tracking, a)
      const bBlocked = isSelectionBlocked(tracking, b)
      if (aBlocked !== bBlocked) return aBlocked ? 1 : -1
      return sorter(a, b)
    })

  for (const candidate of ordered) {
    if (picks.length >= family.count) break
    if (usedMatches.has(candidate.matchId)) continue
    // Interdiction stricte du doublon match + marché (et match + marché + sélection).
    if (isSelectionBlocked(tracking, candidate)) continue
    usedMatches.add(candidate.matchId)
    picks.push(candidate)
  }

  return picks
}

/** Assemble un combiné à partir des sélections retenues. */
function makeCombo(sport, family, picks) {
  const mapped = picks.map((pick) => ({
    matchId: pick.matchId,
    market: pick.market,
    selection: pick.selection,
    odds: pick.odds,
    confidence: pick.confidence,
    status: 'pending',
    probability: pick.p,
    home: pick.home,
    away: pick.away,
    kickoff: pick.kickoff,
    kickoffISO: pick.kickoffISO || pick.date || pick.kickoff || '',
    date: pick.date || pick.kickoffISO || pick.kickoff || '',
    startTime: pick.startTime || pick.kickoffISO || pick.kickoff || '',
    leagueId: pick.leagueId,
    leagueName: pick.leagueName,
    competition: pick.competition || pick.leagueName || '',
    oddsComparison: buildOddsComparison({
      probability: pick.p,
      marketOdd: pick.odds,
      selected: pick.selection,
      market: pick.market,
      selection: pick.selection,
      source: 'Calibration marché',
      observedAt: new Date(),
    }),
  }))

  const totalOdds = round2(mapped.reduce((acc, pick) => acc * pick.odds, 1))
  const confidence = Math.round(
    mapped.reduce((acc, pick) => acc + pick.confidence, 0) / Math.max(mapped.length, 1),
  )

  return {
    id: `${sport}-${family.id}`,
    sport,
    label: family.id === 'total-match' ? totalComboLabel(sport) : family.label,
    styleKey: family.styleKey,
    tagline: family.tagline,
    confidence,
    totalOdds,
    status: 'pending',
    stake: family.stake,
    generated: true,
    fallback: false,
    picks: mapped,
  }
}

/** Retrouve le combiné statique correspondant à une famille. */
function findStaticTemplate(sport, family, fallbackCombos) {
  const ids =
    family.id === 'total-match'
      ? [`${sport}-total-match`, sport === 'football' ? 'buts-match' : null]
      : [sport === 'football' ? family.id : `${sport}-${family.id}`, `${sport}-${family.id}`]

  for (const id of ids.filter(Boolean)) {
    const found = fallbackCombos.find(
      (combo) => combo.id === id && (!combo.sport || combo.sport === sport),
    )
    if (found) return found
  }

  return fallbackCombos.find(
    (combo) => combo.sport === sport && combo.styleKey === family.styleKey,
  )
}

/** Repli : clone d'un combiné statique, ré-identifié pour le jour. */
/** Marchés alternatifs d'un match statique pour diversifier les replis. */
function fallbackAlternatives(pick) {
  const match = matchById(pick?.matchId)
  if (!match) return []
  const base = {
    matchId: match.id,
    home: match.home,
    away: match.away,
    leagueId: match.leagueId || null,
    competition: pick.competition || pick.leagueName || '',
    leagueName: pick.leagueName || pick.competition || '',
    kickoff: pick.kickoff || match.kickoff || '',
    kickoffISO: pick.kickoffISO || match.kickoffISO || match.kickoff || '',
    date: pick.date || match.kickoffISO || match.kickoff || '',
    startTime: pick.startTime || match.kickoffISO || match.kickoff || '',
    confidence: pick.confidence || 50,
    status: 'pending',
  }
  if (Array.isArray(match.markets) && match.markets.length) {
    return match.markets
      .filter((market) => market && market.selection && Number(market.odds) > 1)
      .map((market) => ({
        ...base,
        market: market.market,
        selection: market.selection,
        odds: Number(market.odds),
        probability: Number(market.probability) || 0,
      }))
  }
  const odds = match.odds || {}
  const alternatives = []
  if (Number(odds.home) > 1) {
    alternatives.push({
      ...base,
      market: '1X2',
      selection: `Victoire ${match.home}`,
      odds: Number(odds.home),
      probability: Number((1 / odds.home).toFixed(3)),
    })
  }
  if (Number(odds.away) > 1) {
    alternatives.push({
      ...base,
      market: '1X2',
      selection: `Victoire ${match.away}`,
      odds: Number(odds.away),
      probability: Number((1 / odds.away).toFixed(3)),
    })
  }
  if (Number(odds.over25) > 1) {
    alternatives.push({
      ...base,
      market: 'Over/Under 2.5',
      selection: 'Plus de 2,5 buts',
      odds: Number(odds.over25),
      probability: Number((1 / odds.over25).toFixed(3)),
    })
  }
  if (Number(odds.btts) > 1) {
    alternatives.push({
      ...base,
      market: 'Les deux équipes marquent',
      selection: 'Oui',
      odds: Number(odds.btts),
      probability: Number((1 / odds.btts).toFixed(3)),
    })
  }
  return alternatives
}

function fallbackSportPool(sport) {
  const pool = []
  for (const match of matchesBySport(sport)) {
    const base = {
      matchId: match.id,
      home: match.home,
      away: match.away,
      leagueId: match.leagueId || null,
      competition: match.leagueName || match.competition || '',
      leagueName: match.leagueName || match.competition || '',
      kickoff: match.kickoff || '',
      kickoffISO: match.kickoffISO || match.kickoff || '',
      date: match.kickoffISO || match.kickoff || '',
      startTime: match.kickoffISO || match.kickoff || '',
      confidence: 50,
      status: 'pending',
    }
    for (const market of match.markets || []) {
      if (!market?.selection || !(Number(market.odds) > 1)) continue
      pool.push(
        withCompetition({
          ...base,
          market: market.market,
          selection: market.selection,
          odds: Number(market.odds),
          probability: Number(market.probability) || 0,
        }),
      )
    }
  }
  return pool
}

function makeFallbackCombo(
  sport,
  family,
  fallbackCombos,
  tracking = createSelectionTracking(),
  reserve = 0,
) {
  const template = findStaticTemplate(sport, family, fallbackCombos)

  if (!template) {
    return {
      id: `${sport}-${family.id}`,
      sport,
      label: family.id === 'total-match' ? totalComboLabel(sport) : family.label,
      styleKey: family.styleKey,
      tagline: family.tagline,
      confidence: 0,
      totalOdds: 0,
      status: 'pending',
      stake: family.stake,
      generated: false,
      fallback: true,
      picks: [],
    }
  }

  const templatePicks = (template.picks || []).map((pick) =>
    withCompetition({ ...pick, status: 'pending' }),
  )
  const picks = []
  const usedMatches = new Set()
  const tryAdd = (candidate) => {
    if (!candidate || !candidate.matchId) return false
    if (usedMatches.has(candidate.matchId)) return false
    if (isSelectionBlocked(tracking, candidate)) return false
    picks.push(candidate)
    usedMatches.add(candidate.matchId)
    return true
  }
  const target = Math.max(1, templatePicks.length || family.count || 1)
  const availablePool = fallbackSportPool(sport).filter(
    (candidate) => !isSelectionBlocked(tracking, candidate),
  )
  const maxPicks = Math.min(target, Math.max(1, availablePool.length - reserve))
  for (const pick of templatePicks) {
    if (picks.length >= maxPicks) break
    if (tryAdd(pick)) continue
    const alternatives = [
      ...fallbackAlternatives(pick),
      ...templatePicks.filter((item) => item.matchId === pick.matchId),
    ]
    for (const alternative of alternatives) {
      if (tryAdd(alternative)) break
    }
  }
  // Complète avec les marchés encore libres du sport, en réservant au moins
  // une sélection unique pour chaque famille restante.
  for (const candidate of availablePool) {
    if (picks.length >= maxPicks) break
    tryAdd(candidate)
  }

  const totalOdds = round2(
    picks.reduce((acc, pick) => acc * (Number(pick.odds) || 1), 1),
  )
  const confidence = Math.round(
    picks.reduce((acc, pick) => acc + (Number(pick.confidence) || 0), 0) /
      Math.max(picks.length, 1),
  )

  return {
    ...template,
    id: `${sport}-${family.id}`,
    sport,
    label:
      family.id === 'total-match'
        ? template.label || totalComboLabel(sport)
        : family.label || template.label,
    styleKey: family.styleKey,
    tagline: template.tagline || family.tagline,
    confidence,
    totalOdds,
    status: 'pending',
    stake: template.stake || family.stake,
    generated: false,
    fallback: true,
    picks,
  }
}

/**
 * Les 2 combinés « Stratégie » (jusqu'à 5 sélections) basés uniquement sur les
 * 13 règles 1xBet actives (le Tableau 0-0 informatif est exclu). Aucun repli
 * 1X2 ou statique n'est autorisé.
 */
/**
 * Seuil SAFE : 72 % (et non 80 %) pour rester compatible avec une cote
 * calibrée ≥ 1,25 malgré la marge bookmaker de 5,5 %.
 */
const STRATEGY_SAFE_THRESHOLD = 72

const STRATEGY_COMBOS = [
  {
    id: 'football-strategie-safe',
    label: 'STRATÉGIE SAFE 5',
    styleKey: 'safe',
    tagline: '13 règles actives · réussite ≥ 72 % · cote ≥ 1,25',
    stake: 5000,
    threshold: STRATEGY_SAFE_THRESHOLD,
    minOdds: 1.25,
    strictOdds: false,
  },
  {
    id: 'football-strategie-fun',
    label: 'STRATÉGIE FUN 5',
    styleKey: 'daily-combo',
    tagline: '13 règles actives · réussite ≥ 60 % · cote > 1,35',
    stake: 3000,
    threshold: SAFE_THRESHOLD,
    minOdds: 1.35,
    strictOdds: true,
  },
]

const roundOdd = (value) => Math.round(Number(value || 0) * 100) / 100

function strategyPick(prediction, signal) {
  if (!signal || !signal.tip || !Number.isFinite(Number(signal.odds))) return null
  const odds = roundOdd(signal.odds)
  return {
    matchId: prediction.fixtureId || prediction.id,
    home: prediction.home,
    away: prediction.away,
    kickoffISO: prediction.kickoffISO,
    date: prediction.kickoffISO || '',
    startTime: prediction.kickoffISO || '',
    kickoff: kickoffLabel(prediction.kickoffISO),
    leagueId: prediction.leagueId || null,
    leagueName: prediction.leagueName || '',
    competition: prediction.leagueName || '',
    market: `Stratégie 1xBet · R${signal.code || signal.id}`,
    selection: signal.tip,
    tip: signal.tip,
    odds,
    confidence: signal.successRate,
    successRate: signal.successRate,
    level: signal.level,
    rule: signal.id,
    code: signal.code || String(signal.id),
    category: signal.category || null,
    ruleName: signal.ruleName || null,
    marketLabel: signal.marketLabel || signal.label,
    ruleLabel: signal.label,
    triggerInfo: signal.triggerInfo || null,
    aiScore: signal.aiScore ?? null,
    aiTier: signal.aiTier || null,
    palier: signal.palier || null,
    highConfidence: Boolean(signal.highConfidence),
    variant: Boolean(signal.variant),
    baseOdds: signal.baseOdds ?? null,
    oddsComparison: buildOddsComparison({
      probability: signal.successRate / 100,
      marketOdd: odds,
      market: `Stratégie R${signal.code || signal.id}`,
      selection: signal.tip,
      source: 'Calibration 1xBet',
      observedAt: new Date(),
    }),
    status: 'pending',
  }
}

function makeStrategyCombo(definition, picks) {
  const mapped = picks.filter(Boolean).slice(0, 5).map((pick) => ({ ...pick, status: 'pending' }))
  const totalOdds = mapped.length
    ? round2(mapped.reduce((acc, pick) => acc * pick.odds, 1))
    : 0
  const averageSuccessRate = mapped.length
    ? Math.round(
        mapped.reduce((acc, pick) => acc + (pick.successRate || 0), 0) / mapped.length,
      )
    : 0

  return {
    id: definition.id,
    sport: 'football',
    label: definition.label,
    styleKey: definition.styleKey,
    tagline: definition.tagline,
    confidence: averageSuccessRate,
    averageSuccessRate,
    totalOdds,
    status: 'pending',
    stake: definition.stake,
    generated: true,
    fallback: false,
    strategy: true,
    qualified: mapped.length,
    picks: mapped,
  }
}

/** Analyse chaque match et ne garde QUE les signaux des 13 règles actives. */
export function buildStrategyCombos(
  predictions,
  tracking = createSelectionTracking(),
) {
  return STRATEGY_COMBOS.map((definition) => {
    const candidates = []
    for (const prediction of Array.isArray(predictions) ? predictions : []) {
      const analysis = analyzeMatchForStrategy(prediction)
      for (const signal of analysis.signals) {
        if (!signal.triggered || !signal.comboEligible) continue
        if (signal.successRate < definition.threshold) continue
        const odds = roundOdd(signal.odds)
        if (!Number.isFinite(odds) || odds <= 1) continue
        if (definition.strictOdds ? odds <= definition.minOdds : odds < definition.minOdds) {
          continue
        }
        candidates.push({ prediction, signal, odds, successRate: signal.successRate })
      }
    }

    candidates.sort((a, b) => {
      const aId = a.prediction.fixtureId || a.prediction.id
      const bId = b.prediction.fixtureId || b.prediction.id
      const aCount = tracking.usedMatchCounts.get(aId) || 0
      const bCount = tracking.usedMatchCounts.get(bId) || 0
      if (aCount !== bCount) return aCount - bCount
      return b.successRate - a.successRate || b.odds - a.odds
    })

    const picks = []
    const usedMatches = new Set()
    const ruleCounts = new Map()

    for (const candidate of candidates) {
      if (picks.length >= 5) break
      const matchId = candidate.prediction.fixtureId || candidate.prediction.id
      if (usedMatches.has(matchId)) continue
      if (isSelectionBlocked(tracking, { matchId, market: `Stratégie 1xBet · R${candidate.signal.code || candidate.signal.id}`, selection: candidate.signal.tip })) continue
      const ruleCount = ruleCounts.get(candidate.signal.id) || 0
      // Diversification : jamais plus de 2 sélections de la même règle.
      if (ruleCount >= 2) continue
      const pick = strategyPick(candidate.prediction, candidate.signal)
      if (!pick) continue
      usedMatches.add(matchId)
      ruleCounts.set(candidate.signal.id, ruleCount + 1)
      picks.push(pick)
      recordSelection(tracking, pick)
    }

    return makeStrategyCombo(definition, picks)
  })
}

/**
 * Génère les 67 combinés du jour (65 familles + 2 stratégies football).
 *
 * @param {Record<string, Array>} predictionsBySport — prévisions complètes par sport
 * @param {Array} fallbackCombos — combinés statiques de src/data/combos.js
 * @returns {Array} 67 combinés, ids uniques
 */
export function generateDailyCombos(
  predictionsBySport = {},
  fallbackCombos = [],
  options = {},
) {
  const combos = []
  const tracking = createSelectionTracking()
  const marketWeights =
    options && typeof options === 'object' && options.marketWeights
      ? options.marketWeights
      : options && typeof options === 'object'
        ? options
        : {}

  for (const sport of SPORT_IDS) {
    const predictions = Array.isArray(predictionsBySport?.[sport])
      ? predictionsBySport[sport]
      : []
    const candidates = predictions.flatMap((prediction) => candidatesFromPrediction(prediction))

    for (const [familyIndex, family] of DAILY_FAMILIES.entries()) {
      const picks = candidates.length
        ? pickDistinct(candidates, family, tracking, marketWeights)
        : []
      const complete = picks.length === family.count
      const combo = complete
        ? makeCombo(sport, family, picks)
        : makeFallbackCombo(
            sport,
            family,
            fallbackCombos,
            tracking,
            DAILY_FAMILIES.length - familyIndex - 1,
          )
      for (const pick of combo.picks || []) recordSelection(tracking, pick)
      combos.push(combo)
    }
  }

  combos.push(
    ...buildStrategyCombos(predictionsBySport?.football || [], tracking),
  )

  return combos
}

/** Les combinés d'un sport (13, ou 15 pour le football avec les stratégies). */
export const dailyCombosForSport = (combos, sportId) =>
  (combos || []).filter((combo) => combo.sport === sportId)

export default generateDailyCombos

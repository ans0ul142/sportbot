/**
 * ============================================================================
 *  COMBINÉS DU JOUR — 3 formats courts haute précision par discipline
 * ============================================================================
 *  SAFE DUO       : 2 sélections max · probabilité estimée ≥ 74 %
 *                   priorité Double Chance 1X/X2 et Total Plus de 1,5 buts
 *  ÉQUILIBRE TRIO : 3 sélections max · probabilité estimée ≥ 66 %
 *  VALUE PICK     : 2 sélections max · probabilité ≥ 60 % + écart de valeur > 0
 *
 *  Règles :
 *    · aucun remplissage statique forcé : un format n'est publié que si le
 *      nombre de matchs réels qualifiés ce jour-là est suffisant ;
 *    · un seul pari par match dans un combiné ;
 *    · chaque sélection est triée par probabilité / valeur ;
 *    · aucune variante héritée ni stratégie automatique dans ce module.
 *
 *  Fonction pure : mêmes entrées → mêmes sorties (aucun réseau, aucun DOM).
 */
import { SPORT_IDS } from '../data/sports.js'
import { buildOddsComparison, oneXBetMarketMargin, referenceOdd } from './odds.js'
import { marketTypeKey } from './comboHistory.js'
import { shortMarketName, shortSelection } from './marketLabels.js'

const round2 = (value) => Math.round(Number(value) * 100) / 100
const pct = (value) => Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100)

const norm = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/** 3 formats seulement, par discipline. */
export const DAILY_FAMILIES = [
  {
    id: 'safe-duo',
    label: 'Duo Kôrô',
    styleKey: 'safe-duo',
    tagline: '2 sélections max · probabilité ≥ 74 % · Double Chance / +1,5 buts',
    stake: 3000,
    count: 2,
    minProbability: 0.74,
    sort: 'safeDuo',
  },
  {
    id: 'equilibre-trio',
    label: 'Trio Kôrô',
    styleKey: 'equilibre-trio',
    tagline: '3 sélections max · probabilité ≥ 66 %',
    stake: 2000,
    count: 3,
    minProbability: 0.66,
    sort: 'probability',
  },
  {
    id: 'value-pick',
    label: 'Pari Valeur',
    styleKey: 'value-pick',
    tagline: '2 sélections max · probabilité ≥ 60 % · écart de valeur positif',
    stake: 1500,
    count: 2,
    minProbability: 0.6,
    sort: 'value',
  },
]

/**
 * Seuils calibrés par discipline.
 * Football : Double Chance et +1,5 buts disponibles → seuils plus exigeants.
 * Sports à 2 issues principales : seuils adaptés au vivier et à l'absence de DC.
 */
export const SPORT_THRESHOLDS = {
  football: { 'safe-duo': 0.74, 'equilibre-trio': 0.66, 'value-pick': 0.6 },
  basketball: { 'safe-duo': 0.64, 'equilibre-trio': 0.58, 'value-pick': 0.55 },
  tennis: { 'safe-duo': 0.64, 'equilibre-trio': 0.58, 'value-pick': 0.55 },
  volleyball: { 'safe-duo': 0.64, 'equilibre-trio': 0.58, 'value-pick': 0.55 },
  hockey: { 'safe-duo': 0.64, 'equilibre-trio': 0.58, 'value-pick': 0.55 },
}

export function minProbabilityFor(sport, familyId) {
  const bySport = SPORT_THRESHOLDS[sport] || SPORT_THRESHOLDS.football
  return Number(bySport[familyId] ?? 0.6)
}

/** Priorité SAFE DUO : DC/+1,5 au football ; vainqueur ou total sécurisé ailleurs. */
function safeDuoPreference(sport, candidate) {
  const text = `${candidate.market} ${candidate.selection}`
  if (sport === 'football') {
    return /double chance|plus de \(?1[.,]5\)?|over 1[.,]5/i.test(text) ? 1 : 0
  }
  return /1x2|vainqueur|winner|moneyline|total|points|jeux|sets|buts|over|plus de|\b(v1|v2|x)\b/i.test(text)
    ? 1
    : 0
}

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
 * sur les probabilités 1N2 / buts du moteur.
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
    const rawLabel = String(selection || '').trim()
    if (!rawLabel) return
    const shortM = shortMarketName(market)
    const shortS = shortSelection({
      market,
      selection: rawLabel,
      home: prediction.home,
      away: prediction.away,
    })
    if (!shortS || shortS === '—') return
    const key = `${matchId}|${shortM}|${shortS}`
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
      country: prediction.country || '',
      market: shortM,
      selection: shortS,
      // Libellés complets : le court perd parfois l'équipe (« +1.5 »), or elle
      // est indispensable pour vérifier le résultat.
      marketFull: String(market || ''),
      selectionFull: rawLabel,
      p,
      odds: fairOdds(p),
      confidence: pct(p),
      predictionConfidence: Number(prediction.confidence) || 0,
      kind: kind || 'other',
      // Référence de valeur : écart au seuil de 58 % (ou edge marché si fourni).
      valueGap:
        Number.isFinite(Number(prediction?.valueGap)) && String(prediction.market || '') === String(market)
          ? Number(prediction.valueGap)
          : p - (sport === 'football' ? 0.58 : 0.55),
    })
  }

  // 1. Marchés détaillés (basket, volleyball, tennis, hockey).
  for (const section of prediction.markets || []) {
    const market = section.pickLabel || section.title || 'Marché'
    for (const row of section.rows || []) {
      if (row.kind === 'ou') {
        const over = Number(row.over)
        const under = Number(row.under)
        if (!Number.isFinite(over) || !Number.isFinite(under)) continue
        const takeOver = over >= under
        const unit = row.unit ? ` ${row.unit}` : ''
        add(market, `${takeOver ? 'Plus' : 'Moins'} de ${row.line}${unit}`, takeOver ? over : under, section.key)
      } else if (row.kind === 'prob') {
        add(market, row.value ? `${row.label} (${row.value})` : row.label, row.p, section.key)
      }
    }
  }

  // 2. Repli sur les probabilités du moteur football.
  const probs = prediction.probs || {}
  if (Number.isFinite(Number(probs.home))) {
    add('1X2', 'V1', probs.home, 'winner')
    add('1X2', 'X', probs.draw, 'winner')
    add('1X2', 'V2', probs.away, 'winner')
    const home = Number(probs.home)
    const draw = Number(probs.draw)
    const away = Number(probs.away)
    if (Number.isFinite(home) && Number.isFinite(draw) && draw > 0.01) {
      add('Double chance', '1X', home + draw, 'winner')
      add('Double chance', '12', home + away, 'winner')
    }
    if (Number.isFinite(draw) && Number.isFinite(away) && draw > 0.01) {
      add('Double chance', 'X2', draw + away, 'winner')
    }
  }
  for (const [key, line] of [
    ['over15', '1.5'],
    ['over25', '2.5'],
    ['over35', '3.5'],
  ]) {
    const value = Number(probs[key])
    if (Number.isFinite(value)) {
      add('Total', `Plus de (${line})`, value, 'total')
      add('Total', `Moins de (${line})`, 1 - value, 'total')
    }
  }
  if (Number.isFinite(Number(probs.btts))) {
    add('BTTS', 'Oui', probs.btts, 'both')
    add('BTTS', 'Non', 1 - Number(probs.btts), 'both')
  }
  return candidates
}

const scoreOf = (candidate) =>
  Number.isFinite(candidate.weightedP) ? candidate.weightedP : candidate.p

const SORTERS = {
  probability: (a, b) => scoreOf(b) - scoreOf(a) || b.odds - a.odds || a.matchId.localeCompare(b.matchId),
  value: (a, b) =>
    (b.valueGap || 0) - (a.valueGap || 0) ||
    scoreOf(b) - scoreOf(a) ||
    a.matchId.localeCompare(b.matchId),
}

function sorterFor(family, sport) {
  if (family.sort === 'safeDuo') {
    return (a, b) => {
      const aPref = safeDuoPreference(sport, a)
      const bPref = safeDuoPreference(sport, b)
      return bPref - aPref || scoreOf(b) - scoreOf(a) || a.matchId.localeCompare(b.matchId)
    }
  }
  return SORTERS[family.sort] || SORTERS.probability
}

export function createSelectionTracking() {
  return {
    usedMatchCounts: new Map(),
    usedMatchMarkets: new Set(),
    usedMarketPairs: new Set(),
  }
}

const selectionPairKey = (candidate) => `${candidate.matchId}::${candidate.market}`
const selectionTripleKey = (candidate) => `${candidate.matchId}::${candidate.market}::${candidate.selection}`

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
  tracking.usedMatchCounts.set(pick.matchId, (tracking.usedMatchCounts.get(pick.matchId) || 0) + 1)
  tracking.usedMatchMarkets.add(selectionTripleKey(pick))
  tracking.usedMarketPairs.add(selectionPairKey(pick))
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

const normalizeWeightKey = (value) => norm(value).replace(/[^a-z0-9/]+/g, ' ').trim()

function marketWeightFor(marketWeights, market, selection = '') {
  if (!marketWeights || typeof marketWeights !== 'object') return 1
  const keys = [market, marketTypeKey(market, selection), MARKET_WEIGHT_ALIASES[normalizeWeightKey(market)]]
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

/** Sélectionne `count` candidats qualifiés sur des matchs distincts. */
function pickDistinct(
  candidates,
  family,
  tracking = createSelectionTracking(),
  marketWeights = null,
  sport = 'football',
) {
  const minProbability = Number(family.minProbability ?? 0)
  const filter = family.filter || ((candidate) => candidate.p >= minProbability)
  const sorter = sorterFor(family, sport)
  const usedMatches = new Set()
  const picks = []

  const weightedCandidates = candidates.map((candidate) => ({
    ...candidate,
    weightedP: Math.min(
      1,
      Math.max(0, candidate.p * marketWeightFor(marketWeights, candidate.market, candidate.selection)),
    ),
    valueGap: candidate.valueGap ?? candidate.p - 0.58,
  }))
  const ordered = [...weightedCandidates]
    .filter((candidate) => scoreOf(candidate) >= minProbability)
    .filter((candidate) => (family.id === 'value-pick' ? candidate.valueGap > 0 : true))
    .filter(filter)
    .sort((a, b) => {
      const aCount = tracking.usedMatchCounts.get(a.matchId) || 0
      const bCount = tracking.usedMatchCounts.get(b.matchId) || 0
      if (aCount !== bCount) return aCount - bCount
      const aBlocked = isSelectionBlocked(tracking, a)
      const bBlocked = isSelectionBlocked(tracking, b)
      if (aBlocked !== bBlocked) return aBlocked ? 1 : -1
      return sorter(a, b)
    })

  for (const candidate of ordered) {
    if (picks.length >= family.count) break
    if (usedMatches.has(candidate.matchId)) continue
    if (isSelectionBlocked(tracking, candidate)) continue
    usedMatches.add(candidate.matchId)
    picks.push(candidate)
  }
  return picks
}

/** Assemble un combiné à partir des sélections retenues. */
function makeCombo(sport, family, picks) {
  const mapped = picks.map((pick) => {
    // Cote repère réaliste (marge comprise) : celle affichée sur chaque ligne,
    // et dont le produit donne la cote totale.
    const odds = referenceOdd(pick.p, oneXBetMarketMargin(pick.market), { min: 1.01 })
    return {
    matchId: pick.matchId,
    market: pick.market,
    selection: pick.selection,
    marketFull: pick.marketFull,
    selectionFull: pick.selectionFull,
    odds,
    confidence: pick.confidence,
    status: 'pending',
    probability: pick.p,
    valueGap: pick.valueGap,
    home: pick.home,
    away: pick.away,
    kickoff: pick.kickoff,
    kickoffISO: pick.kickoffISO || pick.date || pick.kickoff || '',
    date: pick.date || pick.kickoffISO || pick.kickoff || '',
    startTime: pick.startTime || pick.kickoffISO || pick.kickoff || '',
    leagueId: pick.leagueId,
    leagueName: pick.leagueName,
    country: pick.country || '',
    competition: pick.competition || pick.leagueName || '',
    oddsComparison: buildOddsComparison({
      probability: pick.p,
      marketOdd: odds,
      minOdds: 1.01,
      selected: pick.selection,
      market: pick.market,
      selection: pick.selection,
      source: 'Calibration marché',
      observedAt: new Date(),
    }),
    }
  })

  const totalOdds = round2(mapped.reduce((acc, pick) => acc * pick.odds, 1))
  const confidence = Math.round(
    mapped.reduce((acc, pick) => acc + pick.confidence, 0) / Math.max(mapped.length, 1),
  )
  const probability = mapped.reduce((acc, pick) => acc * pick.probability, 1)

  return {
    id: `${sport}-${family.id}`,
    sport,
    label: family.label,
    styleKey: family.styleKey,
    tagline: family.tagline,
    confidence,
    probability,
    probabilityPct: pct(probability),
    totalOdds,
    status: 'pending',
    stake: family.stake,
    generated: true,
    fallback: false,
    picks: mapped,
  }
}

/**
 * Génère uniquement les formats réellement qualifiés (0 à 3 par discipline).
 * Aucun repli statique, aucun remplissage par des matchs faibles.
 */
export function generateDailyCombos(predictionsBySport = {}, fallbackCombos = [], options = {}) {
  const opt =
    fallbackCombos && !Array.isArray(fallbackCombos) && typeof fallbackCombos === 'object'
      ? fallbackCombos
      : options || {}
  const marketWeights =
    opt && typeof opt === 'object' && opt.marketWeights ? opt.marketWeights : opt || {}
  const combos = []
  const tracking = createSelectionTracking()

  for (const sport of SPORT_IDS) {
    const predictions = Array.isArray(predictionsBySport?.[sport]) ? predictionsBySport[sport] : []
    const candidates = predictions.flatMap((prediction) => candidatesFromPrediction(prediction))
    for (const family of DAILY_FAMILIES) {
      const effectiveFamily = {
        ...family,
        minProbability: minProbabilityFor(sport, family.id),
      }
      const picks = candidates.length
        ? pickDistinct(candidates, effectiveFamily, tracking, marketWeights, sport)
        : []
      // Haute sélectivité : un format n'est publié que s'il reste au moins un
      // match réel qualifié. Un seul match qualifié donne un ticket à 1 sélection
      // (jamais de liste vide, jamais de remplissage par un match faible).
      if (picks.length < 1) continue
      const combo = makeCombo(sport, family, picks)
      for (const pick of combo.picks || []) recordSelection(tracking, pick)
      combos.push(combo)
    }
  }
  return combos
}

/** Les combinés d'un sport (0 à 3). */
export const dailyCombosForSport = (combos, sportId) =>
  (combos || []).filter((combo) => combo.sport === sportId)

export default generateDailyCombos

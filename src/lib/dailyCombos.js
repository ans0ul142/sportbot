/**
 * ============================================================================
 *  GÉNÉRATION QUOTIDIENNE DES 65 COMBINÉS (13 familles × 5 sports)
 * ============================================================================
 *  Entrée : les prévisions réelles du jour, groupées par sport.
 *  Sortie : exactement 65 combinés (13 par sport), prêts pour le dashboard.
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
import { SPORT_IDS, totalComboLabel } from '../data/sports.js'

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

const SORTERS = {
  probability: (a, b) => b.p - a.p || b.odds - a.odds || a.matchId.localeCompare(b.matchId),
  odds: (a, b) => b.odds - a.odds || b.p - a.p || a.matchId.localeCompare(b.matchId),
  balanced: (a, b) =>
    Math.abs(a.p - 0.62) - Math.abs(b.p - 0.62) || b.p - a.p || a.matchId.localeCompare(b.matchId),
  confidence: (a, b) =>
    b.p * 0.7 +
    (b.predictionConfidence / 100) * 0.3 -
    (a.p * 0.7 + (a.predictionConfidence / 100) * 0.3) ||
    b.odds - a.odds ||
    a.matchId.localeCompare(b.matchId),
}

/** Sélectionne `count` candidats sur des matchs distincts. */
function pickDistinct(candidates, family) {
  const filter = family.filter || (() => true)
  const sorter = SORTERS[family.sort] || SORTERS.probability
  const usedMatches = new Set()
  const picks = []

  for (const candidate of [...candidates].filter(filter).sort(sorter)) {
    if (picks.length >= family.count) break
    if (usedMatches.has(candidate.matchId)) continue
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
    leagueId: pick.leagueId,
    leagueName: pick.leagueName,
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
function makeFallbackCombo(sport, family, fallbackCombos) {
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

  const picks = (template.picks || []).map((pick) => ({ ...pick, status: 'pending' }))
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
 * Génère les 65 combinés du jour.
 *
 * @param {Record<string, Array>} predictionsBySport — prévisions complètes par sport
 * @param {Array} fallbackCombos — combinés statiques de src/data/combos.js
 * @returns {Array} 65 combinés (13 × 5), ids uniques `sport-famille`
 */
export function generateDailyCombos(predictionsBySport = {}, fallbackCombos = []) {
  const combos = []

  for (const sport of SPORT_IDS) {
    const predictions = Array.isArray(predictionsBySport?.[sport])
      ? predictionsBySport[sport]
      : []
    const candidates = predictions.flatMap((prediction) => candidatesFromPrediction(prediction))

    for (const family of DAILY_FAMILIES) {
      const picks = candidates.length ? pickDistinct(candidates, family) : []
      const complete = picks.length === family.count

      combos.push(
        complete
          ? makeCombo(sport, family, picks)
          : makeFallbackCombo(sport, family, fallbackCombos),
      )
    }
  }

  return combos
}

/** Les 13 combinés d'un sport (pratique pour les tests et l'UI). */
export const dailyCombosForSport = (combos, sportId) =>
  (combos || []).filter((combo) => combo.sport === sportId)

export default generateDailyCombos

/**
 * Recommandations immédiates par profil de parieur + lecture locale des
 * forces/faiblesses. Utilisé par Analyse (mise à jour instantanée) et par le
 * repli local de l'IA Pro.
 */
import { calibrateOdd } from './bettingStrategy.js'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round2 = (value) => Math.round(Number(value) * 100) / 100
const pct = (value) => Math.round(clamp(Number(value) || 0, 0, 1) * 100)
const fmt = (value, digits = 2) => {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(digits) : '—'
}

const normalizeText = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const PROFILE_MATCHERS = {
  'Prudent': () => true,
  'Équilibré': () => true,
  'Agressif': () => true,
  'Spécialiste Buteurs': (candidate) =>
    /but|buteur|marque|btts|score|total|over|under|goals?/i.test(
      normalizeText(`${candidate.market} ${candidate.selection}`),
    ),
  'Spécialiste Buts (+2,5 / BTTS)': (candidate) =>
    /plus de 2[.,]5|over 2[.,]5|btts|deux equipes|les deux marquent|marquent|buts?/i.test(
      normalizeText(`${candidate.market} ${candidate.selection}`),
    ),
  'Combinés': () => true,
  'Paris Simples': () => true,
}

const PROFILE_RULES = {
  'Prudent': {
    riskLevel: 'faible',
    maxSelections: 3,
    minProbability: 0.55,
    score: (candidate) => candidate.probability * 1.1 + (candidate.odds <= 1.8 ? 0.08 : 0),
    advice: 'Priorité à la préservation du capital : forte probabilité, cote maîtrisée.',
  },
  'Équilibré': {
    riskLevel: 'moyen',
    maxSelections: 4,
    minProbability: 0.45,
    score: (candidate) =>
      candidate.probability * 0.7 + Math.min(0.3, Math.max(0, (candidate.odds - 1.4) / 5)),
    advice: 'Équilibre entre probabilité et valeur, sans surcharge du ticket.',
  },
  'Agressif': {
    riskLevel: 'élevé',
    maxSelections: 4,
    minProbability: 0.3,
    score: (candidate) => candidate.probability * 0.4 + candidate.odds * 0.16,
    advice: 'Recherche de valeur à cote plus élevée, tolérance au risque supérieure.',
  },
  'Spécialiste Buteurs': {
    riskLevel: 'moyen',
    maxSelections: 4,
    minProbability: 0.35,
    score: (candidate) => candidate.probability * 0.75 + (candidate.odds >= 1.6 ? 0.12 : 0),
    advice: 'Lecture offensive : buteurs, équipes qui marquent, xG et rythme.',
  },
  'Spécialiste Buts (+2,5 / BTTS)': {
    riskLevel: 'moyen',
    maxSelections: 4,
    minProbability: 0.35,
    score: (candidate) => candidate.probability * 0.8 + (candidate.odds >= 1.6 ? 0.12 : 0),
    advice: 'Concentration sur les totaux de buts (+2,5) et les deux équipes marquent.',
  },
  'Combinés': {
    riskLevel: 'moyen',
    maxSelections: 4,
    minProbability: 0.55,
    score: (candidate) => candidate.probability * 0.9 + (candidate.odds <= 1.9 ? 0.1 : 0),
    advice: 'Base de combiné : sélections solides, marchés complémentaires et corrélations évitées.',
  },
  'Paris Simples': {
    riskLevel: 'faible',
    maxSelections: 1,
    minProbability: 0.5,
    score: (candidate) => candidate.probability,
    advice: 'Une seule sélection claire par match, sans combinaison.',
  },
}

export function resolveProfile(profile) {
  const key = String(profile || '').trim()
  if (PROFILE_RULES[key]) return key
  const normalized = normalizeText(key)
  const found = Object.keys(PROFILE_RULES).find(
    (item) => normalizeText(item) === normalized,
  )
  return found || 'Équilibré'
}

const candidateFromMarket = (market, index = 0) => {
  let probability = Number(market?.p)
  if (market?.p === undefined || market?.p === null) {
    const rawProbability = Number(market?.probability)
    const rawConfidence = Number(market?.confidence)
    if (Number.isFinite(rawProbability)) {
      probability = rawProbability > 1 ? rawProbability / 100 : rawProbability
    } else if (Number.isFinite(rawConfidence)) {
      probability = rawConfidence > 1 ? rawConfidence / 100 : rawConfidence
    }
  }
  const safeProbability = clamp(Number.isFinite(probability) ? probability : 0, 0, 1)
  const rawOdds = Number(market?.odds ?? market?.calibratedOdds)
  const odds = Number.isFinite(rawOdds) && rawOdds > 1
    ? rawOdds
    : calibrateOdd(Math.max(0.05, safeProbability))
  return {
    id: market?.id || `profile-market-${index}`,
    market: market?.market || market?.marketLabel || 'Marché',
    selection: market?.selection || market?.label || market?.tip || 'Sélection',
    probability: safeProbability,
    confidence: Number.isFinite(Number(market?.confidence))
      ? Number(market.confidence)
      : Math.round(safeProbability * 100),
    odds: round2(odds),
  }
}

const candidatesFromPrediction = (prediction) => {
  if (!prediction) return []
  if (Array.isArray(prediction.topPicks) && prediction.topPicks.length) {
    return prediction.topPicks.map((pick, index) =>
      candidateFromMarket(
        {
          ...pick,
          probability: pick.p ?? pick.probability,
          odds: pick.odds ?? calibrateOdd(Number(pick.p) || 0.5),
          confidence: pick.conf ?? Math.round((Number(pick.p) || 0) * 100),
        },
        index,
      ),
    )
  }
  const result = prediction.result || prediction.primary || {}
  const dc = prediction.doubleChance || {}
  const goals = prediction.goals || {}
  const home = prediction.meta?.home || 'Domicile'
  const away = prediction.meta?.away || 'Extérieur'
  const raw = [
    { market: '1X2', selection: `Victoire ${home}`, p: result.home },
    { market: '1X2', selection: 'Match nul', p: result.draw },
    { market: '1X2', selection: `Victoire ${away}`, p: result.away },
    { market: 'Double chance', selection: '1X — domicile ou nul', p: dc['1X'] },
    { market: 'Double chance', selection: '12 — pas de nul', p: dc['12'] },
    { market: 'Double chance', selection: 'X2 — extérieur ou nul', p: dc.X2 },
    { market: 'Total buts', selection: 'Plus de 2,5 buts', p: goals.over25 },
    { market: 'Total buts', selection: 'Moins de 2,5 buts', p: goals.over25 != null ? 1 - goals.over25 : null },
    { market: 'BTTS', selection: 'Oui', p: goals.bttsYes },
    { market: 'BTTS', selection: 'Non', p: goals.bttsNo ?? (goals.bttsYes != null ? 1 - goals.bttsYes : null) },
  ]
  return raw
    .filter((item) => Number.isFinite(Number(item.p)) && Number(item.p) > 0)
    .map((item, index) => candidateFromMarket({ ...item, probability: item.p }, index))
}

/**
 * Recommandations filtrées et priorisées pour le profil actif.
 * Mise à jour pure et immédiate dès que le profil change.
 */
export function buildProfileRecommendations({
  prediction = null,
  profile = 'Équilibré',
  markets = null,
} = {}) {
  const activeProfile = resolveProfile(profile)
  const rules = PROFILE_RULES[activeProfile]
  const rawMarkets =
    Array.isArray(markets) && markets.length
      ? markets
      : candidatesFromPrediction(prediction)
  const candidates = (rawMarkets || []).map(candidateFromMarket)
  const deduped = []
  const seen = new Set()
  for (const candidate of candidates) {
    const key = `${normalizeText(candidate.market)}::${normalizeText(candidate.selection)}`
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(candidate)
  }

  const matcher = PROFILE_MATCHERS[activeProfile] || (() => true)
  let pool = deduped.filter((candidate) => matcher(candidate))
  if (!pool.length) pool = deduped
  let eligible = pool.filter((candidate) => candidate.probability >= rules.minProbability)
  if (!eligible.length) eligible = pool
  if (!eligible.length) eligible = deduped
  const ranked = [...eligible]
    .sort((a, b) => rules.score(b) - rules.score(a) || b.probability - a.probability)
    .slice(0, rules.maxSelections)

  const selections = ranked.map((candidate, index) => ({
    ...candidate,
    calibratedOdds: candidate.odds,
    probabilityPct: pct(candidate.probability),
    riskLevel: rules.riskLevel,
    profile: activeProfile,
    recommended: index === 0,
  }))
  const recommended = selections[0] || null

  return {
    profile: activeProfile,
    riskLevel: rules.riskLevel,
    advice: rules.advice,
    recommended,
    selections,
    totalMarkets: deduped.length,
    filteredCount: selections.length,
    reasoning: recommended
      ? `${activeProfile} : ${recommended.selection} (${recommended.market}) estimé à ${pct(recommended.probability)} % pour une cote 1xBet calibrée ${recommended.odds}.`
      : 'Aucun marché exploitable pour ce profil.',
  }
}

/** Lecture locale Forces/Faiblesses pour le repli IA Pro. */
export function buildLocalTeamsAnalysis({ prediction = null, context = {}, match = {} } = {}) {
  const home = prediction?.meta?.home || context?.home || match?.home || 'Domicile'
  const away = prediction?.meta?.away || context?.away || match?.away || 'Extérieur'
  const probs = prediction?.result || context?.probabilities || {}
  const expected = prediction?.expected || context?.expected || {}
  const goals = prediction?.goals || context?.goals || {}
  const limits = [
    ...(prediction?.limits || []),
    ...(context?.limits || []),
  ].filter(Boolean)
  const factors = [
    ...(prediction?.factors || []),
    ...(context?.factors || []),
  ]
    .map((factor) => (typeof factor === 'string' ? factor : factor?.text))
    .filter(Boolean)

  const homeP = Number(probs.home) || 0
  const awayP = Number(probs.away) || 0
  const homeGoals = Number(expected.homeGoals ?? expected.home)
  const awayGoals = Number(expected.awayGoals ?? expected.away)
  const btts = Number(goals.bttsYes)

  const homeStrengths = []
  const homeWeaknesses = []
  const awayStrengths = []
  const awayWeaknesses = []

  if (homeP > 0.5) homeStrengths.push(`Probabilité de victoire domicile estimée à ${pct(homeP)} %.`)
  if (Number.isFinite(homeGoals)) homeStrengths.push(`Projection offensive : ${fmt(homeGoals)} but attendu.`)
  if (Number.isFinite(btts) && btts > 0.55) homeStrengths.push(`Potentiel offensif des deux équipes (BTTS ${pct(btts)} %).`)
  if (!homeStrengths.length) homeStrengths.push(`Avantage du terrain et organisation à domicile à exploiter.`)
  if (awayP > 0.3) homeWeaknesses.push(`Adversaire capable de marquer : ${fmt(awayGoals)} but attendu pour ${away}.`)
  if (limits[0]) homeWeaknesses.push(String(limits[0]))
  if (!homeWeaknesses.length) homeWeaknesses.push('Forme récente et absences à surveiller avant le coup d’envoi.')

  if (awayP > 0.3) awayStrengths.push(`Probabilité de résultat positif extérieur estimée à ${pct(awayP + (Number(probs.draw) || 0))} %.`)
  if (Number.isFinite(awayGoals)) awayStrengths.push(`Capacité à marquer : ${fmt(awayGoals)} but attendu.`)
  if (Number.isFinite(btts) && btts > 0.5) awayStrengths.push(`Rythme de match favorable aux buts (BTTS ${pct(btts)} %).`)
  if (!awayStrengths.length) awayStrengths.push(`Organisation défensive et jeu de transition à surveiller.`)
  if (homeP > 0.55) awayWeaknesses.push(`Pression défensive attendue face à ${home} (${pct(homeP)} % de victoire domicile).`)
  if (factors[0]) awayWeaknesses.push(String(factors[0]))
  if (!awayWeaknesses.length) awayWeaknesses.push('Données de forme extérieure partielles.')

  return {
    home: { strengths: homeStrengths.slice(0, 4), weaknesses: homeWeaknesses.slice(0, 3) },
    away: { strengths: awayStrengths.slice(0, 4), weaknesses: awayWeaknesses.slice(0, 3) },
  }
}

export default buildProfileRecommendations

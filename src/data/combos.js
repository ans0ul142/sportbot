/**
 * ============================================================================
 *  COMBINÉS DU JOUR — 13 formules × 5 sports
 * ============================================================================
 *  Familles publiées chaque jour (identiques pour chaque sport) :
 *    10 classiques : ULTRA SAFE, SAFE, EQUILIBRE, AGRESSIF, DAILY COMBO,
 *                    MyCombi 1 → MyCombi 5
 *     3 premium IA : COMBINE IA, COUPON FUN, « BUTS / POINTS / SETS / JEUX MATCH »
 *
 *  Les combinés de football sont rédigés à la main (données historiques).
 *  Les combinés des 4 autres sports sont construits de façon déterministe à
 *  partir des marchés de `src/data/matches.js` : chaque sélection référence un
 *  match réel du jour, avec ses cotes et sa probabilité.
 * ============================================================================
 */
import { SPORT_IDS, totalComboLabel } from './sports.js'
import { matches } from './matches.js'
import { withCompetition } from '../lib/pickCompetition.js'

/** Apparence par famille de combiné (utilisée par les badges et les cartes). */
export const comboStyles = {
  'ultra-safe': {
    accent: '#2ECC71',
    glow: 'rgba(46,204,113,0.18)',
    icon: 'shield',
    label: 'ULTRA SAFE',
    description: '1 pari à la confiance maximale. Pour sécuriser un gain quotidien à faible risque.',
  },
  safe: {
    accent: '#2ECC71',
    glow: 'rgba(46,204,113,0.14)',
    icon: 'shield-check',
    label: 'SAFE',
    description: '2 paris combinés à haute probabilité. L’équilibre fiabilité / gain.',
  },
  equilibre: {
    accent: '#F2B01E',
    glow: 'rgba(242,176,30,0.16)',
    icon: 'scale',
    label: 'EQUILIBRE',
    description: 'Paris combinés à cote moyenne. Pour les amateurs de paris diversifiés.',
  },
  agressif: {
    accent: '#22C55E',
    glow: 'rgba(34,197,94,0.18)',
    icon: 'flame',
    label: 'AGRESSIF',
    description: 'Combinés à plus forte cote. Pour les gros gains potentiels.',
  },
  'daily-combo': {
    accent: '#16A34A',
    glow: 'rgba(22,163,74,0.2)',
    icon: 'dice',
    label: 'DAILY COMBO',
    description: 'Combiné à très forte cote. Le combo de la chance.',
  },
  mycombi: {
    accent: '#7C8CF8',
    glow: 'rgba(124,140,248,0.16)',
    icon: 'user',
    label: 'MYCOMBI',
    description: 'Combinés personnalisés selon le profil du match.',
  },
  ia: {
    accent: '#84CC16',
    glow: 'rgba(132,204,22,0.22)',
    icon: 'sparkles',
    label: 'IA PREMIUM',
    description: 'Sélections complémentaires générées par notre intelligence artificielle.',
  },
}

/* ==================================================== FOOTBALL (rédigé main) */

const FOOTBALL_COMBOS_RAW = [
  {
    id: 'ultra-safe',
    sport: 'football',
    label: 'ULTRA SAFE',
    styleKey: 'ultra-safe',
    tagline: 'Le pari de la journée, confiance maximale',
    confidence: 88,
    totalOdds: 1.45,
    status: 'won',
    stake: 5000,
    picks: [
      { matchId: 'm5', market: '1X2', selection: 'Paris SG', odds: 1.45, confidence: 88, status: 'won' },
    ],
  },
  {
    id: 'safe',
    sport: 'football',
    label: 'SAFE',
    styleKey: 'safe',
    tagline: 'Deux paris à haute probabilité',
    confidence: 79,
    totalOdds: 2.34,
    status: 'won',
    stake: 3000,
    picks: [
      { matchId: 'm2', market: '1X2', selection: 'Real Madrid', odds: 1.38, confidence: 82, status: 'won' },
      { matchId: 'm11', market: 'Over/Under 2.5', selection: '+2,5 buts', odds: 1.5, confidence: 76, status: 'won' },
    ],
  },
  {
    id: 'equilibre',
    sport: 'football',
    label: 'EQUILIBRE',
    styleKey: 'equilibre',
    tagline: 'Le bon compromis cote / sécurité',
    confidence: 71,
    totalOdds: 3.42,
    status: 'pending',
    stake: 3000,
    picks: [
      { matchId: 'm1', market: '1X2', selection: 'Arsenal', odds: 1.45, confidence: 78, status: 'pending' },
      { matchId: 'm4', market: 'Double chance', selection: 'Inter ou nul', odds: 1.24, confidence: 74, status: 'pending' },
      { matchId: 'm15', market: 'Les deux équipes marquent', selection: 'Oui', odds: 2.0, confidence: 63, status: 'pending' },
    ],
  },
  {
    id: 'agressif',
    sport: 'football',
    label: 'AGRESSIF',
    styleKey: 'agressif',
    tagline: 'Grosse cote, gros frisson',
    confidence: 54,
    totalOdds: 7.85,
    status: 'pending',
    stake: 2000,
    picks: [
      { matchId: 'm7', market: '1X2', selection: 'Flamengo', odds: 2.1, confidence: 58, status: 'pending' },
      { matchId: 'm8', market: 'Les deux équipes marquent', selection: 'Oui', odds: 2.1, confidence: 61, status: 'pending' },
      { matchId: 'm14', market: '1X2', selection: 'Inter Miami', odds: 2.2, confidence: 52, status: 'pending' },
    ],
  },
  {
    id: 'daily-combo',
    sport: 'football',
    label: 'DAILY COMBO',
    styleKey: 'daily-combo',
    tagline: 'Le coupon de la chance',
    confidence: 38,
    totalOdds: 18.4,
    status: 'pending',
    stake: 1000,
    picks: [
      { matchId: 'm13', market: '1X2', selection: 'America', odds: 2.05, confidence: 49, status: 'pending' },
      { matchId: 'm4', market: '1X2', selection: 'Inter Milan', odds: 1.82, confidence: 55, status: 'pending' },
      { matchId: 'm12', market: 'Les deux équipes marquent', selection: 'Non', odds: 2.5, confidence: 41, status: 'pending' },
      { matchId: 'm9', market: 'Double chance', selection: 'Cameroun ou nul', odds: 1.5, confidence: 62, status: 'pending' },
    ],
  },
  {
    id: 'mycombi-1',
    sport: 'football',
    label: 'MyCombi 1',
    styleKey: 'mycombi',
    tagline: 'Profil : match maîtrisé',
    confidence: 74,
    totalOdds: 2.88,
    status: 'pending',
    stake: 2500,
    picks: [
      { matchId: 'm1', market: 'Les deux équipes marquent', selection: 'Non', odds: 1.9, confidence: 68, status: 'pending' },
      { matchId: 'm2', market: 'Over/Under 2.5', selection: '+2,5 buts', odds: 1.65, confidence: 79, status: 'pending' },
    ],
  },
  {
    id: 'mycombi-2',
    sport: 'football',
    label: 'MyCombi 2',
    styleKey: 'mycombi',
    tagline: 'Profil : favori à domicile',
    confidence: 68,
    totalOdds: 3.15,
    status: 'pending',
    stake: 2000,
    picks: [
      { matchId: 'm5', market: 'Handicap', selection: 'Paris SG -1', odds: 1.75, confidence: 66, status: 'pending' },
      { matchId: 'm11', market: '1X2', selection: 'PSV Eindhoven', odds: 1.8, confidence: 70, status: 'pending' },
    ],
  },
  {
    id: 'mycombi-3',
    sport: 'football',
    label: 'MyCombi 3',
    styleKey: 'mycombi',
    tagline: 'Profil : buts attendus',
    confidence: 63,
    totalOdds: 4.1,
    status: 'pending',
    stake: 1500,
    picks: [
      { matchId: 'm3', market: 'Over/Under 3.5', selection: '+3,5 buts', odds: 2.05, confidence: 58, status: 'pending' },
      { matchId: 'm10', market: 'Les deux équipes marquent', selection: 'Oui', odds: 2.0, confidence: 67, status: 'pending' },
    ],
  },
  {
    id: 'mycombi-4',
    sport: 'football',
    label: 'MyCombi 4',
    styleKey: 'mycombi',
    tagline: 'Profil : outsider solide',
    confidence: 57,
    totalOdds: 5.6,
    status: 'pending',
    stake: 1500,
    picks: [
      { matchId: 'm8', market: 'Double chance', selection: "Côte d'Ivoire ou nul", odds: 1.4, confidence: 72, status: 'pending' },
      { matchId: 'm7', market: 'Les deux équipes marquent', selection: 'Oui', odds: 2.0, confidence: 60, status: 'pending' },
      { matchId: 'm14', market: 'Over/Under 2.5', selection: '+2,5 buts', odds: 2.0, confidence: 55, status: 'pending' },
    ],
  },
  {
    id: 'mycombi-5',
    sport: 'football',
    label: 'MyCombi 5',
    styleKey: 'mycombi',
    tagline: 'Profil : value betting pure',
    confidence: 49,
    totalOdds: 9.25,
    status: 'pending',
    stake: 1000,
    picks: [
      { matchId: 'm12', market: '1X2', selection: 'Benfica', odds: 2.3, confidence: 47, status: 'pending' },
      { matchId: 'm15', market: 'Double chance', selection: 'Napoli ou nul', odds: 1.55, confidence: 64, status: 'pending' },
      { matchId: 'm13', market: 'Les deux équipes marquent', selection: 'Oui', odds: 2.6, confidence: 52, status: 'pending' },
    ],
  },
  {
    id: 'combine-ia',
    sport: 'football',
    label: 'COMBINE IA',
    styleKey: 'ia',
    tagline: 'Sélection algorithmique premium',
    confidence: 81,
    totalOdds: 2.62,
    status: 'pending',
    stake: 4000,
    picks: [
      { matchId: 'm6', market: 'Double chance', selection: 'Manchester City ou nul', odds: 1.22, confidence: 84, status: 'pending' },
      { matchId: 'm1', market: 'Over/Under 2.5', selection: '+2,5 buts', odds: 1.72, confidence: 76, status: 'pending' },
      { matchId: 'm4', market: 'Double chance', selection: 'Inter ou nul', odds: 1.24, confidence: 79, status: 'pending' },
    ],
  },
  {
    id: 'coupon-fun',
    sport: 'football',
    label: 'COUPON FUN',
    styleKey: 'ia',
    tagline: 'Le fun coupon : petit prix, grosse cote',
    confidence: 33,
    totalOdds: 26.5,
    status: 'pending',
    stake: 500,
    picks: [
      { matchId: 'm9', market: 'Score exact', selection: '1-1', odds: 6.0, confidence: 28, status: 'pending' },
      { matchId: 'm12', market: 'Score exact', selection: '0-0', odds: 7.5, confidence: 24, status: 'pending' },
      { matchId: 'm7', market: 'Mi-temps / Fin', selection: 'Nul / Flamengo', odds: 4.8, confidence: 31, status: 'pending' },
    ],
  },
  {
    id: 'buts-match',
    sport: 'football',
    label: 'BUTS MATCH',
    styleKey: 'ia',
    tagline: 'Marché des buts, sur mesure',
    confidence: 76,
    totalOdds: 2.05,
    status: 'pending',
    stake: 3000,
    picks: [
      { matchId: 'm2', market: 'Over/Under 2.5', selection: '+2,5 buts', odds: 1.65, confidence: 80, status: 'pending' },
      { matchId: 'm11', market: 'Les deux équipes marquent', selection: 'Oui', odds: 1.6, confidence: 74, status: 'pending' },
    ],
  },
]

/**
 * Rend chaque combiné mathématiquement cohérent :
 * cote totale = produit des cotes des sélections, confiance = moyenne des sélections.
 */
function harmonise(combo) {
  const totalOdds = Number(
    combo.picks.reduce((acc, pick) => acc * Number(pick.odds), 1).toFixed(2),
  )
  const confidence = Math.round(
    combo.picks.reduce((acc, pick) => acc + pick.confidence, 0) / Math.max(combo.picks.length, 1),
  )
  return { ...combo, totalOdds, confidence }
}

const FOOTBALL_COMBOS = FOOTBALL_COMBOS_RAW.map(harmonise)

/* ============================================ AUTRES SPORTS (construction) */

const byProbability = (a, b) => b.probability - a.probability
const byOdds = (a, b) => b.odds - a.odds
const byEdge = (a, b) => b.probability * 100 + b.aiEdge - (a.probability * 100 + a.aiEdge)
const byMidProbability = (a, b) =>
  Math.abs(a.probability - 0.6) - Math.abs(b.probability - 0.6)

/** Sélectionne `count` marchés sur des matchs distincts (pas de corrélation). */
function pickDistinct(entries, count, score, filter = () => true) {
  const used = new Set()
  const out = []
  for (const entry of [...entries].filter(filter).sort(score)) {
    if (out.length >= count) break
    if (used.has(entry.matchId)) continue
    used.add(entry.matchId)
    out.push(entry)
  }
  return out
}

/** Comme `pickDistinct`, mais retombe sur tous les marchés si le filtre est trop strict. */
const pickBy = (filter, score, count) => (entries) => {
  const picked = pickDistinct(entries, count, score, filter)
  return picked.length ? picked : pickDistinct(entries, count, score)
}

const GENERATED_FAMILIES = [
  {
    id: 'ultra-safe',
    label: 'ULTRA SAFE',
    styleKey: 'ultra-safe',
    tagline: 'Le pari de la journée, confiance maximale',
    stake: 5000,
    select: pickBy(() => true, byProbability, 1),
  },
  {
    id: 'safe',
    label: 'SAFE',
    styleKey: 'safe',
    tagline: 'Deux paris à haute probabilité',
    stake: 3000,
    select: pickBy(() => true, byProbability, 2),
  },
  {
    id: 'equilibre',
    label: 'EQUILIBRE',
    styleKey: 'equilibre',
    tagline: 'Le bon compromis cote / sécurité',
    stake: 3000,
    select: pickBy((e) => e.probability >= 0.42 && e.probability <= 0.72, byMidProbability, 3),
  },
  {
    id: 'agressif',
    label: 'AGRESSIF',
    styleKey: 'agressif',
    tagline: 'Grosse cote, gros frisson',
    stake: 2000,
    select: pickBy((e) => e.odds >= 1.9, byProbability, 3),
  },
  {
    id: 'daily-combo',
    label: 'DAILY COMBO',
    styleKey: 'daily-combo',
    tagline: 'Le coupon de la chance',
    stake: 1000,
    select: pickBy(() => true, byOdds, 4),
  },
  {
    id: 'mycombi-1',
    label: 'MyCombi 1',
    styleKey: 'mycombi',
    tagline: 'Profil : match maîtrisé',
    stake: 2500,
    select: pickBy((e) => e.kind === 'winner', byProbability, 2),
  },
  {
    id: 'mycombi-2',
    label: 'MyCombi 2',
    styleKey: 'mycombi',
    tagline: 'Profil : favori à domicile',
    stake: 2000,
    select: pickBy((e) => e.kind === 'handicap', byProbability, 2),
  },
  {
    id: 'mycombi-3',
    label: 'MyCombi 3',
    styleKey: 'mycombi',
    tagline: 'Profil : rythme et total',
    stake: 1500,
    select: pickBy((e) => e.kind === 'total', byProbability, 3),
  },
  {
    id: 'mycombi-4',
    label: 'MyCombi 4',
    styleKey: 'mycombi',
    tagline: 'Profil : outsider solide',
    stake: 1500,
    select: pickBy((e) => e.odds >= 1.55 && e.odds <= 2.2, byProbability, 3),
  },
  {
    id: 'mycombi-5',
    label: 'MyCombi 5',
    styleKey: 'mycombi',
    tagline: 'Profil : value betting pure',
    stake: 1000,
    select: pickBy((e) => e.probability <= 0.55, byOdds, 3),
  },
  {
    id: 'combine-ia',
    label: 'COMBINE IA',
    styleKey: 'ia',
    tagline: 'Sélection algorithmique premium',
    stake: 4000,
    select: pickBy(() => true, byEdge, 3),
  },
  {
    id: 'coupon-fun',
    label: 'COUPON FUN',
    styleKey: 'ia',
    tagline: 'Le fun coupon : petit prix, grosse cote',
    stake: 500,
    select: pickBy((e) => e.kind === 'exact', byOdds, 3),
  },
  {
    id: 'total-match',
    label: null, // remplacé par totalComboLabel(sport)
    styleKey: 'ia',
    tagline: 'Le marché du total, sur mesure',
    stake: 3000,
    select: pickBy((e) => e.kind === 'total', byProbability, 2),
  },
]

/** Tous les marchés des matchs à venir d'un sport, aplatis. */
function marketEntries(sportId) {
  return matches
    .filter((m) => m.sport === sportId && m.status !== 'finished')
    .flatMap((match) =>
      (match.markets || []).map((market) => ({
        ...market,
        matchId: match.id,
        aiEdge: match.aiEdge || 0,
      })),
    )
}

function buildCombo(sportId, family) {
  const entries = marketEntries(sportId)
  let picked = family.select(entries)
  if (!picked.length) picked = pickDistinct(entries, Math.min(2, family.amount || 1), byProbability)

  const picks = picked.map((entry) => ({
    matchId: entry.matchId,
    market: entry.market,
    selection: entry.selection,
    odds: Number(entry.odds),
    confidence: Math.round(entry.probability * 100),
    status: 'pending',
  }))

  const totalOdds = Number(
    picks.reduce((acc, pick) => acc * pick.odds, 1).toFixed(2),
  )
  const confidence = Math.round(
    picks.reduce((acc, pick) => acc + pick.confidence, 0) / Math.max(picks.length, 1),
  )

  return {
    id: `${sportId}-${family.id}`,
    sport: sportId,
    label: family.label || totalComboLabel(sportId),
    styleKey: family.styleKey,
    tagline: family.tagline,
    confidence,
    totalOdds,
    status: 'pending',
    stake: family.stake,
    picks,
  }
}

/** Les 13 combinés d'un sport donné. */
const enrichCombo = (combo) => ({
  ...combo,
  picks: (combo.picks || []).map(withCompetition),
})

export const combosForSport = (sportId) =>
  (sportId === 'football'
    ? FOOTBALL_COMBOS
    : GENERATED_FAMILIES.map((family) => buildCombo(sportId, family))
  ).map(enrichCombo)

export const combos = SPORT_IDS.flatMap((sportId) => combosForSport(sportId))

export const comboById = (id) => combos.find((c) => c.id === id)

export const combosBySport = (sportId) => combos.filter((c) => c.sport === sportId)

export { FOOTBALL_COMBOS }

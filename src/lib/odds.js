/**
 * Cotes multi-bookmakers : références 1xBet / Betclic + consensus marché.
 * Les cotes sont calibrées depuis la probabilité IA, ou comparées aux cotes
 * réellement présentes dans les flux ESPN quand elles existent.
 */
export const BOOKMAKER_REFERENCES = {
  oneXBet: { label: '1xBet', margin: 0.045, url: 'https://1xbet.ci' },
  betclic: { label: 'Betclic', margin: 0.075, url: 'https://betclic.ci' },
}

/** Marges 1xBet par type de marché. */
export const ONE_XBET_MARGINS = {
  main: 0.045, // 1N2, Double chance, Totaux, BTTS
  stats: 0.065, // Touches, Tirs cadrés, Dégagements, Mi-temps
  exact: 0.085, // Scores exacts
}
export const MIN_ONE_XBET_ODDS = 1.45

/** Détermine la marge 1xBet adaptée au libellé du marché. */
export function oneXBetMarketMargin(market = '') {
  const text = String(market || '').toLowerCase()
  if (/score exact|score dans chaque|tableau.*0-0/.test(text)) return ONE_XBET_MARGINS.exact
  if (/touches|tirs|dégagement|degage|mi-temps|mi temps|1re|2e|but dans chaque|nul au moins|équipe.*\+1,5/.test(text)) {
    return ONE_XBET_MARGINS.stats
  }
  return ONE_XBET_MARGINS.main
}

const round2 = (value) => Math.round(Number(value) * 100) / 100

/** Cote bookmaker à partir d'une probabilité et d'une marge. */
export function referenceOdd(probability, margin = ONE_XBET_MARGINS.main, { min = MIN_ONE_XBET_ODDS } = {}) {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0.001) return 1000
  const raw = (1 - Number(margin || 0)) / Math.min(p, 0.999)
  return Math.max(min, round2(raw))
}

export function impliedProbability(odd) {
  const value = Number(odd)
  return Number.isFinite(value) && value > 1 ? 1 / value : null
}

/**
 * Comparaison transparente pour une sélection.
 * `marketOdd` correspond à la cote réellement relevée (ESPN) si disponible.
 */
export function buildOddsComparison({
  probability,
  marketOdd = null,
  source = 'Calibration statistique',
  observedAt = new Date(),
  market = '',
  selection = '',
  // Plancher propre à la Stratégie ; les combinés passent 1.01 (cote réaliste).
  minOdds = MIN_ONE_XBET_ODDS,
} = {}) {
  const p = Number(probability)
  const probabilityPct = Number.isFinite(p) ? Math.round(Math.max(0, Math.min(1, p)) * 100) : null
  const oneXBet = referenceOdd(p, oneXBetMarketMargin(market), { min: minOdds })
  const betclic = referenceOdd(p, BOOKMAKER_REFERENCES.betclic.margin, { min: 1.01 })
  const marketOdds =
    Number.isFinite(Number(marketOdd)) && Number(marketOdd) > 1
      ? round2(Number(marketOdd))
      : round2((oneXBet + betclic) / 2)

  const timestamp = observedAt instanceof Date ? observedAt : new Date(observedAt)
  const time = Number.isNaN(timestamp.getTime())
    ? '—'
    : timestamp.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

  const explanation =
    selection && marketOdds
      ? `${selection} retenu car la probabilité IA de ${probabilityPct ?? '—'} % offre une cote de marché de ${marketOdds.toFixed(2)}.`
      : `Sélection retenue pour sa probabilité IA et sa cote de marché, au-dessus de la cote minimale du combiné.`

  return {
    oneXBet,
    betclic,
    market: marketOdds,
    consensus: round2((oneXBet + betclic + marketOdds) / 3),
    probability: probabilityPct,
    source,
    observedAt: timestamp.toISOString(),
    observedTime: time,
    explanation,
    marketLabel: market,
  }
}

/** Texte court prêt à afficher : 1xBet ~1.68 · Betclic ~1.62 · IA 64 %. */
export function formatOddsComparison(comparison) {
  if (!comparison) return ''
  return `1xBet ~${comparison.oneXBet} · Betclic ~${comparison.betclic} · IA ${comparison.probability ?? '—'} %`
}

/** Variante 100 % 1xBet pour l'onglet Stratégie. */
export function formatOneXBetComparison(comparison) {
  if (!comparison) return ''
  return `1xBet ~${comparison.oneXBet} · IA ${comparison.probability ?? '—'} %`
}

/** Explication lisible d'une sélection. */
export function explainSelection({ market = '', selection = '', comparison } = {}) {
  if (comparison?.explanation) return comparison.explanation
  return `${selection || market || 'Cette sélection'} est retenue pour sa probabilité et sa cote favorable dans le combiné.`
}

/** Cote totale exacte d'un combiné : produit des cotes des sélections. */
export function comboTotalOdds(combo, fallback = 0) {
  const picks = Array.isArray(combo?.picks) ? combo.picks : []
  if (!picks.length) return Number(combo?.totalOdds ?? fallback) || 0
  const product = picks.reduce((acc, pick) => acc * (Number(pick?.odds) || 1), 1)
  return Number(product.toFixed(2))
}

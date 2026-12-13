/**
 * Cotes multi-bookmakers : références 1xBet / Betclic + consensus marché.
 * Les cotes sont calibrées depuis la probabilité IA, ou comparées aux cotes
 * réellement présentes dans les flux ESPN quand elles existent.
 */
export const BOOKMAKER_REFERENCES = {
  oneXBet: { label: '1xBet', margin: 0.055, url: 'https://1xbet.ci' },
  betclic: { label: 'Betclic', margin: 0.075, url: 'https://betclic.ci' },
}

const round2 = (value) => Math.round(Number(value) * 100) / 100

/** Cote bookmaker à partir d'une probabilité et d'une marge. */
export function referenceOdd(probability, margin) {
  const p = Number(probability)
  if (!Number.isFinite(p) || p <= 0.001) return 1000
  return Math.max(1.01, round2((1 - margin) / Math.min(p, 0.999)))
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
} = {}) {
  const p = Number(probability)
  const probabilityPct = Number.isFinite(p) ? Math.round(Math.max(0, Math.min(1, p)) * 100) : null
  const oneXBet = referenceOdd(p, BOOKMAKER_REFERENCES.oneXBet.margin)
  const betclic = referenceOdd(p, BOOKMAKER_REFERENCES.betclic.margin)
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

/** Explication lisible d'une sélection. */
export function explainSelection({ market = '', selection = '', comparison } = {}) {
  if (comparison?.explanation) return comparison.explanation
  return `${selection || market || 'Cette sélection'} est retenue pour sa probabilité et sa cote favorable dans le combiné.`
}

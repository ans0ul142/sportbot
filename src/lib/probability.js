/** Helpers d'affichage des probabilités estimées et des cotes 1xBet. */

const clampPct = (value) => Math.max(0, Math.min(100, Math.round(Number(value) || 0)))

/**
 * Probabilité lisible : accepte 0–1, 0–100 et les champs hérités.
 * Retourne un entier 0–100 ou null.
 */
export function probabilityPctOf(pick = {}) {
  const candidates = [
    pick?.oddsComparison?.probability,
    pick?.probabilityPct,
    pick?.probability,
    pick?.p,
    pick?.successRate,
    pick?.confidence,
  ]
  for (const value of candidates) {
    if (value === null || value === undefined || value === '') continue
    const number = Number(value)
    if (!Number.isFinite(number) || number <= 0) continue
    return clampPct(number <= 1 ? number * 100 : number)
  }
  return null
}

/** Cote 1xBet de référence (secondaire par rapport à la probabilité). */
export function oneXBetOddOf(pick = {}) {
  const candidates = [pick?.oddsComparison?.oneXBet, pick?.odds, pick?.calibratedOdds, pick?.marketOdd]
  for (const value of candidates) {
    const number = Number(value)
    if (Number.isFinite(number) && number > 1) return number
  }
  return null
}

/** Libellé prêt à partager : « 78 % » ou null. */
export function probabilityLabel(pick = {}) {
  const value = probabilityPctOf(pick)
  return value === null ? null : `${value} %`
}

export default { probabilityPctOf, oneXBetOddOf, probabilityLabel }

/**
 * Cote minimum des règles de la Stratégie, sur vraies statistiques uniquement.
 *
 *  1. probabilité brute de la règle (buts, corners, fautes, tirs cadrés attendus) ;
 *  2. correction par règle, apprise sur les matchs déjà rejoués ;
 *  3. cote minimum = 1 / probabilité, plus 5 % de sécurité.
 *
 * Touches et dégagements : aucune source ne les mesure, donc pas de cote minimum.
 */
import { negBinomialPmf, overUnder } from './prediction.js'

/** Marge de sécurité : une cote juste au seuil ne rapporte rien. */
export const SAFETY_MARGIN = 0.05

export const UNVERIFIED_CODES = ['3.1', '4.1', '4.3']

const MAX_COUNT = 40

/** Chance que l'équipe attendue à `mine` fasse strictement plus que l'autre. */
export function moreThanProbability(mine, other, dispersion = 1) {
  let total = 0
  let below = 0 // P(autre < k)
  for (let k = 0; k <= MAX_COUNT; k++) {
    total += negBinomialPmf(k, mine, dispersion) * below
    below += negBinomialPmf(k, other, dispersion)
  }
  return total
}

/** Probabilité avant correction ; null si la statistique n'existe pas. */
export function rawRuleProbability(signal, prediction) {
  const code = signal?.code
  if (!code || UNVERIFIED_CODES.includes(code)) return null
  const volumes = prediction?.volumes || {}
  if (code === '3.2' || code === '3.3') {
    const volume = code === '3.2' ? volumes.fouls : volumes.corners
    const [, side, line] = String(signal.selection).match(/(Plus|Moins) de \(([\d.]+)\)/) || []
    if (!volume || !line) return null
    const { over, under } = overUnder(volume.total, Number(line), volume.dispersion)
    return side === 'Plus' ? over : under
  }
  if (code === '4.2') {
    const volume = volumes.onTarget
    if (!volume) return null
    return signal.selection === 'V1'
      ? moreThanProbability(volume.home, volume.away, volume.dispersion)
      : moreThanProbability(volume.away, volume.home, volume.dispersion)
  }
  return Number(signal.successRate) / 100
}

/**
 * Correction [a, b] : logit(p corrigée) = a + b × logit(p brute), et nombre de
 * matchs rejoués où la règle s'est déclenchée (13 championnats, oct. 2024 à
 * déc. 2026, prévisions faites uniquement avec les matchs précédents).
 * La règle 1.1 ne s'est jamais déclenchée : pas de correction, pas de cote.
 */
export const RULE_CALIBRATION = {
  1.2: { a: -0.226, b: 0.788, sample: 91 },
  1.3: { a: 0.251, b: 0.73, sample: 3818 },
  1.4: { a: -1.179, b: 1.196, sample: 164 },
  1.5: { a: -0.398, b: 0.675, sample: 80 },
  2.1: { a: 0.284, b: 0.814, sample: 4183 },
  2.2: { a: -0.021, b: 1.058, sample: 867 },
  2.3: { a: 0.047, b: 0.604, sample: 6550 },
  3.2: { a: -0.027, b: 1.14, sample: 2196 },
  3.3: { a: -0.105, b: 0.953, sample: 1504 },
  4.2: { a: 0.133, b: 0.836, sample: 8584 },
}

/** Sous ce nombre de matchs rejoués, la cote minimum est affichée avec réserve. */
export const SOLID_SAMPLE = 150

/** Plus petite cote à accepter, arrondie au centième supérieur. */
export const minimumOdds = (probability) =>
  Math.ceil(((1 + SAFETY_MARGIN) / probability) * 100 - 1e-9) / 100

/** { probability, minOdds, sample, solid } ou null quand rien n'est vérifiable. */
export function ruleValue(signal, prediction) {
  const calibration = RULE_CALIBRATION[signal?.code]
  const raw = rawRuleProbability(signal, prediction)
  if (!calibration || raw === null || !Number.isFinite(raw)) return null
  const p = Math.min(0.98, Math.max(0.02, raw))
  const probability = 1 / (1 + Math.exp(-(calibration.a + calibration.b * Math.log(p / (1 - p)))))
  return {
    probability,
    minOdds: minimumOdds(probability),
    sample: calibration.sample,
    solid: calibration.sample >= SOLID_SAMPLE,
  }
}

/** Cote saisie (« 1,45 » ou « 1.45 ») ; null si illisible. */
export function parseOdds(value) {
  const odds = Number(String(value ?? '').trim().replace(',', '.'))
  return Number.isFinite(odds) && odds > 1 && odds < 1000 ? odds : null
}

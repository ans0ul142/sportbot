/**
 * ============================================================================
 *  MOTEUR D'ANALYSE MULTI-SPORT
 * ============================================================================
 *  Chaque discipline a son propre modèle et ses propres marchés :
 *
 *    · Basketball    → points (total, équipe), marge, quart-temps, mi-temps
 *    · Volleyball    → sets (3-0 … 0-3), total de sets, total de points
 *    · Tennis        → sets, total de jeux, tie-break, handicap de sets
 *    · Hockey        → buts, 1X2 temps réglementaire, périodes, prolongation
 *    · Football      → non traité ici : `predictMatch` (src/lib/prediction.js)
 *
 *  Sortie normalisée, prête à afficher :
 *    { sport, meta, result, expected, sections, topPicks, factors, limits,
 *      confidence, brief }
 *
 *  Toutes les fonctions sont pures (mêmes entrées → mêmes sorties), ce qui
 *  permet de les tester sans navigateur.
 * ============================================================================
 */
import { scoreMatrix, marketsFromMatrix } from './prediction.js'

/* ------------------------------------------------------------------ maths */

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

const toNumber = (value, fallback) => {
  if (value === '' || value === null || value === undefined) return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/** Approximation d'Abramowitz-Stegun de la fonction d'erreur. */
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x)
  return x >= 0 ? y : -y
}

/** Fonction de répartition de la loi normale centrée réduite. */
const phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2))

/** P(X > line) pour X ~ N(mu, sigma). */
const normalOver = (mu, sigma, line) => clamp(1 - phi((line - mu) / Math.max(sigma, 0.001)), 0.02, 0.98)

const logistic = (x) => 1 / (1 + Math.exp(-x))

/** Ligne « x.5 » juste au-dessus d'une valeur. */
const halfLine = (value) => Math.floor(value) + 0.5

const avg = (...values) => values.reduce((a, b) => a + b, 0) / values.length

/* -------------------------------------------------------------- utilitaires */

const ABSENCE_WEIGHT = { aucune: 0, un: 0.05, plusieurs: 0.12 }

const absenceFactor = (value) => 1 - (ABSENCE_WEIGHT[value] ?? 0)

const probRow = (label, value, p) => ({ kind: 'prob', label, value, p: clamp(p, 0.01, 0.99) })

const ouRow = (label, line, over, under, unit) => ({
  kind: 'ou',
  label,
  line,
  over: clamp(over, 0.01, 0.99),
  under: clamp(under, 0.01, 0.99),
  unit,
})

/**
 * Lignes de total autour d'une moyenne : `normalOver` pour chaque ligne.
 * `offsets` sont exprimés dans l'unité du sport.
 */
function totalRows(label, mu, sigma, offsets, unit) {
  return offsets.map((offset) => {
    const line = halfLine(mu + offset)
    const over = normalOver(mu, sigma, line)
    return ouRow(label, line, over, 1 - over, unit)
  })
}

/** Part des statistiques réellement renseignées (0 → 1). */
function completeness(stats, keys) {
  let provided = 0
  let expected = 0
  for (const side of ['home', 'away']) {
    const block = stats?.[side] || {}
    for (const key of keys) {
      expected++
      const value = block[key]
      if (value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value))) {
        provided++
      }
    }
  }
  return expected === 0 ? 0 : provided / expected
}

/** Confiance d'une famille de marchés : données + écart à 50 %. */
function sectionConfidence(rows, dataScore, penalty = 0) {
  const best = Math.max(
    ...rows.map((row) => (row.kind === 'ou' ? Math.max(row.over, row.under) : row.p)),
  )
  const edge = Math.abs(best - 0.5) * 2
  return Math.round(clamp(33 + 34 * dataScore + 22 * edge - penalty, 22, 92))
}

/** Meilleures sélections : une par famille, triées par probabilité × confiance. */
function buildTopPicks(sections) {
  const picks = []

  for (const section of sections) {
    const candidates = []
    for (const row of section.rows) {
      if (row.kind === 'prob') {
        if (row.p >= 0.5) {
          candidates.push({
            market: section.pickLabel || section.title,
            selection: row.value ? `${row.label} (${row.value})` : row.label,
            p: row.p,
            conf: section.confidence,
          })
        }
      } else {
        const overFirst = row.over >= row.under
        candidates.push({
          market: section.pickLabel || section.title,
          selection: `${overFirst ? 'Plus' : 'Moins'} de ${row.line} ${row.unit || ''}`.trim(),
          p: overFirst ? row.over : row.under,
          conf: section.confidence,
        })
      }
    }
    if (!candidates.length) continue
    candidates.sort((a, b) => b.p - a.p)
    if (candidates[0].conf >= 45) picks.push(candidates[0])
  }

  return picks
    .sort((a, b) => b.p * b.conf - a.p * a.conf)
    .slice(0, 3)
    .map((pick) => ({ ...pick, odds: Number((1 / Math.max(pick.p, 0.02)).toFixed(2)) }))
}

/* ============================================================== BASKETBALL */

const BASKETBALL_DEFAULTS = {
  pointsFor: 110,
  pointsAgainst: 110,
  pace: 100,
  rebounds: 44,
  assists: 25,
}

const BASKETBALL_KEYS = ['pointsFor', 'pointsAgainst', 'pace', 'rebounds', 'assists']

function basketball(input) {
  const { teams, stats, absences = {} } = input
  const H = { ...BASKETBALL_DEFAULTS, ...pickNumbers(stats?.home, BASKETBALL_KEYS) }
  const A = { ...BASKETBALL_DEFAULTS, ...pickNumbers(stats?.away, BASKETBALL_KEYS) }
  const dataScore = completeness(stats, BASKETBALL_KEYS)

  const absH = absenceFactor(absences.home)
  const absA = absenceFactor(absences.away)
  const paceFactor = clamp(((H.pace + A.pace) / 2) / 100, 0.9, 1.12)
  const LEAGUE = 108
  const SHRINK = 0.9

  let muH =
    LEAGUE *
    Math.pow(H.pointsFor / LEAGUE, SHRINK) *
    Math.pow(A.pointsAgainst / LEAGUE, SHRINK) *
    paceFactor *
    1.02 *
    (1 - 0.55 * (1 - absH)) *
    (1 + 0.35 * (1 - absA))
  let muA =
    LEAGUE *
    Math.pow(A.pointsFor / LEAGUE, SHRINK) *
    Math.pow(H.pointsAgainst / LEAGUE, SHRINK) *
    paceFactor *
    0.99 *
    (1 - 0.55 * (1 - absA)) *
    (1 + 0.35 * (1 - absH))

  muH = clamp(muH, 82, 138)
  muA = clamp(muA, 82, 138)

  const total = muH + muA
  const sigmaTotal = Math.max(9, total * 0.052)
  const margin = muH - muA
  const sigmaMargin = Math.max(8.5, total * 0.048)

  const pHome = clamp(phi(margin / sigmaMargin), 0.05, 0.95)
  const spread = Math.max(1.5, Math.round(Math.abs(margin)) - 0.5)
  const favourite = margin >= 0 ? teams.home : teams.away
  const coverProbability = margin >= 0
    ? clamp(phi((margin - spread) / sigmaMargin), 0.05, 0.95)
    : 1 - clamp(phi((-margin - spread) / sigmaMargin), 0.05, 0.95)

  const halfMargin = margin * 0.49
  const halfLead = clamp(phi(halfMargin / (sigmaMargin * 0.72)), 0.05, 0.95)
  const q1Total = total * 0.245
  const q1Sigma = Math.max(4.5, sigmaTotal * 0.55)

  const exactBuckets = [
    { label: 'Écart de 0 à 4 pts', z: 4.5 },
    { label: `${favourite} par 5 à 9 pts`, low: 4.5, high: 9.5 },
    { label: `${favourite} par 10 à 14 pts`, low: 9.5, high: 14.5 },
    { label: `${favourite} par 15 pts ou plus`, high: 14.5 },
  ].map((bucket, i) => {
    let p
    if (i === 0) p = phi((bucket.z - Math.abs(margin)) / sigmaMargin)
    else if (i === 3) p = 1 - phi((bucket.high - Math.abs(margin)) / sigmaMargin)
    else p = phi((bucket.high - Math.abs(margin)) / sigmaMargin) - phi((bucket.low - Math.abs(margin)) / sigmaMargin)
    return probRow(bucket.label, '', p)
  })

  const sections = [
    {
      key: 'winner',
      icon: 'trophy',
      title: 'Vainqueur & handicap points',
      subtitle: 'moneyline · spread',
      pickLabel: 'Vainqueur',
      rows: [
        probRow(`${teams.home} gagne`, '1', pHome),
        probRow(`${teams.away} gagne`, '2', 1 - pHome),
        probRow(`Handicap ${favourite} -${spread}`, `-${spread}`, coverProbability),
        probRow(`Handicap ${favourite === teams.home ? teams.away : teams.home} +${spread}`, `+${spread}`, 1 - coverProbability),
      ],
    },
    {
      key: 'total',
      icon: 'activity',
      title: 'Total points',
      subtitle: `${muH.toFixed(1)} – ${muA.toFixed(1)} projeté`,
      pickLabel: 'Total points',
      rows: [
        ...totalRows('Total points', total, sigmaTotal, [-8, 0, 8], 'pts'),
        probRow(`${teams.home} plus de ${halfLine(muH + 2)} pts`, '', normalOver(muH, sigmaTotal * 0.72, halfLine(muH + 2))),
        probRow(`${teams.away} plus de ${halfLine(muA - 2)} pts`, '', normalOver(muA, sigmaTotal * 0.72, halfLine(muA - 2))),
      ],
    },
    {
      key: 'periods',
      icon: 'clock',
      title: 'Mi-temps & quart-temps',
      subtitle: 'rythme du match',
      pickLabel: 'Mi-temps',
      rows: [
        probRow(`${teams.home} mène à la mi-temps`, 'MT', halfLead),
        probRow(`${teams.away} mène à la mi-temps`, 'MT', 1 - halfLead),
        ouRow('Total 1er quart-temps', halfLine(q1Total), normalOver(q1Total, q1Sigma, halfLine(q1Total)), 1 - normalOver(q1Total, q1Sigma, halfLine(q1Total)), 'pts'),
        ouRow('Total 1re mi-temps', halfLine(total * 0.49), normalOver(total * 0.49, sigmaTotal * 0.7, halfLine(total * 0.49)), 1 - normalOver(total * 0.49, sigmaTotal * 0.7, halfLine(total * 0.49)), 'pts'),
      ],
    },
    {
      key: 'margin',
      icon: 'target',
      title: 'Écart final',
      subtitle: 'marge de victoire',
      pickLabel: 'Écart',
      rows: exactBuckets,
    },
  ]

  const factors = [
    { type: margin >= 0 ? 'plus' : 'minus', text: `${favourite} part favori avec ${(Math.abs(margin)).toFixed(1)} point(s) de marge projetée.` },
    { type: 'info', text: `Rythme combiné : ${((H.pace + A.pace) / 2).toFixed(0)} possessions / 48 min — un rythme élevé pousse le total vers le haut.` },
    ...(absences.home && absences.home !== 'aucune'
      ? [{ type: 'minus', text: `${teams.home} privé de ${absences.home === 'un' ? 'un titulaire' : 'plusieurs titulaires'} : production offensive réduite.` }]
      : []),
    ...(absences.away && absences.away !== 'aucune'
      ? [{ type: 'minus', text: `${teams.away} privé de ${absences.away === 'un' ? 'un titulaire' : 'plusieurs titulaires'} : production offensive réduite.` }]
      : []),
    { type: 'plus', text: 'Avantage du terrain intégré (+2 % de points attendus).' },
  ]

  const limits = [
    'Le modèle suppose des scores indépendants : une série de tirs à trois points ou une prolongation font dévier le total.',
    'Les rythmes de jeu changent en cours de saison et lors des back-to-back : vérifiez la date du dernier match.',
    'Les fautes et la gestion du temps de jeu en fin de match ne sont pas simulées.',
    'Les probabilités sont des estimations : une issue à 65 % échoue plus d’une fois sur trois.',
  ]

  return {
    primary: { home: pHome, draw: 0, away: 1 - pHome },
    expected: {
      home: muH,
      away: muA,
      total,
      unit: 'points',
      label: 'Points attendus',
      secondary: { label: 'Marge projetée', value: Math.abs(margin), unit: 'pts' },
    },
    sections,
    factors,
    limits,
    dataScore,
    brief: `Basketball ${teams.home} – ${teams.away} : ${muH.toFixed(1)} – ${muA.toFixed(1)} pts projetés (total ${total.toFixed(1)}), victoire ${teams.home} à ${(pHome * 100).toFixed(0)} %, handicap ${favourite} -${spread}.`,
  }
}

/* ============================================================== VOLLEYBALL */

const VOLLEYBALL_DEFAULTS = {
  pointsFor: 22,
  pointsAgainst: 21,
  aces: 1.2,
  blocks: 2.2,
  reception: 55,
}

const VOLLEYBALL_KEYS = ['pointsFor', 'pointsAgainst', 'aces', 'blocks', 'reception']

/** Loi du nombre de sets en « meilleur des 5 » à partir de p(remporter un set). */
function volleyballSetDistribution(p) {
  const q = 1 - p
  return {
    '3-0': p ** 3,
    '3-1': 3 * p ** 3 * q,
    '3-2': 6 * p ** 3 * q ** 2,
    '2-3': 6 * q ** 3 * p ** 2,
    '1-3': 3 * q ** 3 * p,
    '0-3': q ** 3,
  }
}

function volleyball(input) {
  const { teams, stats, absences = {} } = input
  const H = { ...VOLLEYBALL_DEFAULTS, ...pickNumbers(stats?.home, VOLLEYBALL_KEYS) }
  const A = { ...VOLLEYBALL_DEFAULTS, ...pickNumbers(stats?.away, VOLLEYBALL_KEYS) }
  const dataScore = completeness(stats, VOLLEYBALL_KEYS)

  const absH = absenceFactor(absences.home)
  const absA = absenceFactor(absences.away)
  const netH = (H.pointsFor - H.pointsAgainst) * absH + (H.aces + H.blocks) * 0.12
  const netA = (A.pointsFor - A.pointsAgainst) * absA + (A.aces + A.blocks) * 0.12

  const pSet = clamp(logistic((netH - netA) * 0.12), 0.18, 0.82)
  const dist = volleyballSetDistribution(pSet)
  const pHome = clamp((dist['3-0'] || 0) + (dist['3-1'] || 0) + (dist['3-2'] || 0), 0.02, 0.98)

  const expectedSets =
    3 * (dist['3-0'] + dist['0-3']) +
    4 * (dist['3-1'] + dist['1-3']) +
    5 * (dist['3-2'] + dist['2-3'])

  const homeSets =
    3 * (dist['3-0'] + dist['3-1'] + dist['3-2']) + 2 * dist['2-3'] + 1 * dist['1-3']
  const awaySets =
    3 * (dist['0-3'] + dist['1-3'] + dist['2-3']) + 2 * dist['3-2'] + 1 * dist['3-1']

  const setTotal = clamp(avg(H.pointsFor, H.pointsAgainst, A.pointsFor, A.pointsAgainst) * 2.05, 40, 54)
  const totalPoints = expectedSets * setTotal
  const sigmaPoints = Math.max(6, 7.5 * Math.sqrt(expectedSets / 3))
  const spread = 1.5

  const sections = [
    {
      key: 'winner',
      icon: 'trophy',
      title: 'Vainqueur & score en sets',
      subtitle: `set à ${(pSet * 100).toFixed(0)} %`,
      pickLabel: 'Vainqueur',
      rows: [
        probRow(`${teams.home} remporte le match`, '1', pHome),
        probRow(`${teams.away} remporte le match`, '2', 1 - pHome),
        probRow(`${teams.home} 3-0`, '3-0', dist['3-0']),
        probRow(`${teams.home} 3-1`, '3-1', dist['3-1']),
        probRow(`${teams.home} 3-2`, '3-2', dist['3-2']),
        probRow(`${teams.away} 3-2`, '2-3', dist['2-3']),
        probRow(`${teams.away} 3-1`, '1-3', dist['1-3']),
        probRow(`${teams.away} 3-0`, '0-3', dist['0-3']),
      ],
    },
    {
      key: 'sets',
      icon: 'layers',
      title: 'Total de sets',
      subtitle: `${expectedSets.toFixed(2)} sets attendus`,
      pickLabel: 'Total sets',
      rows: [
        ouRow('Plus de 3,5 sets', 3.5, 1 - (dist['3-0'] + dist['0-3']), dist['3-0'] + dist['0-3'], 'sets'),
        ouRow('Plus de 4,5 sets', 4.5, dist['3-2'] + dist['2-3'], 1 - (dist['3-2'] + dist['2-3']), 'sets'),
      ],
    },
    {
      key: 'points',
      icon: 'activity',
      title: 'Total points',
      subtitle: `${totalPoints.toFixed(1)} points projetés`,
      pickLabel: 'Total points',
      rows: totalRows('Total points', totalPoints, sigmaPoints, [-8, 0, 8], 'pts'),
    },
    {
      key: 'handicap',
      icon: 'target',
      title: 'Handicap de sets & 1er set',
      subtitle: `favori ${pSet >= 0.5 ? teams.home : teams.away}`,
      pickLabel: 'Handicap',
      rows: [
        probRow(`${pSet >= 0.5 ? teams.home : teams.away} gagne 3-0 ou 3-1`, `-${spread}`, pSet >= 0.5 ? dist['3-0'] + dist['3-1'] : dist['0-3'] + dist['1-3']),
        probRow(`${pSet >= 0.5 ? teams.away : teams.home} remporte au moins 2 sets`, `+${spread}`, pSet >= 0.5 ? 1 - (dist['3-0'] + dist['3-1']) : 1 - (dist['0-3'] + dist['1-3'])),
        probRow(`${teams.home} remporte le 1er set`, 'S1', pSet),
        probRow(`${teams.away} remporte le 1er set`, 'S1', 1 - pSet),
      ],
    },
  ]

  const factors = [
    { type: pSet >= 0.5 ? 'plus' : 'minus', text: `${pSet >= 0.5 ? teams.home : teams.away} domine le calcul avec ${(Math.max(pSet, 1 - pSet) * 100).toFixed(0)} % de chances par set.` },
    { type: 'info', text: `Différentiel de points par set : ${(netH - netA).toFixed(1)} en faveur de ${netH >= netA ? teams.home : teams.away}.` },
    ...(absences.home && absences.home !== 'aucune'
      ? [{ type: 'minus', text: `${teams.home} amoindri (${absences.home === 'un' ? 'un titulaire absent' : 'plusieurs absents'}).` }]
      : []),
    ...(absences.away && absences.away !== 'aucune'
      ? [{ type: 'minus', text: `${teams.away} amoindri (${absences.away === 'un' ? 'un titulaire absent' : 'plusieurs absents'}).` }]
      : []),
  ]

  const limits = [
    'Le modèle suppose les sets indépendants : un momentum ou un changement de passeur peut renverser la série.',
    'Les totaux de points dépendent fortement du nombre de sets joués, lui-même incertain.',
    'Les rotations et la forme du jour ne sont pas mesurées.',
    'Aucune probabilité n’est une certitude : un set à 60 % se perd quatre fois sur dix.',
  ]

  return {
    primary: { home: pHome, draw: 0, away: 1 - pHome },
    expected: {
      home: homeSets,
      away: awaySets,
      total: expectedSets,
      unit: 'sets',
      label: 'Sets attendus',
      secondary: { label: 'Points attendus', value: totalPoints, unit: 'pts' },
    },
    sections,
    factors,
    limits,
    dataScore,
    brief: `Volleyball ${teams.home} – ${teams.away} : ${homeSets.toFixed(1)} – ${awaySets.toFixed(1)} sets projetés, ${teams.home} gagne le match à ${(pHome * 100).toFixed(0)} %, ${totalPoints.toFixed(0)} points attendus.`,
  }
}

/* ================================================================== TENNIS */

const TENNIS_DEFAULTS = {
  servePointsWon: 65,
  returnPointsWon: 35,
  firstServe: 62,
  doubleFaults: 3,
}

const TENNIS_KEYS = ['servePointsWon', 'returnPointsWon', 'firstServe', 'doubleFaults']

/** Loi du nombre de sets en « meilleur des 3 ». */
function tennisSetDistribution(p) {
  const q = 1 - p
  return { '2-0': p * p, '2-1': 2 * p * p * q, '1-2': 2 * q * q * p, '0-2': q * q }
}

function tennis(input) {
  const { teams, stats, absences = {} } = input
  const H = { ...TENNIS_DEFAULTS, ...pickNumbers(stats?.home, TENNIS_KEYS) }
  const A = { ...TENNIS_DEFAULTS, ...pickNumbers(stats?.away, TENNIS_KEYS) }
  const dataScore = completeness(stats, TENNIS_KEYS)

  const absH = absenceFactor(absences.home)
  const absA = absenceFactor(absences.away)
  const strengthH = (H.servePointsWon - 50) * 1.0 + (H.returnPointsWon - 50) * 0.9 + (H.firstServe - 60) * 0.15 - H.doubleFaults * 0.25
  const strengthA = (A.servePointsWon - 50) * 1.0 + (A.returnPointsWon - 50) * 0.9 + (A.firstServe - 60) * 0.15 - A.doubleFaults * 0.25
  const diff = strengthH * absH - strengthA * absA

  const pSet = clamp(logistic(diff * 0.09), 0.12, 0.88)
  const dist = tennisSetDistribution(pSet)
  const pHome = clamp(dist['2-0'] + dist['2-1'], 0.02, 0.98)

  const expectedSets = 2 * (dist['2-0'] + dist['0-2']) + 3 * (dist['2-1'] + dist['1-2'])
  const homeSets = 2 * (dist['2-0'] + dist['2-1']) + dist['1-2']
  const awaySets = 2 * (dist['0-2'] + dist['1-2']) + dist['2-1']
  const setGames = clamp(10.4 - 1.8 * Math.abs(2 * pSet - 1), 8.4, 10.6)
  const totalGames = expectedSets * setGames
  const sigmaGames = Math.max(2.5, 2.9 * Math.sqrt(expectedSets))

  const tbPerSet = clamp(0.12 + 0.24 * (1 - Math.abs(2 * pSet - 1)), 0.1, 0.4)
  const tbMatch = 1 - Math.pow(1 - tbPerSet, Math.max(2, expectedSets))
  const firstSetHome = pSet

  const sections = [
    {
      key: 'winner',
      icon: 'trophy',
      title: 'Vainqueur & score en sets',
      subtitle: `set à ${(pSet * 100).toFixed(0)} %`,
      pickLabel: 'Vainqueur',
      rows: [
        probRow(`${teams.home} remporte le match`, '1', pHome),
        probRow(`${teams.away} remporte le match`, '2', 1 - pHome),
        probRow(`${teams.home} 2-0`, '2-0', dist['2-0']),
        probRow(`${teams.home} 2-1`, '2-1', dist['2-1']),
        probRow(`${teams.away} 2-1`, '1-2', dist['1-2']),
        probRow(`${teams.away} 2-0`, '0-2', dist['0-2']),
      ],
    },
    {
      key: 'games',
      icon: 'activity',
      title: 'Total jeux',
      subtitle: `${totalGames.toFixed(1)} jeux projetés`,
      pickLabel: 'Total jeux',
      rows: totalRows('Total jeux', totalGames, sigmaGames, [-3, 0, 3], 'jeux'),
    },
    {
      key: 'sets',
      icon: 'layers',
      title: 'Total de sets & handicap',
      subtitle: `${expectedSets.toFixed(2)} sets attendus`,
      pickLabel: 'Handicap sets',
      rows: [
        ouRow('Plus de 2,5 sets', 2.5, dist['2-1'] + dist['1-2'], 1 - (dist['2-1'] + dist['1-2']), 'sets'),
        probRow(`${pSet >= 0.5 ? teams.home : teams.away} gagne 2-0`, '-1,5 sets', pSet >= 0.5 ? dist['2-0'] : dist['0-2']),
        probRow(`${pSet >= 0.5 ? teams.away : teams.home} remporte au moins un set`, '+1,5 sets', pSet >= 0.5 ? 1 - dist['2-0'] : 1 - dist['0-2']),
      ],
    },
    {
      key: 'tiebreak',
      icon: 'target',
      title: 'Tie-break & 1er set',
      subtitle: `${(tbMatch * 100).toFixed(0)} % de tie-break`,
      pickLabel: 'Tie-break',
      rows: [
        probRow('Tie-break dans le match', 'Oui', tbMatch),
        probRow('Aucun tie-break', 'Non', 1 - tbMatch),
        probRow(`${teams.home} remporte le 1er set`, 'S1', firstSetHome),
        probRow(`${teams.away} remporte le 1er set`, 'S1', 1 - firstSetHome),
      ],
    },
  ]

  const factors = [
    { type: pSet >= 0.5 ? 'plus' : 'minus', text: `${pSet >= 0.5 ? teams.home : teams.away} est favori set par set (${(Math.max(pSet, 1 - pSet) * 100).toFixed(0)} %).` },
    { type: 'info', text: `Écart de niveau estimé : ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} points de rating en faveur de ${diff >= 0 ? teams.home : teams.away}.` },
    { type: 'info', text: `Probabilité de tie-break par set : ${(tbPerSet * 100).toFixed(0)} % — plus le match est serré, plus il y en a.` },
    ...(absences.home && absences.home !== 'aucune'
      ? [{ type: 'minus', text: `${teams.home} diminué (${absences.home === 'un' ? 'un cadre absent' : 'plusieurs absents'}).` }]
      : []),
    ...(absences.away && absences.away !== 'aucune'
      ? [{ type: 'minus', text: `${teams.away} diminué (${absences.away === 'un' ? 'un cadre absent' : 'plusieurs absents'}).` }]
      : []),
  ]

  const limits = [
    'Le modèle agrège le service et le retour : il ne distingue pas les surfaces (terre, gazon, dur).',
    'La fatigue et le nombre de matchs joués dans la semaine ne sont pas intégrés.',
    'Les tie-breaks sont traités statistiquement, alors qu’ils relèvent largement du mental du jour.',
    'Une probabilité de 70 % reste une probabilité, pas une garantie.',
  ]

  return {
    primary: { home: pHome, draw: 0, away: 1 - pHome },
    expected: {
      home: homeSets,
      away: awaySets,
      total: expectedSets,
      unit: 'sets',
      label: 'Sets attendus',
      secondary: { label: 'Jeux attendus', value: totalGames, unit: 'jeux' },
    },
    sections,
    factors,
    limits,
    dataScore,
    brief: `Tennis ${teams.home} – ${teams.away} : ${teams.home} gagne à ${(pHome * 100).toFixed(0)} %, ${homeSets.toFixed(1)} – ${awaySets.toFixed(1)} sets et ${totalGames.toFixed(0)} jeux attendus, tie-break à ${(tbMatch * 100).toFixed(0)} %.`,
  }
}

/* ================================================================== HOCKEY */

const HOCKEY_DEFAULTS = {
  goalsFor: 3,
  goalsAgainst: 3,
  shots: 30,
  powerPlay: 20,
  savePct: 90,
}

const HOCKEY_KEYS = ['goalsFor', 'goalsAgainst', 'shots', 'powerPlay', 'savePct']

function hockey(input) {
  const { teams, stats, absences = {}, intensity = 'normal' } = input
  const H = { ...HOCKEY_DEFAULTS, ...pickNumbers(stats?.home, HOCKEY_KEYS) }
  const A = { ...HOCKEY_DEFAULTS, ...pickNumbers(stats?.away, HOCKEY_KEYS) }
  const dataScore = completeness(stats, HOCKEY_KEYS)

  const inten = intensity === 'derby' ? 0.96 : intensity === 'decisif' ? 0.97 : 1
  const absH = absenceFactor(absences.home)
  const absA = absenceFactor(absences.away)
  const LEAGUE = 3

  const attackH = H.goalsFor + (H.powerPlay - 20) * 0.025
  const attackA = A.goalsFor + (A.powerPlay - 20) * 0.025
  const defenceH = H.goalsAgainst - (H.savePct - 90) * 0.03
  const defenceA = A.goalsAgainst - (A.savePct - 90) * 0.03

  let lambdaH = LEAGUE * Math.pow(attackH / LEAGUE, 0.85) * Math.pow(defenceA / LEAGUE, 0.85) * 1.08 * absH * inten
  let lambdaA = LEAGUE * Math.pow(attackA / LEAGUE, 0.85) * Math.pow(defenceH / LEAGUE, 0.85) * 0.97 * absA * inten

  lambdaH = clamp(lambdaH, 0.4, 7)
  lambdaA = clamp(lambdaA, 0.4, 7)
  const total = lambdaH + lambdaA

  const matrix = scoreMatrix(lambdaH, lambdaA)
  const mk = marketsFromMatrix(matrix)

  // Prolongation : le nul du temps réglementaire se partage 52 / 48.
  const finalHome = mk.result.home + mk.result.draw * 0.52
  const finalAway = mk.result.away + mk.result.draw * 0.48

  let homeBy2 = 0
  for (let i = 0; i < matrix.length; i++) {
    for (let j = 0; j < matrix[i].length; j++) {
      if (i - j >= 2) homeBy2 += matrix[i][j]
    }
  }
  const puckLine = 1.5
  const coverHome = homeBy2
  const coverAway = 1 - homeBy2

  const overFromTotals = (lineValue) => {
    let acc = 0
    for (const [t, p] of Object.entries(mk.totals)) if (Number(t) > lineValue) acc += p
    return clamp(acc, 0.01, 0.99)
  }

  // Périodes : répartition des buts 31 % / 34,5 % / 34,5 %.
  const shares = [0.31, 0.345, 0.345]
  const periodRows = []
  shares.forEach((share, index) => {
    const lh = lambdaH * share
    const la = lambdaA * share
    const pM = scoreMatrix(lh, la)
    const pm = marketsFromMatrix(pM)
    const label = index === 0 ? '1re période' : index === 1 ? '2e période' : '3e période'
    periodRows.push(probRow(`${teams.home} mène après la ${label === '1re période' ? '1re période' : label}`, '1', pm.result.home))
    periodRows.push(probRow(`${label} nulle`, 'X', pm.result.draw))
    periodRows.push(probRow(`${teams.away} mène après la ${label === '1re période' ? '1re période' : label}`, '2', pm.result.away))
  })

  const periodTotal = total * shares[0]
  const p1Over = halfLine(periodTotal)
  const sigmaPeriod = Math.max(1.2, Math.sqrt(periodTotal))

  const sections = [
    {
      key: 'winner',
      icon: 'trophy',
      title: '1X2 (temps réglementaire) & prolongation',
      subtitle: '60 minutes + OT',
      pickLabel: 'Vainqueur',
      rows: [
        probRow(`${teams.home} gagne (temps réglementaire)`, '1', mk.result.home),
        probRow('Match nul après 60 min', 'X', mk.result.draw),
        probRow(`${teams.away} gagne (temps réglementaire)`, '2', mk.result.away),
        probRow(`${teams.home} gagne (prolongation incluse)`, '1', finalHome),
        probRow(`${teams.away} gagne (prolongation incluse)`, '2', finalAway),
      ],
    },
    {
      key: 'goals',
      icon: 'activity',
      title: 'Buts & BTTS',
      subtitle: `${total.toFixed(2)} buts projetés`,
      pickLabel: 'Total buts',
      rows: [
        ouRow('Total buts', 4.5, overFromTotals(4.5), 1 - overFromTotals(4.5), 'buts'),
        ouRow('Total buts', 5.5, overFromTotals(5.5), 1 - overFromTotals(5.5), 'buts'),
        ouRow('Total buts', 6.5, overFromTotals(6.5), 1 - overFromTotals(6.5), 'buts'),
        probRow('Les deux équipes marquent', 'Oui', mk.goals.bttsYes),
        probRow('Au moins une équipe ne marque pas', 'Non', mk.goals.bttsNo),
      ],
    },
    {
      key: 'periods',
      icon: 'clock',
      title: 'Périodes',
      subtitle: 'découpage 20 min',
      pickLabel: 'Période',
      rows: [
        ...periodRows,
        ouRow('Total 1re période', p1Over, normalOver(periodTotal, sigmaPeriod, p1Over), 1 - normalOver(periodTotal, sigmaPeriod, p1Over), 'buts'),
        probRow('Aucun but en 1re période', '0-0', Math.exp(-periodTotal)),
        probRow('Buts dans les deux camps en 1re période', 'Oui', 1 - Math.exp(-lambdaH * shares[0]) - Math.exp(-lambdaA * shares[0]) + Math.exp(-periodTotal)),
      ],
    },
    {
      key: 'handicap',
      icon: 'target',
      title: 'Handicap & score exact',
      subtitle: 'puck line',
      pickLabel: 'Handicap',
      rows: [
        probRow(`${teams.home} -${puckLine}`, `-${puckLine}`, coverHome),
        probRow(`${teams.away} +${puckLine}`, `+${puckLine}`, coverAway),
        ...mk.topScores.map((s) => probRow(`Score exact ${s.home}-${s.away}`, 'EX', s.p)),
      ],
    },
  ]

  const factors = [
    { type: finalHome >= finalAway ? 'plus' : 'minus', text: `${finalHome >= finalAway ? teams.home : teams.away} favori (${(Math.max(finalHome, finalAway) * 100).toFixed(0)} %), hors nul du temps réglementaire.` },
    { type: 'info', text: `Buts attendus : ${lambdaH.toFixed(2)} pour ${teams.home}, ${lambdaA.toFixed(2)} pour ${teams.away}.` },
    { type: intensity !== 'normal' ? 'minus' : 'info', text: intensity === 'derby' ? 'Derby : intensité en hausse, buts légèrement réduits.' : intensity === 'decisif' ? 'Match décisif : approche plus prudente des deux équipes.' : 'Contexte standard.' },
    ...(absences.home && absences.home !== 'aucune'
      ? [{ type: 'minus', text: `${teams.home} privé de ${absences.home === 'un' ? 'un titulaire' : 'plusieurs titulaires'}.` }]
      : []),
    ...(absences.away && absences.away !== 'aucune'
      ? [{ type: 'minus', text: `${teams.away} privé de ${absences.away === 'un' ? 'un titulaire' : 'plusieurs titulaires'}.` }]
      : []),
  ]

  const limits = [
    'Le modèle ne connaît pas le gardien titulaire : un remplaçant change fortement le total de buts.',
    'Les supériorités numériques (power-play) sont résumées par une moyenne, pas simulées.',
    'La prolongation est modélisée comme un 52/48, sans tenir compte de la fatigue.',
    'Le 1X2 porte sur le temps réglementaire : vérifiez le libellé exact du marché chez votre opérateur.',
  ]

  return {
    primary: { home: finalHome, draw: 0, away: finalAway },
    expected: {
      home: lambdaH,
      away: lambdaA,
      total,
      unit: 'buts',
      label: 'Buts attendus',
      secondary: { label: 'Marge de buts', value: lambdaH - lambdaA, unit: 'buts' },
    },
    sections,
    factors,
    limits,
    dataScore,
    brief: `Hockey ${teams.home} – ${teams.away} : ${lambdaH.toFixed(2)} – ${lambdaA.toFixed(2)} buts attendus, ${teams.home} gagne (OT incluse) à ${(finalHome * 100).toFixed(0)} %, nul 60 min à ${(mk.result.draw * 100).toFixed(0)} %.`,
  }
}

/* ================================================================ assemblage */

const BUILDERS = { basketball, volleyball, tennis, hockey }

/** Récupère uniquement les valeurs numériques renseignées. */
function pickNumbers(block, keys) {
  const out = {}
  for (const key of keys) {
    const value = block?.[key]
    if (value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value))) {
      out[key] = Number(value)
    }
  }
  return out
}

/**
 * Analyse complète d'un match pour un sport donné.
 *
 * @param {object} input
 *   sport: 'basketball' | 'volleyball' | 'tennis' | 'hockey'
 *   teams: { home, away, competition }
 *   stats: { home: {...}, away: {...} } — clés propres au sport
 *   absences: { home, away }
 *   intensity: 'normal' | 'derby' | 'decisif'
 *   referee: ignoré hors football
 */
export function predictSport(input = {}) {
  const { sport, teams = {}, stats = {} } = input
  const builder = BUILDERS[sport]
  if (!builder) {
    throw new Error(
      `Sport non couvert par predictSport : « ${sport} ». Utilisez predictMatch pour le football.`,
    )
  }

  const base = builder({ ...input, teams, stats })
  const sections = base.sections.map((section) => ({
    ...section,
    confidence: sectionConfidence(section.rows, base.dataScore, section.penalty || 0),
  }))

  const weights = { winner: 0.3, total: 0.24, periods: 0.16, games: 0.18, sets: 0.18, margin: 0.14, handicap: 0.16 }
  let weighted = 0
  let weightSum = 0
  for (const section of sections) {
    const weight = weights[section.key] || 0.15
    weighted += section.confidence * weight
    weightSum += weight
  }
  const global = Math.round(clamp(weighted / Math.max(weightSum, 0.01), 25, 92))

  return {
    sport,
    meta: {
      home: teams.home || 'Domicile',
      away: teams.away || 'Extérieur',
      competition: teams.competition || 'Compétition',
      sport,
      dataScore: base.dataScore,
      lambdaH: base.expected.home,
      lambdaA: base.expected.away,
    },
    result: base.primary,
    expected: base.expected,
    sections,
    topPicks: buildTopPicks(sections),
    factors: base.factors,
    limits: base.limits,
    confidence: { global },
    brief: base.brief,
  }
}

/** Sports disposant d'un modèle dédié dans ce module. */
export const SPORT_ANALYSIS_IDS = Object.keys(BUILDERS)

/** Libellé de l'unité principale d'un sport. */
export const SPORT_UNITS = {
  football: 'buts',
  basketball: 'points',
  volleyball: 'sets',
  tennis: 'jeux',
  hockey: 'buts',
}

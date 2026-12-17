import test from 'node:test'
import assert from 'node:assert/strict'

import {
  archiveCombos,
  evaluateCombo,
  evaluateSelection,
} from '../src/lib/comboHistory.js'

const RESULT = {
  status: 'finished',
  score: { home: 2, away: 1 },
  halfScore: { home: 0, away: 1 },
}

const pick = (code, marketLabel, selection) => ({
  matchId: 'm1',
  home: 'Arsenal',
  away: 'Chelsea',
  market: `Stratégie 1xBet · R${code}`,
  ruleLabel: marketLabel,
  marketLabel,
  selection,
  code,
  rule: Number(code.split('.')[0]),
})

test('évaluation des intitulés exacts Catégories 1–2 (scores finaux et mi-temps)', () => {
  const cases = [
    ['1.1', 'Total -> Total Plus de (2.5) [Temps réglementaire]', 'Total Plus de (2.5)', 'won'],
    ['1.2', 'Les deux équipes vont marquer -> Oui [Temps réglementaire]', 'Oui', 'won'],
    ['1.3', 'Total -> Total Plus de (1.5) [Temps réglementaire]', 'Total Plus de (1.5)', 'won'],
    ['1.4', 'Total -> Total Moins de (3.5) [Temps réglementaire]', 'Total Moins de (3.5)', 'won'],
    ['1.5', '2ème Mi-temps -> Total Plus de (1.5)', 'Total Plus de (1.5)', 'won'],
    ['2.1', '1ère Mi-temps -> Total Plus de (0.5)', 'Total Plus de (0.5)', 'won'],
    ['2.2', 'But dans chaque mi-temps -> Oui', 'Oui', 'won'],
    ['2.3', 'Match nul dans au moins une mi-temps -> Oui', 'Oui', 'lost'],
  ]
  for (const [code, marketLabel, selection, expected] of cases) {
    assert.equal(
      evaluateSelection(pick(code, marketLabel, selection), RESULT).status,
      expected,
      `code ${code}`,
    )
  }

  // Les intitulés seuls (sans champ code) doivent aussi être reconnus.
  assert.equal(
    evaluateSelection(
      {
        market: 'Stratégie 1xBet · R1.4',
        ruleLabel: 'Total -> Total Moins de (3.5) [Temps réglementaire]',
        selection: 'Total Moins de (3.5)',
      },
      { status: 'finished', score: { home: 5, away: 1 } },
    ).status,
    'lost',
  )
})

test('Catégories 3 et 4 statistiques restent pending sans données post-match', () => {
  const cases = [
    ['3.1', 'Touches -> Total (Temps réglementaire)', 'Total Plus de (8.5)'],
    ['3.2', 'Fautes -> Total (Temps réglementaire)', 'Total Moins de (25.5)'],
    ['3.3', 'Corners -> Total (Temps réglementaire)', 'Total Plus de (8,5)'],
    ['4.1', 'Touches -> 1X2', 'V1'],
    ['4.2', 'Tirs cadrés -> 1X2', 'V1'],
    ['4.3', 'Dégagements de but -> 1X2', 'V2'],
  ]
  for (const [code, marketLabel, selection] of cases) {
    const evaluation = evaluateSelection(pick(code, marketLabel, selection), RESULT)
    assert.equal(evaluation.status, 'pending', `code ${code} doit rester pending`)
  }
  // Un V1 de la catégorie 4 ne doit pas être évalué comme un 1N2 classique.
  assert.equal(
    evaluateSelection(
      {
        market: 'Stratégie 1xBet · R4.3',
        ruleLabel: 'Dégagements de but -> 1X2',
        selection: 'V2',
      },
      RESULT,
    ).status,
    'pending',
  )
})

test('mi-temps absente : pending pour 1.5, 2.1, 2.2 et 2.3', () => {
  for (const [code, marketLabel, selection] of [
    ['1.5', '2ème Mi-temps -> Total Plus de (1.5)', 'Total Plus de (1.5)'],
    ['2.1', '1ère Mi-temps -> Total Plus de (0.5)', 'Total Plus de (0.5)'],
    ['2.2', 'But dans chaque mi-temps -> Oui', 'Oui'],
    ['2.3', 'Match nul dans au moins une mi-temps -> Oui', 'Oui'],
  ]) {
    assert.equal(
      evaluateSelection(pick(code, marketLabel, selection), {
        status: 'finished',
        score: { home: 2, away: 1 },
      }).status,
      'pending',
    )
  }
})

test('archive d’un combiné par règle : code, catégorie, marketLabel et évaluation', () => {
  const combo = {
    id: 'strategie-rule-3.1',
    sport: 'strategie-1xbet',
    label: 'STRATÉGIE R3.1 · 5',
    rule: 9,
    ruleCode: '3.1',
    ruleId: 'rule-9',
    ruleLabel: 'Touches -> Total (Temps réglementaire)',
    totalOdds: 2.2,
    averageSuccessRate: 66,
    picks: [pick('3.1', 'Touches -> Total (Temps réglementaire)', 'Total Plus de (8,5)')],
  }
  const [archived] = archiveCombos([combo], { date: '2026-12-17' })
  assert.equal(archived.sport, 'strategie-1xbet')
  assert.equal(archived.ruleId, 'rule-9')
  assert.equal(archived.ruleCode, '3.1')
  assert.equal(archived.picks[0].code, '3.1')
  assert.equal(archived.picks[0].category, null) // absent du pick source
  const evaluated = evaluateCombo(archived, { m1: RESULT })
  assert.equal(evaluated.status, 'pending')
  assert.equal(evaluated.picks[0].evaluation.status, 'pending')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  archiveCombos,
  evaluateCombo,
  evaluateSelection,
  summarizeHistory,
  updateHistory,
} from '../src/lib/comboHistory.js'
import {
  filterHistoryCombos,
  historyRuleOptions,
  strategyRuleId,
  strategyRuleLabel,
} from '../src/lib/historyFilters.js'

const FINISHED = {
  status: 'finished',
  score: { home: 2, away: 1 },
  halfScore: { home: 1, away: 0 },
}

const strategyPick = (rule, market, selection, home = 'Arsenal', away = 'Chelsea') => ({
  matchId: `m-${rule}`,
  home,
  away,
  market,
  selection,
  odds: 1.6,
  rule,
})

test('évaluation des 13 règles 1xBet à partir du score final', () => {
  const result = { status: 'finished', score: { home: 2, away: 1 }, halfScore: { home: 0, away: 1 } }

  // 1re MT 0-1, 2e MT 2-0 : total 3, chaque mi-temps marque, 1re MT non nulle.
  assert.equal(evaluateSelection(strategyPick(1, 'Stratégie 1xBet · R1', '+1,5 but 2e mi-temps'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(2, 'Stratégie 1xBet · R2', '+0,5 but 1re mi-temps'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(3, 'Stratégie 1xBet · R3', '+2,5 buts TR'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(4, 'Stratégie 1xBet · R4', 'Les 2 équipes marquent'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(5, 'Stratégie 1xBet · R5', '+1,5 buts TR'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(6, 'Stratégie 1xBet · R6', '-3,5 buts TR'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(7, 'Stratégie 1xBet · R7', 'But dans chaque mi-temps'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(8, 'Stratégie 1xBet · R8', 'Nul au moins dans une mi-temps'), result).status, 'lost')
  assert.equal(evaluateSelection(strategyPick(12, 'Stratégie 1xBet · R12', 'Score dans chaque mi-temps : 1 < 2'), result).status, 'won')
  assert.equal(evaluateSelection(strategyPick(13, 'Stratégie 1xBet · R13', 'Au moins une équipe +1,5 but (TR)'), result).status, 'won')

  for (const rule of [9, 10, 11]) {
    const evaluation = evaluateSelection(
      strategyPick(rule, `Stratégie 1xBet · R${rule}`, 'Victoire Arsenal'),
      result,
    )
    assert.equal(evaluation.status, 'pending', `règle ${rule} sans stats doit rester pending`)
  }
})

test('règles mi-temps : pending sans score de pause, et pick générique non détourné', () => {
  const result = { status: 'finished', score: { home: 2, away: 1 } }
  for (const rule of [1, 2, 7, 8, 12]) {
    const evaluation = evaluateSelection(
      strategyPick(rule, `Stratégie 1xBet · R${rule}`, 'But dans chaque mi-temps'),
      result,
    )
    assert.equal(evaluation.status, 'pending')
  }

  // Un « Moins de 2,5 buts » général ne doit pas être évalué comme la règle 3
  // (qui est un « Plus de 2,5 ») : avec 3 buts, il doit être perdu.
  assert.equal(
    evaluateSelection(
      {
        market: 'Buts',
        selection: 'Moins de 2,5 buts',
        home: 'Arsenal',
        away: 'Chelsea',
      },
      { status: 'finished', score: { home: 2, away: 1 } },
    ).status,
    'lost',
  )
})

test('archive stratégie : sport, ruleId, ruleLabel et picks conservés', () => {
  const archive = archiveCombos(
    [
      {
        id: 'football-strategie-safe',
        sport: 'strategie-1xbet',
        ruleId: 'safe-5',
        ruleLabel: 'STRATÉGIE SAFE 5',
        label: 'STRATÉGIE SAFE 5',
        averageSuccessRate: 75,
        totalOdds: 3.2,
        picks: [
          strategyPick(3, 'Stratégie 1xBet · R3', '+2,5 buts TR'),
          strategyPick(9, 'Stratégie 1xBet · R9A', 'Victoire Arsenal'),
        ],
      },
    ],
    { date: '2026-12-16' },
  )
  assert.equal(archive[0].sport, 'strategie-1xbet')
  assert.equal(archive[0].ruleId, 'safe-5')
  assert.equal(archive[0].ruleLabel, 'STRATÉGIE SAFE 5')
  assert.equal(archive[0].picks[0].rule, 3)
  assert.equal(archive[0].picks[1].rule, 9)
  assert.equal(archive[0].historyId, '2026-12-16|football-strategie-safe')

  const evaluated = evaluateCombo(archive[0], { 'm-3': FINISHED, 'm-9': FINISHED })
  assert.equal(evaluated.picks[0].evaluation.status, 'won')
  assert.equal(evaluated.picks[1].evaluation.status, 'pending')
  assert.equal(evaluated.status, 'pending')
})

test('filtres historique : sport strategie-1xbet et sous-filtre par règle', () => {
  const combos = [
    {
      historyId: 'a',
      sport: 'strategie-1xbet',
      ruleId: 'safe-5',
      ruleLabel: 'STRATÉGIE SAFE 5',
      label: 'STRATÉGIE SAFE 5',
      status: 'won',
      date: '2026-12-16',
      totalOdds: 2.5,
      picks: [],
    },
    {
      historyId: 'b',
      sport: 'strategie-1xbet',
      ruleId: 'rule-9',
      ruleLabel: 'Touches — Victoire du favori offensif',
      label: 'STRATÉGIE R9A · 5',
      status: 'pending',
      date: '2026-12-16',
      totalOdds: 3.1,
      picks: [],
    },
    {
      historyId: 'c',
      sport: 'football',
      label: 'DAILY COMBO',
      status: 'lost',
      date: '2026-12-16',
      totalOdds: 2,
      picks: [],
    },
  ]

  assert.equal(strategyRuleId(combos[0]), 'safe-5')
  assert.equal(strategyRuleId(combos[1]), 'rule-9')
  assert.equal(strategyRuleLabel(combos[1]), 'R9 · Touches — Victoire du favori offensif')
  assert.deepEqual(
    historyRuleOptions(combos).map((option) => option.id),
    ['all', 'safe-5', 'rule-9'],
  )

  const onlyStrategy = filterHistoryCombos(combos, { sport: 'strategie-1xbet' })
  assert.deepEqual(onlyStrategy.map((combo) => combo.historyId), ['a', 'b'])
  const onlyRule = filterHistoryCombos(combos, {
    sport: 'strategie-1xbet',
    rule: 'rule-9',
  })
  assert.deepEqual(onlyRule.map((combo) => combo.historyId), ['b'])
  assert.equal(summarizeHistory(onlyStrategy).total, 2)
  assert.equal(summarizeHistory(onlyStrategy).winRate, 100)
})

test('script et pages : archivage stratégie et filtre URL câblés', async () => {
  const script = await readFile(new URL('../scripts/update-predictions.mjs', import.meta.url), 'utf8')
  assert.match(script, /generateDailyCombos/)
  assert.doesNotMatch(script, /buildStrategyBoard/)
  assert.doesNotMatch(script, /strategie-1xbet/)
  assert.doesNotMatch(script, /football-strategie-safe/)
  assert.doesNotMatch(script, /football-strategie-fun/)

  const strategie = await readFile(new URL('../src/pages/Strategie.jsx', import.meta.url), 'utf8')
  assert.match(strategie, /sport: 'strategie-1xbet'/)
  assert.match(strategie, /\/dashboard\/historique\?sport=strategie-1xbet/)
  assert.match(strategie, /Réussite vérifiée/)

  const history = await readFile(new URL('../src/pages/History.jsx', import.meta.url), 'utf8')
  assert.match(history, /useSearchParams/)
  assert.match(history, /searchParams\.get\('sport'\) === 'strategie-1xbet'/)
  assert.match(history, /Stratégie 1xBet/)
  assert.match(history, /historyRuleOptions/)
  assert.match(history, /filterHistoryCombos/)
  assert.match(history, /Bilan Stratégie 1xBet/)
})

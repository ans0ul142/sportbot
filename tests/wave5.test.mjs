import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { probabilityPctOf, oneXBetOddOf } from '../src/lib/probability.js'
import { probabilityLabel } from '../src/lib/share.js'
import { STRATEGY_RULE_CATALOG } from '../src/lib/bettingStrategy.js'
import { combos as staticCombos } from '../src/data/combos.js'
import { STRATEGY_RULE_CATALOG as CATALOG } from '../src/lib/bettingStrategy.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('TicketMatchRow : probabilité (%) en pilule principale, cote 1xBet en repère secondaire', async () => {
  assert.equal(probabilityPctOf({ probability: 0.78 }), 78)
  assert.equal(probabilityPctOf({ probability: 78 }), 78)
  assert.equal(probabilityPctOf({ oddsComparison: { probability: 76 } }), 76)
  assert.equal(probabilityPctOf({ confidence: 74 }), 74)
  assert.equal(probabilityPctOf({ p: 0.62 }), 62)
  assert.equal(probabilityPctOf({}), null)
  assert.equal(oneXBetOddOf({ oddsComparison: { oneXBet: 1.28 }, odds: 1.9 }), 1.28)
  assert.equal(oneXBetOddOf({ odds: 1.55 }), 1.55)
  assert.equal(oneXBetOddOf({}), null)

  const source = await read('src/components/TicketMatchRow.jsx')
  assert.match(source, /data-probability-pill="true"/)
  assert.match(source, /Cote calibrée 1xBet|data-ticket-odds/)
  assert.match(source, /probabilityPctOf/)
  assert.match(source, /oneXBetOddOf/)
  assert.doesNotMatch(source, /bg-accent-red\/15/)
  // L'ancienne pilule de cote n'est plus la pilule principale.
  const pillIndex = source.indexOf('data-probability-pill')
  const oddsIndex = source.indexOf('data-ticket-odds')
  assert.ok(pillIndex > 0 && oddsIndex > pillIndex)
})

test('partage/copie : la probabilité figure à côté de la sélection', () => {
  assert.equal(probabilityLabel({ probability: 0.78 }), '78 %')
  assert.equal(probabilityLabel({ confidence: 66 }), '66 %')
  assert.equal(probabilityLabel({}), null)
})

test('Analyseur : 4 onglets Synthèse / Marchés / Scénarios / Bilan', async () => {
  const report = await read('src/components/ProAiAnalysisReport.jsx')
  for (const label of ['Synthèse', 'Marchés', 'Scénarios', 'Bilan']) {
    assert.match(report, new RegExp(label))
  }
  for (const id of ['synthese', 'marches', 'scenarios', 'bilan']) {
    assert.match(report, new RegExp(`data-report-tab="${id}"|id: '${id}'`))
    assert.match(report, new RegExp(`data-report-panel="${id}"`))
  }
  assert.match(report, /role="tablist"/)
  assert.match(report, /Probabilité Sportbot/)
  assert.match(report, /Implicite 1xBet/)
  assert.match(report, /Cote repère 1xBet/)
  assert.match(report, /pari principal adapté au profil/i)
  assert.match(report, /buildProfileRecommendations/)
  assert.match(report, /prediction/)
  assert.match(report, /PostMatchReview/)
  assert.match(report, /Bilan post-match en attente/)
  assert.match(report, /\+ Panier/)

  const analyse = await read('src/pages/Analyse.jsx')
  assert.match(analyse, /prediction=\{result\}/)
  assert.match(analyse, /bettorProfile=\{bettorProfile\}/)
  assert.match(analyse, /cote 1xBet ~/)
  assert.match(analyse, /implicite ~/)
  assert.match(analyse, /probabilité/i)
})

test('PostMatchReview & History : bilan détaillé par marché (X / N)', async () => {
  const review = await read('src/components/PostMatchReview.jsx')
  assert.match(review, /Bilan détaillé par marché/)
  assert.match(review, /marchés validés/)
  assert.match(review, /validatedCount/)
  assert.match(review, /data-market-breakdown="true"/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /Bilan détaillé par marché/)
  assert.match(history, /marchés validés/)
  assert.match(history, /data-market-breakdown="true"/)
  assert.match(history, /wonPicks/)
  assert.match(history, /evaluatedPicks/)
})

test('History : bannière Telegram et onglet Suivi LA MONTANTE', async () => {
  const history = await read('src/pages/History.jsx')
  assert.match(history, /t\.me\/sportbotai/)
  assert.match(history, /Rejoins le canal Telegram Sportbot/)
  assert.match(history, /Suivi LA MONTANTE/)
  assert.match(history, /LaMontanteCard/)
  assert.match(history, /historyOnly/)
})

test('Stratégie : scanner pur 14 règles + constructeur 2–5 matchs, aucun combiné auto', async () => {
  const strategie = await read('src/pages/Strategie.jsx')
  const board = await read('src/lib/strategyBoard.js')
  assert.equal(STRATEGY_RULE_CATALOG.length, 14)
  assert.equal(CATALOG.length, 14)
  assert.match(strategie, /Audit IA/)
  assert.match(strategie, /\+ Choisir/)
  assert.match(strategie, /Constructeur de Combiné Personnalisé/)
  assert.match(strategie, /2 à 5 matchs|au moins 2 matchs/)
  assert.match(strategie, /lg:col-span-7/)
  assert.match(strategie, /lg:col-span-5 lg:sticky lg:top-20/)
  assert.match(strategie, /saveGeneratedCombo/)
  assert.match(strategie, /StrategyHistoryCard/)
  assert.match(strategie, /sport: 'strategie-1xbet'/)
  assert.doesNotMatch(strategie, /StrategyComboCard/)
  assert.doesNotMatch(strategie, /STRATÉGIE SAFE 5/)
  assert.doesNotMatch(strategie, /STRATÉGIE FUN 5/)
  assert.doesNotMatch(strategie, /Combinés Stratégie 1xBet/)
  assert.doesNotMatch(board, /buildRuleCombos/)
  assert.doesNotMatch(board, /buildSafeFunCombos/)
  assert.doesNotMatch(board, /buildStrategyCombos/)
  assert.doesNotMatch(board, /football-strategie-safe/)
  assert.doesNotMatch(board, /football-strategie-fun/)
})

test('Épuration : MyCombi supprimé des données et du dashboard, zéro remplissage forcé', async () => {
  const dashboard = await read('src/pages/Dashboard.jsx')
  const daily = await read('src/lib/dailyCombos.js')
  const combos = await read('src/data/combos.js')
  const script = await read('scripts/update-predictions.mjs')
  const presentation = await read('src/pages/Presentation.jsx')

  assert.doesNotMatch(dashboard, /MyCombi|mycombi/)
  assert.doesNotMatch(combos, /mycombi|MyCombi/)
  assert.doesNotMatch(daily, /MyCombi|mycombi/)
  assert.doesNotMatch(presentation, /MyCombi/)
  assert.doesNotMatch(script, /buildStrategyBoard/)
  assert.doesNotMatch(script, /football-strategie-safe/)
  assert.doesNotMatch(script, /football-strategie-fun/)
  assert.doesNotMatch(script, /safe-5|fun-5/)
  assert.match(script, /generateDailyCombos/)
  assert.match(daily, /safe-duo/)
  assert.match(daily, /equilibre-trio/)
  assert.match(daily, /value-pick/)
  assert.ok(staticCombos.every((combo) => combo.styleKey !== 'mycombi'))
})

test('fenêtre 3 jours : Dashboard, History et script de prévisions', async () => {
  const dashboard = await read('src/pages/Dashboard.jsx')
  assert.match(dashboard, /useWorldMatches/)
  assert.doesNotMatch(dashboard, /fetchWorldMatches/)
  const history = await read('src/pages/History.jsx')
  assert.match(history, /useWorldMatches/)
  assert.doesNotMatch(history, /fetchWorldMatches/)
  const hook = await read('src/hooks/useWorldMatches.js')
  assert.match(hook, /AUTO_REFRESH_MS = 45 \* 1000/)
  assert.match(hook, /visibilitychange/)
  assert.match(hook, /lastUpdatedAt/)
  assert.match(hook, /isRefreshing/)
  const script = await read('scripts/update-predictions.mjs')
  assert.match(script, /worldDates\(new Date\(\), 3, true\)/)
  const api = await read('src/lib/api.js')
  assert.match(api, /includeYesterday = true/)
  assert.match(api, /worldDates\(now = new Date\(\), days = 2, includeYesterday = false\)/)
})

test('MultiAnalyse et Pronos : pourcentage visible dans les sélections', async () => {
  const multi = await read('src/pages/MultiAnalyse.jsx')
  assert.match(multi, /entry\.best\.probability/)
  assert.match(multi, /cote 1xBet ~/)
  assert.match(multi, /TicketMatchRow/)
  const pronos = await read('src/pages/Pronos.jsx')
  assert.match(pronos, /TicketMatchRow/)
  assert.match(pronos, /probability: entry\.pick\.prob/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { setSupabaseClientForTests } from '../src/lib/supabase.js'
import { verifyStrategyMatchWithAI } from '../src/lib/aiAdvisor.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('TicketMatchRow : encoches, pointillés, pilule cote + marché et couleurs Sportbot', async () => {
  const ticket = await read('src/components/TicketMatchRow.jsx')
  assert.match(ticket, /export default function TicketMatchRow/)
  assert.match(ticket, /border-dashed border-slate-700\/70/)
  assert.match(ticket, /bg-dark-bg/)
  assert.match(ticket, /-left-2/)
  assert.match(ticket, /-right-2/)
  assert.match(ticket, /rounded-full/)
  assert.match(ticket, /bg-accent-green\/15/)
  assert.match(ticket, /border-accent-green\/40/)
  assert.match(ticket, /probabilityPctOf/)
  assert.match(ticket, /data-probability-pill/)
  assert.match(ticket, /Cote calibrée 1xBet|data-ticket-odds/)
  assert.match(ticket, /data-ticket-zone="header"/)
  assert.match(ticket, /data-ticket-zone="match"/)
  assert.match(ticket, /data-ticket-zone="market"/)
  assert.match(ticket, /Statut :/)
  assert.match(ticket, /Gain/)
  assert.match(ticket, /Perte/)
  assert.match(ticket, /text-accent-green/)
  assert.match(ticket, /bg-\[#131620\]/)
  assert.match(ticket, /#1e2433/)
  assert.match(ticket, /text-xs text-slate-400/)
  assert.match(ticket, /truncate/)
  assert.match(ticket, /font-semibold text-white text-sm|text-sm font-semibold text-white/)
  assert.match(ticket, /onRemove/)
  assert.match(ticket, /×/)
  assert.match(ticket, /IA \{aiScore\}\/100/)
  assert.match(ticket, /competitionOf\(pick\)/)
  assert.match(ticket, /shortMarketName/)
  assert.match(ticket, /shortSelection/)
  assert.match(ticket, /shortMarketName\(rawMarket\)/)
  assert.doesNotMatch(ticket, /\{rawSelection\}/)
  assert.doesNotMatch(ticket, /— domicile ou nul|— Victoire domicile|Plus de \d[,.]\d+ buts/)
})

test('TicketMatchRow est utilisé par tous les combinés (Dashboard, détail, Stratégie, Pronos, Multi, Historique)', async () => {
  for (const file of [
    'src/components/CouponCard.jsx',
    'src/pages/ComboDetail.jsx',
    'src/pages/Strategie.jsx',
    'src/pages/Pronos.jsx',
    'src/pages/MultiAnalyse.jsx',
    'src/pages/History.jsx',
  ]) {
    const source = await read(file)
    assert.match(source, /TicketMatchRow/, `${file} doit utiliser TicketMatchRow`)
  }
  const strategie = await read('src/pages/Strategie.jsx')
  assert.doesNotMatch(strategie, /StrategyComboCard/)
  assert.match(strategie, /StrategyHistoryCard/)
  assert.match(strategie, /Constructeur de Combiné Personnalisé/)
  const pronos = await read('src/pages/Pronos.jsx')
  assert.match(pronos, /safe50\.picks\.map/)
  assert.match(pronos, /TicketMatchRow/)
  const history = await read('src/pages/History.jsx')
  assert.match(history, /HistoryCombo/)
})

test('vérification IA d’une règle Stratégie : action, palier et marché attribué', async () => {
  const calls = []
  setSupabaseClientForTests({
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, body: options.body })
        return {
          data: {
            provider_used: 'Mistral Small (Direct Free)',
            market_assigned: true,
            verified: true,
            ai_score: 84,
            tier: 'high-confidence',
            palier: 'Haute Confiance',
            target_odds_min: 1.5,
            odds_ok: true,
            palier_confirmed: true,
            risk_level: 'faible',
            reasoning: 'Marché attribué et contexte favorable.',
            missing_data: [],
          },
          error: null,
        }
      },
    },
  })
  try {
    const result = await verifyStrategyMatchWithAI({
      match: {
        id: 'm1',
        home: 'Arsenal',
        away: 'Chelsea',
        sport: 'football',
        leagueName: 'Premier League',
      },
      rule: {
        code: '3.1',
        marketLabel: 'Touches -> Total (Temps réglementaire)',
        selection: 'Total Plus de (36.5)',
        odds: 1.62,
        aiScore: 84,
      },
      context: { stake: true, tactical: true, home: true },
      marketAvailable: true,
    })
    const call = calls[0]
    assert.equal(call.name, 'sports-ai-advisor')
    assert.equal(call.body.action, 'verify_strategy_match')
    assert.equal(call.body.rule.code, '3.1')
    assert.equal(call.body.rule.rule_code, '3.1')
    assert.equal(call.body.market_available, true)
    assert.equal(call.body.context.stake, true)
    assert.equal(result.marketAssigned, true)
    assert.equal(result.aiScore, 84)
    assert.equal(result.tier, 'high-confidence')
    assert.equal(result.palier, 'Haute Confiance')
    assert.equal(result.palierConfirmed, true)
    assert.equal(result.targetOddsMin, 1.5)
    assert.equal(result.provider, 'Mistral Small (Direct Free)')
  } finally {
    setSupabaseClientForTests(null)
  }

  const advisor = await read('src/lib/aiAdvisor.js')
  assert.match(advisor, /verifyStrategyMatchWithAI/)
  assert.match(advisor, /action: 'verify_strategy_match'/)
  const strategie = await read('src/pages/Strategie.jsx')
  assert.match(strategie, /verifyStrategyMatchWithAI/)
  assert.match(strategie, /Audit IA/)
})

test('Edge Function : verify_strategy_match, posture critique, tournois et schéma Pro', async () => {
  const fn = await read('supabase/functions/sports-ai-advisor/index.ts')
  assert.match(fn, /action === "verify_strategy_match"/)
  assert.match(fn, /market_assigned/)
  assert.match(fn, /ai_score/)
  assert.match(fn, /target_odds_min/)
  assert.match(fn, /1\.50/)
  assert.match(fn, /Corners D=2/)
  assert.match(fn, /Fautes D=3/)
  assert.match(fn, /Touches D=4/)
  assert.match(fn, /Ne présente JAMAIS un pari comme « sûr » ou « garanti »/)
  assert.match(fn, /Coupe du Monde/)
  assert.match(fn, /World Cup/)
  assert.match(fn, /\bCAN\b/)
  assert.match(fn, /Euro/)
  assert.match(fn, /Copa/)
  assert.match(fn, /Champions League/)
  for (const field of [
    'selected_market_id',
    'selection_label',
    'risk_level',
    'teams_analysis',
    'context_and_tournament_factors',
    'probable_scenarios',
    'value_bets',
    'traps_to_avoid',
    'missing_data',
  ]) {
    assert.ok(fn.includes(field), `champ Pro manquant : ${field}`)
  }
  assert.match(fn, /posture neutre, critique et 100 % factuelle|Posture neutre, critique, 100 % factuelle|posture neutre, critique/i)
})

test('Analyseur Pro : 7 profils, rapport complet et bouton + Panier', async () => {
  const analyse = await read('src/pages/Analyse.jsx')
  for (const profile of [
    'Prudent',
    'Équilibré',
    'Agressif',
    'Spécialiste Buteurs',
    'Spécialiste Buts (+2,5 / BTTS)',
    'Combinés',
    'Paris Simples',
  ]) {
    assert.ok(analyse.includes(profile), `profil manquant : ${profile}`)
  }
  assert.match(analyse, /BETTOR_PROFILES/)
  assert.match(analyse, /ProAiAnalysisReport/)
  assert.match(analyse, /analyzeMatchWithSupabaseAI/)
  assert.match(analyse, /Profil de parieur/)
  assert.match(analyse, /Lancer l’analyse IA Pro/)
  assert.match(analyse, /bettorProfile/)

  const report = await read('src/components/ProAiAnalysisReport.jsx')
  assert.match(report, /Forces/)
  assert.match(report, /Faiblesses/)
  assert.match(report, /Scénarios probables/)
  assert.match(report, /Value bets détectés/)
  assert.match(report, /\+ Panier/)
  assert.match(report, /Pièges à éviter/)
  assert.match(report, /données manquantes|Données manquantes|missing/i)
  assert.match(report, /18\+/)
  assert.match(report, /teams_analysis/)
  assert.match(report, /probable_scenarios/)
  assert.match(report, /value_bets/)
  assert.match(report, /traps_to_avoid/)
  assert.match(report, /missing_data/)
})

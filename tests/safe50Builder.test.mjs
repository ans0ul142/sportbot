import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { buildSafe50Combo } from '../src/lib/safe50Builder.js'
import { shortMarketLine } from '../src/lib/marketLabels.js'
import { archiveCombos, evaluateCombo, evaluateSelection } from '../src/lib/comboHistory.js'
import { strategyRuleId } from '../src/lib/historyFilters.js'

const NOW = Date.parse('2026-12-17T10:00:00Z')

test('Safe 50 : libellés de marché nettoyés (aucun commentaire descriptif)', () => {
  assert.equal(shortMarketLine({ market: 'Double chance', selection: '1X — domicile ou nul' }), 'Double chance : 1X')
  assert.equal(shortMarketLine({ market: 'Double chance', selection: '12 — pas de nul' }), 'Double chance : 12')
  assert.equal(shortMarketLine({ market: 'Double chance', selection: 'X2 — extérieur ou nul' }), 'Double chance : X2')
  assert.equal(shortMarketLine({ market: '1X2', selection: 'V1 — Victoire domicile' }), '1X2 : V1')
  assert.equal(shortMarketLine({ market: 'Total', selection: '(1.5) Plus de' }), 'Total : Plus de (1.5)')
  assert.equal(shortMarketLine({ market: 'Les deux équipes marquent', selection: 'Oui' }), 'BTTS : Oui')
})

const match = ({
  id,
  sport = 'football',
  hours = 10,
  status = 'upcoming',
  home = `Home ${id}`,
  away = `Away ${id}`,
}) => ({
  id,
  sport,
  home,
  away,
  leagueName: 'Ligue test',
  kickoffISO: new Date(NOW + hours * 3600 * 1000).toISOString(),
  status,
  country: 'France',
  markets: [
    { market: '1X2', selection: 'V1', probability: 0.92 },
    { market: 'Double chance', selection: '1X', probability: 0.95 },
    { market: 'Total', selection: 'Plus de (1.5)', probability: 0.9 },
  ],
})

test('Safe 50 : fenêtres 48 h football / 72 h autres sports', () => {
  const combo = buildSafe50Combo(
    [
      match({ id: 'foot-ok', hours: 47 }),
      match({ id: 'foot-trop-tard', hours: 49 }),
      match({ id: 'basket-ok', sport: 'basketball', hours: 71 }),
      match({ id: 'basket-trop-tard', sport: 'basketball', hours: 73 }),
      match({ id: 'foot-fini', hours: 2, status: 'finished' }),
      match({ id: 'foot-live', hours: -1, status: 'live' }),
    ],
    { now: NOW },
  )
  const ids = combo.picks.map((pick) => pick.matchId)
  assert.ok(ids.includes('foot-ok'))
  assert.ok(ids.includes('basket-ok'))
  assert.ok(ids.includes('foot-live'))
  assert.ok(!ids.includes('foot-trop-tard'))
  assert.ok(!ids.includes('basket-trop-tard'))
  assert.ok(!ids.includes('foot-fini'))
  assert.equal(new Set(ids).size, ids.length, 'une seule sélection par match')
})

test('Safe 50 : cotes 1.10–1.30, marchés autorisés et choix le plus sûr', () => {
  const combo = buildSafe50Combo(
    [match({ id: 'a' }), match({ id: 'b', sport: 'basketball', hours: 20 })],
    { now: NOW },
  )
  assert.ok(combo.picks.length > 0)
  assert.equal(combo.sport, 'strategie-1xbet')
  assert.equal(combo.ruleId, 'safe-50')
  for (const pick of combo.picks) {
    assert.ok(['1X2', 'Double chance', 'Total', 'BTTS', '1re MT', 'Handicap'].includes(pick.market))
    assert.ok(pick.odds >= 1.1 && pick.odds <= 1.3, `cote hors bornes : ${pick.odds}`)
    assert.ok(pick.probability > 0 && pick.probability < 1)
    assert.ok(pick.successRate >= 0 && pick.successRate <= 100)
    assert.equal(pick.status, 'pending')
  }
  assert.equal(
    combo.totalOdds,
    Math.round(combo.picks.reduce((acc, pick) => acc * pick.odds, 1) * 100) / 100,
  )
  assert.equal(combo.count, combo.picks.length)

  // La sélection retenue par match est la plus probable parmi les candidates
  // éligibles (1N2 / Double chance / Total). Un ticket 1N2 ou DC doit avoir
  // une probabilité au moins égale à sa cote inversée.
  for (const pick of combo.picks) {
    assert.ok(Math.abs(pick.odds - 1.045 / pick.probability) < 0.02)
  }

  const restricted = buildSafe50Combo([match({ id: 'c' })], {
    now: NOW,
    minOdds: 1.25,
    maxOdds: 1.3,
  })
  for (const pick of restricted.picks) {
    assert.ok(pick.odds >= 1.25 && pick.odds <= 1.3)
  }
})

test('Safe 50 : plafond de 50 matchs', () => {
  const matches = Array.from({ length: 58 }, (_, index) =>
    match({ id: `m${index}`, hours: 1 + (index % 40) }),
  )
  const combo = buildSafe50Combo(matches, { now: NOW })
  assert.equal(combo.picks.length, 50)
  assert.equal(combo.count, 50)
  assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, 50)
  assert.equal(combo.maxPicks, 50)
})

test('Safe 50 : marque sport strategie-1xbet et intègre l’historique', () => {
  const combo = buildSafe50Combo([match({ id: 'hist' })], { now: NOW })
  assert.equal(combo.picks.length, 1)
  assert.equal(strategyRuleId(combo), 'safe-50')

  const [archived] = archiveCombos([combo], { date: '2026-12-17' })
  assert.equal(archived.sport, 'strategie-1xbet')
  assert.equal(archived.ruleId, 'safe-50')
  assert.equal(archived.picks.length, 1)
  assert.equal(archived.picks[0].market, combo.picks[0].market)
  assert.equal(archived.picks[0].selection, combo.picks[0].selection)

  // Les sélections 1N2 / Total / Double chance restent évaluables par le score.
  const result = { status: 'finished', score: { home: 2, away: 0 } }
  assert.equal(
    evaluateSelection(
      { market: '1N2', selection: 'Victoire Home x', home: 'Home x', away: 'Away x' },
      result,
    ).status,
    'won',
  )
  assert.equal(
    evaluateSelection({ market: 'Double chance', selection: 'X2' }, result).status,
    'lost',
  )
  assert.equal(
    evaluateSelection({ market: 'Total buts', selection: 'Moins de (3.5) buts' }, result).status,
    'won',
  )
  const comboEvaluation = evaluateCombo(
    {
      ...archived,
      picks: [
        { ...archived.picks[0], market: 'Total', selection: 'Moins de (3.5)' },
      ],
    },
    { hist: result },
  )
  assert.equal(comboEvaluation.status, 'won')
})

test('pages : Safe 50 déplacé dans Pronos, Stratégie dédiée aux 14 règles', async () => {
  const strategie = await readFile(new URL('../src/pages/Strategie.jsx', import.meta.url), 'utf8')
  const pronos = await readFile(new URL('../src/pages/Pronos.jsx', import.meta.url), 'utf8')
  const builder = await readFile(new URL('../src/lib/safe50Builder.js', import.meta.url), 'utf8')

  // Le constructeur de droite de Stratégie reste 100 % Combiné Stratégie.
  assert.match(strategie, /Combiné Stratégie \(5 max\)/)
  assert.match(strategie, /sport: 'strategie-1xbet'/)
  assert.match(strategie, /saveGeneratedCombo/)
  assert.match(strategie, /lg:grid-cols-12/)
  assert.match(strategie, /lg:col-span-7/)
  assert.match(strategie, /lg:col-span-5/)
  assert.match(strategie, /Historique Stratégie/)
  assert.match(strategie, /Combiné personnalisé/)
  assert.doesNotMatch(strategie, /Générer Combiné 50/)
  assert.doesNotMatch(strategie, /Combiné Sécurisé 50/)
  assert.doesNotMatch(strategie, /safe50Builder/)

  // Mega Safe 50 vit désormais dans « Mes pronos sur mesure ».
  assert.match(pronos, /import \{ buildSafe50Combo, loadSafe50Matches, rebuildSafe50Combo \} from '\.\.\/lib\/safe50Builder'/)
  assert.match(pronos, /from '\.\.\/lib\/share'/)
  assert.match(pronos, /copyText/)
  assert.match(pronos, /formatTicketFor1xBet/)
  assert.match(pronos, /buildSafe50ShareLinks/)
  assert.match(pronos, /openShare\(safe50Share\.whatsapp\)/)
  assert.match(pronos, /openShare\(safe50Share\.telegram\)/)
  assert.match(pronos, /Partager WhatsApp/)
  assert.match(pronos, /Partager Telegram/)
  assert.match(pronos, /saveGeneratedCombo/)
  assert.match(pronos, /buildSafe50Combo\(/)
  assert.match(pronos, /loadSafe50Matches\(/)
  assert.match(pronos, /Combiné Sécurisé 50/)
  assert.match(pronos, /Générer Combiné 50 · Discipline active/)
  assert.match(pronos, /Générer Combiné 50 · Multi-Discipline/)
  assert.match(pronos, /scope.*single|Discipline active/)
  assert.match(pronos, /Copier ticket 1xBet/)
  assert.match(pronos, /Enregistrer dans l'historique/)
  assert.match(pronos, /sport: 'strategie-1xbet'/)
  assert.match(pronos, /persistSafe50/)
  assert.match(pronos, /removeSafe50Pick/)
  assert.match(pronos, /Cote totale cumulée/)
  assert.match(pronos, /Gain potentiel/)

  assert.match(builder, /maxPicks = 50/)
  assert.match(builder, /minOdds = 1\.1/)
  assert.match(builder, /maxOdds = 1\.3/)
  assert.match(builder, /loadSafe50Matches/)
})

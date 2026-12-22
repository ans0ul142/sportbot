import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { shortMarketLine, shortMarketName, shortSelection } from '../src/lib/marketLabels.js'
import { buildSafe50Combo, rebuildSafe50Combo, safe50Odd } from '../src/lib/safe50Builder.js'
import { setSupabaseClientForTests } from '../src/lib/supabase.js'
import { deepFilterSafe50WithAI } from '../src/lib/aiAdvisor.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-22T10:00:00Z')

const match = (id, overrides = {}) => ({
  id,
  sport: 'football',
  home: `Home ${id}`,
  away: `Away ${id}`,
  leagueName: 'Ligue test',
  country: 'France',
  kickoffISO: new Date(NOW + 10 * 3600 * 1000).toISOString(),
  status: 'upcoming',
  ...overrides,
})

test('libellés courts : Double chance : 1X/12/X2, 1X2 : V1/X/V2, Total : Plus de (1.5), BTTS : Oui', () => {
  assert.equal(
    shortMarketLine({ market: 'Double chance', selection: '1X — domicile ou nul' }),
    'Double chance : 1X',
  )
  assert.equal(shortMarketLine({ market: 'Double chance', selection: '12 — pas de nul' }), 'Double chance : 12')
  assert.equal(shortMarketLine({ market: 'Double chance', selection: 'X2 — extérieur ou nul' }), 'Double chance : X2')
  assert.equal(shortMarketLine({ market: '1X2', selection: 'V1 — Victoire domicile' }), '1X2 : V1')
  assert.equal(shortMarketLine({ market: '1X2', selection: 'X' }), '1X2 : X')
  assert.equal(shortMarketLine({ market: '1X2', selection: 'V2 — Victoire extérieur' }), '1X2 : V2')
  assert.equal(shortMarketLine({ market: 'Total : (1.5) Plus de', selection: '(1.5) Plus de' }), 'Total : Plus de (1.5)')
  assert.equal(shortMarketLine({ market: 'Total Plus de (2.5)', selection: 'Total Plus de (2.5)' }), 'Total : Plus de (2.5)')
  assert.equal(
    shortMarketLine({ market: 'Les deux équipes marquent', selection: 'Oui' }),
    'BTTS : Oui',
  )
  assert.equal(shortMarketLine({ market: '1re MT', selection: 'V1' }), '1re MT : V1')
  assert.equal(shortMarketLine({ market: 'Handicap', selection: 'Home -4,5' }), 'Handicap : -4.5')
  assert.equal(shortMarketLine({ market: '1X2', selection: 'Victoire Arsenal', home: 'Arsenal', away: 'Chelsea' }), '1X2 : V1')
  assert.equal(shortSelection({ market: '1X2', selection: 'Match nul' }), 'X')
  assert.equal(shortMarketName('Les deux équipes marquent'), 'BTTS')
  assert.equal(shortMarketName('Over/Under 2.5'), 'Total')
})

test('Safe 50 : cotes 1.10–1.30, probabilité ≥ 90 %, un seul pari par match', () => {
  const matches = Array.from({ length: 12 }, (_, index) =>
    match(`m${index}`, {
      markets: [
        { market: '1X2', selection: 'V1', probability: 0.91 },
        { market: 'Double chance', selection: '1X', probability: 0.96 },
        { market: 'BTTS', selection: 'Oui', probability: 0.9 },
      ],
    }),
  )
  const combo = buildSafe50Combo(matches, { now: NOW, scope: 'multi' })
  assert.equal(combo.picks.length, 12)
  assert.equal(combo.count, 12)
  assert.equal(combo.highProbabilityCount, 12)
  assert.equal(combo.fallbackUsed, false)
  for (const pick of combo.picks) {
    assert.ok(pick.odds >= 1.1 && pick.odds <= 1.3, `cote hors plage ${pick.odds}`)
    assert.ok(pick.probability >= 0.9)
    assert.equal(pick.probability, 0.91)
    assert.equal(pick.market, '1X2')
    assert.equal(pick.selection, 'V1')
    assert.ok(Math.abs(pick.odds - safe50Odd(pick.probability)) < 0.011)
  }
  assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, 12)
})

test('Safe 50 : repli ≥ 85 % si moins de 10 matchs atteignent 90 %, sinon 90 % strict', () => {
  // 3 matchs à 91 % + 3 à 87 % : moins de 10 à 90 % → repli 85–90 %.
  const mixed = [
    ...Array.from({ length: 3 }, (_, i) =>
      match(`high-${i}`, { markets: [{ market: '1X2', selection: 'V1', probability: 0.91 }] }),
    ),
    ...Array.from({ length: 3 }, (_, i) =>
      match(`low-${i}`, { markets: [{ market: '1X2', selection: 'V1', probability: 0.87 }] }),
    ),
  ]
  const fallback = buildSafe50Combo(mixed, { now: NOW })
  assert.equal(fallback.highProbabilityCount, 3)
  assert.equal(fallback.fallbackUsed, true)
  assert.equal(fallback.picks.length, 6)
  assert.ok(fallback.picks.some((pick) => pick.probability === 0.87))

  // 10 matchs à 91 % : seuls les ≥ 90 % sont conservés, pas les 87 %.
  const many = [
    ...Array.from({ length: 10 }, (_, i) =>
      match(`many-${i}`, { markets: [{ market: '1X2', selection: 'V1', probability: 0.91 }] }),
    ),
    ...Array.from({ length: 4 }, (_, i) =>
      match(`fallback-${i}`, { markets: [{ market: '1X2', selection: 'V1', probability: 0.87 }] }),
    ),
  ]
  const strict = buildSafe50Combo(many, { now: NOW })
  assert.equal(strict.highProbabilityCount, 10)
  assert.equal(strict.fallbackUsed, false)
  assert.equal(strict.picks.length, 10)
  assert.ok(strict.picks.every((pick) => pick.probability >= 0.9))

  // Sous 85 % : jamais retenu.
  const tooLow = buildSafe50Combo(
    [match('too-low', { markets: [{ market: '1X2', selection: 'V1', probability: 0.84 }] })],
    { now: NOW },
  )
  assert.equal(tooLow.picks.length, 0)
})

test('Safe 50 : tous les marchés sont évalués (BTTS, 1re MT, Handicap, Totaux)', () => {
  const markets = [
    ['btts', { market: 'BTTS', selection: 'Oui', probability: 0.92 }],
    ['half', { market: '1re MT', selection: 'V1', probability: 0.92 }],
    ['handicap', { market: 'Handicap', selection: 'Home -4,5', probability: 0.92 }],
    ['total', { market: 'Total', selection: 'Plus de (1.5)', probability: 0.92 }],
  ]
  for (const [id, market] of markets) {
    const combo = buildSafe50Combo([match(id, { markets: [market] })], { now: NOW })
    assert.equal(combo.picks.length, 1, `${id} : marché non évalué`)
    assert.equal(combo.picks[0].matchId, id)
    assert.match(combo.picks[0].market, /BTTS|1re MT|Handicap|Total/)
  }
  // Le plus probable du match est choisi, une seule fois.
  const best = buildSafe50Combo(
    [
      match('best', {
        markets: [
          { market: 'BTTS', selection: 'Oui', probability: 0.86 },
          { market: '1re MT', selection: 'V1', probability: 0.93 },
          { market: '1X2', selection: 'V1', probability: 0.9 },
        ],
      }),
    ],
    { now: NOW },
  )
  assert.equal(best.picks.length, 1)
  assert.equal(best.picks[0].market, '1re MT')
  assert.equal(best.picks[0].selection, 'V1')
  assert.equal(best.picks[0].probability, 0.93)
})

test('Safe 50 : modes single (discipline active) et multi (5 disciplines)', () => {
  const matches = [
    match('foot', { sport: 'football', markets: [{ market: '1X2', selection: 'V1', probability: 0.92 }] }),
    match('basket', { sport: 'basketball', markets: [{ market: '1X2', selection: 'V1', probability: 0.92 }] }),
    match('tennis', { sport: 'tennis', markets: [{ market: '1X2', selection: 'V1', probability: 0.92 }] }),
    match('volley', { sport: 'volleyball', markets: [{ market: '1X2', selection: 'V1', probability: 0.92 }] }),
    match('hockey', { sport: 'hockey', markets: [{ market: '1X2', selection: 'V1', probability: 0.92 }] }),
  ]
  const basketball = buildSafe50Combo(matches, { now: NOW, scope: 'single', sport: 'basketball' })
  assert.equal(basketball.scope, 'single')
  assert.equal(basketball.sportScope, 'basketball')
  assert.deepEqual(basketball.picks.map((pick) => pick.sport), ['basketball'])
  const multi = buildSafe50Combo(matches, { now: NOW, scope: 'multi' })
  assert.equal(multi.scope, 'multi')
  assert.deepEqual(
    new Set(multi.picks.map((pick) => pick.sport)),
    new Set(['football', 'basketball', 'tennis', 'volleyball', 'hockey']),
  )
  assert.equal(multi.picks.length, 5)
})

test('Safe 50 : 1 sélection maximum par match et plafond 50', () => {
  const matches = Array.from({ length: 58 }, (_, index) =>
    match(`cap-${index}`, {
      markets: [
        { market: '1X2', selection: 'V1', probability: 0.92 },
        { market: 'Double chance', selection: '1X', probability: 0.97 },
      ],
    }),
  )
  const combo = buildSafe50Combo(matches, { now: NOW })
  assert.equal(combo.picks.length, 50)
  assert.equal(combo.maxPicks, 50)
  assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, 50)
  // Un match avec deux marchés à 92 % ne produit qu'une sélection.
  const one = buildSafe50Combo(
    [
      match('one', {
        markets: [
          { market: '1X2', selection: 'V1', probability: 0.92 },
          { market: 'Double chance', selection: '1X', probability: 0.94 },
        ],
      }),
    ],
    { now: NOW },
  )
  assert.equal(one.picks.length, 1)
  assert.equal(one.picks[0].probability, 0.94)
})

test('deepFilterSafe50WithAI : filtre + ordonne sans renvoyer de commentaire, repli silencieux', async () => {
  const candidates = [
    { matchId: 'a', home: 'A', away: 'B', market: '1X2', selection: 'V1', probability: 0.92, odds: 1.14 },
    { matchId: 'b', home: 'C', away: 'D', market: '1X2', selection: 'V1', probability: 0.91, odds: 1.15 },
    { matchId: 'c', home: 'E', away: 'F', market: '1X2', selection: 'V1', probability: 0.9, odds: 1.16 },
  ]
  const calls = []
  setSupabaseClientForTests({
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, body: options.body })
        return {
          data: {
            selections: [
              { match_id: 'c', rank: 1, keep: true },
              { match_id: 'a', rank: 2, keep: true },
              { match_id: 'b', rank: 3, keep: false },
            ],
            provider_used: 'Test IA',
          },
          error: null,
        }
      },
    },
  })
  try {
    const result = await deepFilterSafe50WithAI(candidates, { scope: 'multi' })
    assert.deepEqual(result.map((pick) => pick.matchId), ['c', 'a'])
    assert.equal(calls[0].body.action, 'filter_safe50_events')
    assert.equal(calls[0].body.candidates.length, 3)
    for (const pick of result) {
      assert.equal('reasoning' in pick, false)
      assert.equal('comment' in pick, false)
      assert.equal('aiAdvice' in pick, false)
    }
  } finally {
    setSupabaseClientForTests(null)
  }

  // Panne IA : la liste pré-filtrée est conservée, sans exception.
  setSupabaseClientForTests({
    functions: {
      invoke: async () => {
        throw new Error('Réseau indisponible')
      },
    },
  })
  try {
    const fallback = await deepFilterSafe50WithAI(candidates)
    assert.deepEqual(fallback.map((pick) => pick.matchId), ['a', 'b', 'c'])
  } finally {
    setSupabaseClientForTests(null)
  }
})

test('Edge Function : action filter_safe50_events, sortie IDs + rangs uniquement', async () => {
  const edge = await read('supabase/functions/sports-ai-advisor/index.ts')
  assert.match(edge, /action === "filter_safe50_events"/)
  assert.match(edge, /enjeu réel|rotation|derby|piège/i)
  assert.match(edge, /match_id.*keep.*rank|keep.*rank/s)
  assert.match(edge, /selections: orderedIds\.map/)
  assert.match(edge, /filtered: selected\.length > 0/)
  // Aucun commentaire dans la réponse d'API.
  assert.doesNotMatch(edge, /commentaires?:\s*[^,]+,/)
  const pronos = await read('src/pages/Pronos.jsx')
  assert.match(pronos, /deepFilterSafe50WithAI/)
  assert.match(pronos, /Générer Combiné 50 · Discipline active/)
  assert.match(pronos, /Générer Combiné 50 · Multi-Discipline/)
  assert.match(pronos, /aiAdvice: ''/)
  assert.match(pronos, /aiAdvice: ''/)
  assert.doesNotMatch(pronos, /aiAdvice: `Combiné Sécurisé|reasoning:|commentaire IA/)
})

test('Pronos : ticket Safe 50 sans bloc de commentaire (children retiré)', async () => {
  const pronos = await read('src/pages/Pronos.jsx')
  const start = pronos.indexOf('safe50.picks.map')
  const end = pronos.indexOf('</div>', start)
  assert.ok(start > 0 && end > start)
  const block = pronos.slice(start, end)
  assert.doesNotMatch(block, /Badge|commentaire|reasoning|aiAdvice/)
  assert.match(block, /TicketMatchRow/)
  assert.match(block, /onRemove/)
})

test('rebuildSafe50Combo recalcule totalOdds après filtre IA silencieux', () => {
  const base = buildSafe50Combo(
    [
      match('a', { markets: [{ market: '1X2', selection: 'V1', probability: 0.92 }] }),
      match('b', { markets: [{ market: '1X2', selection: 'V1', probability: 0.91 }] }),
    ],
    { now: NOW },
  )
  const rebuilt = rebuildSafe50Combo(base, base.picks.slice(0, 1))
  assert.equal(rebuilt.count, 1)
  assert.equal(rebuilt.totalOdds, rebuilt.picks[0].odds)
  assert.equal(rebuilt.picks.length, 1)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { shortMarketLine, shortMarketName, shortSelection } from '../src/lib/marketLabels.js'
import { buildSafe50Combo, rebuildSafe50Combo, refillSafe50, safe50Odd } from '../src/lib/safe50Builder.js'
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

test('Safe 50 : cote réelle ≥ 1.10, probabilité ≥ 80 %, le plus sûr par match', () => {
  const matches = Array.from({ length: 12 }, (_, index) =>
    match(`m${index}`, {
      markets: [
        { market: '1X2', selection: 'V1', probability: 0.84 },
        // 96 % : cote réelle 1.01, sous le minimum de 1.10.
        { market: 'Double chance', selection: '1X', probability: 0.96 },
        { market: 'BTTS', selection: 'Oui', probability: 0.81 },
      ],
    }),
  )
  const combo = buildSafe50Combo(matches, { now: NOW, scope: 'multi' })
  assert.equal(combo.picks.length, 12)
  assert.equal(combo.count, 12)
  for (const pick of combo.picks) {
    assert.ok(pick.odds >= 1.1 && pick.odds <= 1.3, `cote hors plage ${pick.odds}`)
    assert.equal(pick.probability, 0.84)
    assert.equal(pick.selection, 'V1')
    assert.ok(pick.odds < 1 / pick.probability, 'la marge baisse la cote')
    assert.equal(pick.odds, safe50Odd(pick.probability))
  }
})

const at = (id, probability, days) =>
  match(id, {
    kickoffISO: new Date(NOW + days * 864e5).toISOString(),
    markets: [{ market: '1X2', selection: 'V1', probability }],
  })
const many = (prefix, count, probability, days) =>
  Array.from({ length: count }, (_, i) => at(`${prefix}${i}`, probability, days))

test('Safe 50 : la période s’allonge jusqu’à réunir 50 matchs à 80 %', () => {
  const week = buildSafe50Combo([...many('a', 30, 0.85, 2.5), ...many('b', 30, 0.82, 6.5), ...many('c', 30, 0.86, 12)], { now: NOW })
  assert.equal(week.picks.length, 50)
  assert.equal(week.days, 7, 'aussi court que possible')
  assert.ok(week.picks.every((pick) => pick.probability >= 0.8))
  assert.ok(week.reserve.length > 0)
})

test('Safe 50 : s’il en manque, cotes au-dessus de 1.30 permises, jamais sous 1.10', () => {
  const combo = buildSafe50Combo([...many('a', 20, 0.85, 3), ...many('b', 40, 0.72, 5), ...many('c', 20, 0.65, 5)], { now: NOW })
  assert.equal(combo.picks.length, 50)
  assert.equal(combo.picks.filter((pick) => pick.probability === 0.85).length, 20)
  assert.ok(combo.picks.some((pick) => pick.odds > 1.3))
  assert.ok(combo.picks.every((pick) => pick.odds >= 1.1 && pick.probability >= 0.7))
  assert.equal(buildSafe50Combo(many('z', 5, 0.65, 2), { now: NOW }).picks.length, 0)
})

test('Safe 50 : un match écarté par l’IA est remplacé, toujours 50', () => {
  const base = buildSafe50Combo(many('a', 60, 0.84, 3), { now: NOW })
  const next = refillSafe50(base.picks.slice(5), base)
  assert.equal(next.length, 50)
  assert.equal(new Set(next.map((pick) => pick.matchId)).size, 50)
  assert.ok(!next.some((pick) => pick.matchId === base.picks[0].matchId), 'remplacé par la réserve')
  const short = buildSafe50Combo(many('b', 50, 0.84, 3), { now: NOW })
  assert.equal(refillSafe50(short.picks.slice(5), short).length, 50, 'sans réserve, on garde les 50')
})

test('Safe 50 : tous les marchés sont évalués (BTTS, 1re MT, Handicap, Totaux)', () => {
  const markets = [
    ['btts', { market: 'BTTS', selection: 'Oui', probability: 0.85 }],
    ['half', { market: '1re MT', selection: 'V1', probability: 0.85 }],
    ['handicap', { market: 'Handicap', selection: 'Home -4,5', probability: 0.85 }],
    ['total', { market: 'Total', selection: 'Plus de (1.5)', probability: 0.85 }],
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
          { market: 'BTTS', selection: 'Oui', probability: 0.81 },
          { market: '1re MT', selection: 'V1', probability: 0.86 },
          { market: '1X2', selection: 'V1', probability: 0.83 },
        ],
      }),
    ],
    { now: NOW },
  )
  assert.equal(best.picks.length, 1)
  assert.equal(best.picks[0].market, '1re MT')
  assert.equal(best.picks[0].selection, 'V1')
  assert.equal(best.picks[0].probability, 0.86)
})

test('Safe 50 : modes single (discipline active) et multi (5 disciplines)', () => {
  const matches = [
    match('foot', { sport: 'football', markets: [{ market: '1X2', selection: 'V1', probability: 0.85 }] }),
    match('basket', { sport: 'basketball', markets: [{ market: '1X2', selection: 'V1', probability: 0.85 }] }),
    match('tennis', { sport: 'tennis', markets: [{ market: '1X2', selection: 'V1', probability: 0.85 }] }),
    match('volley', { sport: 'volleyball', markets: [{ market: '1X2', selection: 'V1', probability: 0.85 }] }),
    match('hockey', { sport: 'hockey', markets: [{ market: '1X2', selection: 'V1', probability: 0.85 }] }),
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
        { market: '1X2', selection: 'V1', probability: 0.85 },
        { market: 'Double chance', selection: '1X', probability: 0.97 },
      ],
    }),
  )
  const combo = buildSafe50Combo(matches, { now: NOW })
  assert.equal(combo.picks.length, 50)
  assert.equal(combo.maxPicks, 50)
  assert.equal(new Set(combo.picks.map((pick) => pick.matchId)).size, 50)
  // Un match avec deux marchés éligibles ne produit qu'une sélection.
  const one = buildSafe50Combo(
    [
      match('one', {
        markets: [
          { market: '1X2', selection: 'V1', probability: 0.85 },
          { market: 'Double chance', selection: '1X', probability: 0.86 },
        ],
      }),
    ],
    { now: NOW },
  )
  assert.equal(one.picks.length, 1)
  assert.equal(one.picks[0].probability, 0.86)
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
      match('a', { markets: [{ market: '1X2', selection: 'V1', probability: 0.85 }] }),
      match('b', { markets: [{ market: '1X2', selection: 'V1', probability: 0.84 }] }),
    ],
    { now: NOW },
  )
  const rebuilt = rebuildSafe50Combo(base, base.picks.slice(0, 1))
  assert.equal(rebuilt.count, 1)
  assert.equal(rebuilt.totalOdds, rebuilt.picks[0].odds)
  assert.equal(rebuilt.picks.length, 1)
})

import test from 'node:test'
import assert from 'node:assert/strict'

import { canSeeCombo, canSeeHistoryCombo } from '../src/lib/access.js'
import { evaluateSelection } from '../src/lib/comboHistory.js'
import { publicHistory, publicPrevisions } from '../src/lib/publicData.js'
import { premiumStore } from '../scripts/premium-store.mjs'

const pick = (n) => ({ matchId: `m${n}`, home: `H${n}`, away: `A${n}`, kickoffISO: '2026-12-26T15:00:00Z', market: 'Double chance', selection: `SECRET${n}`, selectionFull: `SECRET${n}`, odds: 1.23, probability: 0.77, analysis: { tip: `SECRET${n}` } })
const combo = (n, status = 'pending') => ({ id: `c${n}`, label: 'Duo Kôrô', sport: 'football', styleKey: 'safe-duo', status, totalOdds: 9.87, picks: [pick(n)] })
const fixture = { fixtureId: 'f1', sport: 'football', home: 'H', away: 'A', kickoffISO: 'x', probs: { home: 0.777 }, expectedGoals: { homeGoals: 1.555 }, volumes: { corners: { total: 9.111 } } }
const doc = {
  generatedAt: 'g', season: 's', totals: {}, teamStats: { x: 'SECRET_STATS' },
  leagues: { epl: { name: 'Premier League', fixtures: [fixture] } },
  bySport: { football: { leagues: { epl: { fixtures: [fixture] } } } },
  combos: [1, 2, 3, 4].map((n) => combo(n)),
}

test('prévisions publiques : 2 combinés gratuits, aucun autre pari ni probabilité', () => {
  const text = JSON.stringify(publicPrevisions(doc))
  assert.match(text, /SECRET1/)
  assert.match(text, /SECRET2/)
  for (const leak of ['SECRET3', 'SECRET4', 'SECRET_STATS', '0.777', '1.555', '9.111', '"m3"']) assert.ok(!text.includes(leak), leak)
  const { combos, bySport } = publicPrevisions(doc)
  assert.deepEqual(combos.map((item) => Boolean(item.locked)), [false, false, true, true])
  assert.equal(combos[2].picks[0].home, 'H3')
  assert.equal(bySport.football.leagues.epl.fixtures[0].home, 'H')
  assert.equal(doc.combos[2].picks[0].selection, 'SECRET3', 'l’original n’est pas modifié')
})

test('historique public : résultats complets, paris en cours vidés', () => {
  const result = publicHistory({ generatedAt: 'g', combos: [combo(1, 'won'), combo(2, 'lost'), combo(3)] })
  const text = JSON.stringify(result)
  assert.ok(text.includes('SECRET1') && text.includes('SECRET2') && !text.includes('SECRET3'))
  assert.equal(result.combos[2].status, 'pending')
})

test('pari masqué : jamais jugé ni affiché comme lisible, même pour un abonné', () => {
  assert.equal(evaluateSelection({ locked: true, home: 'A', away: 'B' }, { status: 'finished', score: { home: 1, away: 0 } }).status, 'pending')
  assert.equal(canSeeCombo({ id: 'x', locked: true }, [], true), false)
  assert.equal(canSeeHistoryCombo({ locked: true }, true), false)
})

test('envoi à Supabase : absent sans secrets, erreur visible, schéma public', async () => {
  assert.equal(premiumStore({}), null)
  const calls = []
  const store = premiumStore({ SUPABASE_URL: 'https://x.co/', SUPABASE_SERVICE_ROLE_KEY: 'k' }, async (url, options) => {
    calls.push([url, options])
    return new Response(options.method ? null : '[{"data":{"combos":[]}}]', { status: options.method ? 201 : 200 })
  })
  assert.deepEqual(await store.read('history'), { combos: [] })
  await store.write('history', { combos: [1] })
  assert.equal(calls[1][1].headers['Content-Profile'], 'public')
  assert.match(calls[1][0], /^https:\/\/x\.co\/rest\/v1\/premium_data\?on_conflict=name$/)
  const broken = premiumStore({ SUPABASE_URL: 'https://x.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, async () => new Response('non', { status: 401 }))
  await assert.rejects(broken.read('history'), /Supabase 401/)
})

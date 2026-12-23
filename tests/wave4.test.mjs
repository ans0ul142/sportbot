import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { setSupabaseClientForTests } from '../src/lib/supabase.js'
import {
  hmacHex,
  verifyGeniusWebhookSignature,
} from '../supabase/functions/_shared/geniuspay.js'
import {
  analyzeLiveMatchWithAI,
  analyzeMatchWithSupabaseAI,
  auditHistoryWithAI,
  generateComboWithSupabaseAI,
  scanTopMatchesWithAI,
} from '../src/lib/aiAdvisor.js'
import {
  autoVerifyPendingCombos,
  deleteUserCombo,
  fetchUserCombos,
  saveGeneratedCombo,
  updateUserComboStatus,
} from '../src/lib/comboStorage.js'
import {
  WORLD_MATCHES_CACHE_TTL,
  __loadWorldMatchesForTests,
  __resetWorldMatchesCache,
  __seedWorldMatchesCache,
} from '../src/hooks/useWorldMatches.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const stubLocalStorage = () => {
  const store = new Map()
  const stub = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  const previous = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', {
    value: stub,
    configurable: true,
    writable: true,
  })
  return () => {
    if (previous === undefined) delete globalThis.localStorage
    else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: previous,
        configurable: true,
        writable: true,
      })
    }
  }
}

const makeInvoke = () => {
  const calls = []
  const invoke = async (name, { body }) => {
    calls.push({ name, body })
    if (body.action === 'audit_history') {
      return {
        data: {
          provider_used: 'DeepSeek',
          analysis_data: {
            summary: 'Bilan correct',
            strengths: ['Sélections SAFE'],
            recurring_mistakes: ['Trop de marchés'],
            adjustment_advice: 'Réduire à 5 matchs',
          },
        },
        error: null,
      }
    }
    if (body.action === 'analyze_live') {
      return {
        data: {
          provider_used: 'Groq',
          analysis_data: {
            selected_market_id: 'live-1x2-home',
            selection_label: 'Victoire Arsenal',
            odds: 1.8,
            confidence: 78,
            reasoning: 'Arsenal domine.',
          },
        },
        error: null,
      }
    }
    if (body.action === 'scan_matches') {
      return {
        data: {
          provider_used: 'Groq',
          combo_data: {
            selections: [
              { match_id: 'm1', market_id: 'm1-1x2-home', selection: 'Victoire Arsenal', odds: 1.7 },
              { match_id: 'm2', market_id: 'm2-btts', selection: 'Oui', odds: 1.65 },
            ],
            global_advice: 'Deux opportunités solides.',
          },
        },
        error: null,
      }
    }
    return { data: { analysis_data: { selection_label: 'Victoire Arsenal' } }, error: null }
  }
  return { calls, invoke }
}

test('aiAdvisor : actions explicites, filtrage des cotes et erreurs réseau', async () => {
  const { calls, invoke } = makeInvoke()
  setSupabaseClientForTests({ functions: { invoke } })
  try {
    await analyzeMatchWithSupabaseAI({
      match: { id: 'm1', home: 'Arsenal', away: 'Chelsea', sport: 'football' },
      markets: [
        { id: 'low', label: 'Cote basse', odds: 1.39 },
        { id: 'ok140', label: 'Cote 1.40', odds: 1.4 },
        { id: 'ok145', label: 'Cote 1.45', odds: 1.45 },
      ],
      strategy: { name: 'test', rules: 'r', minOdds: 1.4 },
    })
    const matchCall = calls.find((call) => call.body.action === 'analyze_match')
    assert.ok(matchCall)
    assert.equal(matchCall.name, 'sports-ai-advisor')
    assert.deepEqual(
      matchCall.body.available_markets.map((market) => market.id),
      ['ok140', 'ok145'],
    )

    await generateComboWithSupabaseAI({
      discipline: 'football',
      matches: [
        {
          id: 'm1',
          sport: 'football',
          home: 'Arsenal',
          away: 'Chelsea',
          markets: [{ id: 'low', odds: 1.39 }, { id: 'ok', odds: 1.41 }],
        },
      ],
      strategy: { name: 'test', rules: 'r', minOdds: 1.41 },
    })
    const comboCall = calls.find((call) => call.body.action === 'generate_combo')
    assert.ok(comboCall)
    assert.deepEqual(comboCall.body.matches_list[0].markets.map((market) => market.id), ['ok'])

    await auditHistoryWithAI({ total: 2, won: 1, lost: 1, pending: 0, winRate: 50 }, [], 'u1')
    const auditCall = calls.find((call) => call.body.action === 'audit_history')
    assert.ok(auditCall)
    assert.match(auditCall.body.match.id, /^audit-history-u1-\d+$/)
    assert.equal(auditCall.body.audit_context.winRate, 50)

    const live = await analyzeLiveMatchWithAI({
      id: 'l1',
      home: 'Arsenal',
      away: 'Chelsea',
      score: { home: 1, away: 0 },
      minute: "55'",
      leagueName: 'Premier League',
      sport: 'football',
      prediction: { sport: 'football', expectedGoals: { homeGoals: 1.6, awayGoals: 1.1 } },
    })
    const liveCall = calls.find((call) => call.body.action === 'analyze_live')
    assert.ok(liveCall)
    const leading = liveCall.body.available_markets.find((market) => market.id === 'live-1x2-home')
    assert.ok(leading.probability > 65, 'le score en cours compte')
    assert.equal(live.odds, leading.odds)
    assert.equal(liveCall.body.live_context.minute, 55)
    assert.equal(live.selection, 'Victoire Arsenal')
    assert.equal(live.provider, 'Groq')

    const scan = await scanTopMatchesWithAI(
      [
        { id: 'm1', home: 'Arsenal', away: 'Chelsea', sport: 'football', leagueName: 'PL', prediction: { sport: 'football', expectedGoals: { homeGoals: 2, awayGoals: 0.8 } } },
        { id: 'm2', home: 'Real', away: 'Barca', sport: 'football', leagueName: 'Liga', prediction: { sport: 'football', expectedGoals: { homeGoals: 1.5, awayGoals: 1.4 } } },
        { id: 'm3', home: 'Huntly', away: 'Formartine', sport: 'football', leagueName: 'Highland' },
      ],
      'Football',
    )
    const scanCall = calls.find((call) => call.body.action === 'scan_matches')
    assert.ok(scanCall)
    assert.deepEqual(scanCall.body.matches_list.map((item) => item.id), ['m1', 'm2'], 'sans vraies statistiques : exclu')
    assert.ok(scan.suggestions.every((item) => item.confidence >= 60 && item.odds >= 1.25))
    assert.equal(scan.suggestions.length, 2)
    assert.equal(scan.suggestions[0].matchId, 'm1')

    setSupabaseClientForTests({
      functions: {
        invoke: async () => ({ data: null, error: { message: 'Réseau indisponible' } }),
      },
    })
    const localFallback = await analyzeMatchWithSupabaseAI({
      match: { id: 'm1', home: 'A', away: 'B' },
      markets: [{ odds: 1.6 }],
    })
    assert.equal(localFallback.fallback, true)
    assert.equal(localFallback.provider_used, 'Repli local')
    assert.ok(localFallback.analysis_data?.selection_label)
    assert.doesNotMatch(JSON.stringify(localFallback), /Failed to send|Réseau indisponible/)
    await assert.rejects(
      () =>
        analyzeMatchWithSupabaseAI({
          match: { id: 'm1', home: 'A', away: 'B' },
          markets: [{ odds: 1.2 }],
        }),
      /cote minimale/,
    )
  } finally {
    setSupabaseClientForTests(null)
  }
})

test('comboStorage : cycle de vie local et auto-vérification des statuts', async () => {
  const restore = stubLocalStorage()
  setSupabaseClientForTests(null)
  try {
    const pick = (matchId, market, selection, home = 'Arsenal', away = 'Chelsea') => ({
      matchId,
      home,
      away,
      market,
      selection,
      odds: 1.7,
    })

    const won = await saveGeneratedCombo({
      combo: {
        label: 'Tous gagnants',
        totalOdds: 2.89,
        picks: [
          pick('m1', '1X2', 'Victoire Arsenal', 'Arsenal', 'Chelsea'),
          pick('m1', 'BTTS', 'Oui', 'Arsenal', 'Chelsea'),
        ],
      },
      sport: 'football',
      userId: null,
    })
    const lost = await saveGeneratedCombo({
      combo: {
        label: 'Un perdant',
        totalOdds: 2.89,
        picks: [
          pick('m1', '1X2', 'Victoire Arsenal', 'Arsenal', 'Chelsea'),
          pick('m2', 'BTTS', 'Oui', 'Real', 'Barca'),
        ],
      },
      sport: 'football',
      userId: null,
    })
    const pending = await saveGeneratedCombo({
      combo: {
        label: 'En attente',
        totalOdds: 1.7,
        picks: [pick('m3', '1X2', 'Victoire Lyon', 'Lyon', 'Nice')],
      },
      sport: 'football',
      userId: null,
    })

    assert.equal((await fetchUserCombos(undefined)).length, 3)
    const finished = [
      { id: 'm1', status: 'finished', home: 'Arsenal', away: 'Chelsea', score: { home: 2, away: 1 } },
      { id: 'm2', status: 'finished', home: 'Real', away: 'Barca', score: { home: 1, away: 0 } },
    ]
    const verified = await autoVerifyPendingCombos([won, lost, pending], finished)
    const byId = new Map(verified.map((combo) => [combo.id, combo]))
    assert.equal(byId.get(won.id).status, 'won')
    assert.equal(byId.get(lost.id).status, 'lost')
    assert.equal(byId.get(pending.id).status, 'pending')
    assert.equal(byId.get(won.id).picks[0].evaluation.status, 'won')
    assert.equal(byId.get(lost.id).picks[1].evaluation.status, 'lost')

    const stored = await fetchUserCombos(undefined)
    assert.equal(stored.find((combo) => combo.id === won.id).status, 'won')

    const updated = await updateUserComboStatus(pending.id, { status: 'won' })
    assert.equal(updated.status, 'won')
    await deleteUserCombo(lost.id)
    const remaining = await fetchUserCombos(undefined)
    assert.equal(remaining.some((combo) => combo.id === lost.id), false)
    assert.equal(remaining.find((combo) => combo.id === won.id).status, 'won')
  } finally {
    setSupabaseClientForTests(null)
    restore()
  }
})

test('useWorldMatches : TTL, cache partagé et requêtes simultanées', async () => {
  const originalFetch = globalThis.fetch
  let fetchCalls = 0
  globalThis.fetch = async () => {
    fetchCalls += 1
    return {
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        matches: [{ id: 'm1', home: 'Arsenal', away: 'Chelsea', sport: 'football' }],
        bySport: { football: [] },
        error: null,
      }),
    }
  }

  try {
    __resetWorldMatchesCache()
    fetchCalls = 0
    const first = await __loadWorldMatchesForTests()
    const second = await __loadWorldMatchesForTests()
    assert.equal(first.matches.length, 1)
    assert.equal(second.matches.length, 1)
    assert.equal(fetchCalls, 1, 'le cache doit servir la deuxième lecture')

    __resetWorldMatchesCache()
    fetchCalls = 0
    await Promise.all([
      __loadWorldMatchesForTests(),
      __loadWorldMatchesForTests(),
      __loadWorldMatchesForTests(),
    ])
    assert.equal(fetchCalls, 1, 'les appels simultanés doivent partager la même requête')

    __resetWorldMatchesCache()
    fetchCalls = 0
    __seedWorldMatchesCache(
      {
        matches: [{ id: 'old', home: 'A', away: 'B', sport: 'football' }],
        bySport: {},
        error: null,
      },
      Date.now() - WORLD_MATCHES_CACHE_TTL - 1000,
    )
    const refreshed = await __loadWorldMatchesForTests()
    assert.equal(fetchCalls, 1, 'un cache expiré doit être rechargé')
    assert.equal(refreshed.matches[0].id, 'm1')
  } finally {
    globalThis.fetch = originalFetch
    __resetWorldMatchesCache()
  }
})

test('dépôt : .gitignore protège les secrets et aucun secret n’est dans le frontend', async () => {
  const gitignore = await readFile(new URL('../.gitignore', import.meta.url), 'utf8')
  assert.match(gitignore, /^\.env/m)
  assert.match(gitignore, /^node_modules\//m)
  assert.match(gitignore, /^dist\//m)
  assert.match(gitignore, /^\.tmp\//m)

  const tracked = await readFile(new URL('../.env.example', import.meta.url), 'utf8')
  assert.match(tracked, /VITE_SUPABASE_ANON_KEY=/)
  assert.doesNotMatch(tracked, /service_role\s*=/i)
})

test('GeniusPay : timestamp JSON signé accepté sans en-tête, rejeu refusé', async () => {
  const secret = 'whsec_test_json_ts'
  const now = Date.now()
  const timestamp = String(Math.floor(now / 1000))
  const payload = {
    event: 'payment.success',
    timestamp,
    data: { reference: 'SBJSON1', status: 'completed' },
  }
  const rawBody = JSON.stringify(payload)
  const signature = await hmacHex(secret, `${timestamp}.${rawBody}`)

  assert.equal(
    await verifyGeniusWebhookSignature(rawBody, signature, '', secret, { now }),
    true,
    'le timestamp JSON signé doit être accepté si l’en-tête HTTP est absent',
  )

  const oldTimestamp = String(Math.floor((now - 301_000) / 1000))
  const oldPayload = { ...payload, timestamp: oldTimestamp }
  const oldRaw = JSON.stringify(oldPayload)
  const oldSignature = await hmacHex(secret, `${oldTimestamp}.${oldRaw}`)
  assert.equal(
    await verifyGeniusWebhookSignature(oldRaw, oldSignature, '', secret, { now }),
    false,
    'un timestamp JSON de plus de 5 minutes doit être refusé',
  )

  const createdAt = new Date(now).toISOString()
  const isoPayload = { event: 'payment.success', created_at: createdAt, data: payload.data }
  const isoRaw = JSON.stringify(isoPayload)
  const isoSignature = await hmacHex(secret, `${createdAt}.${isoRaw}`)
  assert.equal(
    await verifyGeniusWebhookSignature(isoRaw, isoSignature, '', secret, { now }),
    true,
    'created_at ISO signé doit aussi servir de repli',
  )
})

test('garde /admin et notification de paiement authentifiée', async () => {
  const guard = await read('src/components/RequireAdmin.jsx')
  assert.match(guard, /import \{ Navigate \} from 'react-router-dom'/)
  assert.match(guard, /import PageLoader from '\.\/PageLoader'/)
  assert.match(guard, /if \(loading\) return <PageLoader/)
  assert.match(guard, /return <Navigate to="\/dashboard" replace \/>/)
  assert.match(guard, /is_admin/)
  const app = await read('src/App.jsx')
  assert.match(app, /path="\/admin"/)
  assert.match(app, /<RequireAdmin>\s*<Admin \/>\s*<\/RequireAdmin>/s)

  const notify = await read('supabase/functions/notify-admin-payment/index.ts')
  assert.match(notify, /Authorization/)
  assert.match(notify, /getUser\(token\)/)
  assert.match(notify, /is_admin === true/)
  assert.match(notify, /if \(!token\) return json\(\{ error: 'Non authentifié' \}, 401/)
  assert.match(notify, /Origine non autorisée/)
  assert.match(notify, /resolveAllowedOrigin/)
  assert.match(notify, /\.\.\.vercel\.app|\.vercel\.app/)
  assert.match(notify, /APP_URL/)
  assert.match(notify, /tx\.user_id === user\.id/)
  assert.match(notify, /tx\.status !== 'pending'/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  applyWorldResultsAndExpiry,
  finalizeWorldMatches,
  resultDatesFor,
  worldDates,
} from '../src/lib/api.js'
import { isFutureUpcomingMatch, isSelectableMatch } from '../src/lib/matchFreshness.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-22T09:00:00.000Z')

const j1 = (id, home, away, overrides = {}) => ({
  id,
  sport: 'football',
  home,
  away,
  kickoffISO: '2026-12-21T20:00:00.000Z',
  status: 'upcoming',
  score: null,
  ...overrides,
})

test('J-1 : Chelsea 0-2 Aston Villa et Athletic 2-1 Betis résolus finished avec score + mi-temps', () => {
  const matches = [
    j1('chelsea', 'Chelsea', 'Aston Villa'),
    j1('athletic', 'Athletic Club', 'Real Betis'),
    {
      id: 'future',
      sport: 'football',
      home: 'Arsenal',
      away: 'Brentford',
      kickoffISO: '2026-12-22T20:00:00.000Z',
      status: 'upcoming',
      score: null,
    },
  ]
  const results = [
    {
      id: 'chelsea',
      sport: 'football',
      home: 'Chelsea',
      away: 'Aston Villa',
      kickoffISO: '2026-12-21T20:00:00.000Z',
      status: 'finished',
      score: { home: 0, away: 2 },
      halfScore: { home: 0, away: 1 },
    },
    {
      id: 'athletic',
      sport: 'football',
      home: 'Athletic Club',
      away: 'Real Betis',
      kickoffISO: '2026-12-21T20:00:00.000Z',
      status: 'finished',
      score: { home: 2, away: 1 },
      halfScore: { home: 1, away: 0 },
    },
  ]
  const resolved = applyWorldResultsAndExpiry(matches, results, { now: NOW })
  const chelsea = resolved.matches.find((match) => match.id === 'chelsea')
  const athletic = resolved.matches.find((match) => match.id === 'athletic')
  assert.equal(chelsea.status, 'finished')
  assert.deepEqual(chelsea.score, { home: 0, away: 2 })
  assert.deepEqual(chelsea.halfScore, { home: 0, away: 1 })
  assert.deepEqual(chelsea.halftimeScore, { home: 0, away: 1 })
  assert.equal(athletic.status, 'finished')
  assert.deepEqual(athletic.score, { home: 2, away: 1 })

  // Les matchs J-1 terminés ne sont jamais « À venir » ; le match futur oui.
  assert.equal(isFutureUpcomingMatch(chelsea, NOW), false)
  assert.equal(isFutureUpcomingMatch(athletic, NOW), false)
  assert.equal(isFutureUpcomingMatch(resolved.matches.find((match) => match.id === 'future'), NOW), true)
  assert.equal(isSelectableMatch(chelsea, NOW), false)
})

test('J-1/J : finalizeWorldMatches interroge fetchWorldResultsForDates et fusionne avant retour', async () => {
  const calls = []
  const data = {
    matches: [
      j1('chelsea', 'Chelsea', 'Aston Villa'),
      j1('athletic', 'Athletic Club', 'Real Betis'),
      {
        id: 'today',
        sport: 'football',
        home: 'Arsenal',
        away: 'Brentford',
        kickoffISO: '2026-12-22T05:00:00.000Z',
        status: 'live',
        score: null,
      },
    ],
  }
  const final = await finalizeWorldMatches(data, {
    now: NOW,
    forceResults: true,
    fetchResults: async (dates) => {
      calls.push(dates)
      return {
        matches: [
          {
            id: 'chelsea',
            home: 'Chelsea',
            away: 'Aston Villa',
            kickoffISO: '2026-12-21T20:00:00.000Z',
            status: 'finished',
            score: { home: 0, away: 2 },
            halfScore: { home: 0, away: 1 },
          },
          {
            id: 'athletic',
            home: 'Athletic Club',
            away: 'Real Betis',
            kickoffISO: '2026-12-21T20:00:00.000Z',
            status: 'finished',
            score: { home: 2, away: 1 },
          },
        ],
      }
    },
  })
  assert.deepEqual(calls, [['2026-12-21', '2026-12-22']])
  assert.equal(final.matches.find((match) => match.id === 'chelsea').status, 'finished')
  assert.equal(final.matches.find((match) => match.id === 'athletic').score.home, 2)
  assert.ok(final.resultsMerged >= 2)
  // Match du jour commencé depuis > 2 h 30 sans score : expiré, plus bloqué.
  const today = final.matches.find((match) => match.id === 'today')
  assert.equal(today.status, 'finished')
  assert.equal(today.expired, true)
  assert.equal(isFutureUpcomingMatch(today, NOW), false)
})

test('expiration : > 2 h sans score → live/stale, > 2 h 30 → finished/expired', () => {
  const matches = [
    {
      id: 'two-hours-fifteen',
      sport: 'football',
      home: 'A',
      away: 'B',
      kickoffISO: '2026-12-22T06:45:00.000Z',
      status: 'upcoming',
      score: null,
    },
    {
      id: 'three-hours',
      sport: 'football',
      home: 'C',
      away: 'D',
      kickoffISO: '2026-12-22T06:00:00.000Z',
      status: 'live',
      score: null,
    },
  ]
  const resolved = applyWorldResultsAndExpiry(matches, [], { now: NOW })
  const stale = resolved.matches.find((match) => match.id === 'two-hours-fifteen')
  const expired = resolved.matches.find((match) => match.id === 'three-hours')
  assert.equal(stale.status, 'live')
  assert.equal(stale.stale, true)
  assert.equal(expired.status, 'finished')
  assert.equal(expired.expired, true)
  assert.equal(expired.score, null)
  assert.equal(isFutureUpcomingMatch(stale, NOW), false)
  assert.equal(isFutureUpcomingMatch(expired, NOW), false)
})

test('cache navigateur : version world_v3 + purge des anciennes clés au démarrage', async () => {
  const api = await read('src/lib/api.js')
  assert.match(api, /const WORLD_CACHE_PREFIX = 'sportbot:world_v3:'/)
  assert.match(api, /purgeLegacyWorldCaches\(\)/)
  assert.match(api, /key\.startsWith\('sportbot:world_'\) && !key\.startsWith\(WORLD_CACHE_PREFIX\)/)
  assert.match(api, /readCache\(cacheKey, WORLD_CACHE_PREFIX\)/)
  assert.match(api, /writeCache\(cacheKey, payload, payload\.source, WORLD_CACHE_PREFIX\)/)
  assert.match(api, /const CACHE_PREFIX = 'sportbot:api:v2:'/)

  const previous = globalThis.localStorage
  const store = new Map([
    ['sportbot:world_v2:world:2026-12-21', '{"old":true}'],
    ['sportbot:world_old', '{"old":true}'],
    ['sportbot:world_v3:world:2026-12-21_2026-12-22', '{"keep":true}'],
    ['sportbot:api:v1:league', '{"old":true}'],
    ['sportbot:api:v2:league', '{"keep":true}'],
  ])
  const mockStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  // localStorage réel expose ses clés comme propriétés énumérables.
  for (const key of store.keys()) mockStorage[key] = store.get(key)
  globalThis.localStorage = mockStorage
  try {
    const { purgeLegacyWorldCaches } = await import('../src/lib/api.js')
    purgeLegacyWorldCaches()
    assert.equal(store.has('sportbot:world_v2:world:2026-12-21'), false)
    assert.equal(store.has('sportbot:world_old'), false)
    assert.equal(store.has('sportbot:api:v1:league'), false)
    assert.equal(store.has('sportbot:world_v3:world:2026-12-21_2026-12-22'), true)
    assert.equal(store.has('sportbot:api:v2:league'), true)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('serveur /api/world-fixtures : cache 30 s + fusion J-1/J avant réponse', async () => {
  const server = await read('api/world-fixtures.js')
  assert.match(server, /Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30'/)
  assert.match(server, /CDN-Cache-Control', 's-maxage=30, stale-while-revalidate=30'/)
  assert.match(server, /fetchWorldResultsForDates/)
  assert.match(server, /applyWorldResultsAndExpiry/)
  assert.match(server, /resultDatesFor/)
  assert.match(server, /resultsMerged/)
  assert.doesNotMatch(server, /s-maxage=180/)
})

test('useWorldMatches : 45 s + visibilitychange/focus/pageshow → reload({ silent: true }), événement global', async () => {
  const hook = await read('src/hooks/useWorldMatches.js')
  assert.match(hook, /AUTO_REFRESH_MS = 45 \* 1000/)
  assert.match(hook, /WORLD_MATCHES_UPDATED_EVENT/)
  assert.match(hook, /subscribeWorldMatches/)
  assert.match(hook, /dispatchEvent/)
  assert.match(hook, /reload\(\{ silent: true \}\)/)
  assert.match(hook, /addEventListener\('visibilitychange'/)
  assert.match(hook, /addEventListener\('focus'/)
  assert.match(hook, /addEventListener\('pageshow'/)
  assert.match(hook, /removeEventListener\('pageshow'/)
  assert.match(hook, /intervalMs = AUTO_REFRESH_MS/)
  assert.match(hook, /window\.setInterval\(onTick, safeInterval\)/)
  assert.match(hook, /const reload = useCallback/)
  assert.match(hook, /const data = await loadWorld\(\{ force: true \}\)/)
  const live = await read('src/pages/Live.jsx')
  assert.match(live, /useWorldMatches\(\{ days: 3, includeYesterday: true, intervalMs: 30000 \}\)/)
})

test('tous les onglets consomment le flux unifié J-1 + J + J+1', async () => {
  for (const file of [
    'src/pages/Dashboard.jsx',
    'src/pages/Matches.jsx',
    'src/pages/Live.jsx',
    'src/pages/Analyse.jsx',
    'src/pages/Strategie.jsx',
    'src/pages/Pronos.jsx',
    'src/pages/MultiAnalyse.jsx',
    'src/pages/History.jsx',
  ]) {
    const source = await read(file)
    assert.match(source, /useWorldMatches\(\{[\s\S]*?includeYesterday:\s*true/, `${file} : includeYesterday manquant`)
    assert.match(source, /useWorldMatches/, `${file} : hook unifié manquant`)
    assert.doesNotMatch(source, /fetchWorldMatches\(/, `${file} : fetch isolé encore présent`)
  }
  const matches = await read('src/pages/Matches.jsx')
  assert.match(matches, /isFutureUpcomingMatch/)
  assert.match(matches, /statusTab === 'upcoming'/)
  assert.match(matches, /statusTab === 'live'/)
  assert.match(matches, /statusTab === 'finished'/)
  assert.match(matches, /const usingWorld = effectiveMode === 'live' && leagueId === 'world'/)
  assert.match(matches, /onClick=\{\(\) => \(usingWorld \? reloadWorld\(\) : load\(true\)\)\}/)
  assert.doesNotMatch(matches, /fetchWorldFixtures\(|fetchLeagueFixtures\(leagueId, \{ force \}\)\)\s*$/m) // non-régression proxy monde

  const dashboard = await read('src/pages/Dashboard.jsx')
  assert.match(dashboard, /syncSingleSurePickLifecycle/)
  assert.match(dashboard, /buildLiveDynamicHistory/)
  assert.match(dashboard, /lastUpdatedAt=\{lastUpdatedAt\}/)

  const montante = await read('src/components/LaMontanteCard.jsx')
  assert.match(montante, /lastUpdatedAt = null/)
  assert.match(montante, /data-last-updated=\{lastUpdatedAt \|\| ''\}/)
  assert.match(montante, /TicketMatchRow/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /lastUpdatedAt=\{lastUpdatedAt\}/)
  assert.match(history, /buildLiveDynamicHistory/)
  assert.match(history, /syncSingleSurePickLifecycle/)

  const analyse = await read('src/pages/Analyse.jsx')
  assert.match(analyse, /PostMatchReview/)
  assert.match(analyse, /matchStatus === 'finished'|finishedMatch|status === 'finished'/)

  const strategie = await read('src/pages/Strategie.jsx')
  assert.match(strategie, /isFutureUpcomingMatch/)
  assert.match(strategie, /lastUpdatedAt/)
  const multi = await read('src/pages/MultiAnalyse.jsx')
  assert.match(multi, /isFutureUpcomingMatch/)
  const pronos = await read('src/pages/Pronos.jsx')
  assert.match(pronos, /isFutureUpcomingMatch/)
  assert.match(pronos, /worldMatches\?\.length \? worldMatches : await loadSafe50Matches\(\)/)
  assert.match(pronos, /lastUpdatedAt/)
})

test('LaMontante : palier > 2 h 30 sans score expiré (jamais bloqué) et remplacé', async () => {
  const { syncSingleSurePickLifecycle } = await import('../src/lib/singleSurePick.js')
  const activePick = {
    matchId: 'ghost',
    stepNumber: 1,
    sport: 'football',
    market: '1X2',
    selection: 'V1',
    homeTeam: 'Ghost',
    awayTeam: 'FC',
    home: 'Ghost',
    away: 'FC',
    kickoffISO: '2026-12-21T10:00:00.000Z',
    odds: 1.55,
    probability: 0.62,
    confidence: 92,
    status: 'pending',
  }
  const nextMatch = {
    id: 'next',
    sport: 'football',
    home: 'Next Home',
    away: 'Next Away',
    leagueName: 'League',
    kickoffISO: '2026-12-22T20:00:00.000Z',
    status: 'upcoming',
    markets: [{ market: '1X2', selection: 'V1', probability: 0.64, odds: 1.49 }],
  }
  const state = await syncSingleSurePickLifecycle([nextMatch], {
    activePick,
    history: [],
    now: new Date('2026-12-22T09:00:00.000Z'),
    fetchResults: async () => ({ matches: [] }),
    persist: false,
    recordLesson: async () => {},
  })
  assert.equal(state.resolved?.status, 'expired')
  assert.equal(state.resolved?.expired, true)
  assert.equal(state.history.length, 1)
  assert.equal(state.activePick?.matchId, 'next')
  assert.equal(state.activePick?.stepNumber, 2)
})

test('worldDates / resultDatesFor : J-1 + J + J+1 et cibles de résultats', () => {
  assert.deepEqual(worldDates(new Date(NOW), 3, true), ['2026-12-21', '2026-12-22', '2026-12-23'])
  assert.deepEqual(resultDatesFor(new Date(NOW)), ['2026-12-21', '2026-12-22'])
})

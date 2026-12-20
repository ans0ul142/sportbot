import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { setSupabaseClientForTests } from '../src/lib/supabase.js'
import {
  ANALYSES_STORAGE_KEY,
  analysisMatchKey,
  buildAnalysisRecord,
  clearUserAnalyses,
  fetchUserAnalyses,
  readLocalAnalyses,
  saveUserAnalysis,
  writeLocalAnalyses,
} from '../src/lib/analysisStorage.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const makeLocalStorage = () => {
  const store = new Map()
  return {
    store,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  }
}

const makeCloud = (initialRows = []) => {
  const rows = initialRows.map((row) => ({ ...row }))
  const calls = { upserts: [], deletes: 0, selects: 0 }
  const client = {
    from(tableName) {
      assert.equal(tableName, 'user_analyses')
      return {
        select() {
          const filters = {}
          let max = null
          const chain = {
            eq(column, value) {
              filters[column] = value
              return chain
            },
            order() {
              return chain
            },
            limit(value) {
              max = value
              return Promise.resolve({ data: rows.filter((row) => Object.entries(filters).every(([k, v]) => row[k] === v)).slice(0, max), error: null })
            },
            then(resolve, reject) {
              return Promise.resolve({ data: rows.filter((row) => Object.entries(filters).every(([k, v]) => row[k] === v)), error: null }).then(resolve, reject)
            },
          }
          return chain
        },
        async upsert(payload, options) {
          const list = Array.isArray(payload) ? payload : [payload]
          calls.upserts.push({ payload: list, options })
          for (const item of list) {
            const index = rows.findIndex(
              (row) => row.user_id === item.user_id && row.match_key === item.match_key,
            )
            if (index >= 0) rows[index] = { ...rows[index], ...item }
            else rows.push({ ...item })
          }
          return { error: null }
        },
        delete() {
          return {
            async eq(column, value) {
              calls.deletes += 1
              for (let i = rows.length - 1; i >= 0; i -= 1) {
                if (rows[i][column] === value) rows.splice(i, 1)
              }
              return { error: null }
            },
          }
        },
      }
    },
  }
  return { client, rows, calls }
}

const resultFixture = {
  sport: 'football',
  meta: {
    home: 'Arsenal',
    away: 'Chelsea',
    competition: 'Premier League',
    date: '2026-12-20',
  },
  result: { home: 0.64, draw: 0.22, away: 0.14 },
  doubleChance: { '1X': 0.86, '12': 0.78, X2: 0.36 },
  goals: { over25: 0.6, bttsYes: 0.55 },
  expected: { homeGoals: 1.8, awayGoals: 1.1, totalGoals: 2.9 },
  confidence: { global: 78 },
  topPicks: [{ market: '1X2', selection: 'Victoire Arsenal', p: 0.64 }],
}
const formFixture = {
  sport: 'football',
  competition: 'Premier League',
  home: 'Arsenal',
  away: 'Chelsea',
  stats: { home: {}, away: {} },
}
const proReportFixture = {
  selected_market_id: '1X2',
  selection_label: 'Victoire Arsenal',
  confidence: 74,
  profile: 'Équilibré',
  teams_analysis: { home: { strengths: ['xG'], weaknesses: [] }, away: { strengths: [], weaknesses: ['x'] } },
  probable_scenarios: ['Victoire domicile'],
  value_bets: [{ market: '1X2', selection: 'Victoire Arsenal', odds: 1.55 }],
  traps_to_avoid: ['Cote élevée sans value'],
}

test('migration user_analyses : schéma, contrainte unique, index et RLS stricte', async () => {
  const sql = await read('supabase/migrations/20261220080000_create_user_analyses.sql')
  for (const column of [
    'id uuid primary key default gen_random_uuid()',
    'user_id uuid not null references auth.users(id) on delete cascade',
    'match_key text not null',
    "sport text not null default 'football'",
    'competition text',
    'home_team text not null',
    'away_team text not null',
    'confidence integer',
    "bettor_profile text default 'equilibre'",
    'result_payload jsonb not null',
    "match_status text default 'pending'",
    'final_score text',
    'created_at timestamptz default now()',
    'updated_at timestamptz default now()',
  ]) {
    assert.ok(sql.includes(column), `colonne manquante : ${column}`)
  }
  assert.match(sql, /unique \(user_id, match_key\)/i)
  assert.match(sql, /create index if not exists user_analyses_user_updated_idx/i)
  assert.match(sql, /on public\.user_analyses \(user_id, updated_at desc\)/i)
  assert.match(sql, /enable row level security/i)
  assert.match(sql, /for select[\s\S]*auth\.uid\(\) = user_id or public\.is_admin\(\)/i)
  assert.match(sql, /for insert[\s\S]*auth\.uid\(\) = user_id/i)
  assert.match(sql, /for update[\s\S]*auth\.uid\(\) = user_id/i)
  assert.match(sql, /for delete[\s\S]*auth\.uid\(\) = user_id/i)
  assert.match(sql, /revoke all on table public\.user_analyses from anon/i)
  assert.match(sql, /grant select, insert, update, delete on table public\.user_analyses to authenticated/i)
})

test('saveUserAnalysis : match_key stable, upsert cloud et déduplication locale/cloud', async () => {
  const { localStorage, store } = makeLocalStorage()
  globalThis.localStorage = localStorage
  const { client, rows, calls } = makeCloud()
  setSupabaseClientForTests(client)
  try {
    const saved = await saveUserAnalysis({
      userId: 'user-1',
      result: resultFixture,
      proReport: proReportFixture,
      narrative: 'Analyse Arsenal – Chelsea.',
      bettorProfile: 'Équilibré',
      form: formFixture,
      matchStatus: 'finished',
      finalScore: '2-1',
    })
    assert.equal(saved.match_key, 'football:Arsenal:Chelsea:2026-12-20')
    assert.equal(saved.home_team, 'Arsenal')
    assert.equal(saved.away_team, 'Chelsea')
    assert.equal(saved.confidence, 78)
    assert.equal(saved.bettor_profile, 'Équilibré')
    assert.equal(saved.match_status, 'finished')
    assert.equal(saved.final_score, '2-1')
    assert.equal(saved.result_payload.result.meta.home, 'Arsenal')
    assert.equal(saved.result_payload.proReport.selection_label, 'Victoire Arsenal')
    assert.equal(saved.result_payload.narrative, 'Analyse Arsenal – Chelsea.')
    assert.equal(saved.result_payload.form.home, 'Arsenal')
    assert.equal(calls.upserts.length, 1)
    assert.equal(calls.upserts[0].options.onConflict, 'user_id,match_key')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].match_key, saved.match_key)
    assert.equal(readLocalAnalyses().length, 1)
    assert.ok(store.has(ANALYSES_STORAGE_KEY))

    // Deuxième sauvegarde du même match : remplacement, pas de doublon.
    await saveUserAnalysis({
      userId: 'user-1',
      result: resultFixture,
      proReport: { ...proReportFixture, selection_label: 'Victoire Arsenal (maj)' },
      narrative: 'Mise à jour.',
      bettorProfile: 'Équilibré',
      form: formFixture,
      matchStatus: 'finished',
      finalScore: '2-1',
    })
    assert.equal(readLocalAnalyses().length, 1)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].match_key, 'football:Arsenal:Chelsea:2026-12-20')
    assert.equal(rows[0].result_payload.proReport.selection_label, 'Victoire Arsenal (maj)')
    assert.equal(readLocalAnalyses()[0].result_payload.narrative, 'Mise à jour.')
  } finally {
    setSupabaseClientForTests(null)
    delete globalThis.localStorage
  }
})

test('fetchUserAnalyses : fusion local/cloud, déduplication et push local non synchronisé', async () => {
  const { localStorage } = makeLocalStorage()
  globalThis.localStorage = localStorage
  const { client, rows, calls } = makeCloud()
  setSupabaseClientForTests(client)
  try {
    const localRecord = buildAnalysisRecord({
      userId: 'user-1',
      result: resultFixture,
      proReport: { ...proReportFixture, selection_label: 'Version locale' },
      narrative: 'Locale récente',
      bettorProfile: 'Prudent',
      form: formFixture,
      matchStatus: 'pending',
    })
    localRecord.updated_at = '2026-12-20T10:00:00.000Z'
    localRecord.synced = false
    writeLocalAnalyses([localRecord])
    rows.push({
      id: 'cloud-1',
      user_id: 'user-1',
      match_key: localRecord.match_key,
      sport: 'football',
      competition: 'Premier League',
      home_team: 'Arsenal',
      away_team: 'Chelsea',
      confidence: 78,
      bettor_profile: 'Équilibré',
      result_payload: { ...resultFixture, proReport: { ...proReportFixture, selection_label: 'Version cloud' }, narrative: 'Cloud ancienne' },
      match_status: 'pending',
      final_score: null,
      updated_at: '2026-12-20T09:00:00.000Z',
      created_at: '2026-12-20T09:00:00.000Z',
    })

    const merged = await fetchUserAnalyses('user-1', { limit: 25 })
    assert.equal(merged.length, 1)
    assert.equal(merged[0].match_key, 'football:Arsenal:Chelsea:2026-12-20')
    assert.equal(merged[0].result_payload.proReport.selection_label, 'Version locale')
    assert.equal(merged[0].source, 'local')
    assert.ok(calls.upserts.length >= 1)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].result_payload.proReport.selection_label, 'Version locale')

    // Cloud plus récent : le cloud gagne, sans écrasement par le local ancien.
    const localOld = buildAnalysisRecord({
      userId: 'user-1',
      result: resultFixture,
      proReport: { ...proReportFixture, selection_label: 'Locale ancienne' },
      narrative: 'Ancienne',
      bettorProfile: 'Prudent',
      form: formFixture,
    })
    localOld.updated_at = '2026-12-20T08:00:00.000Z'
    localOld.synced = true
    writeLocalAnalyses([localOld])
    rows[0].updated_at = '2026-12-20T11:00:00.000Z'
    rows[0].result_payload = {
      ...rows[0].result_payload,
      proReport: { ...proReportFixture, selection_label: 'Version cloud récente' },
      narrative: 'Cloud récente',
    }
    const merged2 = await fetchUserAnalyses('user-1', { limit: 25 })
    assert.equal(merged2[0].result_payload.proReport.selection_label, 'Version cloud récente')
    assert.equal(merged2[0].source, 'cloud')
  } finally {
    setSupabaseClientForTests(null)
    delete globalThis.localStorage
  }
})

test('second appareil : restauration complète depuis le cloud sans cache local', async () => {
  const { localStorage } = makeLocalStorage()
  globalThis.localStorage = localStorage
  const { client, rows } = makeCloud()
  setSupabaseClientForTests(client)
  try {
    await saveUserAnalysis({
      userId: 'user-1',
      result: resultFixture,
      proReport: proReportFixture,
      narrative: 'Narration à retrouver.',
      bettorProfile: 'Spécialiste Buts (+2,5 / BTTS)',
      form: formFixture,
      matchStatus: 'finished',
      finalScore: '2-1',
    })
    assert.equal(rows.length, 1)
    // Simule un second appareil : cache local vide, cloud conservé.
    localStorage.removeItem(ANALYSES_STORAGE_KEY)
    assert.equal(readLocalAnalyses().length, 0)
    const restored = await fetchUserAnalyses('user-1', { limit: 25 })
    assert.equal(restored.length, 1)
    const item = restored[0]
    assert.equal(item.match_key, 'football:Arsenal:Chelsea:2026-12-20')
    assert.equal(item.final_score, '2-1')
    assert.equal(item.result_payload.result.meta.home, 'Arsenal')
    assert.equal(item.result_payload.result.result.home, 0.64)
    assert.equal(item.result_payload.proReport.selection_label, 'Victoire Arsenal')
    assert.equal(item.result_payload.narrative, 'Narration à retrouver.')
    assert.equal(item.result_payload.form.home, 'Arsenal')
    assert.equal(item.result_payload.bettorProfile, 'Spécialiste Buts (+2,5 / BTTS)')
  } finally {
    setSupabaseClientForTests(null)
    delete globalThis.localStorage
  }
})

test('visiteur non connecté : repli localStorage sans appel cloud', async () => {
  const { localStorage } = makeLocalStorage()
  globalThis.localStorage = localStorage
  const { client, rows, calls } = makeCloud()
  setSupabaseClientForTests(client)
  try {
    await saveUserAnalysis({
      userId: null,
      result: resultFixture,
      proReport: null,
      narrative: 'Visiteur',
      bettorProfile: 'Équilibré',
      form: formFixture,
    })
    assert.equal(rows.length, 0)
    assert.equal(calls.upserts.length, 0)
    const local = await fetchUserAnalyses(null)
    assert.equal(local.length, 1)
    assert.equal(local[0].home_team, 'Arsenal')
    assert.equal(local[0].result_payload.narrative, 'Visiteur')
  } finally {
    setSupabaseClientForTests(null)
    delete globalThis.localStorage
  }
})

test('clearUserAnalyses : vide le cache local et supprime les lignes cloud', async () => {
  const { localStorage, store } = makeLocalStorage()
  globalThis.localStorage = localStorage
  const { client, rows, calls } = makeCloud()
  setSupabaseClientForTests(client)
  try {
    await saveUserAnalysis({
      userId: 'user-9',
      result: resultFixture,
      proReport: proReportFixture,
      narrative: 'À supprimer',
      bettorProfile: 'Équilibré',
      form: formFixture,
    })
    assert.equal(rows.length, 1)
    assert.equal(store.has(ANALYSES_STORAGE_KEY), true)
    const result = await clearUserAnalyses('user-9')
    assert.equal(result.ok, true)
    assert.equal(result.clearedCloud, true)
    assert.equal(calls.deletes, 1)
    assert.equal(rows.length, 0)
    assert.equal(store.has(ANALYSES_STORAGE_KEY), false)
    assert.equal(readLocalAnalyses().length, 0)
  } finally {
    setSupabaseClientForTests(null)
    delete globalThis.localStorage
  }
})

test('Analyse/History : sync cloud, badge, score final, onglet Mes Analyses et restauration', async () => {
  const analyse = await read('src/pages/Analyse.jsx')
  assert.match(analyse, /fetchUserAnalyses\(user\?\.id/)
  assert.match(analyse, /saveUserAnalysis\(/)
  assert.match(analyse, /clearUserAnalyses\(user\?\.id\)/)
  assert.match(analyse, /Cloud synchronisé/)
  assert.match(analyse, /final_score/)
  assert.match(analyse, /result_payload/)
  assert.match(analyse, /location\.state\?\.analysis/)
  assert.match(analyse, /payload\.proReport/)
  assert.match(analyse, /Restauration immédiate/)
  assert.doesNotMatch(analyse, /localStorage\.setItem\(HISTORY_KEY/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /Mes Analyses/)
  assert.match(history, /fetchUserAnalyses/)
  assert.match(history, /AnalysisHistoryRow/)
  assert.match(history, /Ouvrir l’analyse|Ouvrir l'analyse/)
  assert.match(history, /state=\{\{ analysis \}\}/)
})

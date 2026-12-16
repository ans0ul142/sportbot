import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  autoVerifyPendingCombos,
  deleteUserCombo,
  fetchUserCombos,
  normalizeUserCombo,
  saveGeneratedCombo,
  updateUserComboStatus,
} from '../src/lib/comboStorage.js'

test('normalizeUserCombo formate un ticket pour HistoryCombo', () => {
  const combo = normalizeUserCombo({
    id: 'c1',
    sport: 'football',
    label: 'Mon ticket',
    total_odds: 2.4,
    stake: 1000,
    status: 'won',
    picks: [{ matchId: 'm1', home: 'A', away: 'B', market: '1X2', selection: 'A', odds: 2.4 }],
    ai_advice: 'Conseil',
    provider_used: 'DeepSeek',
    combo_date: '2026-12-16',
    created_at: '2026-12-16T12:00:00Z',
  })

  assert.equal(combo.historyId, 'user-c1')
  assert.equal(combo.date, '2026-12-16')
  assert.equal(combo.status, 'won')
  assert.equal(combo.totalOdds, 2.4)
  assert.equal(combo.isUserCombo, true)
  assert.equal(combo.aiAdvice, 'Conseil')
  assert.equal(combo.providerUsed, 'DeepSeek')
  assert.equal(combo.picks[0].evaluation.status, 'pending')
})

test('repli localStorage pour les tickets visiteurs non connectés', async () => {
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
  try {
    const saved = await saveGeneratedCombo({
      combo: {
        label: 'Ticket invité',
        totalOdds: 2.1,
        picks: [
          {
            matchId: 'm1',
            home: 'Arsenal',
            away: 'Chelsea',
            market: '1X2',
            selection: 'Victoire Arsenal',
            odds: 2.1,
          },
        ],
      },
      sport: 'football',
      userId: null,
    })
    assert.equal(saved.isUserCombo, true)
    assert.match(saved.historyId, /^user-local-/)

    const list = await fetchUserCombos(undefined)
    assert.equal(list.length, 1)
    assert.equal(list[0].label, 'Ticket invité')

    const updated = await updateUserComboStatus(saved.id, { status: 'won' })
    assert.equal(updated.status, 'won')
    assert.equal((await fetchUserCombos(undefined))[0].status, 'won')

    await deleteUserCombo(saved.id)
    assert.equal((await fetchUserCombos(undefined)).length, 0)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: previous,
        configurable: true,
        writable: true,
      })
    }
  }
})

test('save/lookup et actions rapides sont câblés dans les pages', async () => {
  const storage = await readFile(
    new URL('../src/lib/comboStorage.js', import.meta.url),
    'utf8',
  )
  assert.match(storage, /saveGeneratedCombo/)
  assert.match(storage, /fetchUserCombos/)
  assert.match(storage, /updateUserComboStatus/)
  assert.match(storage, /deleteUserCombo/)
  assert.match(storage, /autoVerifyPendingCombos/)
  assert.match(storage, /sportbot:guest_id/)
  assert.match(storage, /user_combos/)

  const pronos = await readFile(new URL('../src/pages/Pronos.jsx', import.meta.url), 'utf8')
  assert.match(pronos, /saveGeneratedCombo/)
  assert.match(pronos, /generateAICombo/)
  assert.match(pronos, /Sauvegardé dans votre historique/)

  const strategie = await readFile(
    new URL('../src/pages/Strategie.jsx', import.meta.url),
    'utf8',
  )
  assert.match(strategie, /Sauvegarder dans l’historique/)
  assert.match(strategie, /saveGeneratedCombo/)

  const history = await readFile(new URL('../src/pages/History.jsx', import.meta.url), 'utf8')
  assert.match(history, /fetchUserCombos/)
  assert.match(history, /Mon ticket IA/)
  assert.match(history, /updateUserComboStatus/)
  assert.match(history, /deleteUserCombo/)
  assert.match(history, /autoVerifyPendingCombos/)
  assert.match(history, /Vérification des scores en direct/)
})

test('autoVerifyPendingCombos évalue les tickets personnels avec les scores finaux', async () => {
  const finishedMatches = [
    { id: 'm1', status: 'finished', home: 'Arsenal', away: 'Chelsea', score: { home: 2, away: 0 } },
    { id: 'm2', status: 'finished', home: 'Real Madrid', away: 'Barcelone', score: { home: 1, away: 1 } },
    { id: 'm3', status: 'finished', home: 'Lyon', away: 'Nice', score: { home: 0, away: 0 } },
  ]

  const combos = [
    {
      historyId: 'user-1',
      id: '1',
      isUserCombo: true,
      status: 'pending',
      picks: [
        { matchId: 'm1', home: 'Arsenal', away: 'Chelsea', market: '1X2', selection: 'Victoire domicile' },
        { matchId: 'm2', home: 'Real Madrid', away: 'Barcelone', market: 'Buts', selection: 'Plus de 2,5 buts' },
      ],
    },
    {
      historyId: 'user-2',
      id: '2',
      isUserCombo: true,
      status: 'pending',
      picks: [
        { home: 'Lyon', away: 'Nice', market: 'Double chance', selection: '1X' },
        { home: 'Real Madrid', away: 'Barcelone', market: 'BTTS', selection: 'Oui' },
      ],
    },
    {
      historyId: 'user-3',
      id: '3',
      isUserCombo: true,
      status: 'pending',
      picks: [{ home: 'Inconnu', away: 'Absent', market: '1X2', selection: 'Victoire domicile' }],
    },
  ]

  const verified = await autoVerifyPendingCombos(combos, finishedMatches)

  assert.equal(verified[0].status, 'lost')
  assert.equal(verified[0].picks[0].evaluation.status, 'won')
  assert.equal(verified[0].picks[0].evaluation.actual, '2-0')
  assert.equal(verified[0].picks[1].evaluation.status, 'lost')
  assert.equal(verified[0].picks[1].evaluation.actual, '1-1')

  assert.equal(verified[1].status, 'won')
  assert.equal(verified[1].picks[0].evaluation.status, 'won')
  assert.equal(verified[1].picks[1].evaluation.status, 'won')

  assert.equal(verified[2].status, 'pending')
  assert.equal(verified[2].picks[0].evaluation.status, 'pending')
})

test('la migration user_combos est idempotente, indexée et protégée par RLS', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261216140000_create_user_combos.sql', import.meta.url),
    'utf8',
  )
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_combos/)
  assert.match(sql, /idx_user_combos_user_date/)
  assert.match(sql, /idx_user_combos_guest_date/)
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/)
  assert.match(sql, /CREATE POLICY "user_combos_guest"/)
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE/)
})

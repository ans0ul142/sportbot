import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { normalizeUserCombo } from '../src/lib/comboStorage.js'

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

test('save/lookup et actions rapides sont câblés dans les pages', async () => {
  const storage = await readFile(
    new URL('../src/lib/comboStorage.js', import.meta.url),
    'utf8',
  )
  assert.match(storage, /saveGeneratedCombo/)
  assert.match(storage, /fetchUserCombos/)
  assert.match(storage, /updateUserComboStatus/)
  assert.match(storage, /deleteUserCombo/)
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

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('migration de durcissement : RLS invité retirée, audit masqué, paiements bornés', async () => {
  const sql = await read('supabase/migrations/20261216150000_harden_security.sql')
  assert.match(sql, /DROP POLICY IF EXISTS "user_combos_guest"/)
  assert.match(sql, /REVOKE ALL ON public\.user_combos FROM anon/)
  assert.match(sql, /TO authenticated/)
  assert.match(sql, /user_id = auth\.uid\(\)/)
  assert.match(sql, /match_id NOT LIKE 'audit-%'/)
  assert.match(sql, /payment_transactions_reference_unique/)
  assert.match(sql, /payment_transactions_amount_allowed/)
  assert.match(sql, /amount_fcfa IN \(2000, 2250, 6500, 7500\)/)
})

test('Edge Function IA : origine, taille de payload, plafond de matchs et audit sans cache', async () => {
  const fn = await read('supabase/functions/sports-ai-advisor/index.ts')
  assert.match(fn, /resolveAllowedOrigin/)
  assert.match(fn, /localhost/)
  assert.match(fn, /\.vercel\.app/)
  assert.match(fn, /APP_URL/)
  assert.match(fn, /MAX_PAYLOAD_LENGTH = 25000/)
  assert.match(fn, /MAX_MATCHES = 15/)
  assert.match(fn, /JSON\.stringify\(body\)\.length > MAX_PAYLOAD_LENGTH/)
  assert.match(fn, /matches_list\.length > MAX_MATCHES/)
  assert.match(fn, /auditMatch/)
  assert.match(fn, /action === "audit_history" \|\| \/\^audit-\//)
  assert.match(fn, /if \(!auditMatch(?: && !proMode)?\) \{\s*await supabase\.from\("ai_analyses"\)/)
})

test('audit IA : identifiant unique par utilisateur et cache global désactivé', async () => {
  const advisor = await read('src/lib/aiAdvisor.js')
  assert.match(advisor, /audit-history-\$\{userId \|\| 'local'\}-\$\{Date\.now\(\)\}/)
  assert.match(advisor, /export async function auditHistoryWithAI\(summary, recentCombos = \[\], userId = 'local'\)/)
  assert.match(advisor, /cacheId/)
  const history = await read('src/pages/History.jsx')
  assert.match(history, /auditHistoryWithAI\(summary, filtered\.slice\(0, 10\), user\?\.id\)/)
})

test('comboStorage : repli localStorage explicite pour les visiteurs', async () => {
  const storage = await read('src/lib/comboStorage.js')
  assert.match(storage, /LOCAL_COMBOS_KEY = 'sportbot:user_combos_local_v2'/)
  assert.match(storage, /LEGACY_LOCAL_COMBOS_KEY = 'sportbot:user_combos_local'/)
  assert.match(storage, /resetLocalHistoryCounters/)
  assert.match(storage, /if \(!userId \|\| !supabase\) return saveLocalCombo\(row\)/)
  assert.match(storage, /readLocalCombos\(\)/)
})

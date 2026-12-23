import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

test('le serveur a le droit d’écrire les paiements, le visiteur non', () => {
  const sql = readdirSync('supabase/migrations').map((file) => readFileSync(`supabase/migrations/${file}`, 'utf8')).join('\n')
  assert.match(sql, /grant select, insert, update on table public\.payment_transactions to service_role/)
  assert.doesNotMatch(sql, /grant [^;]*payment_transactions[^;]*\banon\b/i)
  assert.doesNotMatch(sql, /grant [^;]*update[^;]*payment_transactions to authenticated/i)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('migration webhook atomique : verrouillage, idempotence, abonnement et commission', async () => {
  const sql = await read('supabase/migrations/20261216160000_atomic_payment_webhook.sql')
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.process_payment_webhook/)
  assert.match(sql, /FOR UPDATE/)
  assert.match(sql, /already_processed/)
  assert.match(sql, /status = 'completed'/)
  assert.match(sql, /INSERT INTO public\.subscriptions/)
  assert.match(sql, /INSERT INTO public\.affiliate_commissions/)
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.process_payment_webhook\(TEXT, TEXT, TEXT\) TO service_role/)
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.process_payment_webhook\(TEXT, TEXT, TEXT\) FROM PUBLIC/)
})

test('webhook : appelle la RPC atomique et exige un timestamp frais', async () => {
  const webhook = await read('supabase/functions/payment-webhook/index.ts')
  assert.match(webhook, /supabase\.rpc\(\s*'process_payment_webhook'/)
  assert.match(webhook, /p_reference: reference/)
  assert.match(webhook, /p_provider_tx_id: providerTxId/)
  assert.match(webhook, /p_status: 'completed'/)
  assert.doesNotMatch(webhook, /Timestamp manquant/)
  assert.doesNotMatch(webhook, /from\('subscriptions'\)/)
  assert.doesNotMatch(webhook, /from\('affiliate_commissions'\)/)

  const shared = await read('supabase/functions/_shared/geniuspay.js')
  assert.match(shared, /WEBHOOK_MAX_AGE_SECONDS = 300/)
  assert.match(shared, /Math\.abs\(now - parsedMs\) > maxAgeSeconds \* 1000/)
  assert.match(shared, /candidates = \[headerTimestamp\]|candidates = \[\]/)
  assert.doesNotMatch(shared, /`\$\{timestamp\}\.\$\{rawBody\}`, rawBody/)
})

test('workflow et script : history.json est committé et les échecs sont explicites', async () => {
  const workflow = await read('.github/workflows/update-predictions.yml')
  assert.match(workflow, /git add public\/data\/previsions\.json public\/data\/history\.json/)
  assert.match(workflow, /git diff --cached --quiet/)
  assert.match(workflow, /prévisions et historique/)

  const script = await read('scripts/update-predictions.mjs')
  assert.match(script, /échec critique de la récupération des résultats/)
  assert.match(script, /console\.error\(/)
  assert.match(script, /historyFailure/)
  assert.match(script, /writeFile\(HISTORY/)
  assert.match(script, /process\.exitCode = 1/)
})

test('actions IA explicites et suppression de analyzeMatchWithAI', async () => {
  const advisor = await read('src/lib/aiAdvisor.js')
  assert.match(advisor, /action: 'audit_history'/)
  assert.match(advisor, /action: 'analyze_live'/)
  assert.match(advisor, /action: 'scan_matches'/)
  assert.doesNotMatch(advisor, /export async function analyzeMatchWithAI/)
  assert.doesNotMatch(advisor, /homeTeam: match\.homeTeam/)

  const fn = await read('supabase/functions/sports-ai-advisor/index.ts')
  assert.match(fn, /"audit_history"/)
  assert.match(fn, /"analyze_live"/)
  assert.match(fn, /"scan_matches"/)
  assert.match(fn, /action === "scan_matches"/)
  assert.match(fn, /exactement les 3 meilleures opportunités/)
})

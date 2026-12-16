import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('aiAdvisor expose les 3 fonctions IA et les pages les importent', async () => {
  const advisor = await read('src/lib/aiAdvisor.js')
  for (const fn of ['auditHistoryWithAI', 'analyzeLiveMatchWithAI', 'scanTopMatchesWithAI']) {
    assert.match(advisor, new RegExp(`export async function ${fn}`))
  }
  assert.match(advisor, /sports-ai-advisor/)
  assert.match(advisor, /audit-history-/)
  assert.match(advisor, /action: 'generate_combo'/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /auditHistoryWithAI/)
  assert.match(history, /Bilan IA des résultats/)

  const live = await read('src/pages/Live.jsx')
  assert.match(live, /analyzeLiveMatchWithAI/)
  assert.match(live, /Flash IA/)

  const matches = await read('src/pages/Matches.jsx')
  assert.match(matches, /scanTopMatchesWithAI/)
  assert.match(matches, /Radar IA/)
  assert.match(matches, /\+ Panier/)
})

test('la fonction sports-ai-advisor gère audit et live', async () => {
  const fn = await read('supabase/functions/sports-ai-advisor/index.ts')
  assert.match(fn, /audit_context/)
  assert.match(fn, /live_context/)
  assert.match(fn, /recurring_mistakes/)
  assert.match(fn, /adjustment_advice/)
})

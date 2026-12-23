import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('App lazy-load les pages et fournit un fallback sombre', async () => {
  const app = await read('src/App.jsx')
  assert.match(app, /import \{ lazy, Suspense \} from 'react'/)
  for (const page of ['Analyse', 'Strategie', 'Matches', 'Funnel', 'History', 'Admin', 'Subscription', 'ComboDetail', 'Pronos', 'Partner', 'Blog']) {
    assert.match(app, new RegExp(`const ${page} = lazy\\(\\(\\) => import\\('\\./pages/${page}'\\)\\)`))
  }
  assert.match(app, /<Suspense fallback=\{<PageLoader \/>\}>/)
  const loader = await read('src/components/PageLoader.jsx')
  assert.match(loader, /#111418/)
})

test('Vite sépare les vendors et reste compatible build:single', async () => {
  const config = await read('vite.config.js')
  assert.match(config, /vendor-react/)
  assert.match(config, /vendor-supabase/)
  assert.match(config, /vendor-icons/)
  assert.match(config, /VITE_BUILD_SINGLE/)
  const runner = await read('scripts/vite-run.mjs')
  assert.match(runner, /process\.env\.VITE_BUILD_SINGLE = '1'/)
})

test('useWorldMatches centralise le cache et remplace les fetch dupliqués', async () => {
  const hook = await read('src/hooks/useWorldMatches.js')
  assert.match(hook, /export function useWorldMatches/)
  assert.match(hook, /import \{ fetchWorldMatches \} from '\.\.\/lib\/api(?:\.js)?'/)
  assert.match(hook, /let cache = null/)
  assert.match(hook, /subscribers/)
  assert.match(hook, /const reload = useCallback/)
  assert.match(hook, /alive\.current = false/)

  for (const page of ['Analyse.jsx', 'Strategie.jsx', 'Live.jsx', 'MultiAnalyse.jsx']) {
    const source = await read(`src/pages/${page}`)
    assert.match(source, /useWorldMatches/)
    assert.doesNotMatch(source, /fetchWorldMatches/)
  }
})

test('OddsComparisonNote et copyText sont les seuls chemins UI', async () => {
  for (const file of [
    'src/components/CouponCard.jsx',
    'src/pages/ComboDetail.jsx',
    'src/pages/MultiAnalyse.jsx',
    'src/pages/Strategie.jsx',
    'src/pages/Analyse.jsx',
  ]) {
    const source = await read(file)
    assert.match(source, /OddsComparisonNote/)
    assert.doesNotMatch(source, /formatOddsComparison/)
  }

  for (const file of [
    'src/pages/Analyse.jsx',
    'src/pages/MultiAnalyse.jsx',
    'src/components/CouponCard.jsx',
    'src/pages/ComboDetail.jsx',
    'src/pages/Partner.jsx',
    'src/pages/Subscription.jsx',
  ]) {
    const source = await read(file)
    assert.doesNotMatch(source, /navigator\.clipboard/, `${file} doit utiliser copyText`)
    assert.doesNotMatch(source, /execCommand/, `${file} doit utiliser copyText`)
  }
})

test('rétention ai_analyses : 2 h live, 48 h public, échantillonnage et pg_cron', async () => {
  const sql = await read('supabase/migrations/20261216170000_ai_cache_retention.sql')
  assert.match(sql, /cleanup_expired_ai_analyses/)
  assert.match(sql, /match_id LIKE 'live-%'.*interval '2 hours'/s)
  assert.match(sql, /interval '48 hours'/)
  assert.match(sql, /random\(\) < 0\.02/)
  assert.match(sql, /CREATE TRIGGER ai_analyses_cleanup_sample/)
  assert.match(sql, /pg_extension WHERE extname = 'pg_cron'/)
  assert.match(sql, /cron\.schedule/)
})

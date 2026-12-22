import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { formatKickoffCardDate } from '../src/lib/timezone.js'
import { comboTotalOdds } from '../src/lib/odds.js'
import { worldDates } from '../src/lib/api.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const withTimezone = (zone, fn) => {
  const previous = globalThis.localStorage
  const store = new Map([['sportbot:timezone', zone]])
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    return fn()
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
}

test('date de carte : DD.MM.YYYY (HH:mm) dans le fuseau utilisateur', () => {
  withTimezone('Africa/Abidjan', () => {
    assert.equal(formatKickoffCardDate('2026-12-22T20:00:00.000Z'), '22.12.2026 (20:00)')
    assert.equal(formatKickoffCardDate('2026-12-22T20:00:00.000Z'), '22.12.2026 (20:00)')
    assert.equal(formatKickoffCardDate(''), '')
    assert.equal(formatKickoffCardDate('21:00'), '')
  })
})

test('cote totale : produit exact des sélections (1.45 × 1.45 = 2.10)', () => {
  assert.equal(comboTotalOdds({ picks: [{ odds: 1.45 }, { odds: 1.45 }] }), 2.1)
  assert.equal(comboTotalOdds({ totalOdds: 1.19, picks: [{ odds: 1.45 }, { odds: 1.45 }] }), 2.1)
  assert.equal(comboTotalOdds({ picks: [{ odds: 1.07 }, { odds: 1.11 }] }), 1.19)
  assert.equal(comboTotalOdds({ totalOdds: 2.1, picks: [] }), 2.1)
})

test('TicketMatchRow : 3 zones, score central + détail, étiquette discipline et statut Gain/Perte', async () => {
  const source = await read('src/components/TicketMatchRow.jsx')
  // 3 zones
  assert.match(source, /data-ticket-zone="header"/)
  assert.match(source, /data-ticket-zone="match"/)
  assert.match(source, /data-ticket-zone="market"/)
  // Zone 1 — en-tête
  assert.match(source, /const label = \[discipline, country, competition\]/)
  assert.match(source, /formatKickoffCardDate/)
  assert.match(source, /data-ticket-date="true"/)
  assert.match(source, /data-ticket-competition="true"/)
  assert.match(source, /shortCompetition/)
  assert.match(source, /onRemove/)
  // Zone 2 — confrontation
  assert.match(source, /TeamCrest/)
  assert.match(source, /data-ticket-score="true"/)
  assert.match(source, /data-ticket-score-detail="true"/)
  assert.match(source, /scoreText/)
  assert.match(source, /VS/)
  assert.match(source, /À venir/)
  assert.match(source, /showScore/)
  // Zone 3 — cartouche
  assert.match(source, /data-ticket-market="true"/)
  assert.match(source, /whitespace-normal break-words/)
  assert.match(source, /data-ticket-odds="true"/)
  assert.match(source, /Statut :/)
  assert.match(source, /data-ticket-status-row="true"/)
  assert.match(source, /Gain/)
  assert.match(source, /Perte/)
  assert.match(source, /En cours/)
  assert.match(source, /text-accent-green/)
  assert.match(source, /text-red-400/)
  assert.match(source, /text-amber-400/)
  assert.match(source, /bg-\[#131620\]/)
  assert.match(source, /bg-\[#0b0d13\]/)
  // Le cartouche marché ne doit plus tronquer le libellé.
  assert.doesNotMatch(source, /truncate[^\n]*data-ticket-market/)
})

test('fenêtre mondiale : worldDates inclut J-1 avec includeYesterday', () => {
  const now = new Date('2026-12-22T08:00:00.000Z')
  assert.deepEqual(worldDates(now, 3, true), ['2026-12-21', '2026-12-22', '2026-12-23'])
  assert.deepEqual(worldDates(now, 2, false), ['2026-12-22', '2026-12-23'])
  assert.deepEqual(worldDates(now, 3), ['2026-12-22', '2026-12-23', '2026-12-24'])
})

test('actualisation globale : hook 45 s + visibilité/focus, Dashboard/History branchés', async () => {
  const hook = await read('src/hooks/useWorldMatches.js')
  assert.match(hook, /AUTO_REFRESH_MS = 45 \* 1000/)
  assert.match(hook, /visibilitychange/)
  assert.match(hook, /addEventListener\('focus'/)
  assert.match(hook, /document\.visibilityState !== 'visible'/)
  assert.match(hook, /lastUpdatedAt/)
  assert.match(hook, /isRefreshing/)
  assert.match(hook, /includeYesterday = true/)

  const dashboard = await read('src/pages/Dashboard.jsx')
  assert.match(dashboard, /useWorldMatches/)
  assert.doesNotMatch(dashboard, /fetchWorldMatches/)
  assert.match(dashboard, /lastUpdatedAt/)
  assert.match(dashboard, /refreshAll/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /useWorldMatches/)
  assert.doesNotMatch(history, /fetchWorldMatches/)
  assert.match(history, /lastUpdatedAt/)

  const api = await read('src/lib/api.js')
  assert.match(api, /includeYesterday = true/)
  assert.match(api, /fetchWorldResultsForDates/)
})

test('CouponCard : la cote totale est recalculée depuis les sélections', async () => {
  const coupon = await read('src/components/CouponCard.jsx')
  assert.match(coupon, /comboTotalOdds/)
  assert.match(coupon, /formatOdds\(comboTotalOdds\(combo\)\)/)
  const daily = await read('src/lib/dailyCombos.js')
  assert.match(daily, /const totalOdds = round2\(mapped\.reduce\(\(acc, pick\) => acc \* pick\.odds, 1\)\)/)
})

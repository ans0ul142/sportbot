import test from 'node:test'
import assert from 'node:assert/strict'

import { HUB_TABS, MAIN_NAV_LINKS } from '../src/config/navigation.js'

test('navigation principale : exactement 5 onglets dans l’ordre', () => {
  assert.deepEqual(
    MAIN_NAV_LINKS.map((item) => item.to),
    [
      '/dashboard',
      '/dashboard/matchs',
      '/dashboard/analyse',
      '/dashboard/strategie',
      '/dashboard/profil',
    ],
  )
  assert.deepEqual(
    MAIN_NAV_LINKS.map((item) => item.label),
    ['Combinés', 'Matchs', 'Analyse', 'Stratégie', 'Profil'],
  )
  assert.equal(MAIN_NAV_LINKS.length, 5)
})

test('hub Analyse : 4 sous-onglets tactiles, la fiche en premier', () => {
  assert.deepEqual(
    HUB_TABS.map((tab) => tab.id),
    ['fiche', 'match', 'pro', 'live'],
  )
  assert.equal(HUB_TABS.length, 4)
})

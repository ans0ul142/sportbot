import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { canSeeCombo, canSeeHistoryCombo, freeComboIds } from '../src/lib/access.js'

const combos = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
const read = (file) => readFileSync(file, 'utf8')

test('sans abonnement : les 2 premiers combinés seulement, quel que soit le filtre', () => {
  assert.deepEqual([...freeComboIds(combos)], ['a', 'b'])
  assert.deepEqual(combos.map((combo) => canSeeCombo(combo, combos, false)), [true, true, false, false])
  assert.ok(combos.every((combo) => canSeeCombo(combo, combos, true)))
  assert.equal(canSeeCombo({ id: 'a' }, null, false), false)
})

test('historique : résultats publics, paris en cours réservés', () => {
  assert.equal(canSeeHistoryCombo({ status: 'pending' }, false), false)
  assert.equal(canSeeHistoryCombo({ status: 'lost' }, false), true)
  assert.equal(canSeeHistoryCombo({ status: 'pending', isUserCombo: true }, false), true)
  assert.equal(canSeeHistoryCombo({ status: 'pending' }, true), true)
})

test('pages d’analyse réservées, Dôni Dôni après les tickets', () => {
  const app = read('src/App.jsx')
  for (const page of ['Analyse', 'Strategie', 'Pronos']) assert.match(app, new RegExp(`<RequireAccess [^>]*><${page} /></RequireAccess>`))
  const dashboard = read('src/pages/Dashboard.jsx')
  assert.ok(dashboard.indexOf('<LaMontanteCard') > dashboard.indexOf('{/* Grille de combinés'))
  assert.match(read('src/pages/ComboDetail.jsx'), /canSeeCombo\(combo, daily/)
})

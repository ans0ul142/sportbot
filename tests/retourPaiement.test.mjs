import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { functionErrorMessage, paymentState } from '../src/lib/paymentStatus.js'

const now = Date.parse('2026-12-23T22:00:00Z')
const tx = (status, minutes = 2) => ({ status, created_at: new Date(now - minutes * 6e4).toISOString() })

test('retour de paiement : seul un paiement confirmé est annoncé comme tel', () => {
  assert.equal(paymentState(tx('completed'), now), 'paid')
  assert.equal(paymentState(tx('approved'), now), 'paid')
  assert.equal(paymentState(tx('pending'), now), 'waiting')
  assert.equal(paymentState(tx('failed'), now), 'refused')
  assert.equal(paymentState(null, now), 'none')
  assert.equal(paymentState(tx('completed', 60 * 24), now), 'none')
})

test('plus aucune mention « Prototype » sur le retour de paiement', () => {
  assert.doesNotMatch(readFileSync('src/pages/PaymentSuccess.jsx', 'utf8'), /Prototype/)
})

test('client Supabase : aucun en-tête refusé par les Edge Functions', () => {
  assert.doesNotMatch(readFileSync('src/lib/supabase.js', 'utf8'), /global:\s*\{\s*headers/)
  // Les en-têtes ajoutés par l'application doivent rester dans la liste autorisée.
  assert.match(readFileSync('supabase/functions/create-payment/index.ts', 'utf8'), /'authorization, x-client-info, apikey, content-type'/)
})

test('erreur de paiement : la vraie raison est affichée', async () => {
  const answer = (body, status) => ({ message: 'Edge Function returned a non-2xx status code', context: new Response(body, { status }) })
  assert.equal(await functionErrorMessage(answer('{"error":"Paiement en ligne indisponible : clé invalide"}', 502)), 'Paiement en ligne indisponible : clé invalide')
  assert.match(await functionErrorMessage(answer('oups', 500)), /code 500/)
  assert.match(await functionErrorMessage({ message: 'Failed to send a request to the Edge Function' }), /réseau/)
})

test('formule : l’ancien nom Sportbot n’est plus affiché', async () => {
  const { cleanPlanLabel, mapProfileToUser } = await import('../src/lib/supabase.js')
  assert.equal(cleanPlanLabel('Sportbot Pass Hebdomadaire'), 'Hebdomadaire')
  assert.equal(cleanPlanLabel('Kôrô Kalkul Mensuel'), 'Mensuel')
  assert.equal(cleanPlanLabel('Mensuel'), 'Mensuel')
  const user = mapProfileToUser({ authUser: { id: 'u', email: 'a@b.c' }, subscription: { status: 'active', plan_id: 'weekly', plan_label: 'Sportbot Pass Hebdomadaire', expires_at: '2099-01-01T00:00:00Z' } })
  assert.equal(user.planLabel, 'Hebdomadaire')
})

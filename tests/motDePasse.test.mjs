import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { authMessage, readAuthReturn } from '../src/lib/authMessages.js'

test('messages de connexion en français', () => {
  assert.match(authMessage({ message: 'Invalid login credentials' }), /incorrect/)
  assert.match(authMessage({ message: 'For security purposes, you can only request this after 42 seconds.' }), /Attends/)
  assert.match(authMessage({ message: 'New password should be different from the old password.' }), /différent/)
  assert.match(authMessage({ message: 'Password should be at least 6 characters.' }), /trop simple/)
  assert.match(authMessage({ message: 'Auth session missing!' }), /plus valable/)
  assert.equal(authMessage({ message: 'Unexpected thing' }), 'Opération impossible pour le moment.')
  assert.equal(authMessage({ message: 'Réinitialisation impossible en mode démo.' }), 'Réinitialisation impossible en mode démo.')
})

test('retour du lien : réinitialisation ou lien expiré', () => {
  assert.deepEqual(readAuthReturn('#access_token=x&type=recovery'), { recovery: true, error: '' })
  assert.deepEqual(readAuthReturn('#error=access_denied&error_code=otp_expired'), { recovery: false, error: 'otp_expired' })
  assert.deepEqual(readAuthReturn('', '?redirect=/dashboard'), { recovery: false, error: '' })
})

test('l’application ne dit pas si un compte existe', () => {
  assert.match(readFileSync('src/pages/Auth.jsx', 'utf8'), /Si un compte existe avec/)
})

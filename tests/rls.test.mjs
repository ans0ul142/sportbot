/**
 * Vérifications statiques des politiques RLS Supabase.
 *
 * On ne peut pas exécuter PostgreSQL dans `npm test`, mais on peut garantir que
 * le schéma livré contient bien :
 *  · une lecture « soi-même » directe (auth.uid() = id / user_id) ;
 *  · aucune sous-requête récursive dans les policies ;
 *  · des helpers SECURITY DEFINER + row_security = off pour les cas admin /
 *    parrainage.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8')

function policy(name) {
  const match = schema.match(new RegExp(`create policy ${name} on[\\s\\S]*?;`, 'i'))
  assert.ok(match, `policy ${name} introuvable`)
  return match[0]
}

function functionBody(name) {
  const match = schema.match(
    new RegExp(`create or replace function public\\.${name}\\(\\)[\\s\\S]*?\\$\\$;`, 'i'),
  )
  assert.ok(match, `function ${name} introuvable`)
  return match[0]
}

test('profiles : l’utilisateur lit sa propre ligne', () => {
  const body = policy('profiles_select_own')
  assert.match(body, /for select to authenticated/i)
  assert.match(body, /using \(auth\.uid\(\) = id\)/i)
  assert.doesNotMatch(body, /from\s+public\.profiles/i, 'aucune sous-requête récursive')
})

test('subscriptions : l’utilisateur lit ses propres lignes', () => {
  const body = policy('subscriptions_select_own')
  assert.match(body, /for select to authenticated/i)
  assert.match(body, /using \(auth\.uid\(\) = user_id\)/i)
  assert.doesNotMatch(body, /from\s+public\.profiles/i, 'aucune sous-requête récursive')
})

test('les policies transverses passent par les helpers SECURITY DEFINER', () => {
  assert.match(policy('profiles_select_admin'), /public\.is_admin\(\)/i)
  assert.match(policy('profiles_select_referrals'), /public\.current_referral_code\(\)/i)
  assert.match(policy('subscriptions_select_admin'), /public\.is_admin\(\)/i)
})

test('les helpers admin / parrainage contournent la RLS sans récursion', () => {
  for (const name of ['is_admin', 'current_referral_code']) {
    const body = functionBody(name)
    assert.match(body, /security definer/i, `${name} doit être SECURITY DEFINER`)
    assert.match(body, /set row_security = off/i, `${name} doit désactiver la RLS`)
  }
})

test('la mise à jour de son profil ne permet pas de s’auto-promouvoir', () => {
  const body = policy('profiles_update_own')
  assert.match(body, /using \(auth\.uid\(\) = id\)/i)
  assert.match(body, /is_admin = public\.is_admin\(\)/i, 'is_admin doit rester inchangé')
})

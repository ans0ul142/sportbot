/**
 * Tests de la couche Supabase « pure » : normalisation du code de parrainage,
 * détection d'abonnement actif, fusion profil + abonnement, cumul des
 * commissions, et repli propre quand les variables d'environnement manquent.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildReferralLink,
  clearStoredReferral,
  hasFullAccess,
  isActiveSubscription,
  isSupabaseEnabled,
  mapProfileToUser,
  nameFromEmail,
  normalizeReferralCode,
  pickActiveSubscription,
  readReferralFromUrl,
  readStoredReferral,
  rememberReferral,
  resolveReferral,
  sumCommissions,
  supabase,
  supabaseConfig,
} from '../src/lib/supabase.js'

test('sans variables d’environnement, le client Supabase est désactivé', () => {
  // `node --test` ne charge pas les variables VITE_* de Vite.
  assert.equal(isSupabaseEnabled, false)
  assert.equal(supabase, null)
  assert.equal(supabaseConfig.enabled, false)
  assert.equal(supabaseConfig.url, null)
  assert.equal(supabaseConfig.schema, 'public')
})

test('normalisation du code de parrainage', () => {
  assert.equal(normalizeReferralCode(' ab-12! '), 'AB-12')
  assert.equal(normalizeReferralCode('a1b2c3d4'), 'A1B2C3D4')
  assert.equal(normalizeReferralCode('abc'), null, 'trop court')
  assert.equal(normalizeReferralCode(''), null)
  assert.equal(normalizeReferralCode(null), null)
  assert.equal(normalizeReferralCode(undefined), null)
  assert.equal(normalizeReferralCode('éééééé'), null, 'aucun caractère sûr')
})

test('lecture de `?ref=` dans l’URL', () => {
  assert.equal(readReferralFromUrl('?ref=A1B2C3D4'), 'A1B2C3D4')
  assert.equal(readReferralFromUrl('?foo=1&ref=partenaire-2026'), 'PARTENAIRE-2026')
  assert.equal(readReferralFromUrl('?ref=ab'), null)
  assert.equal(readReferralFromUrl(''), null)
  assert.equal(readReferralFromUrl('?foo=bar'), null)
})

test('construction du lien de parrainage', () => {
  assert.equal(
    buildReferralLink('a1b2c3d4', 'https://sportbot.ai/'),
    'https://sportbot.ai/?ref=A1B2C3D4',
  )
  assert.equal(
    buildReferralLink('partenaire-2026', 'http://localhost:5173'),
    'http://localhost:5173/?ref=PARTENAIRE-2026',
  )
  assert.equal(buildReferralLink(null, 'https://sportbot.ai'), null)
  assert.equal(buildReferralLink('ab', 'https://sportbot.ai'), null)
})

test('mémorisation du parrainage : URL puis stockage', (t) => {
  const store = new Map()
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  t.after(() => {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  })

  assert.equal(readStoredReferral(), null)
  assert.equal(rememberReferral('ref-2026'), 'REF-2026')
  assert.equal(readStoredReferral(), 'REF-2026')
  assert.equal(resolveReferral(''), 'REF-2026', 'repli sur le code mémorisé')

  assert.equal(resolveReferral('?ref=NouveauCode'), 'NOUVEAUCODE')
  assert.equal(readStoredReferral(), 'NOUVEAUCODE')

  clearStoredReferral()
  assert.equal(readStoredReferral(), null)
})

test('statut et date de fin décident de l’activité d’un abonnement', () => {
  const now = new Date('2026-11-27T12:00:00.000Z')

  assert.equal(isActiveSubscription({ expires_at: '2026-11-27T12:00:01.000Z' }, now), true)
  assert.equal(isActiveSubscription({ expires_at: '2026-11-27T12:00:00.000Z' }, now), false)
  assert.equal(isActiveSubscription({ expires_at: '2026-11-01T00:00:00.000Z' }, now), false)
  assert.equal(isActiveSubscription({ expires_at: null }, now), false)
  assert.equal(isActiveSubscription({}, now), false)
  assert.equal(isActiveSubscription(null, now), false)
  assert.equal(isActiveSubscription({ expires_at: 'pas une date' }, now), false)

  // Statut explicite : seul « active » ouvre l'accès.
  assert.equal(isActiveSubscription({ status: 'active', expires_at: null }, now), true)
  assert.equal(isActiveSubscription({ status: 'ACTIVE' }, now), true, 'casse ignorée')
  assert.equal(
    isActiveSubscription({ status: 'active', expires_at: '2026-11-27T12:00:01.000Z' }, now),
    true,
  )
  assert.equal(
    isActiveSubscription({ status: 'active', expires_at: '2026-11-01T00:00:00.000Z' }, now),
    false,
  )
  assert.equal(
    isActiveSubscription({ status: 'cancelled', expires_at: '2027-01-01T00:00:00.000Z' }, now),
    false,
    'annulé même si la date est future',
  )
  assert.equal(
    isActiveSubscription({ status: 'expired', expires_at: '2027-01-01T00:00:00.000Z' }, now),
    false,
  )
  assert.equal(isActiveSubscription({ status: 'pending' }, now), false)
})

test('choix de l’abonnement actif le plus récent', () => {
  const now = new Date('2026-11-27T12:00:00.000Z')
  const rows = [
    { plan_id: 'weekly', expires_at: '2026-11-20T00:00:00.000Z' },
    { plan_id: 'monthly', expires_at: '2026-12-20T00:00:00.000Z' },
    { plan_id: 'monthly', expires_at: '2027-01-20T00:00:00.000Z' },
  ]
  assert.equal(pickActiveSubscription(rows, now).expires_at, '2027-01-20T00:00:00.000Z')
  assert.equal(pickActiveSubscription([], now), null)
  assert.equal(pickActiveSubscription(null, now), null)
  assert.equal(
    pickActiveSubscription([{ expires_at: '2026-11-01T00:00:00.000Z' }], now),
    null,
  )

  // Un abonnement actif sans date de fin (illimité) est prioritaire.
  assert.equal(
    pickActiveSubscription(
      [
        { plan_id: 'weekly', status: 'active', expires_at: '2026-12-01T00:00:00.000Z' },
        { plan_id: 'lifetime', status: 'active', expires_at: null },
        { plan_id: 'cancelled', status: 'cancelled', expires_at: '2030-01-01T00:00:00.000Z' },
      ],
      now,
    ).plan_id,
    'lifetime',
  )
})

test('nom affiché déduit de l’e-mail', () => {
  assert.equal(nameFromEmail('jean@example.com'), 'Jean')
  assert.equal(nameFromEmail('AICHA@example.com'), 'AICHA')
  assert.equal(nameFromEmail(''), 'Utilisateur')
})

test('fusion profil + abonnement actif', () => {
  const authUser = {
    id: 'uuid-1',
    email: 'fallback@example.com',
    user_metadata: { full_name: 'Meta Name', referral_code: 'meta-ref' },
    created_at: '2026-01-01T00:00:00.000Z',
  }
  const profile = {
    id: 'uuid-1',
    email: 'profil@example.com',
    full_name: 'Profil Nom',
    referral_code: 'a1b2c3d4',
    referred_by: 'SPONSOR01',
    is_admin: true,
    created_at: '2026-02-01T00:00:00.000Z',
  }
  const subscription = {
    plan_id: 'monthly',
    plan_label: 'Mensuel',
    expires_at: '2027-01-01T00:00:00.000Z',
    status: 'active',
  }

  const user = mapProfileToUser({ authUser, profile, subscription })
  assert.equal(user.id, 'uuid-1')
  assert.equal(user.email, 'profil@example.com')
  assert.equal(user.name, 'Profil Nom')
  assert.equal(user.plan, 'monthly')
  assert.equal(user.planLabel, 'Mensuel')
  assert.equal(user.subscribedUntil, '2027-01-01T00:00:00.000Z')
  assert.equal(user.isSubscribed, true)
  assert.equal(user.isAdmin, true)
  assert.equal(user.referralCode, 'A1B2C3D4')
  assert.equal(user.referredBy, 'SPONSOR01')
  assert.equal(user.profileLoaded, true)
  assert.equal(user.source, 'supabase')
})

test('sans profil ou sans abonnement, l’utilisateur reste exploitable', () => {
  const authUser = {
    id: 'uuid-2',
    email: 'solo@example.com',
    user_metadata: {},
    created_at: '2026-01-01T00:00:00.000Z',
  }

  const withoutProfile = mapProfileToUser({ authUser })
  assert.equal(withoutProfile.name, 'Solo')
  assert.equal(withoutProfile.plan, null)
  assert.equal(withoutProfile.isSubscribed, false)
  assert.equal(withoutProfile.isAdmin, false)
  assert.equal(withoutProfile.profileLoaded, false)

  const withExpired = mapProfileToUser({
    authUser,
    profile: { id: 'uuid-2', email: 'solo@example.com', is_admin: false },
    subscription: { plan_id: 'weekly', expires_at: '2020-01-01T00:00:00.000Z' },
  })
  assert.equal(withExpired.plan, null, 'un abonnement expiré ne donne aucun accès')
  assert.equal(withExpired.isSubscribed, false)
  assert.equal(withExpired.planLabel, null)
  assert.equal(withExpired.subscribedUntil, null)
  assert.equal(withExpired.profileLoaded, true)
})

test('accès complet : admin prioritaire, sinon isSubscribed ou plan local', () => {
  assert.equal(hasFullAccess(null), false)
  assert.equal(hasFullAccess({}), false)
  assert.equal(hasFullAccess({ isSubscribed: false }), false)
  assert.equal(hasFullAccess({ isSubscribed: true }), true)
  assert.equal(hasFullAccess({ plan: 'monthly' }), true, 'ancienne session locale')
  assert.equal(hasFullAccess({ isAdmin: true }), true, 'admin sans abonnement')
  assert.equal(
    hasFullAccess({ isAdmin: true, isSubscribed: false, plan: null }),
    true,
    'admin prioritaire',
  )
})

test('un administrateur a l’accès complet sans abonnement payant', () => {
  const authUser = {
    id: 'uuid-admin',
    email: 'admin@example.com',
    user_metadata: {},
    created_at: '2026-01-01T00:00:00.000Z',
  }
  const now = new Date('2026-12-08T00:00:00.000Z')

  const adminWithoutSubscription = mapProfileToUser({
    authUser,
    profile: { id: 'uuid-admin', email: 'admin@example.com', is_admin: true },
    subscription: null,
    now,
  })

  assert.equal(adminWithoutSubscription.isAdmin, true)
  assert.equal(adminWithoutSubscription.isSubscribed, true, 'admin = accès complet')
  assert.equal(adminWithoutSubscription.plan, 'admin')
  assert.equal(adminWithoutSubscription.planLabel, 'Administrateur')
  assert.equal(adminWithoutSubscription.subscribedUntil, null, 'aucun abonnement payant')

  // Admin avec un abonnement actif : conserve la formule réelle.
  const adminWithSubscription = mapProfileToUser({
    authUser,
    profile: { id: 'uuid-admin', email: 'admin@example.com', is_admin: true },
    subscription: {
      plan_id: 'monthly',
      plan_label: 'Mensuel',
      expires_at: '2027-01-01T00:00:00.000Z',
    },
    now,
  })
  assert.equal(adminWithSubscription.isSubscribed, true)
  assert.equal(adminWithSubscription.plan, 'monthly')
  assert.equal(adminWithSubscription.planLabel, 'Mensuel')

  // Un membre sans abonnement n'a pas l'accès complet.
  const memberWithoutSubscription = mapProfileToUser({
    authUser,
    profile: { id: 'uuid-admin', email: 'admin@example.com', is_admin: false },
    subscription: null,
    now,
  })
  assert.equal(memberWithoutSubscription.isAdmin, false)
  assert.equal(memberWithoutSubscription.isSubscribed, false)
  assert.equal(memberWithoutSubscription.plan, null)
})

test('un abonnement actif sans date de fin donne aussi l’accès', () => {
  const authUser = { id: 'uuid-3', email: 'life@example.com', user_metadata: {} }
  const user = mapProfileToUser({
    authUser,
    profile: { id: 'uuid-3', email: 'life@example.com', is_admin: false },
    subscription: { plan_id: 'lifetime', plan_label: 'À vie', status: 'active', expires_at: null },
    now: new Date('2026-12-08T00:00:00.000Z'),
  })

  assert.equal(user.isSubscribed, true)
  assert.equal(user.plan, 'lifetime')
  assert.equal(user.planLabel, 'À vie')
  assert.equal(user.subscribedUntil, null)
})

test('un abonnement annulé avec date future ne donne pas l’accès', () => {
  const authUser = { id: 'uuid-4', email: 'cancel@example.com', user_metadata: {} }
  const user = mapProfileToUser({
    authUser,
    profile: { id: 'uuid-4', email: 'cancel@example.com', is_admin: false },
    subscription: {
      plan_id: 'monthly',
      plan_label: 'Mensuel',
      status: 'cancelled',
      expires_at: '2030-01-01T00:00:00.000Z',
    },
    now: new Date('2026-12-08T00:00:00.000Z'),
  })

  assert.equal(user.isSubscribed, false)
  assert.equal(user.plan, null)
})

test('cumul des commissions (payées / en attente)', () => {
  const totals = sumCommissions([
    { amount: 1625, status: 'paid' },
    { amount: '500', status: 'pending' },
    { amount: 500, status: 'cancelled' },
    { amount: null, status: 'pending' },
  ])
  assert.deepEqual(totals, { total: 2125, paid: 1625, pending: 500 })

  assert.deepEqual(sumCommissions([]), { total: 0, paid: 0, pending: 0 })
  assert.deepEqual(sumCommissions(undefined), { total: 0, paid: 0, pending: 0 })
})

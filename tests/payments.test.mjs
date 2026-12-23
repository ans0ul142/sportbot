/**
 * Tests de la couche paiement : résolution du mode (manual / aggregator / demo),
 * numéros marchands, validation de la référence SMS, payloads de transaction et
 * extraction de l'URL renvoyée par un agrégateur.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildAggregatorPayload,
  buildPaymentTransaction,
  extractPaymentUrl,
  isPaymentLink,
  merchantFor,
  MERCHANT_ENV_KEYS,
  normalizeReference,
  paymentConfig,
  PAYMENT_MODES,
  paymentMethodLabel,
  planDurationDays,
  readMerchants,
  REMOTE_PAYMENT_MODES,
  resolvePaymentMode,
} from '../src/lib/payments.js'
import site from '../src/config/site.js'

const PLAN = { id: 'monthly', name: 'Mensuel', price: 7500, currency: 'FCFA' }

test('tarifs et commissions partenaires cohérents', () => {
  const weekly = site.plans.find((plan) => plan.id === 'weekly')
  const monthly = site.plans.find((plan) => plan.id === 'monthly')

  assert.equal(weekly.price, 2250)
  assert.equal(monthly.price, 7500)
  assert.equal(site.affiliateRate, 0.25)
  assert.equal(Math.round(weekly.price * site.affiliateRate), 563)
  assert.equal(Math.round(monthly.price * site.affiliateRate), 1875)
})

test('les trois modes de paiement sont déclarés', () => {
  assert.deepEqual(PAYMENT_MODES, ['manual', 'aggregator', 'demo'])
  assert.deepEqual(REMOTE_PAYMENT_MODES, ['manual', 'aggregator'])
  assert.deepEqual(Object.keys(MERCHANT_ENV_KEYS).sort(), ['moov', 'mtn', 'orange', 'wave'])
})

test('résolution du mode de paiement et replis', () => {
  // Mode explicite valide
  assert.equal(resolvePaymentMode({ configured: 'manual', supabaseEnabled: true }), 'manual')
  assert.equal(resolvePaymentMode({ configured: 'aggregator', supabaseEnabled: true }), 'aggregator')
  assert.equal(resolvePaymentMode({ configured: 'demo', supabaseEnabled: true }), 'demo')

  // Sans Supabase, les modes distants ne peuvent pas persister → demo
  assert.equal(resolvePaymentMode({ configured: 'manual', supabaseEnabled: false }), 'demo')
  assert.equal(resolvePaymentMode({ configured: 'aggregator', supabaseEnabled: false }), 'demo')

  // Casse et espaces tolérés
  assert.equal(resolvePaymentMode({ configured: '  MANUAL ', supabaseEnabled: true }), 'manual')

  // Mode absent : aggregator si Supabase, sinon demo
  assert.equal(resolvePaymentMode({ supabaseEnabled: true }), 'aggregator')
  assert.equal(resolvePaymentMode({ supabaseEnabled: false }), 'demo')
  assert.equal(resolvePaymentMode({}), 'demo')

  // Valeur inconnue : comportement par défaut
  assert.equal(resolvePaymentMode({ configured: 'crypto', supabaseEnabled: true }), 'aggregator')
  assert.equal(resolvePaymentMode({ configured: 'crypto', supabaseEnabled: false }), 'demo')
})

test('en environnement de test sans variables VITE_*, la configuration est en demo', () => {
  assert.equal(paymentConfig.mode, 'demo')
  assert.equal(paymentConfig.configuredMode, null)
  for (const method of ['wave', 'orange', 'mtn', 'moov']) {
    assert.equal(paymentConfig.merchants[method], null)
  }
})

test('lecture et nettoyage des numéros marchands', () => {
  const merchants = readMerchants({
    VITE_MERCHANT_WAVE: '  +225 07 00 00 00 00  ',
    VITE_MERCHANT_ORANGE: 'https://pay.orange.ci/marchand',
    VITE_MERCHANT_MTN: '',
    // moov absent
  })

  assert.equal(merchants.wave, '+225 07 00 00 00 00')
  assert.equal(merchants.orange, 'https://pay.orange.ci/marchand')
  assert.equal(merchants.mtn, null)
  assert.equal(merchants.moov, null)

  assert.equal(merchantFor('wave', merchants), '+225 07 00 00 00 00')
  assert.equal(merchantFor('WAVE', merchants), '+225 07 00 00 00 00')
  assert.equal(merchantFor('moov', merchants), null)
  assert.equal(merchantFor('inconnu', merchants), null)
  assert.equal(merchantFor('wave', null), null)
})

test('un lien marchand est distingué d’un numéro', () => {
  assert.equal(isPaymentLink('https://pay.orange.ci/marchand'), true)
  assert.equal(isPaymentLink('http://exemple.ci/pay'), true)
  assert.equal(isPaymentLink('tel:+2250700000000'), true)
  assert.equal(isPaymentLink('+225 07 00 00 00 00'), false)
  assert.equal(isPaymentLink(''), false)
  assert.equal(isPaymentLink(null), false)
})

test('validation de la référence / ID de transaction SMS', () => {
  assert.equal(normalizeReference('  ABC 12345 '), 'ABC 12345')
  assert.equal(normalizeReference('MP240512.1234.A56789'), 'MP240512.1234.A56789')
  assert.equal(normalizeReference('1234'), '1234')
  assert.equal(normalizeReference('abc'), null, 'trop court')
  assert.equal(normalizeReference(''), null)
  assert.equal(normalizeReference('   '), null)
  assert.equal(normalizeReference('!!!!'), null, 'aucun caractère alphanumérique')
  assert.equal(normalizeReference('A'.repeat(81)), null, 'trop long')
  assert.equal(normalizeReference(null), null)
})

test('libellés d’opérateur et durées de formule', () => {
  assert.equal(paymentMethodLabel('wave'), 'Wave')
  assert.equal(paymentMethodLabel('orange'), 'Orange Money')
  assert.equal(paymentMethodLabel('mtn'), 'MTN Money')
  assert.equal(paymentMethodLabel('moov'), 'Moov Money')
  assert.equal(paymentMethodLabel('inconnu'), 'inconnu')

  assert.equal(planDurationDays('weekly'), 7)
  assert.equal(planDurationDays('monthly'), 30)
  assert.equal(planDurationDays('autre'), 30)
})

test('payload payment_transactions (mode manual)', () => {
  const payload = buildPaymentTransaction({
    userId: 'uuid-user',
    plan: PLAN,
    method: 'WAVE',
    reference: '  TX 998877 ',
  })

  assert.deepEqual(payload, {
    user_id: 'uuid-user',
    plan_id: 'monthly',
    plan_label: 'Mensuel',
    amount_fcfa: 7500,
    payment_method: 'wave',
    reference: 'TX 998877',
    provider_tx_id: 'TX 998877',
    status: 'pending',
  })

  assert.throws(() => buildPaymentTransaction({ plan: PLAN, method: 'wave', reference: '1234' }), /user_id/)
  assert.throws(
    () => buildPaymentTransaction({ userId: 'u', plan: { id: 'x' }, method: 'wave', reference: '1234' }),
    /formule/,
  )
  assert.throws(
    () => buildPaymentTransaction({ userId: 'u', plan: PLAN, method: '', reference: '1234' }),
    /opérateur/,
  )
  assert.throws(
    () => buildPaymentTransaction({ userId: 'u', plan: PLAN, method: 'wave', reference: 'ab' }),
    /référence/,
  )
})

test('payload de l’Edge Function create-payment (mode aggregator)', () => {
  const payload = buildAggregatorPayload({
    userId: 'uuid-user',
    plan: PLAN,
    method: 'orange',
    origin: 'https://sportbot.ai/',
    phone: '+225 07 00 00 00 00',
    email: 'client@example.com',
  })

  assert.equal(payload.user_id, 'uuid-user')
  assert.equal(payload.plan_id, 'monthly')
  assert.equal(payload.plan_label, 'Mensuel')
  assert.equal(payload.amount_fcfa, 7500)
  assert.equal(payload.currency, 'XOF')
  assert.equal(payload.payment_method, 'orange')
  assert.equal(payload.phone, '+225 07 00 00 00 00')
  assert.deepEqual(payload.customer, {
    email: 'client@example.com',
    phone: '+225 07 00 00 00 00',
  })
  assert.equal(payload.return_url, 'https://sportbot.ai/payment-success')
  assert.equal(payload.redirect_url, payload.return_url)
  assert.match(payload.description, /Kôrô Kalkul/)

  const custom = buildAggregatorPayload({
    userId: 'u',
    plan: PLAN,
    method: 'wave',
    origin: 'http://localhost:5173',
    returnUrl: 'https://sportbot.ai/merci',
  })
  assert.equal(custom.return_url, 'https://sportbot.ai/merci')
  assert.equal(custom.redirect_url, 'https://sportbot.ai/merci')

  assert.throws(() => buildAggregatorPayload({ plan: PLAN, method: 'wave' }), /user_id/)
  assert.throws(() => buildAggregatorPayload({ userId: 'u', plan: PLAN, method: '' }), /opérateur/)
})

test('extraction de l’URL de paiement (FedaPay / CinetPay)', () => {
  assert.equal(
    extractPaymentUrl({ payment_url: 'https://pay.fedapay.com/abc' }),
    'https://pay.fedapay.com/abc',
  )
  assert.equal(
    extractPaymentUrl({ data: { url: 'https://checkout.cinetpay.com/xyz' } }),
    'https://checkout.cinetpay.com/xyz',
  )
  assert.equal(
    extractPaymentUrl({ data: { payment_url: 'https://pay.example/1' } }),
    'https://pay.example/1',
  )
  assert.equal(extractPaymentUrl('https://pay.example/2'), 'https://pay.example/2')
  assert.equal(
    extractPaymentUrl({ checkout_url: 'https://pay.genius.ci/checkout/abc' }),
    'https://pay.genius.ci/checkout/abc',
  )
  assert.equal(
    extractPaymentUrl({ data: { checkout_url: 'https://pay.genius.ci/checkout/xyz' } }),
    'https://pay.genius.ci/checkout/xyz',
  )

  assert.equal(extractPaymentUrl({ url: 'pas-une-url' }), null)
  assert.equal(extractPaymentUrl({ status: 'pending' }), null)
  assert.equal(extractPaymentUrl(null), null)
  assert.equal(extractPaymentUrl(undefined), null)
})

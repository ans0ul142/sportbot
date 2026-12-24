import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react'
import site from '../config/site'
import { useAuth } from '../lib/auth'
import { copyText } from '../lib/share'
import { hasFullAccess, isSupabaseEnabled, supabase } from '../lib/supabase'
import { functionErrorMessage } from '../lib/paymentStatus'
import {
  buildAggregatorPayload,
  buildPaymentTransaction,
  extractPaymentUrl,
  isPaymentLink,
  merchantFor,
  normalizeReference,
  paymentConfig,
  PAYMENT_MODE_LABEL,
  paymentMethodLabel,
  planDurationDays,
  REMOTE_PAYMENT_MODES,
} from '../lib/payments'
import { Badge, Button } from '../components/ui'
import { formatMoney } from '../lib/format'

/**
 * Abonnement — trois flux selon VITE_PAYMENT_MODE :
 *   · manual     : numéro marchand + référence SMS → payment_transactions (pending)
 *   · aggregator : Edge Function Supabase `create-payment` → redirection agrégateur
 *   · demo       : paiement simulé local
 */
export default function Subscription() {
  const { subscribe, user } = useAuth()
  const navigate = useNavigate()
  const hasAccess = hasFullAccess(user)

  const mode = paymentConfig.mode
  // Formule déjà choisie à l'inscription (/abonnement?plan=weekly).
  const [planId, setPlanId] = useState(() => {
    const asked = new URLSearchParams(window.location.search).get('plan')
    return site.plans.some((item) => item.id === asked) ? asked : 'monthly'
  })
  const [method, setMethod] = useState('wave')
  const [reference, setReference] = useState('')
  const [phone, setPhone] = useState('')
  const [manualFallback, setManualFallback] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [receipt, setReceipt] = useState(null)

  const plan = site.plans.find((p) => p.id === planId)
  const merchant = merchantFor(method, paymentConfig.merchants)
  const requiresAccount = REMOTE_PAYMENT_MODES.includes(mode) && !user
  const referenceOk = Boolean(normalizeReference(reference))
  const phoneOk = phone.replace(/\D/g, '').length >= 8
  const showManual = mode === 'manual' || (mode === 'aggregator' && manualFallback)

  const changePlan = (id) => {
    setPlanId(id)
    setError('')
  }

  const changeMethod = (id) => {
    setMethod(id)
    setCopied(false)
    setError('')
  }

  const copyMerchant = async () => {
    if (!merchant) return
    const ok = await copyText(merchant)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } else {
      setError('Copie impossible — sélectionnez le numéro manuellement.')
    }
  }

  const payDemo = async () => {
    setBusy(true)
    setError('')
    try {
      await subscribe(plan.id, plan.name, { demo: true })
      navigate('/payment-success')
    } catch (err) {
      setError(err?.message || 'Paiement simulé impossible.')
    } finally {
      setBusy(false)
    }
  }

  const payManual = async () => {
    const normalized = normalizeReference(reference)
    if (!normalized) {
      setError('Renseignez la référence / ID de transaction SMS (4 caractères minimum).')
      return
    }
    if (!merchant) {
      setError(`Aucun numéro marchand configuré pour ${paymentMethodLabel(method)}.`)
      return
    }
    if (!supabase || !user) {
      setError('Connectez-vous pour envoyer un paiement.')
      return
    }

    setBusy(true)
    setError('')

    try {
      const payload = buildPaymentTransaction({
        userId: user.id,
        plan,
        method,
        reference: normalized,
      })

      const { error: insertError } = await supabase.from('payment_transactions').insert(payload)
      if (insertError) throw new Error(insertError.message)

      setReceipt({
        mode: 'manual',
        planLabel: plan.name,
        amount: plan.price,
        currency: plan.currency,
        method,
        reference: normalized,
        durationDays: planDurationDays(plan.id),
      })
      setReference('')
    } catch (err) {
      setError(
        `${err?.message || 'Enregistrement impossible.'} — vérifiez que la table payment_transactions et ses policies sont déployées.`,
      )
    } finally {
      setBusy(false)
    }
  }

  const payAggregator = async () => {
    if (!supabase || !user) {
      setError('Connectez-vous pour payer.')
      return
    }

    setBusy(true)
    setError('')

    try {
      const body = buildAggregatorPayload({
        userId: user.id,
        plan,
        method,
        origin: typeof window !== 'undefined' ? window.location.origin : '',
        returnUrl: paymentConfig.returnUrl,
        phone,
        email: user.email || '',
      })

      const { data, error: fnError } = await supabase.functions.invoke('create-payment', {
        body,
      })
      if (fnError) throw new Error(await functionErrorMessage(fnError))
      if (data?.error) throw new Error(String(data.error))

      const url = extractPaymentUrl(data)
      if (url) {
        window.location.assign(url)
        return
      }

      setReceipt({
        mode: 'aggregator',
        planLabel: plan.name,
        amount: plan.price,
        currency: plan.currency,
        method,
        reference: data?.reference || data?.transaction_id || null,
        message:
          data?.message || 'Paiement initié. Suivez les instructions envoyées par votre opérateur.',
      })
    } catch (err) {
      // Repli manuel si GeniusPay est injoignable ou non configuré.
      setManualFallback(true)
      setError(
        `${err?.message || 'Paiement en ligne indisponible.'} — le paiement manuel reste disponible ci-dessous.`,
      )
    } finally {
      setBusy(false)
    }
  }

  const submit = () => {
    if (showManual) return payManual()
    if (mode === 'aggregator') return payAggregator()
    return payDemo()
  }

  /* ------------------------------------------------------- écran de confirmation */

  if (receipt) {
    const rows = [
      ['Formule', receipt.planLabel],
      ['Montant', formatMoney(receipt.amount, receipt.currency || 'FCFA')],
      ['Opérateur', paymentMethodLabel(receipt.method)],
      receipt.reference ? ['Référence SMS', receipt.reference] : null,
      receipt.durationDays ? ['Activation prévue', `${receipt.durationDays} jours`] : null,
    ].filter(Boolean)

    return (
      <div className="mx-auto max-w-xl">
        <div className="card mt-6 p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-accent-green/30 bg-accent-green/10">
            <Check className="h-7 w-7 text-accent-green" strokeWidth={2.5} />
          </div>

          <h1 className="mt-5 font-archivo text-2xl font-black tracking-tight text-white">
            {receipt.mode === 'manual' ? 'Paiement en cours de vérification' : 'Paiement initié'}
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-[0.82rem] leading-relaxed text-gray-400">
            {receipt.mode === 'manual'
              ? 'Paiement en cours de vérification (activation sous quelques minutes).'
              : receipt.message}
          </p>

          <div className="mt-5 space-y-1.5 border-t border-white/8 pt-4 text-left">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-3 text-[0.76rem]">
                <span className="text-gray-500">{label}</span>
                <span className="text-right font-mono font-semibold text-white">{value}</span>
              </div>
            ))}
          </div>

          {receipt.mode === 'manual' && (
            <p className="mt-4 rounded-lg border border-accent-gold/20 bg-accent-gold/[0.05] p-2.5 text-left text-[0.66rem] leading-relaxed text-gray-400">
              Votre référence sera contrôlée par un administrateur. L'accès aux combinés du jour sera
              débloqué automatiquement à la validation.
            </p>
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button to="/dashboard">Accéder au tableau de bord</Button>
            <Button
              variant="ghost"
              onClick={() => {
                setReceipt(null)
                setError('')
              }}
            >
              Nouveau paiement
            </Button>
          </div>
        </div>
      </div>
    )
  }

  /* ------------------------------------------------------------------ formulaire */

  const disabled =
    busy ||
    requiresAccount ||
    (mode === 'aggregator' && !manualFallback && !phoneOk) ||
    (showManual && (!referenceOk || !merchant))

  const submitLabel = showManual
    ? "J'ai payé — envoyer pour vérification"
    : mode === 'aggregator'
      ? 'Payer maintenant (Wave, Orange, MTN, Moov)'
      : `Payer ${formatMoney(plan.price, plan.currency)}`

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-accent-red" />
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
            Abonnement
          </span>
        </div>
        <Badge color={mode === 'demo' ? 'muted' : mode === 'manual' ? 'gold' : 'green'}>
          {PAYMENT_MODE_LABEL[mode]}
        </Badge>
      </div>

      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Débloquer les combinés du jour
      </h1>
      <p className="mt-1 text-[0.8rem] text-gray-500">
        {user?.isAdmin
          ? 'Accès administrateur actif : aucun abonnement requis.'
          : hasAccess
            ? `Tu es déjà abonné (${user.planLabel}). Tu peux changer de formule ci-dessous.`
            : 'Tu paies une seule fois : aucun prélèvement ni renouvellement automatique.'}
      </p>

      <div className="mt-6 space-y-3">
        {site.plans.map((p) => {
          const active = planId === p.id
          return (
            <button
              key={p.id}
              onClick={() => changePlan(p.id)}
              className={`w-full rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/[0.06]'
                  : 'border-white/8 bg-white/[0.02] hover:border-white/20'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-archivo text-base font-bold text-white">{p.name}</span>
                    {p.badge && <Badge color="red">{p.badge}</Badge>}
                  </div>
                  <ul className="mt-2 space-y-1">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-[0.72rem] text-gray-400">
                        <Check className="h-3 w-3 flex-shrink-0 text-accent-green" /> {f}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="text-right">
                  <div className="font-archivo text-xl font-black text-white">
                    {formatMoney(p.price, p.currency)}
                  </div>
                  <div className="font-mono text-[0.55rem] text-gray-500">/ {p.period}</div>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Moyens de paiement */}
      <div className="mt-6">
        <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
          Moyen de paiement
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {site.paymentMethods.map((m) => (
            <button
              key={m.id}
              onClick={() => changeMethod(m.id)}
              className={`rounded-lg border px-3 py-2.5 text-[0.72rem] font-medium transition ${
                method === m.id
                  ? 'border-accent-red/60 bg-accent-red/10 text-white'
                  : 'border-white/8 bg-white/[0.02] text-gray-400 hover:border-white/20'
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {/* Mode automatique GeniusPay : numéro Mobile Money */}
      {mode === 'aggregator' && !manualFallback && (
        <label className="mt-5 block">
          <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
            Numéro Mobile Money <span className="text-accent-red">*</span>
          </span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="ex. +225 07 00 00 00 00"
            inputMode="tel"
            autoComplete="tel"
            className="field !py-2 !text-[0.8rem]"
          />
          <span className="mt-1 block text-[0.62rem] leading-relaxed text-gray-500">
            Le numéro qui recevra la demande de paiement {paymentMethodLabel(method)} via GeniusPay.
          </span>
        </label>
      )}

      {/* Mode manuel : numéro marchand, montant, référence SMS */}
      {showManual && (
        <div className="mt-5 rounded-2xl border border-accent-gold/25 bg-accent-gold/[0.04] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-accent-gold">
              Paiement manuel · {paymentMethodLabel(method)}
            </span>
            <span className="font-mono text-[0.55rem] text-gray-500">{plan.name}</span>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
                Numéro / lien marchand
              </div>
              {merchant ? (
                isPaymentLink(merchant) ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <a
                      href={merchant}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 items-center gap-1.5 break-all font-mono text-[0.85rem] font-bold text-white underline decoration-accent-gold/40"
                    >
                      <span className="break-all">{merchant}</span>
                      <ExternalLink className="h-3 w-3 flex-shrink-0" />
                    </a>
                    <button
                      onClick={copyMerchant}
                      className="inline-flex items-center gap-1.5 rounded-md border border-accent-gold/30 bg-accent-gold/10 px-2 py-1 font-mono text-[0.55rem] uppercase tracking-wide text-accent-gold transition hover:bg-accent-gold/20"
                    >
                      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copié' : 'Copier le lien'}
                    </button>
                  </div>
                ) : (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[1.05rem] font-bold tracking-wide text-white">
                      {merchant}
                    </span>
                    <button
                      onClick={copyMerchant}
                      className="inline-flex items-center gap-1.5 rounded-md border border-accent-gold/30 bg-accent-gold/10 px-2 py-1 font-mono text-[0.55rem] uppercase tracking-wide text-accent-gold transition hover:bg-accent-gold/20"
                    >
                      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copié' : 'Copier le numéro'}
                    </button>
                  </div>
                )
              ) : (
                <p className="mt-1 text-[0.72rem] leading-relaxed text-accent-gold">
                  Aucun numéro marchand configuré pour {paymentMethodLabel(method)}. Choisissez un
                  autre opérateur ou contactez le support.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-right">
              <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
                Montant exact
              </div>
              <div className="font-archivo text-lg font-black text-white">
                {formatMoney(plan.price, plan.currency)}
              </div>
            </div>
          </div>

          <label className="mt-4 block">
            <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
              Référence / ID de transaction SMS <span className="text-accent-red">*</span>
            </span>
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="ex. 1234567890"
              maxLength={80}
              autoComplete="off"
              className="field !py-2 !text-[0.8rem]"
            />
            <span className="mt-1 block text-[0.62rem] leading-relaxed text-gray-500">
              Obligatoire : recopiez l'identifiant reçu par SMS après votre transfert. Il permet de
              vérifier le paiement et d'activer l'abonnement.
            </span>
          </label>
        </div>
      )}

      {requiresAccount && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-accent-red/25 bg-accent-red/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
          <span>
            Connectez-vous pour rattacher le paiement à votre compte.{' '}
            <Link
              to={`/login?redirect=${encodeURIComponent('/abonnement')}`}
              className="font-semibold text-accent-red underline"
            >
              Se connecter
            </Link>
          </span>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-accent-red/30 bg-accent-red/[0.08] p-3 text-[0.72rem] leading-relaxed text-gray-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
          <span>{error}</span>
        </div>
      )}

      <Button onClick={submit} disabled={disabled} className="mt-5 w-full">
        {busy ? 'Traitement…' : submitLabel}
      </Button>

      <div className="mt-3 flex items-center justify-center gap-1.5 px-2 text-center font-mono text-[0.55rem] uppercase leading-relaxed tracking-wide text-gray-600">
        <ShieldCheck className="h-3 w-3 flex-shrink-0" />
        {mode === 'demo'
          ? isSupabaseEnabled
            ? 'Mode démo forcé — paiement simulé local'
            : 'Paiement simulé — prototype'
          : mode === 'manual'
            ? 'Paiement manuel — activation après vérification par un administrateur'
            : manualFallback
              ? 'Repli manuel — GeniusPay indisponible'
              : 'Paiement sécurisé via GeniusPay (Wave, Orange, MTN, Moov)'}
      </div>
    </div>
  )
}

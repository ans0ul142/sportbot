import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  Copy,
  Handshake,
  RefreshCw,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import site from '../config/site'
import { buildReferralLink, isSupabaseEnabled, sumCommissions, supabase } from '../lib/supabase'
import { Badge, Button } from '../components/ui'
import { formatDateFR, formatMoney } from '../lib/format'

/** Commission partenaire : 25 % du prix de la formule. */
const COMMISSION_RATE = site.affiliateRate ?? 0.25
const planPrice = (planId) => site.plans.find((plan) => plan.id === planId)?.price ?? 0
const commissionFor = (planId) => Math.round(planPrice(planId) * COMMISSION_RATE)

/**
 * ============================================================================
 *  ESPACE PARTENAIRES / AFFILIATION
 * ============================================================================
 *  Affiche :
 *    · le lien de parrainage réel (`/?ref=CODE`) ;
 *    · les filleuls inscrits (`profiles.referred_by = CODE`) ;
 *    · le cumul des commissions (`affiliate_commissions.partner_id = auth.uid`).
 *
 *  Sans Supabase (ou si les tables/RLS ne sont pas déployées), la page bascule
 *  sur un jeu de démonstration clairement identifié.
 * ============================================================================
 */

const DEMO_FOLLOWERS = [
  { id: 'demo-1', full_name: 'Aïcha K.', email: 'aicha@example.com', created_at: '2026-11-02T10:12:00Z' },
  { id: 'demo-2', full_name: 'Moussa D.', email: 'moussa@example.com', created_at: '2026-11-20T18:40:00Z' },
  { id: 'demo-3', full_name: 'Yao K.', email: 'yao@example.com', created_at: '2026-11-24T09:05:00Z' },
]

const DEMO_COMMISSIONS = [
  { id: 'c1', amount: commissionFor('monthly'), currency: 'FCFA', status: 'paid', plan_label: 'Mensuel', created_at: '2026-11-05T08:00:00Z' },
  { id: 'c2', amount: commissionFor('weekly'), currency: 'FCFA', status: 'paid', plan_label: 'Hebdomadaire', created_at: '2026-11-21T12:30:00Z' },
  { id: 'c3', amount: commissionFor('monthly'), currency: 'FCFA', status: 'pending', plan_label: 'Mensuel', created_at: '2026-11-25T16:10:00Z' },
]

const COMMISSION_LABEL = { paid: 'Payée', pending: 'En attente', cancelled: 'Annulée' }

export default function Partner() {
  const { user } = useAuth()
  const [rows, setRows] = useState({ followers: DEMO_FOLLOWERS, commissions: DEMO_COMMISSIONS })
  const [status, setStatus] = useState(isSupabaseEnabled && user ? 'loading' : 'demo')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const code = user?.referralCode || (isSupabaseEnabled ? null : 'SPORTBOT-DEMO')
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const link = useMemo(() => buildReferralLink(code, origin), [code, origin])

  useEffect(() => {
    if (!isSupabaseEnabled || !supabase || !user) {
      setStatus('demo')
      return undefined
    }
    if (!code) {
      setStatus('nocode')
      return undefined
    }

    let alive = true

    const load = async () => {
      setStatus('loading')
      setError('')

      const [followersResult, commissionsResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, email, created_at')
          .eq('referred_by', code)
          .order('created_at', { ascending: false }),
        supabase
          .from('affiliate_commissions')
          .select('id, amount, currency, status, plan_label, created_at')
          .eq('partner_id', user.id)
          .order('created_at', { ascending: false }),
      ])

      if (!alive) return

      if (followersResult.error && commissionsResult.error) {
        setError(
          `${followersResult.error.message} — vérifiez que les tables profiles / affiliate_commissions et leurs policies RLS sont déployées.`,
        )
        setStatus('error')
        return
      }

      setRows({
        followers: followersResult.data || [],
        commissions: commissionsResult.data || [],
      })
      setStatus('ready')
    }

    load()
    return () => {
      alive = false
    }
  }, [user, code])

  const totals = useMemo(() => sumCommissions(rows.commissions), [rows.commissions])
  const isDemo = status === 'demo' || !isSupabaseEnabled

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } catch {
      /* clipboard indisponible : le lien reste sélectionnable */
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Handshake className="h-4 w-4 text-accent-gold" />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-gold">
              Programme partenaires
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Mon espace affiliation
          </h1>
          <p className="mt-1 max-w-xl text-[0.8rem] leading-relaxed text-gray-500">
            Partage ton lien, suis tes filleuls et le cumul de tes commissions. Le versement est
            effectué via Wave, Orange Money, MTN Money ou Moov Money.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge color={isSupabaseEnabled ? 'green' : 'muted'}>
            {isSupabaseEnabled ? 'Supabase' : 'Mode démo'}
          </Badge>
          {user?.isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/25 bg-accent-gold/10 px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold"
            >
              Console admin <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>

      {isDemo && (
        <div className="mt-4 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
          Mode démonstration : Supabase n'est pas configuré (ou aucun profil affilié n'est chargé).
          Le lien de parrainage reste fonctionnel et les chiffres ci-dessous sont fictifs.
        </div>
      )}

      {status === 'nocode' && (
        <div className="mt-4 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
          Aucun code de parrainage n'est associé à ce profil. Vérifiez la colonne{' '}
          <code className="rounded bg-white/5 px-1">profiles.referral_code</code> (elle est générée
          par le trigger d'inscription).
        </div>
      )}

      {status === 'error' && (
        <div className="mt-4 rounded-xl border border-accent-red/25 bg-accent-red/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
          Lecture Supabase impossible : {error}
        </div>
      )}

      {/* Lien de parrainage */}
      <div className="card mt-5 p-5">
        <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
          Ton lien de parrainage
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            readOnly
            value={link || 'Code de parrainage indisponible'}
            onFocus={(e) => e.target.select()}
            className="field min-w-0 flex-1 !py-2 !text-[0.75rem]"
            aria-label="Lien de parrainage"
          />
          <button
            onClick={copy}
            disabled={!link}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-3 py-2 font-mono text-[0.6rem] uppercase tracking-[0.1em] text-accent-red transition hover:bg-accent-red/10 disabled:opacity-40"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copié' : 'Copier'}
          </button>
        </div>
        <p className="mt-2 text-[0.68rem] leading-relaxed text-gray-500">
          Code : <span className="font-mono text-white">{code || '—'}</span> · Chaque inscription
          via ce lien est rattachée à ton compte pendant 12 mois.
        </p>
      </div>

      {/* KPIs */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <Users className="h-4 w-4 text-accent-gold" />
            <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
              total
            </span>
          </div>
          <div className="mt-3 font-archivo text-2xl font-black text-white">
            {rows.followers.length}
          </div>
          <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
            Filleuls inscrits
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <Wallet className="h-4 w-4 text-accent-green" />
            <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
              cumul
            </span>
          </div>
          <div className="mt-3 font-archivo text-2xl font-black text-white">
            {formatMoney(Math.round(totals.total), 'FCFA')}
          </div>
          <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
            Commissions cumulées
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <RefreshCw className="h-4 w-4 text-accent-gold" />
            <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
              à venir
            </span>
          </div>
          <div className="mt-3 font-archivo text-2xl font-black text-white">
            {formatMoney(Math.round(totals.pending), 'FCFA')}
          </div>
          <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
            En attente de versement
          </div>
        </div>
      </div>

      {/* Filleuls */}
      <div className="card mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-3.5 w-3.5 text-accent-red" />
            <span className="font-archivo text-[0.86rem] font-bold text-white">Filleuls inscrits</span>
          </div>
          <span className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
            profiles.referred_by
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[0.74rem]">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
                <th className="px-4 py-2.5">Filleul</th>
                <th className="px-4 py-2.5">E-mail</th>
                <th className="px-4 py-2.5">Inscription</th>
              </tr>
            </thead>
            <tbody>
              {rows.followers.map((follower) => (
                <tr key={follower.id} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-4 py-2.5 text-white">{follower.full_name || '—'}</td>
                  <td className="px-4 py-2.5 text-gray-400">{follower.email || '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-[0.6rem] text-gray-500">
                    {follower.created_at ? formatDateFR(follower.created_at) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.followers.length === 0 && (
          <p className="px-4 py-6 text-center text-[0.75rem] text-gray-500">
            Aucun filleul pour l'instant. Partage ton lien pour commencer.
          </p>
        )}
      </div>

      {/* Commissions */}
      <div className="card mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-3.5 w-3.5 text-accent-green" />
            <span className="font-archivo text-[0.86rem] font-bold text-white">Commissions</span>
          </div>
          <span className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
            affiliate_commissions
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[0.74rem]">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Formule</th>
                <th className="px-4 py-2.5">Montant</th>
                <th className="px-4 py-2.5">Statut</th>
              </tr>
            </thead>
            <tbody>
              {rows.commissions.map((commission) => (
                <tr key={commission.id} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-4 py-2.5 font-mono text-[0.6rem] text-gray-500">
                    {commission.created_at ? formatDateFR(commission.created_at) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-gray-400">{commission.plan_label || '—'}</td>
                  <td className="px-4 py-2.5 font-mono font-bold text-white">
                    {formatMoney(Math.round(Number(commission.amount) || 0), commission.currency || 'FCFA')}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[0.5rem] uppercase ${
                        commission.status === 'paid'
                          ? 'bg-accent-green/10 text-accent-green'
                          : 'bg-accent-gold/10 text-accent-gold'
                      }`}
                    >
                      {COMMISSION_LABEL[commission.status] || commission.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.commissions.length === 0 && (
          <p className="px-4 py-6 text-center text-[0.75rem] text-gray-500">
            Aucune commission enregistrée pour le moment.
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-[0.68rem] leading-relaxed text-gray-500">
          Commission de {Math.round(COMMISSION_RATE * 100)} % du montant net de chaque abonnement
          souscrit par un filleul, pendant 12 mois — soit {formatMoney(commissionFor('weekly'), 'FCFA')}{' '}
          / semaine et {formatMoney(commissionFor('monthly'), 'FCFA')} / mois. Retraits via Wave,
          Orange Money, MTN Money ou Moov Money sous 48 h.
        </p>
        <Button to="/partenaires/conditions" variant="ghost">
          Conditions du programme
        </Button>
      </div>
    </div>
  )
}

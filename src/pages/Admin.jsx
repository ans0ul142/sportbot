import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CreditCard,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { combos } from '../data/combos'
import site from '../config/site'
import { formatDateFR, formatMoney, frNumber } from '../lib/format'
import { useAuth } from '../lib/auth'
import { isSupabaseEnabled, sumCommissions, supabase } from '../lib/supabase'

const TABS = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'payments', label: 'Paiements' },
  { id: 'users', label: 'Abonnés' },
  { id: 'combos', label: 'Combinés' },
]

const MOCK_USERS = [
  { name: 'Aïcha K.', email: 'aicha@example.com', plan: 'Mensuel', status: 'Actif', since: '2026-11-02' },
  { name: 'Moussa D.', email: 'moussa@example.com', plan: 'Hebdo', status: 'Actif', since: '2026-11-20' },
  { name: 'Ibrahim S.', email: 'ibrahim@example.com', plan: 'Mensuel', status: 'Expiré', since: '2026-09-14' },
  { name: 'Fatou B.', email: 'fatou@example.com', plan: 'Mensuel', status: 'Actif', since: '2026-10-30' },
  { name: 'Yao K.', email: 'yao@example.com', plan: 'Hebdo', status: 'Actif', since: '2026-11-24' },
]

const MOCK_KPIS = [
  { icon: Users, label: 'Abonnés actifs', value: '1 284', delta: '+8,4 %' },
  { icon: CreditCard, label: 'Revenu du mois', value: '9,4 M FCFA', delta: '+12,1 %' },
  { icon: TrendingUp, label: 'Taux de réussite', value: '67 %', delta: '+2,3 pts' },
  { icon: Bell, label: 'Combinés publiés', value: '390', delta: '13 / jour' },
]

const PLAN_FALLBACK = [
  { label: 'Mensuel', value: 68 },
  { label: 'Hebdomadaire', value: 24 },
  { label: 'Essai / gratuit', value: 8 },
]

export default function Admin() {
  const { user } = useAuth()
  const [tab, setTab] = useState('overview')
  const [refreshKey, setRefreshKey] = useState(0)
  const [approvingId, setApprovingId] = useState(null)
  const [notice, setNotice] = useState('')
  const [live, setLive] = useState({
    status: 'idle',
    profiles: [],
    activeSubscriptions: [],
    commissions: [],
    pendingPayments: [],
    totalProfiles: 0,
    error: '',
    paymentsError: '',
  })

  const canReadLive = isSupabaseEnabled && Boolean(user?.isAdmin)

  useEffect(() => {
    if (!canReadLive || !supabase) {
      setLive((prev) => ({ ...prev, status: 'disabled' }))
      return undefined
    }

    let alive = true

    const load = async () => {
      setLive((prev) => ({ ...prev, status: 'loading', error: '', paymentsError: '' }))
      const nowIso = new Date().toISOString()

      const [
        profilesResult,
        subscriptionsResult,
        commissionsResult,
        countResult,
        paymentsResult,
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, email, is_admin, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('subscriptions')
          .select('user_id, plan_id, plan_label, expires_at, status, amount, currency')
          .gt('expires_at', nowIso)
          .order('expires_at', { ascending: false })
          .limit(500),
        supabase.from('affiliate_commissions').select('amount, status, created_at').limit(2000),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase
          .from('payment_transactions')
          .select(
            'id, user_id, plan_id, plan_label, amount_fcfa, payment_method, reference, provider_tx_id, status, created_at',
          )
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(200),
      ])

      if (!alive) return

      const firstError =
        profilesResult.error ||
        subscriptionsResult.error ||
        commissionsResult.error ||
        countResult.error

      if (firstError) {
        setLive((prev) => ({
          ...prev,
          status: 'error',
          error: `${firstError.message} — vérifiez les tables et les policies RLS admin.`,
        }))
        return
      }

      let pendingPayments = paymentsResult.data || []
      const paymentsError = paymentsResult.error
        ? `${paymentsResult.error.message} — déployez la table payment_transactions (supabase/schema.sql).`
        : ''

      if (pendingPayments.length > 0) {
        const userIds = [...new Set(pendingPayments.map((tx) => tx.user_id))]
        const { data: txProfiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds)

        if (!alive) return

        const byId = new Map((txProfiles || []).map((profile) => [profile.id, profile]))
        pendingPayments = pendingPayments.map((tx) => ({
          ...tx,
          user: byId.get(tx.user_id) || null,
        }))
      }

      setLive({
        status: 'ready',
        profiles: profilesResult.data || [],
        activeSubscriptions: subscriptionsResult.data || [],
        commissions: commissionsResult.data || [],
        pendingPayments,
        totalProfiles: countResult.count || 0,
        error: '',
        paymentsError,
      })
    }

    load()
    return () => {
      alive = false
    }
  }, [canReadLive, refreshKey])

  /** Validation admin : active l'abonnement via une fonction SQL SECURITY DEFINER. */
  const approvePayment = async (tx) => {
    if (!supabase) return
    setApprovingId(tx.id)
    setNotice('')
    setLive((prev) => ({ ...prev, paymentsError: '' }))

    try {
      const { data, error } = await supabase.rpc('approve_manual_payment', { p_tx_id: tx.id })
      if (error) throw new Error(error.message)
      if (data?.already_processed) {
        setNotice(
          `Cette transaction a déjà été traitée (statut : ${data.status || 'inconnu'}).`,
        )
      } else {
        setNotice(
          `Paiement validé — abonnement activé${
            data?.expires_at ? ` jusqu'au ${formatDateFR(data.expires_at)}` : ''
          }.`,
        )
      }
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setLive((prev) => ({
        ...prev,
        paymentsError: `${err?.message || 'Validation impossible.'} — vérifiez la fonction approve_manual_payment et vos droits admin.`,
      }))
    } finally {
      setApprovingId(null)
    }
  }

  const isLive = live.status === 'ready'
  const totals = useMemo(() => sumCommissions(live.commissions), [live.commissions])

  const users = useMemo(() => {
    if (!isLive) return MOCK_USERS
    const byUser = new Map(live.activeSubscriptions.map((sub) => [sub.user_id, sub]))
    return live.profiles.map((profile) => ({
      name: profile.full_name || profile.email || '—',
      email: profile.email || '—',
      plan: byUser.get(profile.id)?.plan_label || 'Gratuit',
      status: byUser.has(profile.id) ? 'Actif' : 'Gratuit',
      since: profile.created_at ? profile.created_at.slice(0, 10) : '—',
    }))
  }, [isLive, live.activeSubscriptions, live.profiles])

  const kpis = useMemo(() => {
    if (!isLive) return MOCK_KPIS

    const revenue = live.activeSubscriptions.reduce(
      (acc, sub) => acc + (Number(sub.amount) || 0),
      0,
    )

    return [
      {
        icon: Users,
        label: 'Utilisateurs',
        value: frNumber(live.totalProfiles, 0),
        delta: `${live.profiles.length} récents`,
      },
      {
        icon: CreditCard,
        label: 'Abonnements actifs',
        value: frNumber(live.activeSubscriptions.length, 0),
        delta: 'expires_at > now()',
      },
      {
        icon: Wallet,
        label: 'Commissions cumulées',
        value: formatMoney(Math.round(totals.total), 'FCFA'),
        delta: `${formatMoney(Math.round(totals.pending), 'FCFA')} en attente`,
      },
      {
        icon: TrendingUp,
        label: 'Taux de réussite',
        value: '67 %',
        delta: 'combinés 30 j',
      },
    ]
  }, [isLive, live.activeSubscriptions, live.profiles.length, live.totalProfiles, totals])

  const planDistribution = useMemo(() => {
    if (!isLive) return PLAN_FALLBACK
    const counts = new Map()
    for (const sub of live.activeSubscriptions) {
      const label = sub.plan_label || sub.plan_id || 'Inconnu'
      counts.set(label, (counts.get(label) || 0) + 1)
    }
    const total = live.activeSubscriptions.length || 1
    if (!counts.size) return [{ label: 'Aucun abonnement actif', value: 0 }]
    return [...counts.entries()]
      .map(([label, count]) => ({ label, value: Math.round((count / total) * 100) }))
      .sort((a, b) => b.value - a.value)
  }, [isLive, live.activeSubscriptions])

  const revenue = isLive
    ? live.activeSubscriptions.reduce((acc, sub) => acc + (Number(sub.amount) || 0), 0)
    : 0

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-gold">
            Console admin
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Administration
          </h1>
          <p className="mt-1 max-w-xl text-[0.78rem] leading-relaxed text-gray-500">
            {isLive
              ? 'Données réelles lues dans profiles, subscriptions, payment_transactions et affiliate_commissions.'
              : isSupabaseEnabled && !user?.isAdmin
                ? 'Connectez-vous avec un compte administrateur pour lire les données Supabase. Données de démonstration affichées.'
                : 'Données de démonstration — branchez Supabase pour lire les statistiques réelles.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 font-mono text-[0.52rem] uppercase tracking-[0.1em] ${
              isLive
                ? 'border-accent-green/30 bg-accent-green/10 text-accent-green'
                : 'border-white/10 text-gray-400'
            }`}
          >
            {isLive ? 'Supabase · live' : 'Démo'}
          </span>
          {live.status === 'loading' && (
            <span className="font-mono text-[0.52rem] uppercase tracking-wide text-gray-500">
              chargement…
            </span>
          )}
        </div>
      </div>

      {live.status === 'error' && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-accent-red/25 bg-accent-red/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
          <span>Lecture Supabase impossible : {live.error}</span>
        </div>
      )}

      <div className="mt-5 flex gap-1 overflow-x-auto rounded-lg border border-white/8 bg-white/[0.02] p-1">
        {TABS.map((t) => {
          const pendingCount = t.id === 'payments' ? live.pendingPayments.length : 0
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-shrink-0 rounded-md px-3 py-1.5 font-mono text-[0.6rem] uppercase tracking-[0.1em] transition ${
                tab === t.id ? 'bg-accent-gold text-black' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t.label}
              {pendingCount > 0 ? ` (${pendingCount})` : ''}
            </button>
          )
        })}
      </div>

      {tab === 'overview' && (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((k) => (
              <div key={k.label} className="card p-4">
                <div className="flex items-center justify-between">
                  <k.icon className="h-4 w-4 text-accent-gold" />
                  <span className="font-mono text-[0.55rem] text-accent-green">{k.delta}</span>
                </div>
                <div className="mt-3 font-archivo text-xl font-black text-white">{k.value}</div>
                <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
                  {k.label}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="card p-5">
              <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
                Répartition des formules {isLive ? 'actives' : ''}
              </div>
              {planDistribution.map((r) => (
                <div key={r.label} className="mt-3">
                  <div className="flex justify-between text-[0.7rem]">
                    <span className="text-gray-400">{r.label}</span>
                    <span className="font-mono text-white">{r.value}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-accent-gold/70"
                      style={{ width: `${r.value}%` }}
                    />
                  </div>
                </div>
              ))}
              {isLive && (
                <p className="mt-4 border-t border-white/8 pt-3 font-mono text-[0.54rem] uppercase tracking-wide text-gray-600">
                  Revenu abonnements actifs : {formatMoney(Math.round(revenue), 'FCFA')}
                </p>
              )}
            </div>

            <div className="card p-5">
              <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
                Performance des combinés
              </div>
              <div className="mt-3 space-y-1.5">
                {combos.slice(0, 6).map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-[0.7rem]">
                    <span className="text-gray-400">{c.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-gray-500">{c.confidence}%</span>
                      <span className="font-mono text-accent-green">{frNumber(c.totalOdds)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'payments' && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              <Wallet className="h-3.5 w-3.5 text-accent-gold" />
              Paiements manuels en attente
            </div>
            <span className="rounded-full border border-accent-gold/25 bg-accent-gold/10 px-2.5 py-1 font-mono text-[0.52rem] uppercase tracking-[0.1em] text-accent-gold">
              {live.pendingPayments.length} en attente
            </span>
          </div>

          {notice && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-accent-green/25 bg-accent-green/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-green" />
              <span>{notice}</span>
            </div>
          )}

          {live.paymentsError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-accent-red/25 bg-accent-red/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
              <span>{live.paymentsError}</span>
            </div>
          )}

          {!canReadLive ? (
            <p className="card mt-3 p-6 text-center text-[0.75rem] text-gray-500">
              Réservé aux administrateurs connectés (Supabase + profiles.is_admin).
            </p>
          ) : live.pendingPayments.length === 0 ? (
            <p className="card mt-3 p-6 text-center text-[0.75rem] text-gray-500">
              Aucun paiement manuel en attente.
            </p>
          ) : (
            <div className="card mt-3 overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-[0.74rem]">
                <thead>
                  <tr className="border-b border-white/8 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Utilisateur</th>
                    <th className="px-3 py-3">Formule</th>
                    <th className="px-3 py-3">Opérateur</th>
                    <th className="px-3 py-3">Montant</th>
                    <th className="px-3 py-3">Référence SMS</th>
                    <th className="px-3 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {live.pendingPayments.map((tx) => {
                    const methodLabel =
                      site.paymentMethods.find((m) => m.id === tx.payment_method)?.name ||
                      tx.payment_method
                    const busyRow = approvingId === tx.id

                    return (
                      <tr key={tx.id} className="border-b border-white/[0.05] last:border-0">
                        <td className="px-3 py-2.5 font-mono text-[0.6rem] text-gray-500">
                          {tx.created_at ? formatDateFR(tx.created_at) : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-white">
                            {tx.user?.full_name || tx.user?.email || 'Utilisateur'}
                          </div>
                          <div className="max-w-[220px] truncate text-[0.6rem] text-gray-500">
                            {tx.user?.email || tx.user_id}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-gray-400">
                          {tx.plan_label || tx.plan_id}
                        </td>
                        <td className="px-3 py-2.5 text-gray-400">{methodLabel}</td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-white">
                          {formatMoney(Math.round(Number(tx.amount_fcfa) || 0), 'FCFA')}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[0.66rem] text-gray-300">
                          {tx.provider_tx_id || tx.reference || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            onClick={() => approvePayment(tx)}
                            disabled={busyRow}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-green/30 bg-accent-green/10 px-2.5 py-1.5 font-mono text-[0.52rem] uppercase tracking-[0.08em] text-accent-green transition hover:bg-accent-green/20 disabled:opacity-40"
                          >
                            {busyRow ? 'Validation…' : 'Valider et activer'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-3 text-[0.66rem] leading-relaxed text-gray-600">
            La validation appelle{' '}
            <code className="rounded bg-white/5 px-1">approve_manual_payment</code> : la transaction
            passe à « approved » et l'abonnement actif est créé côté base.
          </p>
        </div>
      )}

      {tab === 'users' && (
        <div className="card mt-5 overflow-x-auto">
          <table className="w-full text-left text-[0.74rem]">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[0.52rem] uppercase tracking-[0.12em] text-gray-500">
                <th className="px-4 py-3">Abonné</th>
                <th className="px-4 py-3">Formule</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Depuis</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.email} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-medium text-white">{u.name}</div>
                    <div className="text-[0.62rem] text-gray-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 text-gray-400">{u.plan}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[0.52rem] uppercase ${
                        u.status === 'Actif'
                          ? 'bg-accent-green/10 text-accent-green'
                          : 'bg-white/5 text-gray-500'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[0.62rem] text-gray-500">{u.since}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {users.length === 0 && (
            <p className="px-4 py-6 text-center text-[0.75rem] text-gray-500">
              Aucun profil visible (RLS ou base vide).
            </p>
          )}
        </div>
      )}

      {tab === 'combos' && (
        <div className="mt-5 space-y-2">
          {combos.map((c) => (
            <div key={c.id} className="card flex items-center justify-between gap-3 p-3.5">
              <div>
                <div className="text-[0.8rem] font-semibold text-white">{c.label}</div>
                <div className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-500">
                  {c.picks.length} sélection(s) · confiance {c.confidence}%
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[0.8rem] font-bold text-accent-green">
                  {frNumber(c.totalOdds)}
                </span>
                <span
                  className={`rounded-md px-2 py-1 font-mono text-[0.52rem] uppercase ${
                    c.status === 'won'
                      ? 'bg-accent-green/10 text-accent-green'
                      : 'bg-white/5 text-gray-500'
                  }`}
                >
                  {c.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {isLive && live.commissions.length > 0 && tab === 'overview' && (
        <p className="mt-4 flex items-center gap-1.5 font-mono text-[0.52rem] uppercase tracking-wide text-gray-600">
          <Wallet className="h-3 w-3" /> {live.commissions.length} commission(s) ·{' '}
          {formatDateFR(new Date().toISOString())}
        </p>
      )}
    </div>
  )
}

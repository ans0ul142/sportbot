import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import site from '../config/site'
import { formatDateFR, formatMoney, frNumber } from '../lib/format'
import { useAuth } from '../lib/auth'
import { aggregateAdminStats } from '../lib/adminStats'
import { cleanPlanLabel, isSupabaseEnabled, sumCommissions, supabase } from '../lib/supabase'
import { fetchWorldMatches } from '../lib/api'
import { isCurrentDailyCombo } from '../lib/previsions'

const TABS = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'payments', label: 'Paiements' },
  { id: 'users', label: 'Abonnés' },
  { id: 'stats', label: 'Statistiques' },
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
  { icon: TrendingUp, label: 'Taux de réussite', value: '—', delta: 'démo · aucun chiffre inventé' },
  { icon: Bell, label: 'Tickets personnalisés', value: '—', delta: 'démo' },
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
  const [resettingStats, setResettingStats] = useState(false)
  const [notice, setNotice] = useState('')
  const [live, setLive] = useState({
    status: 'idle',
    profiles: [],
    statsProfiles: [],
    activeSubscriptions: [],
    commissions: [],
    pendingPayments: [],
    allPayments: [],
    aiAnalyses: [],
    userCombos: [],
    todayCombos: [],
    finishedMatches: [],
    totalProfiles: 0,
    error: '',
    paymentsError: '',
    statsError: '',
  })
  const [history, setHistory] = useState({ combos: [], loading: true, error: '' })

  const canReadLive = isSupabaseEnabled && Boolean(user?.isAdmin)

  useEffect(() => {
    let alive = true
    fetch('/data/history.json', { cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : { combos: [] }))
      .then((data) => {
        if (alive) setHistory({ combos: data?.combos || [], loading: false, error: '' })
      })
      .catch(() => {
        if (alive) setHistory({ combos: [], loading: false, error: 'Historique indisponible.' })
      })
    return () => {
      alive = false
    }
  }, [])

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
        statsProfilesResult,
        subscriptionsResult,
        commissionsResult,
        countResult,
        paymentsResult,
        allPaymentsResult,
        aiAnalysesResult,
        userCombosResult,
        previsionsResult,
        worldResult,
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, email, is_admin, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('profiles')
          .select('id, full_name, email, referral_code, referred_by, created_at')
          .limit(2000),
        supabase
          .from('subscriptions')
          .select('user_id, plan_id, plan_label, expires_at, status, amount, currency')
          .gt('expires_at', nowIso)
          .order('expires_at', { ascending: false })
          .limit(500),
        supabase.from('affiliate_commissions').select('amount, status, created_at, partner_id, referred_user_id').limit(2000),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase
          .from('payment_transactions')
          .select(
            'id, user_id, plan_id, plan_label, amount_fcfa, payment_method, reference, provider_tx_id, status, created_at',
          )
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(200),
        supabase
          .from('payment_transactions')
          .select('amount_fcfa, payment_method, status, created_at, user_id')
          .limit(5000),
        supabase
          .from('ai_analyses')
          .select('provider_used, strategy_name, discipline, created_at')
          .limit(5000),
        supabase
          .from('user_combos')
          .select('sport, label, provider_used, status, total_odds, picks, created_at, combo_date')
          .limit(5000),
        fetch('/data/previsions.json', { cache: 'no-cache' })
          .then((response) => (response.ok ? response.json() : { combos: [] }))
          .catch(() => ({ combos: [] })),
        fetchWorldMatches().catch(() => ({ matches: [] })),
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

      const statsErrorParts = [
        statsProfilesResult.error,
        allPaymentsResult.error,
        aiAnalysesResult.error,
        userCombosResult.error,
      ]
        .filter(Boolean)
        .map((error) => error.message)
      const statsError = statsErrorParts.length
        ? `${[...new Set(statsErrorParts)].join(' · ')} — vérifiez les policies RLS admin (dont user_combos).`
        : ''

      setLive({
        status: 'ready',
        profiles: profilesResult.data || [],
        statsProfiles: statsProfilesResult.data || [],
        activeSubscriptions: subscriptionsResult.data || [],
        commissions: commissionsResult.data || [],
        pendingPayments,
        allPayments: allPaymentsResult.data || [],
        aiAnalyses: aiAnalysesResult.data || [],
        userCombos: userCombosResult.data || [],
        todayCombos: Array.isArray(previsionsResult?.combos)
          ? previsionsResult.combos.filter(isCurrentDailyCombo)
          : [],
        finishedMatches: (worldResult?.matches || []).filter(
          (match) => match?.status === 'finished',
        ),
        totalProfiles: countResult.count || 0,
        error: '',
        paymentsError,
        statsError,
      })
    }

    load()
    return () => {
      alive = false
    }
  }, [canReadLive, refreshKey])

  /** Remise à zéro réservée admin : vide ai_analyses et user_combos via RPC sécurisée. */
  const resetStats = async () => {
    if (!supabase || !user?.isAdmin || resettingStats) return
    const confirmed =
      typeof window === 'undefined' ||
      window.confirm(
        'Réinitialiser les statistiques IA & tickets ?\n\nCette action vide ai_analyses et user_combos en base. Les tickets déjà créés seront supprimés définitivement.',
      )
    if (!confirmed) return
    setResettingStats(true)
    setNotice('')
    try {
      const { data, error } = await supabase.rpc('admin_reset_stats')
      if (error) throw new Error(error.message)
      setLive((prev) => ({
        ...prev,
        aiAnalyses: [],
        userCombos: [],
        statsError: '',
      }))
      setNotice(
        `Statistiques réinitialisées : ${Number(data?.ai_analyses_deleted) || 0} analyse(s) IA et ${Number(data?.user_combos_deleted) || 0} ticket(s) supprimé(s).`,
      )
      setRefreshKey((key) => key + 1)
    } catch (error) {
      setNotice(
        `Réinitialisation impossible : ${error?.message || 'RPC admin_reset_stats indisponible.'}`,
      )
    } finally {
      setResettingStats(false)
    }
  }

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
  const stats = useMemo(
    () =>
      aggregateAdminStats({
        history: history.combos,
        userCombos: isLive ? live.userCombos : [],
        todayCombos: isLive ? live.todayCombos : [],
        finishedMatches: isLive ? live.finishedMatches : [],
        aiAnalyses: isLive ? live.aiAnalyses : [],
        profiles: isLive ? live.statsProfiles : [],
        subscriptions: isLive ? live.activeSubscriptions : [],
        payments: isLive ? live.allPayments : [],
        commissions: isLive ? live.commissions : [],
        totalProfiles: isLive ? live.totalProfiles : 0,
      }),
    [
      history.combos,
      isLive,
      live.userCombos,
      live.todayCombos,
      live.finishedMatches,
      live.aiAnalyses,
      live.statsProfiles,
      live.activeSubscriptions,
      live.allPayments,
      live.commissions,
      live.totalProfiles,
    ],
  )

  const totals = useMemo(() => sumCommissions(live.commissions), [live.commissions])

  const users = useMemo(() => {
    if (!isLive) return MOCK_USERS
    const byUser = new Map(live.activeSubscriptions.map((sub) => [sub.user_id, sub]))
    return live.profiles.map((profile) => ({
      name: profile.full_name || profile.email || '—',
      email: profile.email || '—',
      plan: cleanPlanLabel(byUser.get(profile.id)?.plan_label) || 'Gratuit',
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
        value: `${stats.performance.global.winRate}%`,
        delta: `${stats.performance.global.total} combinés vérifiés`,
      },
    ]
  }, [isLive, live.activeSubscriptions, live.profiles.length, live.totalProfiles, totals, stats])

  const planDistribution = useMemo(() => {
    if (!isLive) return PLAN_FALLBACK
    const counts = new Map()
    for (const sub of live.activeSubscriptions) {
      const label = cleanPlanLabel(sub.plan_label) || sub.plan_id || 'Inconnu'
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
                Performance vérifiée
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div>
                  <div className="font-archivo text-xl font-black text-accent-gold">
                    {stats.performance.global.winRate}%
                  </div>
                  <div className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                    Réussite globale
                  </div>
                </div>
                <div>
                  <div className="font-archivo text-xl font-black text-accent-green">
                    {stats.performance.global.won}
                  </div>
                  <div className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                    Gagnés
                  </div>
                </div>
                <div>
                  <div className="font-archivo text-xl font-black text-accent-red">
                    {stats.performance.global.lost}
                  </div>
                  <div className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                    Perdus
                  </div>
                </div>
              </div>
              <p className="mt-3 border-t border-white/8 pt-3 text-[0.68rem] leading-relaxed text-gray-400">
                Stratégie 1xBet : {stats.performance.strategy.summary.won} gagné(s) /{' '}
                {stats.performance.strategy.summary.lost} perdu(s) ·{' '}
                {stats.performance.strategy.summary.winRate}% de réussite vérifiée.
              </p>
              <p className="mt-1 text-[0.62rem] text-gray-600">
                {stats.performance.global.total} combinés suivis (historique + tickets personnels).
              </p>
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
                          {cleanPlanLabel(tx.plan_label) || tx.plan_id}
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

      {tab === 'stats' && (
        <AdminStats
          stats={stats}
          history={history}
          isLive={isLive}
          statsError={live.statsError}
          onReset={resetStats}
          resetting={resettingStats}
          resetNotice={notice}
        />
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

function AdminStats({ stats, history, isLive, statsError, onReset, resetting = false, resetNotice = '' }) {
  const performance = stats.performance
  const strategy = performance.strategy
  const ai = stats.ai
  const revenue = stats.revenue
  const global = performance.global
  const providerTotal = Math.max(1, ai.analysesTotal)
  const maxProvider = Math.max(1, ...ai.providers.map((provider) => provider.count))

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-accent-gold">
            Statistiques globales
          </div>
          <p className="mt-0.5 text-[0.68rem] leading-relaxed text-gray-500">
            Performance vérifiée, activité IA et revenus réels — historique public, tickets
            personnels et tables Supabase.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-white/10 px-2.5 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-gray-500">
            {isLive ? 'Supabase · live' : 'Historique public + démo'}
          </span>
          <button
            type="button"
            onClick={onReset}
            disabled={!isLive || resetting}
            title={isLive ? 'Vider ai_analyses et user_combos' : 'Session administrateur Supabase requise'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-2.5 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-red transition hover:bg-accent-red/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${resetting ? 'animate-spin' : ''}`} />
            {resetting ? 'Réinitialisation…' : 'Réinitialiser les statistiques IA & tickets'}
          </button>
        </div>
      </div>
      {resetNotice && (
        <div className="rounded-xl border border-accent-gold/25 bg-accent-gold/[0.05] p-3 text-[0.68rem] leading-relaxed text-accent-gold">
          {resetNotice}
        </div>
      )}

      {!isLive && (
        <div className="rounded-xl border border-accent-gold/20 bg-accent-gold/[0.04] p-3 text-[0.68rem] leading-relaxed text-gray-400">
          Les métriques Pronostics et Stratégie proviennent de l’historique public. Les
          statistiques IA, tickets personnels et revenus nécessitent une session administrateur
          avec Supabase.
        </div>
      )}
      {isLive && statsError && (
        <div className="flex items-start gap-2 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.05] p-3 text-[0.68rem] leading-relaxed text-accent-gold">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{statsError}</span>
        </div>
      )}
      {history.error && (
        <p className="text-[0.66rem] text-accent-gold">{history.error}</p>
      )}
      {history.loading && (
        <p className="font-mono text-[0.52rem] uppercase tracking-wide text-gray-500">
          Chargement de l’historique vérifié…
        </p>
      )}

      {/* 1. Performance Pronostics & Stratégie */}
      <section className="card p-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-3.5 w-3.5 text-accent-green" />
          <h2 className="font-archivo text-[0.9rem] font-bold text-white">
            Performance Pronostics &amp; Stratégie 1xBet
          </h2>
        </div>
        <p className="mt-0.5 text-[0.62rem] text-gray-500">
          Données vérifiées : /data/history.json + public.user_combos.
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <StatBox label="Taux de réussite global" value={`${global.winRate}%`} accent="text-accent-gold" hint={`${global.total} combinés suivis`} />
          <StatBox label="Taux Stratégie 1xBet" value={`${strategy.summary.winRate}%`} accent="text-accent-green" hint={`${strategy.summary.total} combinés Stratégie`} />
          <StatBox label="Cote moyenne gagnante" value={global.avgWinningOdds || '—'} accent="text-white" hint="sur les combinés gagnés" />
          <StatBox label="Répartition" value={`${global.won} / ${global.lost} / ${global.pending}`} accent="text-white" hint="Gagné / Perdu / En attente" />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <StatBox label="Gagnés" value={global.won} accent="text-accent-green" />
          <StatBox label="Perdus" value={global.lost} accent="text-accent-red" />
          <StatBox label="En attente" value={global.pending} accent="text-accent-gold" />
        </div>

        <div className="mt-4">
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
            Stratégie 1xBet · SAFE 5 / FUN 5 / Safes 50
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <StrategyBox label="Safe 5" summary={strategy.safe5} />
            <StrategyBox label="Fun 5" summary={strategy.fun5} />
            <StrategyBox label="Combiné Sécurisé 50" summary={strategy.safe50} />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
            Règles 1.1 à 4.3 — classement de réussite
          </div>
          <table className="mt-2 w-full min-w-[620px] text-left text-[0.7rem]">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[0.46rem] uppercase tracking-[0.1em] text-gray-600">
                <th className="px-2 py-2">Code</th>
                <th className="px-2 py-2">Marché 1xBet</th>
                <th className="px-2 py-2 text-right">Gagnés</th>
                <th className="px-2 py-2 text-right">Perdus</th>
                <th className="px-2 py-2 text-right">En attente</th>
                <th className="px-2 py-2 text-right">Taux</th>
              </tr>
            </thead>
            <tbody>
              {strategy.rules.map((rule) => (
                <tr key={rule.code} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-2 py-2 font-mono text-accent-gold">{rule.code}</td>
                  <td className="max-w-[290px] px-2 py-2 text-gray-300">{rule.marketLabel}</td>
                  <td className="px-2 py-2 text-right font-mono text-accent-green">{rule.won}</td>
                  <td className="px-2 py-2 text-right font-mono text-accent-red">{rule.lost}</td>
                  <td className="px-2 py-2 text-right font-mono text-accent-gold">{rule.pending}</td>
                  <td className="px-2 py-2 text-right font-mono text-white">{rule.winRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {strategy.summary.total === 0 && (
            <p className="mt-2 text-[0.64rem] text-gray-500">
              Aucun combiné Stratégie archivé pour le moment.
            </p>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
            Classement de réussite par discipline
          </div>
          <table className="mt-2 w-full min-w-[560px] text-left text-[0.7rem]">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[0.46rem] uppercase tracking-[0.1em] text-gray-600">
                <th className="px-2 py-2">Discipline</th>
                <th className="px-2 py-2 text-right">Suivis</th>
                <th className="px-2 py-2 text-right">Gagnés</th>
                <th className="px-2 py-2 text-right">Perdus</th>
                <th className="px-2 py-2 text-right">En attente</th>
                <th className="px-2 py-2 text-right">Taux</th>
                <th className="px-2 py-2 text-right">Cote moy. gagnante</th>
              </tr>
            </thead>
            <tbody>
              {performance.byDiscipline.map((discipline) => (
                <tr key={discipline.sport} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-2 py-2 text-gray-200">{discipline.name}</td>
                  <td className="px-2 py-2 text-right font-mono text-gray-400">{discipline.total}</td>
                  <td className="px-2 py-2 text-right font-mono text-accent-green">{discipline.won}</td>
                  <td className="px-2 py-2 text-right font-mono text-accent-red">{discipline.lost}</td>
                  <td className="px-2 py-2 text-right font-mono text-accent-gold">{discipline.pending}</td>
                  <td className="px-2 py-2 text-right font-mono text-white">{discipline.winRate}%</td>
                  <td className="px-2 py-2 text-right font-mono text-gray-400">
                    {discipline.avgWinningOdds || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Activité IA & Cache */}
      <section className="card p-4">
        <div className="flex items-center gap-2">
          <Users className="h-3.5 w-3.5 text-accent-gold" />
          <h2 className="font-archivo text-[0.9rem] font-bold text-white">
            Activité IA &amp; Cache
          </h2>
        </div>
        <p className="mt-0.5 text-[0.62rem] text-gray-500">
          public.ai_analyses et public.user_combos.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <StatBox label="Analyses IA générées" value={ai.analysesTotal} accent="text-accent-gold" hint={`${ai.providers.length} fournisseurs suivis`} />
          <StatBox label="Tickets personnalisés" value={ai.personalizedTotal} accent="text-white" hint={`${ai.ticketsTotal} tickets au total`} />
          <StatBox label="Mega Safe 50" value={ai.safe50Total} accent="text-accent-green" hint="tickets 1.10 et + enregistrés" />
          <StatBox label="Fournisseur dominant" value={[...ai.providers].sort((a, b) => b.count - a.count)[0]?.count ? [...ai.providers].sort((a, b) => b.count - a.count)[0].name : '—'} accent="text-white" hint="répartition ci-dessous" />
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {ai.providers.map((provider) => (
            <div key={provider.name} className="rounded-lg border border-white/8 bg-white/[0.02] p-2.5">
              <div className="flex items-center justify-between text-[0.68rem]">
                <span className="text-gray-300">{provider.name}</span>
                <span className="font-mono text-white">{provider.count}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                <div
                  className="h-full rounded-full bg-accent-gold/70"
                  style={{ width: `${Math.round((provider.count / maxProvider) * 100)}%` }}
                />
              </div>
              <div className="mt-1 font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                {Math.round((provider.count / providerTotal) * 100)}% des analyses
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
          Fournisseurs suivis : Mistral · Qwen · OpenRouter · Groq · Gemini · DeepSeek · Autre
        </p>
        {!isLive && (
          <p className="mt-3 text-[0.64rem] text-gray-500">
            Activité IA et tickets personnels disponibles en session administrateur.
          </p>
        )}
      </section>

      {/* 3. Revenus, abonnements et affiliation */}
      <section className="card p-4">
        <div className="flex items-center gap-2">
          <Wallet className="h-3.5 w-3.5 text-accent-green" />
          <h2 className="font-archivo text-[0.9rem] font-bold text-white">
            Revenus, Abonnements &amp; Affiliation
          </h2>
        </div>
        <p className="mt-0.5 text-[0.62rem] text-gray-500">
          profiles, subscriptions, payment_transactions et affiliate_commissions.
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <StatBox label="Volume total encaissé" value={formatMoney(Math.round(revenue.collectedTotal), 'FCFA')} accent="text-accent-green" hint={`${revenue.paidPaymentsCount} paiement(s) confirmé(s)`} />
          <StatBox label="Abonnés actifs" value={revenue.activeSubscribers} accent="text-white" hint={`${revenue.activeSubscriptionsCount} abonnement(s) actif(s)`} />
          <StatBox label="Conversion inscrits → abonnés" value={`${revenue.conversionRate}%`} accent="text-accent-gold" hint={`${revenue.activeSubscribers} / ${revenue.registeredTotal} inscrits`} />
          <StatBox label="Commissions parrainage" value={formatMoney(Math.round(revenue.commissionsTotal), 'FCFA')} accent="text-accent-gold" hint={`${revenue.commissionsCount} commission(s) générée(s)`} />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
              Répartition par moyen de paiement encaissé
            </div>
            <div className="mt-2 space-y-1.5">
              {revenue.paymentMethods.map((method) => (
                <div
                  key={method.name}
                  className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-2 text-[0.68rem]"
                >
                  <span className="text-gray-300">{method.name}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-gray-500">{method.count} paiement(s)</span>
                    <span className="font-mono font-semibold text-white">
                      {formatMoney(Math.round(method.amount), 'FCFA')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-1 font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
              Opérateurs : Wave · Orange Money · MTN · Moov
            </p>
            <p className="mt-2 font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
              En attente de validation : {formatMoney(Math.round(revenue.pendingPaymentsTotal), 'FCFA')} ·{' '}
              {formatMoney(Math.round(revenue.activeSubscriptionRevenue), 'FCFA')} de revenus
              d’abonnements actifs
            </p>
          </div>

          <div>
            <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
              Top parrains · commissions générées
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[360px] text-left text-[0.68rem]">
                <thead>
                  <tr className="border-b border-white/8 font-mono text-[0.46rem] uppercase tracking-[0.1em] text-gray-600">
                    <th className="px-2 py-2">Parrain</th>
                    <th className="px-2 py-2 text-right">Filleuls</th>
                    <th className="px-2 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {revenue.topReferrers.map((referrer) => (
                    <tr key={referrer.partnerId} className="border-b border-white/[0.04] last:border-0">
                      <td className="px-2 py-2">
                        <div className="text-gray-200">{referrer.name}</div>
                        {referrer.email && (
                          <div className="truncate text-[0.56rem] text-gray-600">{referrer.email}</div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-gray-400">{referrer.referred}</td>
                      <td className="px-2 py-2 text-right font-mono text-accent-green">
                        {formatMoney(Math.round(referrer.total), 'FCFA')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {revenue.topReferrers.length === 0 && (
                <p className="mt-2 text-[0.64rem] text-gray-500">
                  Aucune commission de parrainage enregistrée.
                </p>
              )}
            </div>
            <p className="mt-2 font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
              Payées : {formatMoney(Math.round(revenue.commissionsPaid), 'FCFA')} · En attente :{' '}
              {formatMoney(Math.round(revenue.commissionsPending), 'FCFA')} · Annulées :{' '}
              {formatMoney(Math.round(revenue.commissionsCancelled), 'FCFA')}
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}

function StatBox({ label, value, hint, accent = 'text-white' }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
      <div className="font-mono text-[0.46rem] uppercase tracking-[0.1em] text-gray-500">
        {label}
      </div>
      <div className={`mt-1 font-archivo text-xl font-black ${accent}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[0.56rem] leading-relaxed text-gray-600">{hint}</div>}
    </div>
  )
}

function StrategyBox({ label, summary }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.7rem] font-semibold text-gray-200">{label}</span>
        <span className="font-mono text-[0.72rem] font-bold text-accent-gold">
          {summary.winRate}%
        </span>
      </div>
      <div className="mt-0.5 font-mono text-[0.48rem] uppercase tracking-wide text-gray-600">
        {summary.won} gagné(s) · {summary.lost} perdu(s) · {summary.pending} en attente
      </div>
    </div>
  )
}

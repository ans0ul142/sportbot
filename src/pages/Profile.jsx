import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  CalendarCheck,
  CreditCard,
  Database,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  User,
  Users,
  Wifi,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { hasFullAccess } from '../lib/supabase'
import { clearApiCache, lastSync, testConnection } from '../lib/api'
import { Badge, Button } from '../components/ui'
import { formatDateFR } from '../lib/format'
import { resetLocalHistoryCounters } from '../lib/comboStorage'
import {
  COMMON_TIMEZONES,
  formatKickoffInUserTimezone,
  getBrowserTimezone,
  getUserTimezone,
  getTimezonePreference,
  setUserTimezone,
} from '../lib/timezone'

export default function Profile() {
  const { user, onboarding, signOut } = useAuth()
  const navigate = useNavigate()
  // Repli sur `plan` pour les sessions locales créées avant `isSubscribed`.
  const hasAccess = hasFullAccess(user)
  const [timezoneMode, setTimezoneMode] = useState(() => getTimezonePreference())
  const [timezone, setTimezone] = useState(() => getUserTimezone())

  const changeTimezone = (value) => {
    setTimezoneMode(value)
    setTimezone(setUserTimezone(value))
  }

  const reset = async () => {
    try {
      await signOut()
    } catch {
      /* la déconnexion locale suffit */
    }
    localStorage.removeItem('sportbot:onboarding')
    localStorage.removeItem('sportbot:basket')
    resetLocalHistoryCounters()
    window.location.href = '/'
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-2">
        <User className="h-4 w-4 text-accent-red" />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          Mon compte
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Profil
      </h1>
      <Link
        to="/dashboard/historique"
        className="mt-2 inline-flex font-mono text-[0.58rem] uppercase tracking-[0.12em] text-accent-gold underline decoration-accent-gold/30"
      >
        Historique & Résultats vérifiés
      </Link>

      {/* Identité */}
      <div className="card mt-5 flex flex-wrap items-center gap-4 p-5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-red/12 font-archivo text-xl font-black text-accent-red">
          {user?.name?.[0] || 'U'}
        </div>
        <div className="flex-1">
          <div className="font-archivo text-lg font-bold text-white">{user?.name}</div>
          <div className="text-[0.76rem] text-gray-500">{user?.email}</div>
        </div>
        <Badge color={hasAccess ? 'green' : 'muted'}>
          {user?.isAdmin
            ? 'Administrateur · accès complet'
            : hasAccess
              ? `Abonné · ${user.planLabel}`
              : 'Non abonné'}
        </Badge>
      </div>

      {/* Abonnement */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
            <CreditCard className="h-3.5 w-3.5" /> Abonnement
          </div>
          <div className="mt-2 font-archivo text-xl font-black text-white">
            {user?.isAdmin ? 'Accès administrateur' : user?.planLabel || 'Aucun'}
          </div>
          <p className="mt-1 text-[0.7rem] text-gray-500">
            {user?.isAdmin
              ? 'Accès complet, sans abonnement payant.'
              : user?.subscribedUntil
                ? `Renouvellement le ${formatDateFR(user.subscribedUntil)}`
                : 'Souscris pour débloquer les combinés du jour.'}
          </p>
          <Button to="/abonnement" variant="ghost" className="mt-3 !px-3 !py-1.5 !text-[0.7rem]">
            Gérer
          </Button>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
            <CalendarCheck className="h-3.5 w-3.5" /> Membre depuis
          </div>
          <div className="mt-2 font-archivo text-xl font-black text-white">
            {user?.createdAt ? formatDateFR(user.createdAt) : '—'}
          </div>
          <p className="mt-1 text-[0.7rem] text-gray-500">
            {user?.isAdmin ? 'Compte administrateur' : 'Compte standard'}
          </p>
          {user?.isAdmin && (
            <Link
              to="/admin"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/25 bg-accent-gold/10 px-3 py-1.5 font-mono text-[0.6rem] uppercase tracking-wide text-accent-gold"
            >
              <Shield className="h-3 w-3" /> Console admin
            </Link>
          )}
        </div>
      </div>

      {/* Parrainage */}
      <Link
        to="/partenaires"
        className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-5 transition hover:border-accent-gold/30"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-gold/10">
            <Users className="h-4 w-4 text-accent-gold" />
          </span>
          <div>
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Programme partenaires
            </div>
            <div className="mt-1 font-archivo text-[0.95rem] font-bold text-white">
              Mon espace affiliation
            </div>
            <p className="mt-1 text-[0.72rem] leading-relaxed text-gray-500">
              Lien de parrainage, filleuls inscrits et commissions cumulées.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-accent-gold">
          Ouvrir <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </Link>

      {/* Préférences du tunnel */}
      <div className="card mt-4 p-5">
        <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
          Préférences enregistrées
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Pref label="Club préféré" value={onboarding.club || 'Non renseigné'} />
          <Pref label="Passion foot" value={`${onboarding.passion}/10`} />
          <Pref label="Profil de parieur" value={onboarding.profile || 'Équilibré'} />
          <Pref
            label="Ligues suivies"
            value={
              onboarding.leagues?.length ? onboarding.leagues.slice(0, 3).join(', ') : 'Toutes'
            }
          />
        </div>
        <Button to="/" variant="ghost" className="mt-4 !px-3 !py-1.5 !text-[0.7rem]">
          Refaire le questionnaire
        </Button>
      </div>

      {/* Connexion aux données */}
      {/* Fuseau horaire */}
      <div className="card mt-4 p-5">
        <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
          <CalendarCheck className="h-3.5 w-3.5" /> Fuseau horaire des matchs
        </div>
        <p className="mt-1 text-[0.7rem] leading-relaxed text-gray-500">
          Les dates et heures des sélections s’adaptent automatiquement à votre pays. Vous pouvez
          choisir un autre fuseau de référence ci-dessous.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select
            value={timezoneMode}
            onChange={(event) => changeTimezone(event.target.value)}
            aria-label="Fuseau horaire des matchs"
            className="field max-w-md !py-2 !text-[0.74rem]"
          >
            <option value="auto">Automatique ({getBrowserTimezone()})</option>
            {COMMON_TIMEZONES.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.label}
              </option>
            ))}
          </select>
          <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-500">
            Heure locale : {timezone} ·{' '}
            {formatKickoffInUserTimezone(new Date().toISOString(), timezone)}
          </span>
        </div>
      </div>

      <DataConnection />

      {/* Zone technique */}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-mono text-[0.6rem] uppercase tracking-wide text-gray-400 transition hover:text-white"
        >
          <RotateCcw className="h-3 w-3" /> Réinitialiser les données locales
        </button>
        <button
          onClick={() => {
            signOut()
            navigate('/')
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/25 px-3 py-2 font-mono text-[0.6rem] uppercase tracking-wide text-accent-red transition hover:bg-accent-red/10"
        >
          <LogOut className="h-3 w-3" /> Déconnexion
        </button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------- connexion aux données */

function DataConnection() {
  const [sync, setSync] = useState(lastSync)
  const [state, setState] = useState({ status: 'idle', message: '' })

  const test = async () => {
    setState({ status: 'loading', message: '' })
    const result = await testConnection()
    const summary = result.checks
      .map((c) => `${c.provider} ${c.ok ? '✓' : '✗'} ${c.latency} ms${c.ok ? '' : ` (${c.detail})`}`)
      .join(' · ')
    if (result.ok) {
      setState({ status: 'ok', message: summary })
      setSync(lastSync())
    } else {
      setState({ status: 'error', message: summary })
    }
  }

  const clear = () => {
    clearApiCache()
    setSync(null)
    setState({ status: 'ok', message: 'Cache vidé. Les prochains chargements iront sur le réseau.' })
  }

  return (
    <div className="card mt-4 p-5">
      <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
        <Database className="h-3.5 w-3.5" /> Connexion aux données
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-[0.82rem] font-semibold text-white">
          <Wifi className="h-3.5 w-3.5 text-accent-green" /> TheSportsDB + OpenFootball
        </span>
        <Badge color="green">API publiques</Badge>
        <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-600">
          sans clé
        </span>
      </div>

      <p className="mt-1.5 text-[0.7rem] leading-relaxed text-gray-500">
        Calendriers et écussons importés en direct, avec bascule automatique entre deux
        fournisseurs si l'un est indisponible. Cache de 15 minutes, aucune donnée personnelle
        transmise.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={test}
          disabled={state.status === 'loading'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-mono text-[0.58rem] uppercase tracking-wide text-gray-300 transition hover:bg-white/5 disabled:opacity-40"
        >
          <RefreshCw className={`h-3 w-3 ${state.status === 'loading' ? 'animate-spin' : ''}`} />
          Tester la connexion
        </button>
        <button
          onClick={clear}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-mono text-[0.58rem] uppercase tracking-wide text-gray-400 transition hover:text-white"
        >
          <Trash2 className="h-3 w-3" /> Vider le cache
        </button>
        <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-600">
          Dernière synchro :{' '}
          {sync?.at
            ? new Date(sync.at).toLocaleString('fr-FR', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'jamais'}
        </span>
      </div>

      {state.message && (
        <p
          className={`mt-2 text-[0.68rem] ${
            state.status === 'error' ? 'text-accent-gold' : 'text-accent-green'
          }`}
        >
          {state.message}
        </p>
      )}
    </div>
  )
}

function Pref({ label, value }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
      <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-600">
        {label}
      </div>
      <div className="mt-0.5 truncate text-[0.78rem] font-medium text-white">{value}</div>
    </div>
  )
}

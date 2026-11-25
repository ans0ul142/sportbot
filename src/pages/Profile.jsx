import { Link, useNavigate } from 'react-router-dom'
import { CalendarCheck, CreditCard, LogOut, RotateCcw, Shield, User } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { Badge, Button } from '../components/ui'
import { formatDateFR } from '../lib/format'

export default function Profile() {
  const { user, onboarding, signOut } = useAuth()
  const navigate = useNavigate()

  const reset = () => {
    localStorage.removeItem('pronobot:onboarding')
    localStorage.removeItem('pronobot:basket')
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

      {/* Identité */}
      <div className="card mt-5 flex flex-wrap items-center gap-4 p-5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-red/12 font-archivo text-xl font-black text-accent-red">
          {user?.name?.[0] || 'U'}
        </div>
        <div className="flex-1">
          <div className="font-archivo text-lg font-bold text-white">{user?.name}</div>
          <div className="text-[0.76rem] text-gray-500">{user?.email}</div>
        </div>
        <Badge color={user?.plan ? 'green' : 'muted'}>
          {user?.plan ? `Abonné · ${user.planLabel}` : 'Non abonné'}
        </Badge>
      </div>

      {/* Abonnement */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
            <CreditCard className="h-3.5 w-3.5" /> Abonnement
          </div>
          <div className="mt-2 font-archivo text-xl font-black text-white">
            {user?.planLabel || 'Aucun'}
          </div>
          <p className="mt-1 text-[0.7rem] text-gray-500">
            {user?.subscribedUntil
              ? `Renouvellement le ${formatDateFR(user.subscribedUntil)}`
              : 'Souscris pour débloquer les 13 combinés.'}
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

import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Calculator,
  CalendarDays,
  LayoutGrid,
  LogOut,
  Shield,
  Sparkles,
  TrendingDown,
  User,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import SportBackdrop from './SportBackdrop'
import LegalDisclaimer from './LegalDisclaimer'
import { Logo } from './ui'
import { formatDateFR } from '../lib/format'
import { MAIN_NAV_LINKS } from '../config/navigation'

const NAV_ICONS = {
  grid: LayoutGrid,
  calendar: CalendarDays,
  calculator: Calculator,
  sparkles: Sparkles,
  user: User,
}

const NAV = MAIN_NAV_LINKS.map((item) => ({ ...item, icon: NAV_ICONS[item.icon] || LayoutGrid }))

export default function AppLayout() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // Ces pages dessinent leur propre terrain (sport sélectionné) : on évite
  // d'empiler deux arrière-plans.
  const pageOwnsBackdrop =
    pathname === '/dashboard' ||
    pathname === '/dashboard/analyse' ||
    pathname === '/dashboard/strategie'

  return (
    <div className="relative isolate flex min-h-dvh bg-dark-bg">
      {!pageOwnsBackdrop && <SportBackdrop />}
      <a href="#contenu" className="skip-link">
        Aller au contenu
      </a>
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-dvh w-[236px] flex-shrink-0 flex-col border-r border-white/[0.07] bg-[#0a0a11] lg:flex">
        <div className="px-5 pb-5 pt-6">
          <Logo size="md" />
          <div className="mt-1 font-mono text-[0.5rem] uppercase tracking-[0.2em] text-gray-600">
            Pronostics multi-sport
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.82rem] font-medium transition ${
                  isActive
                    ? 'bg-accent-red/10 text-white'
                    : 'text-gray-400 hover:bg-white/[0.04] hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    className={`h-4 w-4 ${isActive ? 'text-accent-red' : 'text-gray-500'}`}
                  />
                  <span className="flex-1">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}

          {user?.isAdmin && (
            <NavLink
              to="/dashboard/cotes"
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.82rem] font-medium transition ${
                  isActive ? 'bg-accent-gold/10 text-white' : 'text-gray-400 hover:text-white'
                }`
              }
            >
              <TrendingDown className="h-4 w-4 text-accent-gold" />
              Cotes anormales
            </NavLink>
          )}

          {user?.isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[0.82rem] font-medium transition ${
                  isActive ? 'bg-accent-gold/10 text-white' : 'text-gray-400 hover:text-white'
                }`
              }
            >
              <Shield className="h-4 w-4 text-accent-gold" />
              Admin
            </NavLink>
          )}
        </nav>

        {/* Carte abonnement */}
        <div className="mx-3 mb-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[0.52rem] uppercase tracking-[0.14em] text-accent-gold">
            <Sparkles className="h-3 w-3" /> Abonnement
          </div>
          <div className="mt-1 text-[0.8rem] font-semibold text-white">
            {user?.planLabel || 'Aucun'}
          </div>
          <div className="mt-0.5 text-[0.6rem] text-gray-500">
            {user?.isAdmin
              ? 'Accès complet administrateur'
              : user?.subscribedUntil
                ? `Jusqu'au ${formatDateFR(user.subscribedUntil)}`
                : 'Souscris pour débloquer'}
          </div>
        </div>

        <div className="border-t border-white/[0.07] px-3 py-3">
          <div className="mb-2 flex items-center gap-2 px-1">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-red/15 font-archivo text-[0.7rem] font-bold text-accent-red">
              {user?.name?.[0] || 'U'}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[0.72rem] font-medium text-white">{user?.name}</div>
              <div className="truncate text-[0.58rem] text-gray-500">{user?.email}</div>
            </div>
          </div>
          <button
            onClick={() => {
              signOut()
              navigate('/')
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[0.7rem] text-gray-500 transition hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Déconnexion
          </button>
        </div>
      </aside>

      {/* Contenu */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar mobile */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.07] bg-dark-bg/85 px-4 py-3 backdrop-blur-xl lg:hidden">
          <Logo size="sm" />
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-white/10 px-2 py-1 font-mono text-[0.55rem] uppercase tracking-wide text-gray-400">
              {user?.planLabel ||
                (user?.isSubscribed
                  ? 'Actif'
                  : user?.profileLoaded === false
                    ? '—'
                    : 'Gratuit')}
            </span>
            <NavLink
              to="/dashboard/profil"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-red/15 font-archivo text-[0.65rem] font-bold text-accent-red"
            >
              {user?.name?.[0] || 'U'}
            </NavLink>
          </div>
        </header>

        <main id="contenu" tabIndex={-1} className="flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7">
          <Outlet />
        </main>
        <footer className="space-y-3 px-4 pb-28 sm:px-6 lg:px-8 lg:pb-6">
          <NavLink
            to="/mentions-legales"
            className="font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-600 underline decoration-white/10 transition hover:text-gray-400"
          >
            Mentions légales
          </NavLink>
          <LegalDisclaimer variant="full" />
        </footer>
      </div>

      {/* Barre de navigation mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.07] bg-[#0a0a11]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-lg items-stretch justify-between px-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 transition ${
                  isActive ? 'text-white' : 'text-gray-500'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className={`h-4 w-4 ${isActive ? 'text-accent-red' : ''}`} />
                  <span className="max-w-full truncate font-mono text-[10px] leading-none tracking-[0.02em] sm:text-[11px]">
                    {item.label}
                  </span>
                  {isActive && (
                    <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-accent-red" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

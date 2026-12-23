import { Link, NavLink, Outlet } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { useState } from 'react'
import site from '../config/site'
import SportBackdrop from './SportBackdrop'
import { Logo } from './ui'

const LINKS = [
  { to: '/presentation', label: 'Le service' },
  { to: '/blog', label: 'Blog' },
  { to: '/install', label: 'Application' },
]

export default function PublicLayout() {
  const [open, setOpen] = useState(false)

  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-dark-bg">
      <SportBackdrop />
      <a href="#contenu" className="skip-link">
        Aller au contenu
      </a>
      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-dark-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Logo size="md" />

          <nav className="hidden items-center gap-7 md:flex">
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `font-mono text-[0.66rem] uppercase tracking-[0.14em] transition ${
                    isActive ? 'text-white' : 'text-gray-500 hover:text-white'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
            <Link
              to="/login"
              className="rounded-lg border border-white/10 px-3.5 py-2 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-gray-300 transition hover:bg-white/5 hover:text-white"
            >
              Connexion
            </Link>
            <Link
              to="/"
              className="rounded-lg bg-accent-red px-3.5 py-2 font-mono text-[0.62rem] font-bold uppercase tracking-[0.12em] text-dark-bg transition hover:brightness-110"
            >
              Commencer
            </Link>
          </nav>

          <button
            onClick={() => setOpen((o) => !o)}
            className="text-gray-400 md:hidden"
            aria-label="Menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {open && (
          <div className="border-t border-white/[0.07] px-5 py-3 md:hidden">
            {LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="block py-2 font-mono text-[0.7rem] uppercase tracking-wide text-gray-400"
              >
                {l.label}
              </Link>
            ))}
            <Link
              to="/login"
              className="mt-2 block rounded-lg bg-accent-red px-3 py-2 text-center font-mono text-[0.66rem] uppercase tracking-wide text-dark-bg"
            >
              Connexion
            </Link>
          </div>
        )}
      </header>

      <main id="contenu" tabIndex={-1} className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-white/5 bg-[#050508] px-5 pb-8 pt-12">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Logo size="md" />
              <p className="mt-3 max-w-[220px] text-[0.72rem] leading-relaxed text-gray-500">
                {site.tagline} · analyse statistique et cotes réelles du marché.
              </p>
            </div>

            <FooterCol
              title="Produit"
              links={[
                { to: '/presentation', label: 'Le service' },
                { to: '/abonnement', label: 'Tarifs' },
                { to: '/partenaires', label: 'Parrainage' },
                { to: '/install', label: 'Application' },
                { to: '/blog', label: 'Blog' },
              ]}
            />
            <FooterCol
              title="Légal"
              links={[
                { to: '/cgu', label: 'CGU' },
                { to: '/confidentialite', label: 'Confidentialité' },
                { to: '/mentions-legales', label: 'Mentions légales' },
                { to: '/remboursement', label: 'Remboursement' },
                { to: '/partenaires/conditions', label: 'Programme partenaires' },
              ]}
            />
            <div>
              <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-600">
                Contact
              </div>
              <a
                href={`mailto:${site.email}`}
                className="mt-3 block text-[0.74rem] text-gray-400 hover:text-white"
              >
                {site.email}
              </a>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
                {site.socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[0.7rem] text-gray-500 hover:text-white"
                  >
                    {s.label}
                  </a>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
            <span className="text-[0.65rem] text-gray-600">
              © {new Date().getFullYear()} {site.fullName} · {site.legal.company}
            </span>
            <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-700">
              {site.legal.warning}
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}

function FooterCol({ title, links }) {
  return (
    <div>
      <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-600">
        {title}
      </div>
      <ul className="mt-3 space-y-1.5">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="text-[0.74rem] text-gray-400 hover:text-white">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

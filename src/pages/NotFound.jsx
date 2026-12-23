import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-dark-bg px-5 text-center">
      <div className="font-display text-[6rem] leading-none text-accent-red/20">404</div>
      <h1 className="font-archivo text-2xl font-black text-white">Page introuvable</h1>
      <p className="mt-2 max-w-sm text-sm text-gray-500">
        Cette page n'existe pas ou a été déplacée.
      </p>
      <div className="mt-6 flex gap-2">
        <Link
          to="/"
          className="rounded-lg bg-accent-red px-4 py-2.5 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-dark-bg"
        >
          Accueil
        </Link>
        <Link
          to="/dashboard"
          className="rounded-lg border border-white/10 px-4 py-2.5 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-gray-300"
        >
          Dashboard
        </Link>
      </div>
    </div>
  )
}

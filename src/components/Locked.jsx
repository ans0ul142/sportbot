import { Link } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { hasFullAccess } from '../lib/supabase'

/**
 * Contenu réservé : aperçu flouté sans aucune donnée réelle (rien à lire en
 * retirant le flou) et bouton d'abonnement.
 */
export default function LockedPanel({ title, text, rows = 3, className = '' }) {
  return (
    <section className={`relative overflow-hidden rounded-2xl border border-white/10 ${className}`}>
      <div aria-hidden="true" className="pointer-events-none select-none space-y-4 p-5 opacity-60 blur-[7px]">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="rounded-xl bg-white/[0.05] p-4">
            <div className="h-4 w-2/3 rounded bg-white/30" />
            <div className="mt-3 flex gap-2">
              <div className="h-7 w-16 rounded-full bg-accent-green/60" />
              <div className="h-7 flex-1 rounded bg-white/15" />
              <div className="h-7 w-14 rounded bg-accent-gold/60" />
            </div>
          </div>
        ))}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-dark-bg/50 px-5 text-center">
        <Lock className="h-6 w-6 text-accent-gold" aria-hidden="true" />
        <h2 className="mt-3 font-archivo text-xl font-black text-white">{title}</h2>
        {text && <p className="mt-1.5 max-w-sm text-[0.92rem] leading-relaxed text-gray-200">{text}</p>}
        <Link
          to="/abonnement"
          className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-accent-gold px-6 text-[0.95rem] font-bold text-dark-bg transition active:scale-[0.99]"
        >
          Débloquer
        </Link>
      </div>
    </section>
  )
}

/** Page entière réservée aux abonnés. */
export function RequireAccess({ title, text, children }) {
  const { user } = useAuth()
  if (hasFullAccess(user)) return children
  return (
    <div className="mx-auto max-w-3xl">
      <LockedPanel title={title} text={text} rows={5} />
    </div>
  )
}

import { CheckCircle2, Sparkles } from 'lucide-react'
import { useAuth } from '../lib/auth'
import site from '../config/site'
import { Button } from '../components/ui'
import { formatDateFR } from '../lib/format'

export default function PaymentSuccess() {
  const { user } = useAuth()
  const pending = Boolean(user?.pendingPlan && !user?.plan)

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-dark-bg px-5 py-14">
      <div className="pointer-events-none absolute left-1/2 top-1/4 h-[360px] w-[420px] -translate-x-1/2 pb-glow opacity-60" />

      <div className="relative z-10 w-full max-w-md text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-accent-green/30 bg-accent-green/10">
          <CheckCircle2 className="h-8 w-8 text-accent-green" strokeWidth={2} />
        </div>

        <h1 className="mt-6 font-archivo text-3xl font-black tracking-tight text-white">
          {pending ? 'Demande enregistrée' : 'Paiement confirmé'}
        </h1>
        <p className="mt-2 text-[0.85rem] leading-relaxed text-gray-400">
          {pending ? (
            <>
              Ta demande d'abonnement{' '}
              <strong className="text-white">{user?.pendingPlanLabel || ''}</strong> est enregistrée.
              L'accès aux combinés du jour sera activé dès confirmation du paiement par l'opérateur.
            </>
          ) : (
            <>
              Ton abonnement {user?.planLabel || site.fullName} est actif
              {user?.subscribedUntil ? ` jusqu'au ${formatDateFR(user.subscribedUntil)}` : ''}. Les
              Les combinés du jour sont débloqués.
            </>
          )}
        </p>

        <div className="card mt-6 p-4 text-left">
          <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
            <Sparkles className="h-3 w-3 text-accent-gold" /> Inclus
          </div>
          <ul className="mt-2.5 space-y-1.5 text-[0.76rem] text-gray-300">
            {[
              'Tous les combinés des 5 sports',
              'Analyse LIVE en temps réel',
              'Historique et statistiques',
              'Programme partenaire',
            ].map((f) => (
              <li key={f} className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" /> {f}
              </li>
            ))}
          </ul>
        </div>

        <Button to="/dashboard" className="mt-6 w-full">
          Accéder à mon tableau de bord
        </Button>
        <p className="mt-3 font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-600">
          Prototype — aucun paiement réel n'a été effectué
        </p>
      </div>
    </div>
  )
}

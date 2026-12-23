import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Clock, Loader2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { hasFullAccess, supabase } from '../lib/supabase'
import { fetchLastPayment, paymentState } from '../lib/paymentStatus'
import { Logo } from '../components/ui'
import { formatDateFR } from '../lib/format'

const CHECK_EVERY = 4000
const MAX_CHECKS = 30 // 2 minutes

/** Retour de GeniusPay : attend la confirmation réelle, puis ouvre l'accès. */
export default function PaymentSuccess() {
  const { user, loading, refreshAccount } = useAuth()
  const [state, setState] = useState('checking')
  const [reference, setReference] = useState('')
  const [round, setRound] = useState(0)
  const userId = user?.id

  const check = useCallback(async () => {
    const payment = await fetchLastPayment(supabase, userId)
    setReference(payment?.reference || '')
    const result = paymentState(payment)
    if (result === 'paid') await refreshAccount()
    return result
  }, [userId, refreshAccount])

  useEffect(() => {
    if (!supabase || !userId) return undefined
    let alive = true
    let timer = null
    let count = 0
    const run = async () => {
      count += 1
      let result = 'waiting'
      try {
        result = await check()
      } catch {
        /* réseau coupé : on réessaie au tour suivant */
      }
      if (!alive) return
      if (result !== 'waiting') setState(result)
      else if (count >= MAX_CHECKS) setState('late')
      else {
        setState('waiting')
        timer = setTimeout(run, CHECK_EVERY)
      }
    }
    run()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [userId, check, round])

  const active = hasFullAccess(user)
  let view = state
  if (!supabase) view = active ? 'paid' : 'none'
  else if (loading && !user) view = 'checking'
  else if (!user) view = 'signedOut'
  else if (state === 'none' && active) view = 'paid'

  return (
    <main className="flex min-h-dvh flex-col items-center bg-dark-bg px-5 pb-10 pt-12">
      <div className="w-full max-w-sm">
        <Logo size="md" to={null} />
        <div className="mt-10" role="status">
          {view === 'paid' && (
            <Message icon={CheckCircle2} tone="text-accent-green" title="Paiement confirmé">
              Ton abonnement {user?.planLabel || ''} est actif
              {user?.subscribedUntil ? ` jusqu’au ${formatDateFR(user.subscribedUntil)}` : ''}. Tout est débloqué.
            </Message>
          )}
          {(view === 'waiting' || view === 'checking') && (
            <Message icon={Loader2} spin title="On vérifie ton paiement">
              Garde cette page ouverte : l’accès s’ouvre tout seul dès la confirmation, souvent en moins d’une minute.
            </Message>
          )}
          {view === 'late' && (
            <Message icon={Clock} title="Confirmation en attente">
              Ton opérateur n’a pas encore confirmé. <strong className="text-white">Ne paie pas une deuxième fois.</strong>{' '}
              L’accès s’ouvrira dès que la confirmation arrive.
            </Message>
          )}
          {view === 'refused' && (
            <Message icon={Clock} title="Paiement non abouti">
              Le paiement a été refusé ou annulé. Ton abonnement n’a pas changé.
            </Message>
          )}
          {view === 'none' && (
            <Message icon={Clock} title="Aucun paiement récent">
              On ne trouve pas de paiement récent sur ce compte.
            </Message>
          )}
          {view === 'signedOut' && (
            <Message icon={Clock} title="Reconnecte-toi">
              Connecte-toi avec le compte utilisé pour payer : on vérifie ton paiement juste après.
            </Message>
          )}
        </div>
        {reference && view !== 'paid' && <p className="mt-4 break-all text-[0.85rem] text-gray-400">Référence : {reference}</p>}

        {view === 'paid' && <Action to="/dashboard">Voir les combinés</Action>}
        {view === 'late' && (
          <button type="button" onClick={() => setRound(round + 1)} className={BUTTON}>
            Vérifier encore
          </button>
        )}
        {(view === 'refused' || view === 'none') && <Action to="/abonnement">Choisir une formule</Action>}
        {view === 'signedOut' && <Action to={`/login?redirect=${encodeURIComponent('/payment-success')}`}>Me connecter</Action>}
      </div>
    </main>
  )
}

const BUTTON =
  'mt-6 flex h-14 w-full items-center justify-center rounded-xl bg-accent-gold px-6 text-[1rem] font-bold text-dark-bg transition active:scale-[0.99]'

const Action = ({ to, children }) => (
  <Link to={to} className={BUTTON}>
    {children}
  </Link>
)

function Message({ icon: Icon, tone = 'text-accent-gold', spin = false, title, children }) {
  return (
    <>
      <Icon className={`h-9 w-9 ${tone} ${spin ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
      <h1 className="mt-4 font-archivo text-2xl font-black text-white">{title}</h1>
      <p className="mt-2 text-[0.95rem] leading-relaxed text-gray-300">{children}</p>
    </>
  )
}

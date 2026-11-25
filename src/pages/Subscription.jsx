import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, CreditCard, ShieldCheck } from 'lucide-react'
import site from '../config/site'
import { useAuth } from '../lib/auth'
import { Badge, Button } from '../components/ui'
import { formatMoney } from '../lib/format'

export default function Subscription() {
  const { subscribe, user } = useAuth()
  const navigate = useNavigate()
  const [planId, setPlanId] = useState('monthly')
  const [method, setMethod] = useState('wave')

  const plan = site.plans.find((p) => p.id === planId)

  const pay = () => {
    subscribe(plan.id, plan.name)
    navigate('/payment-success')
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-accent-red" />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          Abonnement
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Débloquer les 13 combinés
      </h1>
      <p className="mt-1 text-[0.8rem] text-gray-500">
        {user?.plan
          ? `Tu es déjà abonné (${user.planLabel}). Tu peux changer de formule ci-dessous.`
          : 'Sans engagement, résiliable à tout moment.'}
      </p>

      <div className="mt-6 space-y-3">
        {site.plans.map((p) => {
          const active = planId === p.id
          return (
            <button
              key={p.id}
              onClick={() => setPlanId(p.id)}
              className={`w-full rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/[0.06]'
                  : 'border-white/8 bg-white/[0.02] hover:border-white/20'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-archivo text-base font-bold text-white">{p.name}</span>
                    {p.badge && <Badge color="red">{p.badge}</Badge>}
                  </div>
                  <ul className="mt-2 space-y-1">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-[0.72rem] text-gray-400">
                        <Check className="h-3 w-3 flex-shrink-0 text-accent-green" /> {f}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="text-right">
                  <div className="font-archivo text-xl font-black text-white">
                    {formatMoney(p.price, p.currency)}
                  </div>
                  <div className="font-mono text-[0.55rem] text-gray-500">/ {p.period}</div>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Moyens de paiement */}
      <div className="mt-6">
        <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
          Moyen de paiement
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {site.paymentMethods.map((m) => (
            <button
              key={m.id}
              onClick={() => setMethod(m.id)}
              className={`rounded-lg border px-3 py-2.5 text-[0.72rem] font-medium transition ${
                method === m.id
                  ? 'border-accent-red/60 bg-accent-red/10 text-white'
                  : 'border-white/8 bg-white/[0.02] text-gray-400 hover:border-white/20'
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      <Button onClick={pay} className="mt-6 w-full">
        Payer {formatMoney(plan.price, plan.currency)}
      </Button>

      <div className="mt-3 flex items-center justify-center gap-1.5 font-mono text-[0.55rem] uppercase tracking-wide text-gray-600">
        <ShieldCheck className="h-3 w-3" /> Paiement simulé — prototype
      </div>
    </div>
  )
}

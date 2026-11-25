import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ShoppingBag, Trash2, X } from 'lucide-react'
import { useBasket } from '../lib/basket'
import TeamCrest from '../components/TeamCrest'
import { Button, EmptyState } from '../components/ui'
import { frNumber, formatMoney } from '../lib/format'

export default function Basket() {
  const { items, remove, clear, totalOdds } = useBasket()
  const [stake, setStake] = useState(2000)
  const [placed, setPlaced] = useState(false)

  const potential = useMemo(() => stake * totalOdds, [stake, totalOdds])

  if (placed) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-accent-green/30 bg-accent-green/10">
          <Check className="h-7 w-7 text-accent-green" strokeWidth={2.5} />
        </div>
        <h1 className="mt-5 font-archivo text-2xl font-black text-white">Pari enregistré</h1>
        <p className="mt-2 text-sm text-gray-400">
          {formatMoney(stake)} sur une cote de {frNumber(totalOdds)} — gain potentiel{' '}
          {formatMoney(Math.round(potential))}.
        </p>
        <p className="mt-1 font-mono text-[0.6rem] uppercase tracking-wide text-gray-600">
          Démonstration : aucun argent réel n'est engagé
        </p>
        <Button to="/dashboard" className="mt-6">
          Retour aux combinés
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center gap-2">
        <ShoppingBag className="h-4 w-4 text-accent-red" />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          Panier
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Mon panier
      </h1>
      <p className="mt-1 text-[0.8rem] text-gray-500">
        {items.length} sélection{items.length > 1 ? 's' : ''} · cote combinée {frNumber(totalOdds)}
      </p>

      {items.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={ShoppingBag}
            title="Ton panier est vide"
            description="Ajoute des sélections depuis les matchs ou un combiné pour composer ton propre coupon."
            action={<Button to="/dashboard/matchs">Parcourir les matchs</Button>}
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_300px]">
          <div className="space-y-2.5">
            {items.map((item) => (
              <div key={item.id} className="card flex items-center gap-3 p-3.5">
                <div className="flex-1">
                  <div className="flex items-center gap-1.5 text-[0.8rem] font-semibold text-white">
                    <TeamCrest name={item.home} size={15} />
                    {item.home}
                    <span className="text-gray-600">vs</span>
                    <TeamCrest name={item.away} size={15} />
                    {item.away}
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono text-[0.58rem] uppercase tracking-wide text-gray-500">
                    <span>{item.market}</span>
                    <span className="text-gray-700">·</span>
                    <span className="text-gray-300">{item.selection}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-[0.85rem] font-bold text-accent-green">
                    {frNumber(item.odds)}
                  </div>
                  <div className="font-mono text-[0.55rem] text-gray-500">{item.kickoff}</div>
                </div>
                <button
                  onClick={() => remove(item.id)}
                  className="ml-1 rounded-md p-1.5 text-gray-600 transition hover:bg-white/5 hover:text-accent-red"
                  aria-label="Retirer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            <button
              onClick={clear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/8 px-3 py-2 font-mono text-[0.58rem] uppercase tracking-wide text-gray-500 transition hover:text-white"
            >
              <Trash2 className="h-3 w-3" /> Vider le panier
            </button>
          </div>

          {/* Validation */}
          <div className="card h-fit p-4">
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Mise
            </div>
            <input
              type="number"
              min={100}
              step={100}
              value={stake}
              onChange={(e) => setStake(Number(e.target.value))}
              className="field mt-1.5 !py-2 !text-[0.85rem]"
            />
            <div className="mt-3 space-y-1.5 text-[0.72rem]">
              <div className="flex justify-between">
                <span className="text-gray-500">Cote totale</span>
                <span className="font-mono font-bold text-white">{frNumber(totalOdds)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Sélections</span>
                <span className="font-mono font-bold text-white">{items.length}</span>
              </div>
              <div className="flex justify-between border-t border-white/8 pt-1.5">
                <span className="text-gray-500">Gain potentiel</span>
                <span className="font-mono font-bold text-accent-green">
                  {formatMoney(Math.round(potential))}
                </span>
              </div>
            </div>
            <Button onClick={() => setPlaced(true)} className="mt-4 w-full">
              Valider le pari
            </Button>
            <p className="mt-2 text-center font-mono text-[0.52rem] uppercase tracking-wide text-gray-600">
              Prototype — aucun paiement
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

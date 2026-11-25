import { useState } from 'react'
import { Bell, CreditCard, TrendingUp, Users } from 'lucide-react'
import { combos } from '../data/combos'
import { frNumber } from '../lib/format'

const TABS = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'users', label: 'Abonnés' },
  { id: 'combos', label: 'Combinés' },
]

const MOCK_USERS = [
  { name: 'Aïcha K.', email: 'aicha@example.com', plan: 'Mensuel', status: 'Actif', since: '2026-11-02' },
  { name: 'Moussa D.', email: 'moussa@example.com', plan: 'Hebdo', status: 'Actif', since: '2026-11-20' },
  { name: 'Ibrahim S.', email: 'ibrahim@example.com', plan: 'Mensuel', status: 'Expiré', since: '2026-09-14' },
  { name: 'Fatou B.', email: 'fatou@example.com', plan: 'Mensuel', status: 'Actif', since: '2026-10-30' },
  { name: 'Yao K.', email: 'yao@example.com', plan: 'Hebdo', status: 'Actif', since: '2026-11-24' },
]

const KPIS = [
  { icon: Users, label: 'Abonnés actifs', value: '1 284', delta: '+8,4 %' },
  { icon: CreditCard, label: 'Revenu du mois', value: '9,4 M FCFA', delta: '+12,1 %' },
  { icon: TrendingUp, label: 'Taux de réussite', value: '67 %', delta: '+2,3 pts' },
  { icon: Bell, label: 'Combinés publiés', value: '390', delta: '13 / jour' },
]

export default function Admin() {
  const [tab, setTab] = useState('overview')

  return (
    <div className="mx-auto max-w-6xl">
      <div className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-gold">
        Console admin
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Administration
      </h1>
      <p className="mt-1 text-[0.78rem] text-gray-500">
        Données de démonstration — branchez votre back-office sur ces composants.
      </p>

      <div className="mt-5 flex gap-1 rounded-lg border border-white/8 bg-white/[0.02] p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 font-mono text-[0.6rem] uppercase tracking-[0.1em] transition ${
              tab === t.id ? 'bg-accent-gold text-black' : 'text-gray-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {KPIS.map((k) => (
              <div key={k.label} className="card p-4">
                <div className="flex items-center justify-between">
                  <k.icon className="h-4 w-4 text-accent-gold" />
                  <span className="font-mono text-[0.55rem] text-accent-green">{k.delta}</span>
                </div>
                <div className="mt-3 font-archivo text-xl font-black text-white">{k.value}</div>
                <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
                  {k.label}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="card p-5">
              <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
                Répartition des formules
              </div>
              {[
                { label: 'Mensuel', pct: 68 },
                { label: 'Hebdomadaire', pct: 24 },
                { label: 'Essai / gratuit', pct: 8 },
              ].map((r) => (
                <div key={r.label} className="mt-3">
                  <div className="flex justify-between text-[0.7rem]">
                    <span className="text-gray-400">{r.label}</span>
                    <span className="font-mono text-white">{r.pct}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-accent-gold/70"
                      style={{ width: `${r.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="card p-5">
              <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
                Performance des combinés
              </div>
              <div className="mt-3 space-y-1.5">
                {combos.slice(0, 6).map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-[0.7rem]">
                    <span className="text-gray-400">{c.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-gray-500">{c.confidence}%</span>
                      <span className="font-mono text-accent-green">{frNumber(c.totalOdds)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'users' && (
        <div className="card mt-5 overflow-x-auto">
          <table className="w-full text-left text-[0.74rem]">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[0.52rem] uppercase tracking-[0.12em] text-gray-500">
                <th className="px-4 py-3">Abonné</th>
                <th className="px-4 py-3">Formule</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Depuis</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_USERS.map((u) => (
                <tr key={u.email} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-medium text-white">{u.name}</div>
                    <div className="text-[0.62rem] text-gray-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 text-gray-400">{u.plan}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[0.52rem] uppercase ${
                        u.status === 'Actif'
                          ? 'bg-accent-green/10 text-accent-green'
                          : 'bg-white/5 text-gray-500'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[0.62rem] text-gray-500">{u.since}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'combos' && (
        <div className="mt-5 space-y-2">
          {combos.map((c) => (
            <div key={c.id} className="card flex items-center justify-between gap-3 p-3.5">
              <div>
                <div className="text-[0.8rem] font-semibold text-white">{c.label}</div>
                <div className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-500">
                  {c.picks.length} sélection(s) · confiance {c.confidence}%
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[0.8rem] font-bold text-accent-green">
                  {frNumber(c.totalOdds)}
                </span>
                <span
                  className={`rounded-md px-2 py-1 font-mono text-[0.52rem] uppercase ${
                    c.status === 'won'
                      ? 'bg-accent-green/10 text-accent-green'
                      : 'bg-white/5 text-gray-500'
                  }`}
                >
                  {c.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

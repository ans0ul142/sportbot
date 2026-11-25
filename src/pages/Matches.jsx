import { useMemo, useState } from 'react'
import { Clock, Filter, ShoppingBag } from 'lucide-react'
import { leagues } from '../data/leagues'
import { matches } from '../data/matches'
import { useBasket } from '../lib/basket'
import TeamCrest from '../components/TeamCrest'
import { Badge, LiveDot } from '../components/ui'
import { frNumber } from '../lib/format'

export default function Matches() {
  const [leagueId, setLeagueId] = useState('all')
  const { add, has } = useBasket()

  const list = useMemo(() => {
    const base = matches.filter((m) => m.status !== 'finished')
    return leagueId === 'all' ? base : base.filter((m) => m.leagueId === leagueId)
  }, [leagueId])

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-accent-red" />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          Matchs à venir
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Tous les matchs
      </h1>
      <p className="mt-1 text-[0.8rem] text-gray-500">
        {list.length} rencontres suivies · cotes du marché en temps réel
      </p>

      {/* Filtre ligues */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
        <Filter className="h-3.5 w-3.5 flex-shrink-0 text-gray-600" />
        <button
          onClick={() => setLeagueId('all')}
          className={`flex-shrink-0 rounded-md border px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-wide transition ${
            leagueId === 'all'
              ? 'border-accent-red/50 bg-accent-red/10 text-white'
              : 'border-white/8 text-gray-400 hover:text-white'
          }`}
        >
          Toutes
        </button>
        {leagues.slice(0, 9).map((l) => (
          <button
            key={l.id}
            onClick={() => setLeagueId(l.id)}
            className={`flex-shrink-0 rounded-md border px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-wide transition ${
              leagueId === l.id
                ? 'border-accent-red/50 bg-accent-red/10 text-white'
                : 'border-white/8 text-gray-400 hover:text-white'
            }`}
          >
            {l.name}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-2.5">
        {list.map((m) => {
          const league = leagues.find((l) => l.id === m.leagueId)
          return (
            <div key={m.id} className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-gray-500">
                    {league?.name}
                  </span>
                  {m.status === 'live' && (
                    <Badge color="red" className="!py-0">
                      <LiveDot /> {m.minute}'
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-[0.6rem] text-gray-500">{m.kickoff}</span>
              </div>

              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                {/* Équipes */}
                <div className="min-w-[180px] flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <TeamCrest name={m.home} size={20} />
                    <span className="text-[0.84rem] font-semibold text-white">{m.home}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <TeamCrest name={m.away} size={20} />
                    <span className="text-[0.84rem] font-semibold text-white">{m.away}</span>
                  </div>
                </div>

                {/* Cotes 1X2 */}
                <div className="flex gap-1.5">
                  {[
                    { key: 'home', label: '1', value: m.odds.home },
                    { key: 'draw', label: 'X', value: m.odds.draw },
                    { key: 'away', label: '2', value: m.odds.away },
                  ].map((o) => {
                    const id = `${m.id}-1x2-${o.key}`
                    const active = has(id)
                    return (
                      <button
                        key={o.key}
                        onClick={() =>
                          add({
                            matchId: m.id,
                            market: '1X2',
                            selection:
                              o.key === 'home' ? m.home : o.key === 'away' ? m.away : 'Match nul',
                            odds: o.value,
                            home: m.home,
                            away: m.away,
                            kickoff: m.kickoff,
                          })
                        }
                        className={`flex w-14 flex-col items-center rounded-lg border py-1.5 transition ${
                          active
                            ? 'border-accent-green/50 bg-accent-green/10'
                            : 'border-white/8 bg-white/[0.02] hover:border-accent-red/40'
                        }`}
                      >
                        <span className="font-mono text-[0.5rem] text-gray-500">{o.label}</span>
                        <span className="font-mono text-[0.72rem] font-bold text-white">
                          {frNumber(o.value)}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Marchés secondaires */}
                <div className="flex gap-1.5">
                  {[
                    { market: 'Over/Under 2.5', selection: '+2,5 buts', value: m.odds.over25 },
                    { market: 'Les deux équipes marquent', selection: 'Oui', value: m.odds.btts },
                  ].map((o) => {
                    const active = has(`${m.id}-${o.market}`)
                    return (
                      <button
                        key={o.market}
                        onClick={() =>
                          add({
                            matchId: m.id,
                            market: o.market,
                            selection: o.selection,
                            odds: o.value,
                            home: m.home,
                            away: m.away,
                            kickoff: m.kickoff,
                          })
                        }
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 transition ${
                          active
                            ? 'border-accent-green/50 bg-accent-green/10'
                            : 'border-white/8 bg-white/[0.02] hover:border-accent-red/40'
                        }`}
                      >
                        <ShoppingBag className="h-3 w-3 text-gray-500" />
                        <span className="font-mono text-[0.6rem] text-gray-400">
                          {o.market.includes('Over') ? '+2,5' : 'BTTS'}
                        </span>
                        <span className="font-mono text-[0.7rem] font-bold text-white">
                          {frNumber(o.value)}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Indice IA */}
                <div className="rounded-lg border border-accent-red/20 bg-accent-red/[0.06] px-2.5 py-1.5 text-center">
                  <div className="font-mono text-[0.48rem] uppercase tracking-[0.1em] text-gray-500">
                    Edge IA
                  </div>
                  <div className="font-mono text-[0.72rem] font-bold text-accent-red">
                    +{frNumber(m.aiEdge, 1)}%
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

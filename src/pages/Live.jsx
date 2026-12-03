import { Zap } from 'lucide-react'
import { liveMatches } from '../data/matches'
import { leagues } from '../data/leagues'
import TeamCrest from '../components/TeamCrest'
import { Badge, EmptyState, LiveDot, Progress } from '../components/ui'
import { frNumber } from '../lib/format'

/** Opportunités simulées à partir des stats live du match. */
function opportunities(m) {
  const [possHome] = m.stats.possession
  const shots = m.stats.shots[0] + m.stats.shots[1]
  const list = []

  if (shots >= 18) {
    list.push({ label: 'Plus de 0,5 but en 2e mi-temps', odds: 1.62, confidence: 71 })
  }
  if (possHome > 58) {
    list.push({ label: `${m.home} marque encore`, odds: 1.85, confidence: 64 })
  }
  if (m.stats.corners[0] + m.stats.corners[1] >= 8) {
    list.push({ label: 'Plus de 9,5 corners', odds: 1.95, confidence: 58 })
  }
  if (list.length === 0) {
    list.push({ label: 'Double chance favori', odds: 1.35, confidence: 76 })
  }
  return list.slice(0, 3)
}

export default function Live() {
  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex items-center gap-2">
        <LiveDot />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          En direct
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Analyse LIVE
      </h1>
      <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
        L'IA continue d'analyser pendant les matchs : possession, tirs, pression, scénarios
        favorables recalculés en continu. Le direct est alimenté par le football ; les autres
        sports sont couverts dans les pages Combinés et Matchs.
      </p>

      {liveMatches.length === 0 ? (
        <div className="mt-8">
          <EmptyState title="Aucun match en direct" description="Reviens à l'heure des rencontres." />
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {liveMatches.map((m) => {
            const league = leagues.find((l) => l.id === m.leagueId)
            const [ph, pa] = m.stats.possession
            return (
              <div key={m.id} className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2">
                  <span className="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-gray-500">
                    {league?.name}
                  </span>
                  <Badge color="red" className="!py-0">
                    <LiveDot /> {m.minute}'
                  </Badge>
                </div>

                {/* Score */}
                <div className="flex items-center justify-between px-4 py-4">
                  <div className="flex flex-1 items-center gap-2">
                    <TeamCrest name={m.home} size={24} />
                    <span className="text-[0.86rem] font-semibold text-white">{m.home}</span>
                  </div>
                  <div className="flex items-center gap-2 px-4">
                    <span className="font-archivo text-2xl font-black text-white">
                      {m.score.home}
                    </span>
                    <span className="text-gray-600">–</span>
                    <span className="font-archivo text-2xl font-black text-white">
                      {m.score.away}
                    </span>
                  </div>
                  <div className="flex flex-1 items-center justify-end gap-2">
                    <span className="text-[0.86rem] font-semibold text-white">{m.away}</span>
                    <TeamCrest name={m.away} size={24} />
                  </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 pb-4 sm:grid-cols-4">
                  <Stat label="Possession" home={`${ph}%`} away={`${pa}%`} ratio={ph} />
                  <Stat
                    label="Tirs"
                    home={m.stats.shots[0]}
                    away={m.stats.shots[1]}
                    ratio={(m.stats.shots[0] / (m.stats.shots[0] + m.stats.shots[1])) * 100}
                  />
                  <Stat
                    label="Cadrés"
                    home={m.stats.shotsOnTarget[0]}
                    away={m.stats.shotsOnTarget[1]}
                    ratio={
                      (m.stats.shotsOnTarget[0] /
                        Math.max(1, m.stats.shotsOnTarget[0] + m.stats.shotsOnTarget[1])) *
                      100
                    }
                  />
                  <Stat
                    label="Corners"
                    home={m.stats.corners[0]}
                    away={m.stats.corners[1]}
                    ratio={(m.stats.corners[0] / Math.max(1, m.stats.corners[0] + m.stats.corners[1])) * 100}
                  />
                </div>

                {/* Opportunités */}
                <div className="border-t border-white/[0.06] bg-black/20 px-4 py-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[0.52rem] uppercase tracking-[0.14em] text-gray-500">
                    <Zap className="h-3 w-3 text-accent-red" /> Opportunités détectées
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {opportunities(m).map((o) => (
                      <div
                        key={o.label}
                        className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5"
                      >
                        <span className="text-[0.68rem] text-gray-300">{o.label}</span>
                        <span className="font-mono text-[0.68rem] font-bold text-accent-green">
                          {frNumber(o.odds)}
                        </span>
                        <span className="font-mono text-[0.52rem] text-gray-500">
                          {o.confidence}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Stat({ label, home, away, ratio }) {
  return (
    <div>
      <div className="flex items-center justify-between font-mono text-[0.58rem] text-gray-500">
        <span className="text-white">{home}</span>
        <span className="uppercase tracking-[0.08em]">{label}</span>
        <span className="text-white">{away}</span>
      </div>
      <div className="mt-1 flex h-1 gap-0.5 overflow-hidden rounded-full bg-white/5">
        <div className="h-full rounded-l-full bg-accent-red/70" style={{ width: `${ratio}%` }} />
        <div className="h-full flex-1 rounded-r-full bg-white/20" />
      </div>
    </div>
  )
}

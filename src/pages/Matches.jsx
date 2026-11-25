import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Calculator,
  Clock,
  Filter,
  Loader2,
  MapPin,
  RefreshCw,
  Radio,
  ShoppingBag,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { leagues } from '../data/leagues'
import { matches as demoMatches } from '../data/matches'
import { LEAGUE_SOURCES, fetchLeagueFixtures } from '../lib/api'
import { useBasket } from '../lib/basket'
import TeamCrest from '../components/TeamCrest'
import { Badge, LiveDot } from '../components/ui'
import { frNumber } from '../lib/format'

const CONNECTED_LEAGUES = leagues.filter((l) => LEAGUE_SOURCES[l.id])

export default function Matches() {
  const navigate = useNavigate()
  const { add, has } = useBasket()

  const [mode, setMode] = useState('live') // 'live' = données réelles, 'demo' = jeu local
  const [leagueId, setLeagueId] = useState('epl')
  const [state, setState] = useState({ matches: [], source: 'idle', cached: false, error: null })
  const [loading, setLoading] = useState(false)

  const load = useCallback(
    async (force = false) => {
      setLoading(true)
      const result = await fetchLeagueFixtures(leagueId, { force })
      setState(result)
      setLoading(false)
    },
    [leagueId],
  )

  useEffect(() => {
    if (mode !== 'live') return
    load(false)
  }, [mode, load])

  const demoList = useMemo(
    () =>
      (leagueId === 'all' ? demoMatches : demoMatches.filter((m) => m.leagueId === leagueId)).filter(
        (m) => m.status !== 'finished',
      ),
    [leagueId],
  )

  const openAnalysis = (match) => {
    navigate('/dashboard/analyse', {
      state: {
        home: match.home,
        away: match.away,
        competition: leagues.find((l) => l.id === match.leagueId)?.name || 'Autre',
      },
    })
  }

  const sourceLabel =
    {
      thesportsdb: 'Direct · TheSportsDB',
      openfootball: 'Direct · OpenFootball',
      offline: 'Hors ligne',
      unavailable: 'Non couverte',
      idle: 'En attente',
    }[state.source] || 'Direct'

  const isLive = state.source === 'thesportsdb' || state.source === 'openfootball'

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-accent-red" />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
              Matchs à venir
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Tous les matchs
          </h1>
          <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
            Calendriers réels importés depuis une API publique, avec les écussons officiels.
            Sélectionnez un match pour lancer son analyse statistique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] ${
              state.error
                ? 'border-accent-gold/30 bg-accent-gold/10 text-accent-gold'
                : isLive
                  ? 'border-accent-green/30 bg-accent-green/10 text-accent-green'
                  : 'border-white/10 text-gray-400'
            }`}
          >
            {state.error ? (
              <WifiOff className="h-3 w-3" />
            ) : isLive ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <Radio className="h-3 w-3" />
            )}
            {sourceLabel}
            {state.cached && isLive ? ' · cache' : ''}
          </span>

          <button
            onClick={() => load(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-300 transition hover:bg-white/5 disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Actualiser
          </button>
        </div>
      </div>

      {/* Bascule direct / démo */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-white/8 bg-white/[0.02] p-1">
          <button
            onClick={() => setMode('live')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] transition ${
              mode === 'live' ? 'bg-accent-red text-white' : 'text-gray-400'
            }`}
          >
            <Wifi className="h-3 w-3" /> Données réelles
          </button>
          <button
            onClick={() => setMode('demo')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] transition ${
              mode === 'demo' ? 'bg-accent-red text-white' : 'text-gray-400'
            }`}
          >
            <Radio className="h-3 w-3" /> Démo (avec cotes)
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Filter className="h-3.5 w-3.5 flex-shrink-0 text-gray-600" />
          {(mode === 'live' ? CONNECTED_LEAGUES : leagues.slice(0, 9)).map((l) => (
            <button
              key={l.id}
              onClick={() => setLeagueId(l.id)}
              className={`flex-shrink-0 rounded-md border px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-wide transition ${
                leagueId === l.id
                  ? 'border-accent-red/50 bg-accent-red/10 text-white'
                  : 'border-white/8 text-gray-400 hover:text-white'
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
      </div>

      {/* Messages */}
      {mode === 'live' && !state.error && state.matches.length > 0 && (
        <p className="mt-3 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-600">
          {state.matches.length} matchs · calendrier réel · les cotes ne sont pas fournies par ces
          API (l'analyseur utilisera les moyennes de référence)
        </p>
      )}

      {state.error && mode === 'live' && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.06] p-3 text-[0.74rem] leading-relaxed text-gray-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-gold" />
          <span>
            Données réelles indisponibles ({state.error}). Vérifiez votre connexion, ou passez en
            mode démo pour continuer à tester avec les cotes.
          </span>
        </div>
      )}

      {/* Liste */}
      {mode === 'live' ? (
        loading ? (
          <div className="mt-5 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card h-[86px] animate-pulse bg-white/[0.02]" />
            ))}
          </div>
        ) : state.matches.length === 0 ? (
          <p className="mt-8 text-center text-sm text-gray-500">
            Aucun match à venir trouvé pour cette compétition. Essayez une autre ligue.
          </p>
        ) : (
          <div className="mt-5 space-y-2.5">
            {state.matches.map((m) => (
              <RealFixtureCard key={m.id} match={m} onAnalyse={() => openAnalysis(m)} />
            ))}
          </div>
        )
      ) : (
        <div className="mt-5 space-y-2.5">
          {demoList.map((m) => (
            <DemoMatchCard key={m.id} match={m} add={add} has={has} onAnalyse={() => openAnalysis(m)} />
          ))}
        </div>
      )}
    </div>
  )
}

/* --------------------------------------------------------- carte « réelle » */

function RealFixtureCard({ match, onAnalyse }) {
  const league = leagues.find((l) => l.id === match.leagueId)
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2">
        <div className="flex items-center gap-2">
          {match.leagueBadge ? (
            <img src={match.leagueBadge} alt="" className="h-3.5 w-3.5 object-contain" />
          ) : (
            <span className="text-[0.6rem]">{league?.emoji}</span>
          )}
          <span className="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-gray-500">
            {match.leagueName || league?.name}
          </span>
          {match.round && (
            <span className="font-mono text-[0.52rem] text-gray-600">J{match.round}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-500">
            {match.dayLabel}
          </span>
          <span className="font-mono text-[0.62rem] font-bold text-white">{match.kickoff}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="min-w-[190px] flex-1 space-y-1.5">
          <div className="flex items-center gap-2">
            <TeamCrest name={match.home} src={match.homeBadge} size={20} />
            <span className="truncate text-[0.84rem] font-semibold text-white">{match.home}</span>
          </div>
          <div className="flex items-center gap-2">
            <TeamCrest name={match.away} src={match.awayBadge} size={20} />
            <span className="truncate text-[0.84rem] font-semibold text-white">{match.away}</span>
          </div>
        </div>

        {match.venue && (
          <div className="hidden items-center gap-1.5 font-mono text-[0.55rem] text-gray-500 sm:flex">
            <MapPin className="h-3 w-3" />
            <span className="max-w-[140px] truncate">{match.venue}</span>
          </div>
        )}

        <button
          onClick={onAnalyse}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-red transition hover:bg-accent-red/10"
        >
          <Calculator className="h-3 w-3" /> Analyser
        </button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- carte « démo » */

function DemoMatchCard({ match, add, has, onAnalyse }) {
  const league = leagues.find((l) => l.id === match.leagueId)
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-gray-500">
            {league?.name}
          </span>
          {match.status === 'live' && (
            <Badge color="red" className="!py-0">
              <LiveDot /> {match.minute}'
            </Badge>
          )}
        </div>
        <span className="font-mono text-[0.6rem] text-gray-500">{match.kickoff}</span>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="min-w-[180px] flex-1 space-y-1.5">
          <div className="flex items-center gap-2">
            <TeamCrest name={match.home} size={20} />
            <span className="text-[0.84rem] font-semibold text-white">{match.home}</span>
          </div>
          <div className="flex items-center gap-2">
            <TeamCrest name={match.away} size={20} />
            <span className="text-[0.84rem] font-semibold text-white">{match.away}</span>
          </div>
        </div>

        <div className="flex gap-1.5">
          {[
            { key: 'home', label: '1', value: match.odds.home },
            { key: 'draw', label: 'X', value: match.odds.draw },
            { key: 'away', label: '2', value: match.odds.away },
          ].map((o) => {
            const id = `${match.id}-1x2-${o.key}`
            const active = has(id)
            return (
              <button
                key={o.key}
                onClick={() =>
                  add({
                    matchId: match.id,
                    market: '1X2',
                    selection: o.key === 'home' ? match.home : o.key === 'away' ? match.away : 'Match nul',
                    odds: o.value,
                    home: match.home,
                    away: match.away,
                    kickoff: match.kickoff,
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

        <div className="flex gap-1.5">
          {[
            { market: 'Over/Under 2.5', selection: '+2,5 buts', value: match.odds.over25, label: '+2,5' },
            { market: 'Les deux équipes marquent', selection: 'Oui', value: match.odds.btts, label: 'BTTS' },
          ].map((o) => {
            const active = has(`${match.id}-${o.market}`)
            return (
              <button
                key={o.market}
                onClick={() =>
                  add({
                    matchId: match.id,
                    market: o.market,
                    selection: o.selection,
                    odds: o.value,
                    home: match.home,
                    away: match.away,
                    kickoff: match.kickoff,
                  })
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 transition ${
                  active
                    ? 'border-accent-green/50 bg-accent-green/10'
                    : 'border-white/8 bg-white/[0.02] hover:border-accent-red/40'
                }`}
              >
                <ShoppingBag className="h-3 w-3 text-gray-500" />
                <span className="font-mono text-[0.6rem] text-gray-400">{o.label}</span>
                <span className="font-mono text-[0.7rem] font-bold text-white">
                  {frNumber(o.value)}
                </span>
              </button>
            )
          })}
        </div>

        <div className="rounded-lg border border-accent-red/20 bg-accent-red/[0.06] px-2.5 py-1.5 text-center">
          <div className="font-mono text-[0.48rem] uppercase tracking-[0.1em] text-gray-500">
            Edge IA
          </div>
          <div className="font-mono text-[0.72rem] font-bold text-accent-red">
            +{frNumber(match.aiEdge, 1)}%
          </div>
        </div>

        <button
          onClick={onAnalyse}
          aria-label={`Analyser ${match.home} contre ${match.away}`}
          className="rounded-lg border border-white/10 p-2 text-gray-400 transition hover:text-white"
        >
          <Calculator className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calculator, RefreshCw, Sparkles, Zap } from 'lucide-react'
import { analyzeLiveMatchWithAI } from '../lib/aiAdvisor'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { usePrevisions } from '../hooks/usePrevisions'
import { findRealPrediction, liveChances } from '../lib/realPrediction'
import { roundedPercents } from '../lib/matchSheet'
import { isFutureUpcomingMatch } from '../lib/matchFreshness.js'
import { frNumber } from '../lib/format'
import { SPORTS, sportById } from '../data/sports'
import TeamCrest from '../components/TeamCrest'
import { Badge, Button, EmptyState, LiveDot } from '../components/ui'

/** Score live et heure de jeu à partir du scoreboard ESPN/TheSportsDB. */
function LiveCard({ match, onAnalyse }) {
  const sport = sportById(match.sport)
  const [flash, setFlash] = useState({ loading: false, data: null, error: null })
  const chances = liveChances(match.prediction, match)
  const percents = chances && roundedPercents([chances.result.home, chances.result.draw, chances.result.away])

  const runFlash = async () => {
    if (flash.loading || flash.data) return
    setFlash({ loading: true, data: null, error: null })
    try {
      const data = await analyzeLiveMatchWithAI(match)
      setFlash({ loading: false, data, error: null })
    } catch (error) {
      setFlash({
        loading: false,
        data: null,
        error: error?.message || 'Flash IA indisponible pour le moment.',
      })
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[0.65rem]">{sport?.emoji}</span>
          <span className="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-gray-500">
            {match.leagueName || 'Compétition'}
          </span>
          {match.country && (
            <span className="rounded border border-white/8 px-1 py-0.5 font-mono text-[0.48rem] uppercase tracking-wide text-gray-600">
              {match.country}
            </span>
          )}
        </div>
        <Badge color="red" className="!py-0">
          <LiveDot /> {match.minute || 'LIVE'}
        </Badge>
      </div>

      <div className="flex items-center justify-between gap-3 px-4 py-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TeamCrest name={match.home} src={match.homeBadge} size={24} />
          <span className="truncate text-[0.86rem] font-semibold text-white">{match.home}</span>
        </div>
        <div className="flex items-center gap-2 px-2">
          <span className="font-archivo text-2xl font-black text-white">{match.score?.home ?? 0}</span>
          <span className="text-gray-600">–</span>
          <span className="font-archivo text-2xl font-black text-white">{match.score?.away ?? 0}</span>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <span className="truncate text-[0.86rem] font-semibold text-white">{match.away}</span>
          <TeamCrest name={match.away} src={match.awayBadge} size={24} />
        </div>
      </div>

      <div className="border-t border-white/[0.06] px-4 py-3">
        {chances ? (
          <>
            <p className="text-[0.75rem] text-gray-400">Chances maintenant, selon le score et la minute</p>
            <dl className="mt-1.5 grid grid-cols-3 gap-2 text-center">
              {[match.home, 'Nul', match.away].map((label, i) => (
                <div key={i} className="flex min-w-0 flex-col-reverse">
                  <dt className="truncate text-[0.72rem] text-gray-400">{label}</dt>
                  <dd className="font-archivo text-lg font-extrabold tabular-nums text-white">{percents[i]} %</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[0.72rem] leading-relaxed text-gray-500">
              Encore au moins un but : {Math.round(chances.anotherGoal * 100)} %. Les cartons rouges ne
              sont pas pris en compte.
            </p>
          </>
        ) : (
          <p className="text-[0.75rem] text-gray-500">
            Score seulement : pas assez de vraies statistiques pour calculer ce match.
          </p>
        )}
      </div>

      {(flash.loading || flash.error || flash.data) && (
        <div className="border-t border-white/[0.06] bg-white/[0.015] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-gold">
              <Sparkles className="h-3 w-3" /> Flash IA
            </span>
            {flash.data?.provider && <Badge color="gold">{flash.data.provider}</Badge>}
          </div>
          {flash.loading ? (
            <p className="mt-1.5 text-[0.68rem] text-gray-500">
              Analyse du score et de la minute en cours…
            </p>
          ) : flash.error ? (
            <p className="mt-1.5 text-[0.68rem] leading-relaxed text-accent-gold">
              {flash.error}
            </p>
          ) : flash.data ? (
            <div className="mt-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.76rem] font-semibold text-white">
                  {flash.data.selection}
                </span>
                <span className="rounded border border-accent-green/30 bg-accent-green/10 px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-accent-green">
                  {frNumber(flash.data.odds)}
                </span>
                <span className="font-mono text-[0.5rem] uppercase text-gray-500">
                  cote repère · {flash.data.confidence} %
                </span>
              </div>
              <p className="mt-1 text-[0.68rem] leading-relaxed text-gray-400">
                {flash.data.explanation}
              </p>
            </div>
          ) : null}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-white/[0.06] bg-black/20 px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-green">
          <Zap className="h-3 w-3" /> En direct
        </span>
        <div className="flex items-center gap-1.5">
          {chances && <button
            onClick={runFlash}
            disabled={flash.loading || Boolean(flash.data)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/30 bg-accent-gold/[0.06] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold transition hover:bg-accent-gold/10 disabled:opacity-50"
          >
            <Sparkles className={`h-3 w-3 ${flash.loading ? 'animate-pulse' : ''}`} />
            {flash.loading ? 'Flash…' : flash.data ? 'Flash IA ✓' : 'Flash IA'}
          </button>}
          <button
            onClick={onAnalyse}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-red transition hover:bg-accent-red/10"
          >
            <Calculator className="h-3 w-3" /> Analyser
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Live({ embedded = false }) {
  const navigate = useNavigate()
  const {
    matches: worldMatches,
    loading: worldLoading,
    error: worldError,
    via: worldVia,
    reload,
  } = useWorldMatches({ days: 3, includeYesterday: true, intervalMs: 30000 })
  const [sportFilter, setSportFilter] = useState('all')
  const { previsions } = usePrevisions()

  const bySport = useMemo(
    () =>
      worldMatches.filter((match) => sportFilter === 'all' || match.sport === sportFilter),
    [worldMatches, sportFilter],
  )
  const liveMatches = useMemo(
    () =>
      bySport
        .filter((match) => match.status === 'live')
        .map((match) => ({ ...match, prediction: findRealPrediction(previsions, match) })),
    [bySport, previsions],
  )
  const nextMatches = useMemo(
    () =>
      bySport
        .filter((match) => isFutureUpcomingMatch(match))
        .sort(
          (a, b) =>
            Date.parse(a.kickoffISO || a.date || '') - Date.parse(b.kickoffISO || b.date || ''),
        )
        .slice(0, 6),
    [bySport],
  )

  const openAnalysis = (match) => {
    const params = new URLSearchParams({
      tab: (match.sport || 'football') === 'football' ? 'fiche' : 'match',
      sport: match.sport || 'football',
      home: match.home,
      away: match.away,
      league: match.leagueName || '',
      status: match.status || '',
      date: String(match.kickoffISO || '').slice(0, 10),
    })
    navigate(`/dashboard/analyse?${params.toString()}`, {
      state: {
        match,
        sport: match.sport || 'football',
        home: match.home,
        away: match.away,
        competition: match.leagueName || 'Compétition internationale',
      },
    })
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <LiveDot />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
              En direct · 5 sports
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Analyse LIVE
          </h1>
          <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
            Matchs en cours sur les 5 sports, via ESPN et TheSportsDB. Sélectionnez un match pour
            ouvrir l'analyseur.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
            {worldVia === 'server' ? 'Proxy /api' : 'Direct'}
          </span>
          <button
            onClick={() => reload()}
            disabled={worldLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-300 transition hover:bg-white/5 disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${worldLoading ? 'animate-spin' : ''}`} /> Actualiser
          </button>
        </div>
      </div>

      {/* Filtre sport */}
      <div className="mt-5 flex flex-wrap items-center gap-1.5">
        {[{ id: 'all', name: 'Tous', emoji: '🌍' }, ...SPORTS].map((sport) => (
          <button
            key={sport.id}
            onClick={() => setSportFilter(sport.id)}
            className={`rounded-md border px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-wide transition ${
              sportFilter === sport.id
                ? 'border-accent-red/50 bg-accent-red/10 text-white'
                : 'border-white/8 text-gray-400 hover:text-white'
            }`}
          >
            <span aria-hidden="true">{sport.emoji}</span> {sport.short || sport.name}
          </button>
        ))}
      </div>

      {worldLoading ? (
        <div className="mt-5 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-[110px] animate-pulse bg-white/[0.02]" />
          ))}
        </div>
      ) : liveMatches.length > 0 ? (
        <div className="mt-5 space-y-3">
          {liveMatches.map((match) => (
            <LiveCard key={match.id} match={match} onAnalyse={() => openAnalysis(match)} />
          ))}
        </div>
      ) : (
        <div className="mt-6">
          <EmptyState
            title="Aucun match en direct"
            description={
              worldError
                ? 'Direct indisponible pour le moment. Réessayez dans quelques minutes.'
                : 'Reviens à l’heure des rencontres. Les prochains matchs sont ci-dessous.'
            }
            action={
              <Button variant="ghost" onClick={reload}>
                <RefreshCw className="h-3.5 w-3.5" /> Réessayer
              </Button>
            }
          />
        </div>
      )}

      {nextMatches.length > 0 && (
        <section className="mt-8">
          <h2 className="font-archivo text-[1rem] font-bold text-white">Prochains matchs</h2>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {nextMatches.map((match) => (
              <button
                key={match.id}
                onClick={() => openAnalysis(match)}
                className="card p-3 text-left transition hover:border-accent-red/30"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
                  <span className="truncate">{match.leagueName}</span>
                  <span>{match.kickoff}</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-[0.8rem] font-semibold text-white">
                  <span className="truncate">{match.home}</span>
                  <span className="text-gray-600">–</span>
                  <span className="truncate text-right">{match.away}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Calculator,
  Clock,
  Filter,
  MapPin,
  RefreshCw,
  Radio,
  ShoppingBag,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { leagues } from '../data/leagues'
import { matches as demoMatches } from '../data/matches'
import { DEFAULT_SPORT, sportById } from '../data/sports'
import { LEAGUE_SOURCES, fetchLeagueFixtures, supportsLiveFixtures } from '../lib/api'
import { ageInHours, leaguePredictions, loadPrevisions } from '../lib/previsions'
import { useBasket } from '../lib/basket'
import TeamCrest from '../components/TeamCrest'
import SportSelector from '../components/SportSelector'
import { Badge, LiveDot } from '../components/ui'
import { frNumber } from '../lib/format'

const SOURCE_LABEL = {
  previsions: 'Prévisions',
  apisports: 'Direct · API-Sports',
  thesportsdb: 'Direct · TheSportsDB',
  openfootball: 'Direct · OpenFootball',
  offline: 'Hors ligne',
  unavailable: 'Non couverte',
  idle: 'En attente',
}

/** Ligues réellement branchées sur un fournisseur, pour un sport. */
const connectedLeaguesFor = (sportId) =>
  leagues.filter((league) => league.sport === sportId && LEAGUE_SOURCES[league.id])

/** Convertit une prévision précalculée en carte affichable. */
function fromPrediction(prediction, leagueId, sportId) {
  const date = new Date(prediction.kickoffISO)
  const valid = !Number.isNaN(date.getTime())
  const league = leagues.find((l) => l.id === leagueId)

  return {
    id: prediction.fixtureId,
    sport: prediction.sport || sportId || league?.sport || 'football',
    home: prediction.home,
    away: prediction.away,
    leagueId,
    leagueName: league?.name || prediction.leagueName || '',
    leagueBadge: null,
    homeBadge: null,
    awayBadge: null,
    kickoffISO: prediction.kickoffISO,
    kickoff: valid ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—',
    dayLabel: valid
      ? date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      : '—',
    venue: null,
    status: 'upcoming',
    score: null,
    odds: null,
    prediction,
  }
}

export default function Matches() {
  const navigate = useNavigate()
  const { add, has } = useBasket()

  const [mode, setMode] = useState('live')
  const [sportId, setSportId] = useState(DEFAULT_SPORT)
  const [leagueId, setLeagueId] = useState('epl')
  const [data, setData] = useState({ items: [], source: 'idle', error: null, generatedAt: null, cached: false })
  const [loading, setLoading] = useState(false)

  const sport = sportById(sportId)
  const liveSupported = supportsLiveFixtures(sportId)
  const effectiveMode = liveSupported ? mode : 'demo'

  const sportLeagues = useMemo(() => leagues.filter((l) => l.sport === sportId), [sportId])
  const liveLeagues = useMemo(() => connectedLeaguesFor(sportId), [sportId])
  const filterLeagues = effectiveMode === 'live' ? liveLeagues : sportLeagues

  const selectSport = (id) => {
    setSportId(id)
    setData({ items: [], source: 'idle', error: null, generatedAt: null, cached: false })
    const candidates = leagues.filter((l) => l.sport === id)
    const preferred =
      mode === 'live'
        ? candidates.find((l) => LEAGUE_SOURCES[l.id]) || candidates[0]
        : candidates[0]
    setLeagueId(preferred ? preferred.id : 'all')
  }

  /** Bascule en direct en s'assurant que la ligue courante est branchée. */
  const activateLive = () => {
    setMode('live')
    if (leagueId === 'all' || !LEAGUE_SOURCES[leagueId]) {
      const preferred = connectedLeaguesFor(sportId)[0]
      if (preferred) setLeagueId(preferred.id)
    }
  }

  const load = useCallback(
    async (force = false) => {
      if (!leagueId || leagueId === 'all') {
        setData({ items: [], source: 'idle', error: null, generatedAt: null, cached: false })
        setLoading(false)
        return
      }

      setLoading(true)

      // 1. Prévisions précalculées (fichier statique, aucun appel API)
      const previsions = await loadPrevisions({ force })
      const predictions = leaguePredictions(previsions, leagueId, sportId)
      if (predictions.length) {
        setData({
          items: predictions
            .filter((p) => !p.kickoffISO || new Date(p.kickoffISO) > Date.now() - 3 * 3600e3)
            .map((p) => fromPrediction(p, leagueId, sportId)),
          source: 'previsions',
          error: null,
          generatedAt: previsions.generatedAt,
          cached: false,
        })
        setLoading(false)
        return
      }

      // 2. Sinon, API en direct
      const result = await fetchLeagueFixtures(leagueId, { force })
      setData({
        items: (result.matches || []).map((match) => ({
          ...match,
          sport: match.sport || sportId,
        })),
        source: result.source,
        error: result.error,
        generatedAt: result.fetchedAt,
        cached: result.cached,
      })
      setLoading(false)
    },
    [leagueId, sportId],
  )

  useEffect(() => {
    if (effectiveMode !== 'live') return
    load(false)
  }, [effectiveMode, load])

  const sportDemoMatches = useMemo(
    () => demoMatches.filter((m) => m.sport === sportId && m.status !== 'finished'),
    [sportId],
  )

  const demoList = useMemo(
    () =>
      sportDemoMatches.filter((m) => leagueId === 'all' || m.leagueId === leagueId),
    [sportDemoMatches, leagueId],
  )

  const liveFailed =
    effectiveMode === 'live' && !loading && (Boolean(data.error) || data.items.length === 0)
  const fallbackMatches = liveFailed ? (demoList.length ? demoList : sportDemoMatches) : []
  const showFallback = fallbackMatches.length > 0

  const openAnalysis = (match) => {
    navigate('/dashboard/analyse', {
      state: {
        sport: match.sport || 'football',
        home: match.home,
        away: match.away,
        competition: leagues.find((l) => l.id === match.leagueId)?.name || 'Autre',
        stats: match.prediction?.inputStats || null,
      },
    })
  }

  const sourceLabel = SOURCE_LABEL[data.source] || 'Direct'
  const isLive = ['previsions', 'apisports', 'thesportsdb', 'openfootball'].includes(data.source)
  const age = ageInHours(data.generatedAt)

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-accent-red" />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
              Matchs à venir · {sport?.name || 'multi-sport'}
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Tous les matchs
          </h1>
          <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
            Calendriers réels et probabilités calculées à partir des résultats de la saison, sur
            les 5 sports. Sélectionnez un match pour lancer son analyse complète.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] ${
              data.error && effectiveMode === 'live'
                ? 'border-accent-gold/30 bg-accent-gold/10 text-accent-gold'
                : effectiveMode === 'live' && isLive
                  ? 'border-accent-green/30 bg-accent-green/10 text-accent-green'
                  : 'border-white/10 text-gray-400'
            }`}
          >
            {data.error && effectiveMode === 'live' ? (
              <WifiOff className="h-3 w-3" />
            ) : effectiveMode === 'live' && isLive ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <Radio className="h-3 w-3" />
            )}
            {effectiveMode === 'live' ? sourceLabel : 'Démo · cotes'}
            {effectiveMode === 'live' && data.source === 'previsions' && age !== null
              ? ` · ${age < 1 ? "moins d'1 h" : `${age} h`}`
              : ''}
            {effectiveMode === 'live' && data.cached && isLive ? ' · cache' : ''}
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

      {/* Sélecteur de sport */}
      <div className="mt-5">
        <SportSelector value={sportId} onChange={selectSport} />
      </div>

      {/* Bascule direct / démo */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-white/8 bg-white/[0.02] p-1">
          <button
            onClick={activateLive}
            disabled={liveLeagues.length === 0}
            title={
              liveLeagues.length === 0
                ? 'Aucun fournisseur branché pour ce sport'
                : 'Calendriers réels'
            }
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] transition ${
              effectiveMode === 'live' ? 'bg-accent-red text-white' : 'text-gray-400'
            } ${liveLeagues.length === 0 ? 'cursor-not-allowed opacity-40' : ''}`}
          >
            <Wifi className="h-3 w-3" /> Données réelles
          </button>
          <button
            onClick={() => setMode('demo')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] transition ${
              effectiveMode === 'demo' ? 'bg-accent-red text-white' : 'text-gray-400'
            }`}
          >
            <Radio className="h-3 w-3" /> Démo (avec cotes)
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Filter className="h-3.5 w-3.5 flex-shrink-0 text-gray-600" />
          {[
            ...(effectiveMode === 'demo' ? [{ id: 'all', name: 'Toutes' }] : []),
            ...filterLeagues,
          ].map((l) => (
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

      {/* Aucun fournisseur branché pour ce sport */}
      {effectiveMode === 'live' && liveLeagues.length === 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[0.72rem] leading-relaxed text-gray-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-gold" />
          <span>
            Aucune compétition {sport?.name.toLowerCase()} n'est branchée sur un fournisseur.
            Utilisez le mode démo ou configurez APISPORTS_KEY.
          </span>
        </div>
      )}

      {/* Messages */}
      {effectiveMode === 'live' && !data.error && data.items.length > 0 && (
        <p className="mt-3 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-600">
          {data.items.length} matchs ·{' '}
          {data.source === 'previsions'
            ? 'probabilités calculées depuis les résultats de la saison'
            : 'calendrier réel · cotes non fournies par ces API'}
        </p>
      )}

      {data.error && effectiveMode === 'live' && !showFallback && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.06] p-3 text-[0.74rem] leading-relaxed text-gray-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-gold" />
          <span>
            Données indisponibles ({data.error}). Vérifiez votre connexion, ou passez en mode démo
            pour continuer à tester avec les cotes.
          </span>
        </div>
      )}

      {/* Liste */}
      {effectiveMode === 'live' ? (
        loading ? (
          <div className="mt-5 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card h-[110px] animate-pulse bg-white/[0.02]" />
            ))}
          </div>
        ) : showFallback ? (
          <>
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.06] p-3 text-[0.72rem] leading-relaxed text-gray-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-gold" />
              <span>
                Direct indisponible pour {sport?.name.toLowerCase()}
                {data.error ? ` (${data.error})` : ''} — affichage des matchs de démonstration.
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {fallbackMatches.map((m) => (
                <DemoMatchCard
                  key={m.id}
                  match={m}
                  add={add}
                  has={has}
                  onAnalyse={() => openAnalysis(m)}
                />
              ))}
            </div>
          </>
        ) : data.items.length === 0 ? (
          <p className="mt-8 text-center text-sm text-gray-500">
            Aucun match à venir pour cette compétition. Essayez une autre ligue.
          </p>
        ) : (
          <div className="mt-5 space-y-2.5">
            {data.items.map((m) => (
              <FixtureCard key={m.id} match={m} onAnalyse={() => openAnalysis(m)} />
            ))}
          </div>
        )
      ) : (
        <div className="mt-5 space-y-2.5">
          {demoList.map((m) => (
            <DemoMatchCard key={m.id} match={m} add={add} has={has} onAnalyse={() => openAnalysis(m)} />
          ))}
          {demoList.length === 0 && (
            <p className="mt-8 text-center text-sm text-gray-500">
              Aucun match de démonstration pour cette compétition.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/* -------------------------------------------------- carte avec pronostics */

function FixtureCard({ match, onAnalyse }) {
  const league = leagues.find((l) => l.id === match.leagueId)
  const prediction = match.prediction
  const isFootballPrediction = (match.sport || prediction?.sport || 'football') === 'football'
  const expected = prediction?.expected || prediction?.expectedGoals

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
          {match.round && <span className="font-mono text-[0.52rem] text-gray-600">J{match.round}</span>}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-500">
            {match.dayLabel}
          </span>
          <span className="font-mono text-[0.62rem] font-bold text-white">{match.kickoff}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="min-w-[180px] flex-1 space-y-1.5">
          <div className="flex items-center gap-2">
            <TeamCrest name={match.home} src={match.homeBadge} size={20} />
            <span className="truncate text-[0.84rem] font-semibold text-white">{match.home}</span>
          </div>
          <div className="flex items-center gap-2">
            <TeamCrest name={match.away} src={match.awayBadge} size={20} />
            <span className="truncate text-[0.84rem] font-semibold text-white">{match.away}</span>
          </div>
        </div>

        {prediction ? (
          <div className="flex items-center gap-2">
            <div className="flex h-9 overflow-hidden rounded-md border border-white/8">
              {[
                { k: '1', p: prediction.probs.home, color: '#2ECC71' },
                ...(prediction.probs.draw > 0.01
                  ? [{ k: 'N', p: prediction.probs.draw, color: '#F2B01E' }]
                  : []),
                { k: '2', p: prediction.probs.away, color: '#E53935' },
              ].map((o) => (
                <div
                  key={o.k}
                  className="flex w-12 flex-col items-center justify-center"
                  style={{ background: `${o.color}18` }}
                  title={`${o.k} : ${(o.p * 100).toFixed(1)} %`}
                >
                  <span className="font-mono text-[0.5rem]" style={{ color: o.color }}>
                    {o.k}
                  </span>
                  <span className="font-mono text-[0.68rem] font-bold text-white">
                    {Math.round(o.p * 100)}
                  </span>
                </div>
              ))}
            </div>

            <div className="hidden flex-col items-end sm:flex">
              <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
                {isFootballPrediction ? '+2,5 buts' : expected?.label || 'Projection'}
              </span>
              <span className="font-mono text-[0.7rem] font-bold text-gray-300">
                {isFootballPrediction
                  ? `${Math.round((prediction.probs.over25 || 0) * 100)} %`
                  : expected
                    ? `${frNumber(expected.total, 1)} ${expected.unit}`
                    : '—'}
              </span>
            </div>

            <div className="flex flex-col items-end">
              <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
                conf.
              </span>
              <span
                className="font-mono text-[0.7rem] font-bold"
                style={{
                  color:
                    prediction.confidence >= 55
                      ? '#2ECC71'
                      : prediction.confidence >= 40
                        ? '#F2B01E'
                        : '#8A8FA0',
                }}
              >
                {prediction.confidence}
              </span>
            </div>
          </div>
        ) : (
          match.venue && (
            <div className="hidden items-center gap-1.5 font-mono text-[0.55rem] text-gray-500 sm:flex">
              <MapPin className="h-3 w-3" />
              <span className="max-w-[140px] truncate">{match.venue}</span>
            </div>
          )
        )}

        <button
          onClick={onAnalyse}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-red transition hover:bg-accent-red/10"
        >
          <Calculator className="h-3 w-3" /> Analyser
        </button>
      </div>

      {prediction?.teamStats && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.05] bg-black/20 px-4 py-1.5 font-mono text-[0.5rem] uppercase tracking-[0.08em] text-gray-600">
          <span>
            {prediction.teamStats.home.played} matchs joués · forme {prediction.teamStats.home.last5.join('')}
          </span>
          <span className="text-gray-700">vs</span>
          <span>
            {prediction.teamStats.away.played} matchs · forme {prediction.teamStats.away.last5.join('')}
          </span>
          <span className="ml-auto flex items-center gap-1 text-accent-red/70">
            <Sparkles className="h-2.5 w-2.5" /> Poisson sur stats réelles
          </span>
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------- carte « démo » */

/** Une sélection par marché distinct (évite de répéter 1/N/2 côte à côte). */
function distinctMarkets(match, limit = 3) {
  const seen = new Set()
  const out = []
  for (const market of match.markets || []) {
    if (seen.has(market.market)) continue
    seen.add(market.market)
    out.push(market)
    if (out.length >= limit) break
  }
  return out
}

function DemoMatchCard({ match, add, has, onAnalyse }) {
  const league = leagues.find((l) => l.id === match.leagueId)
  const isFootball = match.sport === 'football' && Boolean(match.odds)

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

        {isFootball ? (
          <>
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
          </>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {distinctMarkets(match).map((market) => {
              const id = `${match.id}-${market.market}`
              const active = has(id)
              return (
                <button
                  key={id}
                  onClick={() =>
                    add({
                      matchId: match.id,
                      market: market.market,
                      selection: market.selection,
                      odds: market.odds,
                      home: match.home,
                      away: match.away,
                      kickoff: match.kickoff,
                    })
                  }
                  className={`flex max-w-[190px] flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition ${
                    active
                      ? 'border-accent-green/50 bg-accent-green/10'
                      : 'border-white/8 bg-white/[0.02] hover:border-accent-red/40'
                  }`}
                  title={`${market.market} — ${market.selection}`}
                >
                  <span className="w-full truncate font-mono text-[0.5rem] uppercase tracking-[0.06em] text-gray-500">
                    {market.market}
                  </span>
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-[0.66rem] text-gray-300">{market.selection}</span>
                    <span className="font-mono text-[0.7rem] font-bold text-white">
                      {frNumber(market.odds)}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        )}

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
          title="Analyser ce match"
          className="rounded-lg border border-white/10 p-2 text-gray-400 transition hover:text-white"
        >
          <Calculator className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

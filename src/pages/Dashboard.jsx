import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Calculator, Flame, Lock, RefreshCw, Search, Sparkles, TrendingUp } from 'lucide-react'
import { matchById } from '../data/matches'
import { DEFAULT_SPORT, SPORTS, sportById } from '../data/sports'
import { useAuth } from '../lib/auth'
import { hasFullAccess } from '../lib/supabase'
import { loadPrevisions } from '../lib/previsions'
import { useBasket } from '../lib/basket'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { syncSingleSurePickLifecycle } from '../lib/singleSurePick'
import LaMontanteCard from '../components/LaMontanteCard'
import { generateDailyCombos } from '../lib/dailyCombos'
import { buildLiveDynamicHistory, marketWeightsFromHistory, summarizeHistory } from '../lib/comboHistory'
import { analyzeWorldMatch } from '../lib/strategyBoard'
import { normalizeTeamName } from '../lib/predictions'
import CouponCard from '../components/CouponCard'
import SportBackdrop from '../components/SportBackdrop'
import SportSelector from '../components/SportSelector'
import { Button, LiveDot } from '../components/ui'

/** Nombre minimal de combinés terminés avant d'afficher un taux de réussite. */
const MIN_SETTLED = 30

const TABS = [
  { id: 'all', label: 'Tous' },
  { id: 'safe-duo', label: 'SAFE DUO' },
  { id: 'equilibre-trio', label: 'ÉQUILIBRE TRIO' },
  { id: 'value-pick', label: 'VALUE PICK' },
]

/** Aplatit les prévisions du fichier et déduplique les matchs. */
function predictionsFromPrevisions(previsions) {
  const bySport = Object.fromEntries(SPORTS.map((sport) => [sport.id, []]))
  for (const sport of SPORTS) {
    const block = previsions?.bySport?.[sport.id]
    if (!block?.leagues) continue
    for (const league of Object.values(block.leagues)) {
      for (const fixture of league?.fixtures || []) {
        if (fixture?.home && fixture?.away) bySport[sport.id].push(fixture)
      }
    }
  }
  return bySport
}

function mergeWorldFootball(bySport, worldMatches) {
  const football = bySport.football || []
  const seen = new Set(
    football.map(
      (prediction) =>
        `${normalizeTeamName(prediction.home)}|${normalizeTeamName(prediction.away)}|${String(
          prediction.kickoffISO || '',
        ).slice(0, 10)}`,
    ),
  )
  const added = []
  for (const match of worldMatches || []) {
    if (match.sport !== 'football' || match.status === 'finished') continue
    if (match.kickoffISO && new Date(match.kickoffISO).getTime() <= Date.now()) continue
    if (added.length >= 60) break
    const key = `${normalizeTeamName(match.home)}|${normalizeTeamName(match.away)}|${String(
      match.kickoffISO || '',
    ).slice(0, 10)}`
    if (seen.has(key)) continue
    seen.add(key)
    const analysis = analyzeWorldMatch(match)
    if (analysis?.prediction) added.push(analysis.prediction)
  }
  return { ...bySport, football: [...football, ...added] }
}

/** Convertit les prévisions (5 disciplines) en matchs exploitables par LA MONTANTE. */
function montanteMatchesFromPredictions(bySport) {
  const seen = new Set()
  const out = []
  for (const [sport, predictions] of Object.entries(bySport || {})) {
    for (const prediction of predictions || []) {
      if (!prediction?.home || !prediction?.away) continue
      const id = prediction.fixtureId || prediction.id || `${sport}-${prediction.home}-${prediction.away}`
      if (seen.has(id)) continue
      seen.add(id)
      out.push({
        id,
        sport: prediction.sport || sport,
        home: prediction.home,
        away: prediction.away,
        leagueName: prediction.leagueName || '',
        competition: prediction.leagueName || '',
        kickoffISO: prediction.kickoffISO,
        status: prediction.status || 'upcoming',
        prediction,
      })
    }
  }
  return out
}

export default function Dashboard() {
  const { user } = useAuth()
  const { add: addToBasket } = useBasket()
  const {
    matches: worldMatches,
    lastUpdatedAt,
    isRefreshing,
    reload: reloadWorld,
  } = useWorldMatches({ days: 3, includeYesterday: true })
  const [sportId, setSportId] = useState(DEFAULT_SPORT)
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  // Repli instantané sur les combinés statiques, remplacés dès que le fichier
  // du jour (`previsions.json`) expose les combinés générés.
  const [catalog, setCatalog] = useState([])
  const [montante, setMontante] = useState({
    loading: true,
    activePick: null,
    history: [],
    stats: null,
  })
  const [refreshing, setRefreshing] = useState(false)
  // Bilan réel des combinés archivés (aucun chiffre affiché sous MIN_SETTLED résultats).
  const [historySummary, setHistorySummary] = useState(null)
  const [lastRefresh, setLastRefresh] = useState(null)

  const loadMontante = async (matches = []) => {
    setMontante((current) => ({ ...current, loading: true }))
    try {
      const next = await syncSingleSurePickLifecycle(matches || [])
      setMontante({ ...next, loading: false })
    } catch {
      setMontante((current) => ({ ...current, loading: false }))
    }
  }

  const refreshCatalog = async ({ force = false } = {}) => {
    setRefreshing(true)
    try {
      const [previsionsResult, historyResult] = await Promise.allSettled([
        loadPrevisions({ force }),
        fetch('/data/history.json', { cache: 'no-cache' }).then((response) =>
          response.ok ? response.json() : { combos: [] },
        ),
      ])
      const previsions = previsionsResult.status === 'fulfilled' ? previsionsResult.value : null
      // Le hook useWorldMatches fournit J-1 + J + J+1 et se rafraîchit seul
      // toutes les 45 s (plus de polling dupliqué dans Dashboard).
      const nextWorldMatches = worldMatches || []
      const historyData =
        historyResult.status === 'fulfilled' ? historyResult.value : { combos: [] }
      const marketWeights = marketWeightsFromHistory(historyData?.combos || [])
      setHistorySummary(summarizeHistory(historyData?.combos || []))

      const bySport = previsions ? predictionsFromPrevisions(previsions) : predictionsFromPrevisions(null)
      const merged = mergeWorldFootball(bySport, nextWorldMatches)
      // Plus aucun remplissage statique : seuls les formats réellement qualifiés
      // par les matchs du jour sont publiés (3 formats courts par discipline).
      const generated = generateDailyCombos(merged, [], { marketWeights })
      // Mise à jour immédiate des combinés du jour dès qu'un match passe à
      // finished (scores J-1/J fusionnés par useWorldMatches).
      let evaluated = generated
      try {
        const liveHistory = buildLiveDynamicHistory({
          archivedCombos: historyData?.combos || [],
          todayCombos: generated,
          userCombos: [],
          finishedMatches: nextWorldMatches.filter((match) => match.status === 'finished'),
        })
        const byId = new Map(
          (liveHistory.combos || [])
            .filter((combo) => generated.some((item) => item.id === combo.id))
            .map((combo) => [combo.id, combo]),
        )
        evaluated = generated.map((combo) => byId.get(combo.id) || combo)
      } catch {
        evaluated = generated
      }
      setCatalog(evaluated)
      await loadMontante([
        ...nextWorldMatches,
        ...montanteMatchesFromPredictions(merged),
      ])
      setLastRefresh(new Date())
    } catch {
      /* conserve le catalogue courant */
    } finally {
      setRefreshing(false)
    }
  }

  const refreshAll = async () => {
    await Promise.all([reloadWorld(), refreshCatalog({ force: true })])
  }

  // Initial + à chaque mise à jour automatique du hook (45 s, retour d'onglet,
  // focus) : le catalogue, les combinés et LA MONTANTE sont recalculés.
  useEffect(() => {
    refreshCatalog()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastUpdatedAt])

  const hasAccess = hasFullAccess(user)
  const sport = sportById(sportId)

  const sportCombos = useMemo(
    () => catalog.filter((c) => c.sport === sportId),
    [catalog, sportId],
  )

  const filtered = useMemo(() => {
    let list = sportCombos
    if (tab !== 'all') list = list.filter((c) => c.styleKey === tab)

    if (query.trim()) {
      const q = query.toLowerCase()
      list = list.filter((c) => {
        if (c.label.toLowerCase().includes(q)) return true
        return c.picks.some((pick) => {
          const match = matchById(pick.matchId)
          const home = (match?.home || pick.home || '').toLowerCase()
          const away = (match?.away || pick.away || '').toLowerCase()
          return home.includes(q) || away.includes(q)
        })
      })
    }
    return list
  }, [sportCombos, tab, query])

  const today = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div className="mx-auto max-w-6xl">
      <SportBackdrop sport={sportId} />
      {/* En-tête */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <LiveDot />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
              Combinés du jour
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Salut {user?.name || 'toi'} 👋
          </h1>
          <p className="mt-1 text-[0.8rem] capitalize text-gray-500">
            {today} · {sport ? sport.name : 'multi-sport'} · mise à jour 02:00 UTC
            {lastRefresh
              ? ` · actualisé à ${lastRefresh.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={refreshAll}
            disabled={refreshing || isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-accent-gold/30 bg-accent-gold/[0.06] px-3 py-2.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold transition hover:bg-accent-gold/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing || isRefreshing ? 'animate-spin' : ''}`} />
            Actualiser les pronostics
          </button>
          <Link
            to="/dashboard/historique"
            className="rounded-xl border border-white/10 px-3 py-2.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-400 hover:text-white"
          >
            Historique & Résultats
          </Link>
          <div className="rounded-xl border border-white/8 bg-white/[0.02] px-4 py-2.5">
            <div className="font-mono text-[0.52rem] uppercase tracking-[0.14em] text-gray-500">
              Combinés
            </div>
            <div className="font-archivo text-lg font-black leading-tight text-white">
              {sportCombos.length}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-white/[0.02] px-4 py-2.5">
            <div className="font-mono text-[0.52rem] uppercase tracking-[0.14em] text-gray-500">
              Réussite 30j
            </div>
            <div className="flex items-center gap-1 font-archivo text-lg font-black leading-tight text-accent-green">
              {historySummary && historySummary.won + historySummary.lost >= MIN_SETTLED ? (
                <>
                  {historySummary.winRate}% <TrendingUp className="h-3 w-3" />
                </>
              ) : (
                <span className="text-sm font-semibold text-gray-400">Bilan en cours</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* LA MONTANTE — module phare */}
      <div className="mt-5">
        <LaMontanteCard
          state={montante}
          loading={montante.loading}
          onRefresh={refreshAll}
          lastUpdatedAt={lastUpdatedAt}
          onAdd={(pick) =>
            pick &&
            addToBasket({
              matchId: pick.matchId || pick.match_id,
              market: pick.market,
              selection: pick.selection,
              odds: pick.odds,
              probability: pick.probability,
              confidence: pick.confidence,
              home: pick.homeTeam || pick.home_team || pick.home,
              away: pick.awayTeam || pick.away_team || pick.away,
              kickoff: pick.kickoffISO || pick.kickoff_iso || pick.kickoff || '—',
              competition: pick.competition,
            })
          }
        />
      </div>

      {/* Sélecteur de sport */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
            Sport · {SPORTS.length} disciplines
          </span>
          <span className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
            3 formats haute précision max / sport · zéro remplissage forcé
          </span>
        </div>
        <SportSelector value={sportId} onChange={setSportId} />
      </div>

      {/* Bandeau abonnement */}
      {!hasAccess && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-red/20 bg-accent-red/[0.05] px-4 py-3">
          <div className="flex items-center gap-2 text-[0.78rem] text-gray-300">
            <Lock className="h-4 w-4 text-accent-red" />
            Accès limité : les 2 premiers combinés sont visibles.
          </div>
          <Button to="/abonnement" className="!px-4 !py-2 !text-[0.75rem]">
            Débloquer tout <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Accès analyseur */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-accent-red/20 bg-gradient-to-r from-accent-red/[0.07] to-transparent p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-red/12">
            <Calculator className="h-4 w-4 text-accent-red" />
          </div>
          <div>
            <div className="font-archivo text-[0.9rem] font-bold text-white">Analyse par match</div>
            <p className="mt-0.5 max-w-lg text-[0.72rem] leading-relaxed text-gray-400">
              Probabilités 1N2, buts, fautes, tirs, corners et cartons pour n'importe quel match.
            </p>
          </div>
        </div>
        <Button to="/dashboard/analyse" variant="ghost" className="!px-4 !py-2 !text-[0.75rem]">
          <Calculator className="h-3.5 w-3.5 text-accent-red" /> Ouvrir l'analyseur
        </Button>
      </div>

      {/* Bandeau Combiné personnalisé */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/8 bg-gradient-to-r from-accent-red/[0.08] to-transparent p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-red/12">
            <Sparkles className="h-5 w-5 text-accent-red" />
          </div>
          <div>
            <div className="font-archivo text-[0.95rem] font-bold text-white">
              Combiné personnalisé
            </div>
            <p className="mt-0.5 max-w-md text-[0.72rem] text-gray-400">
              Génère un combiné sur mesure à partir de tes ligues et de ton profil de parieur.
            </p>
          </div>
        </div>
        <Button to="/dashboard/pronos" variant="ghost" className="!px-4 !py-2 !text-[0.75rem]">
          <Flame className="h-3.5 w-3.5 text-accent-red" /> Générer
        </Button>
      </div>

      {/* Filtres */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-white/8 bg-white/[0.02] p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] transition ${
                tab === t.id ? 'bg-accent-red text-dark-bg' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative ml-auto w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-600" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une équipe..."
            className="field !py-2 !pl-9 !text-[0.78rem]"
          />
        </div>
      </div>

      {/* Grille de combinés (colonnes masonry : pas de trous) */}
      <div className="mt-5 columns-1 gap-4 sm:columns-2 xl:columns-3">
        {filtered.map((combo, i) => {
          const locked = !hasAccess && i >= 2
          if (locked) {
            return (
              <div key={combo.id} className="relative mb-4 break-inside-avoid">
                <div className="pointer-events-none opacity-40 blur-[2px]">
                  <CouponCard combo={combo} locked />
                </div>
                <Link
                  to="/abonnement"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-dark-bg/40"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-accent-red/30 bg-dark-bg/90">
                    <Lock className="h-4 w-4 text-accent-red" />
                  </div>
                  <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-300">
                    Débloquer
                  </span>
                </Link>
              </div>
            )
          }
          return (
            <Link
              key={combo.id}
              to={`/combines/${combo.id}`}
              className="group mb-4 block break-inside-avoid"
            >
              <CouponCard
                combo={combo}
                className="transition group-hover:-translate-y-1 group-hover:border-accent-red/30"
              />
            </Link>
          )
        })}
      </div>

      {filtered.length === 0 && (
        <p className="mt-10 text-center text-sm text-gray-500">
          Aucun combiné ne correspond à ce sport et ce filtre.
        </p>
      )}

    </div>
  )
}

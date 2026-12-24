import { useEffect, useId, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, ChevronDown, Clock, Filter, RefreshCw, Send, Sparkles, Trash2, Trophy, X } from 'lucide-react'
import site from '../config/site'
import { useAuth } from '../lib/auth'
import { canSeeHistoryCombo } from '../lib/access'
import { hasFullAccess } from '../lib/supabase'
import { buildLiveDynamicHistory, isUnverifiedCombo, summarizeHistory } from '../lib/comboHistory'
import {
  filterHistoryCombos,
  historyRuleOptions,
  strategyRuleId,
  strategyRuleLabel,
} from '../lib/historyFilters'
import {
  auditHistoryWithAI,
  recordPostMatchLesson,
  recordPostMatchLessonWithAI,
} from '../lib/aiAdvisor'
import { fetchUserAnalyses } from '../lib/analysisStorage'
import { isCurrentDailyCombo, loadHistory, loadPrevisions } from '../lib/previsions'
import { loadSingleSurePickState, syncSingleSurePickLifecycle } from '../lib/singleSurePick'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { shortMarketName, displayLabel } from '../lib/marketLabels'
import LaMontanteCard from '../components/LaMontanteCard'
import {
  autoVerifyPendingCombos,
  deleteUserCombo,
  fetchUserCombos,
  updateUserComboStatus,
} from '../lib/comboStorage'
import { SPORTS, sportById } from '../data/sports'
import { Badge } from '../components/ui'
import TicketMatchRow from '../components/TicketMatchRow'
import { frNumber } from '../lib/format'
import { competitionOf } from '../lib/pickCompetition.js'

const STATUS_TABS = [
  { id: 'all', label: 'Tous' },
  { id: 'won', label: 'Gagnés ✅' },
  { id: 'lost', label: 'Perdus ❌' },
  { id: 'pending', label: 'En cours ⏳' },
  { id: 'analyses', label: 'Mes Analyses' },
  { id: 'montante', label: "Suivi Dôni Dôni" },
]

export default function History({ embedded = false }) {
  const { user } = useAuth()
  const hasAccess = hasFullAccess(user)
  const {
    matches: worldMatches,
    lastUpdatedAt,
    isRefreshing,
    error: worldErrorHook,
    reload: reloadWorld,
  } = useWorldMatches({ days: 3, includeYesterday: true })
  const [searchParams] = useSearchParams()
  const [history, setHistory] = useState({ combos: [], generatedAt: null, loading: true })
  const [status, setStatus] = useState(() => {
    const tab = searchParams.get('tab')
    if (tab === 'montante' || tab === 'analyses') return tab
    return 'all'
  })
  const [sport, setSport] = useState(
    searchParams.get('sport') === 'strategie-1xbet' ? 'strategie-1xbet' : 'all',
  )
  const [ruleFilter, setRuleFilter] = useState('all')
  const [date, setDate] = useState('all')
  const [audit, setAudit] = useState({ open: false, loading: false, data: null, error: null })
  const [actionError, setActionError] = useState(null)
  const [verification, setVerification] = useState({ checking: false, updated: 0, error: null })
  const [refreshKey, setRefreshKey] = useState(0)
  const [analyses, setAnalyses] = useState({ list: [], loading: true, error: null })
  const [montante, setMontante] = useState({ loading: true, activePick: null, history: [], stats: null })

  useEffect(() => {
    let alive = true
    const loadDynamic = async () => {
      setVerification((current) => ({ ...current, checking: true, updated: 0, error: null }))
      const [historyResult, userResult, previsionsResult, analysesResult, montanteResult] =
        await Promise.allSettled([
        loadHistory(),
        fetchUserCombos(user?.id),
        loadPrevisions(),
        fetchUserAnalyses(user?.id, { limit: 50 }),
        loadSingleSurePickState(),
      ])
      if (!alive) return
      const data = historyResult.status === 'fulfilled' ? historyResult.value : { combos: [] }
      const userCombos = userResult.status === 'fulfilled' ? userResult.value : []
      const previsions = previsionsResult.status === 'fulfilled' ? previsionsResult.value : null
      const todayCombos = Array.isArray(previsions?.combos)
        ? previsions.combos.filter(isCurrentDailyCombo)
        : []
      const finishedMatches = (worldMatches || []).filter((match) => match?.status === 'finished')
      const worldError = Boolean(worldErrorHook)
      const analysisList =
        analysesResult.status === 'fulfilled' && Array.isArray(analysesResult.value)
          ? analysesResult.value
          : []
      let montanteState =
        montanteResult.status === 'fulfilled' && montanteResult.value
          ? montanteResult.value
          : { activePick: null, history: [] }
      if (Array.isArray(worldMatches) && worldMatches.length) {
        try {
          montanteState = await syncSingleSurePickLifecycle(worldMatches, {
            state: montanteState,
          })
        } catch {
          /* conserve l'état local/cloud chargé */
        }
      }
      setMontante({ ...montanteState, loading: false })
      setAnalyses({
        list: analysisList,
        loading: false,
        error:
          analysesResult.status === 'rejected'
            ? 'Analyses synchronisées momentanément indisponibles.'
            : null,
      })

      // Historique dynamique : archives + combinés du jour + tickets personnels,
      // évalués immédiatement sur les matchs terminés.
      const live = buildLiveDynamicHistory({
        archivedCombos: data?.combos || [],
        todayCombos,
        userCombos,
        finishedMatches,
        persistUserCombo: (combo) => {
          updateUserComboStatus(combo.id, { status: combo.status, picks: combo.picks }).catch(
            () => {},
          )
        },
        recordLesson: (lesson) => {
          recordPostMatchLesson({ combo: lesson.combo, outcome: lesson.outcome }).catch(() => {})
        },
      })
      setHistory({
        combos: live.combos,
        generatedAt: live.generatedAt || data?.generatedAt || null,
        loading: false,
      })
      setVerification({
        checking: false,
        updated: live.changedCombos.length,
        error: worldError ? 'Scores en direct momentanément indisponibles.' : null,
      })
    }
    loadDynamic()
    return () => {
      alive = false
    }
  }, [user?.id, refreshKey, lastUpdatedAt])

  useEffect(() => {
    if (searchParams.get('sport') === 'strategie-1xbet') setSport('strategie-1xbet')
    const tab = searchParams.get('tab')
    if (tab === 'montante' || tab === 'analyses') setStatus(tab)
  }, [searchParams])

  useEffect(() => {
    if (sport !== 'strategie-1xbet') setRuleFilter('all')
  }, [sport])

  const strategyCombos = useMemo(
    () => history.combos.filter((combo) => combo.sport === 'strategie-1xbet'),
    [history.combos],
  )
  const strategyRules = useMemo(() => historyRuleOptions(strategyCombos), [strategyCombos])
  const summary = useMemo(() => {
    const scoped =
      sport === 'strategie-1xbet'
        ? strategyCombos.filter(
            (combo) => ruleFilter === 'all' || strategyRuleId(combo) === ruleFilter,
          )
        : history.combos
    return summarizeHistory(scoped)
  }, [history.combos, strategyCombos, sport, ruleFilter])
  const dates = useMemo(
    () => [...new Set(history.combos.map((combo) => combo.date).filter(Boolean))].sort().reverse(),
    [history.combos],
  )
  const filtered = useMemo(
    () =>
      filterHistoryCombos(history.combos, {
        status,
        sport,
        rule: ruleFilter,
        date,
      }),
    [history.combos, status, sport, ruleFilter, date],
  )

  const runAudit = async () => {
    if (audit.loading) return
    if (audit.open) {
      setAudit((current) => ({ ...current, open: false }))
      return
    }
    if (audit.data) {
      setAudit((current) => ({ ...current, open: true }))
      return
    }
    setAudit({ open: true, loading: true, data: null, error: null })
    try {
      const data = await auditHistoryWithAI(summary, filtered.slice(0, 10), user?.id)
      setAudit({ open: true, loading: false, data, error: null })
    } catch (error) {
      setAudit({
        open: true,
        loading: false,
        data: null,
        error: error?.message || 'Audit IA indisponible pour le moment.',
      })
    }
  }

  const changeUserComboStatus = async (combo, nextStatus) => {
    setActionError(null)
    try {
      const updated = await updateUserComboStatus(combo.id, { status: nextStatus })
      setHistory((current) => ({
        ...current,
        combos: current.combos.map((item) =>
          item.historyId === combo.historyId ? { ...item, ...updated } : item,
        ),
      }))
      if (['won', 'lost'].includes(nextStatus)) {
        recordPostMatchLessonWithAI({ combo: { ...combo, ...updated }, outcome: nextStatus }).catch(
          () => {},
        )
      }
    } catch (error) {
      setActionError(error?.message || 'Mise à jour du ticket impossible.')
    }
  }

  const removeUserCombo = async (combo) => {
    if (typeof window !== 'undefined' && !window.confirm('Supprimer ce ticket de votre historique ?')) {
      return
    }
    setActionError(null)
    try {
      await deleteUserCombo(combo.id)
      setHistory((current) => ({
        ...current,
        combos: current.combos.filter((item) => item.historyId !== combo.historyId),
      }))
    } catch (error) {
      setActionError(error?.message || 'Suppression du ticket impossible.')
    }
  }

  return (
    <div className={embedded ? '' : 'mx-auto max-w-5xl px-4 py-10 sm:px-6'}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-accent-gold" />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-gold">
              Historique & résultats vérifiés
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Les combinés, match par match
          </h1>
          <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
            Chaque sélection est vérifiée avec les scores finaux réels (mi-temps et temps
            réglementaire) issus d’ESPN et TheSportsDB.
          </p>
        </div>
        <button
          onClick={runAudit}
          disabled={audit.loading || history.combos.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-accent-gold/30 bg-accent-gold/[0.06] px-3.5 py-2.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-accent-gold transition hover:bg-accent-gold/10 disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {audit.loading ? 'Analyse IA…' : 'Bilan IA des résultats'}
          <ChevronDown
            className={`h-3 w-3 transition ${audit.open ? 'rotate-180' : ''}`}
          />
        </button>
        {!user && (
          <Link
            to="/login"
            className="rounded-xl border border-accent-red/30 bg-accent-red/[0.08] px-4 py-2.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-accent-red"
          >
            Découvrir les pronostics du jour — 2 combinés offerts
          </Link>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Combinés suivis" value={summary.total} />
        <Stat label="Gagnés" value={summary.won} color="text-accent-green" />
        <Stat label="Perdus" value={summary.lost} color="text-accent-red" />
        <Stat
          label="Taux de réussite"
          value={`${summary.winRate}%`}
          hint={`Cote moy. gagnante ${summary.avgWinningOdds || '—'}`}
          color="text-accent-gold"
        />
      </div>

      <a
        href={site.socials.find((item) => item.label === 'Telegram')?.href}
        target="_blank"
        rel="noreferrer"
        className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#229ED9]/30 bg-gradient-to-r from-[#229ED9]/[0.12] to-transparent px-4 py-3 transition hover:border-[#229ED9]/50"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#229ED9]/15">
            <Send className="h-4 w-4 text-[#4db8e8]" />
          </span>
          <div>
            <div className="font-archivo text-[0.82rem] font-bold text-white">
              Rejoins le canal Telegram
            </div>
            <p className="text-[0.66rem] text-gray-400">
              Alertes, analyses et bilans partagés — gratuit, sans engagement.
            </p>
          </div>
        </div>
        <span className="rounded-lg border border-[#229ED9]/35 bg-[#229ED9]/10 px-3 py-1.5 font-mono text-[0.52rem] uppercase tracking-wide text-[#7cc7ef]">
          Ouvrir Telegram
        </span>
      </a>

      {audit.open && (
        <div className="card mt-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent-gold" />
              <span className="font-archivo text-[0.86rem] font-bold text-white">
                Audit IA des performances
              </span>
              {audit.data?.provider && <Badge color="gold">{audit.data.provider}</Badge>}
            </div>
            <button
              onClick={() => setAudit((current) => ({ ...current, open: false }))}
              className="font-mono text-[0.52rem] uppercase text-gray-500 hover:text-white"
            >
              Fermer
            </button>
          </div>

          {audit.loading ? (
            <div className="mt-3 flex items-center gap-2 text-[0.72rem] text-gray-500">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-accent-gold" />
              L’IA analyse vos {summary.total} combinés et vos derniers résultats…
            </div>
          ) : audit.error ? (
            <p className="mt-3 text-[0.72rem] leading-relaxed text-accent-gold">
              {audit.error}
            </p>
          ) : audit.data ? (
            <div className="mt-3 space-y-2.5">
              {(audit.data.summary || audit.data.advice) && (
                <p className="text-[0.76rem] leading-relaxed text-gray-300">
                  {audit.data.summary}
                </p>
              )}
              {audit.data.strengths?.length > 0 && (
                <div>
                  <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-green">
                    Points forts
                  </div>
                  <ul className="mt-1 space-y-1">
                    {audit.data.strengths.map((item, index) => (
                      <li key={index} className="text-[0.72rem] leading-relaxed text-gray-400">
                        <span className="mr-1.5 text-accent-green">✓</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {audit.data.recurringMistakes?.length > 0 && (
                <div>
                  <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-red">
                    Erreurs récurrentes
                  </div>
                  <ul className="mt-1 space-y-1">
                    {audit.data.recurringMistakes.map((item, index) => (
                      <li key={index} className="text-[0.72rem] leading-relaxed text-gray-400">
                        <span className="mr-1.5 text-accent-red">!</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {audit.data.advice && (
                <div className="rounded-lg border border-accent-gold/20 bg-accent-gold/[0.04] p-2.5">
                  <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-gold">
                    Conseil d’ajustement
                  </div>
                  <p className="mt-1 text-[0.72rem] leading-relaxed text-gray-300">
                    {audit.data.advice}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatus(tab.id)}
              className={`rounded-full border px-3 py-1.5 font-mono text-[0.54rem] uppercase tracking-[0.08em] ${
                status === tab.id
                  ? 'border-accent-red/40 bg-accent-red/10 text-white'
                  : 'border-white/10 text-gray-500'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Filter className="ml-auto h-3.5 w-3.5 text-gray-600" />
        <select value={date} onChange={(e) => setDate(e.target.value)} className="field !py-1.5 !text-[0.68rem]">
          <option value="all">Toutes les dates</option>
          {dates.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
        <select value={sport} onChange={(e) => setSport(e.target.value)} className="field !py-1.5 !text-[0.68rem]">
          <option value="all">Tous les sports</option>
          {SPORTS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          <option value="strategie-1xbet">Stratégie 1xBet</option>
        </select>
        <button
          onClick={() => setSport('strategie-1xbet')}
          className={`rounded-full border px-3 py-1.5 font-mono text-[0.54rem] uppercase tracking-[0.08em] transition ${
            sport === 'strategie-1xbet'
              ? 'border-accent-gold/50 bg-accent-gold/10 text-accent-gold'
              : 'border-white/10 text-gray-400 hover:text-white'
          }`}
        >
          Stratégie 1xBet
        </button>
      </div>

      {sport === 'strategie-1xbet' && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {strategyRules.map((option) => (
            <button
              key={option.id}
              onClick={() => setRuleFilter(option.id)}
              className={`rounded-md border px-2.5 py-1.5 font-mono text-[0.52rem] uppercase tracking-wide transition ${
                ruleFilter === option.id
                  ? 'border-accent-gold/50 bg-accent-gold/10 text-white'
                  : 'border-white/8 text-gray-500 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}

      {sport === 'strategie-1xbet' && (
        <p className="mt-2 font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
          Bilan Stratégie 1xBet
          {ruleFilter !== 'all'
            ? ` · ${strategyRules.find((option) => option.id === ruleFilter)?.label || ''}`
            : ''}
          {' '}· {summary.total} combiné{summary.total > 1 ? 's' : ''} suivi
          {summary.total > 1 ? 's' : ''}
        </p>
      )}

      {actionError && (
        <p className="mt-3 text-[0.68rem] text-accent-gold">{actionError}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setRefreshKey((key) => key + 1)
            reloadWorld()
          }}
          disabled={verification.checking || isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/30 bg-accent-gold/[0.06] px-3 py-1.5 font-mono text-[0.54rem] uppercase tracking-wide text-accent-gold transition hover:bg-accent-gold/10 disabled:opacity-40"
        >
          <RefreshCw className={`h-3 w-3 ${verification.checking || isRefreshing ? 'animate-spin' : ''}`} />
          Actualiser les scores
        </button>
        <span className="font-mono text-[0.5rem] uppercase tracking-wide text-gray-600">
          Historique dynamique · archives + combinés du jour + tickets personnels
        </span>
      </div>

      {verification.checking && (
        <p className="mt-3 inline-flex items-center gap-1.5 font-mono text-[0.55rem] uppercase tracking-[0.08em] text-accent-gold">
          <Sparkles className="h-3 w-3 animate-pulse" />
          Vérification des scores en direct…
        </p>
      )}
      {!verification.checking && verification.updated > 0 && (
        <p className="mt-3 font-mono text-[0.55rem] uppercase tracking-[0.08em] text-accent-green">
          {verification.updated} ticket{verification.updated > 1 ? 's' : ''} mis à jour
          automatiquement
        </p>
      )}
      {!verification.checking && verification.error && (
        <p className="mt-3 text-[0.62rem] text-gray-500">
          Vérification automatique indisponible — les boutons manuels restent disponibles.
        </p>
      )}

      {status === 'montante' ? (
        <div className="mt-5">
          <LaMontanteCard
            historyOnly
            state={
              hasAccess
                ? montante
                : { ...montante, activePick: null, history: (montante.history || []).filter((item) => ['won', 'lost'].includes(item.status)) }
            }
            loading={montante.loading}
            lastUpdatedAt={lastUpdatedAt}
          />
        </div>
      ) : status === 'analyses' ? (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
              Mes Analyses · {analyses.list.length} analyse{analyses.list.length > 1 ? 's' : ''}
            </p>
            {analyses.error && (
              <span className="text-[0.62rem] text-accent-gold">{analyses.error}</span>
            )}
          </div>
          {analyses.loading ? (
            <p className="mt-6 text-center text-[0.8rem] text-gray-500">
              Chargement de vos analyses synchronisées…
            </p>
          ) : analyses.list.length === 0 ? (
            <div className="card mt-4 p-8 text-center text-[0.8rem] text-gray-500">
              Aucune analyse individuelle synchronisée pour le moment.
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {analyses.list.map((analysis) => (
                <AnalysisHistoryRow key={analysis.match_key || analysis.id} analysis={analysis} />
              ))}
            </div>
          )}
        </div>
      ) : history.loading ? (
        <p className="mt-8 text-center text-[0.8rem] text-gray-500">Chargement de l’historique…</p>
      ) : filtered.length === 0 ? (
        <div className="card mt-6 p-8 text-center text-[0.8rem] text-gray-500">
          Aucun combiné archivé pour ces filtres.
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {filtered.map((combo) => (
            <HistoryCombo
              key={combo.historyId || `${combo.date}-${combo.id}`}
              combo={combo}
              locked={!canSeeHistoryCombo(combo, hasAccess)}
              onStatus={changeUserComboStatus}
              onDelete={removeUserCombo}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, hint, color = 'text-white' }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
      <div className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
        {label}
      </div>
      <div className={`mt-1 font-archivo text-xl font-black ${color}`}>{value}</div>
      {hint && <div className="font-mono text-[0.48rem] text-gray-600">{hint}</div>}
    </div>
  )
}

function HistoryCombo({ combo, locked, onStatus, onDelete }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const count = combo.picks?.length || 0
  const sport = sportById(combo.sport)
  const isUserCombo = combo.isUserCombo === true
  const isStrategy = combo.sport === 'strategie-1xbet'
  const badge =
    combo.status === 'won'
      ? { color: 'green', label: 'GAGNÉ', icon: Check }
      : combo.status === 'lost'
        ? { color: 'red', label: 'PERDU', icon: X }
        : isUnverifiedCombo(combo)
          ? { color: 'muted', label: 'NON VÉRIFIÉ', icon: Clock }
          : { color: 'gold', label: 'EN COURS', icon: Clock }
  const Icon = badge.icon
  const pickEvaluations = (combo.picks || []).map((pick) => ({
    pick,
    evaluation:
      pick.evaluation ||
      (['won', 'lost'].includes(pick.status) ? { status: pick.status } : { status: 'pending' }),
  }))
  const evaluatedPicks = pickEvaluations.filter(({ evaluation }) =>
    ['won', 'lost'].includes(evaluation.status),
  )
  const wonPicks = evaluatedPicks.filter(({ evaluation }) => evaluation.status === 'won').length
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-archivo text-[0.85rem] font-bold text-white">{displayLabel(combo.label)}</span>
          <span className="text-[0.65rem] text-gray-500">
            {sport?.emoji || (isStrategy ? '🎯' : '')} {combo.date}
          </span>
          <Badge color={badge.color}>
            <Icon className="h-2.5 w-2.5" /> {badge.label}
          </Badge>
          {isStrategy && <Badge color="muted">{strategyRuleLabel(combo)}</Badge>}
          {isUserCombo && <Badge color="muted">Mon ticket IA</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[0.75rem] font-bold text-accent-green">
            {locked ? '??' : frNumber(combo.totalOdds)}
          </span>
          {isUserCombo && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                onClick={() => onStatus?.(combo, 'won')}
                title="Marquer ce ticket comme gagné"
                className="rounded border border-accent-green/25 px-1.5 py-0.5 font-mono text-[0.46rem] uppercase tracking-wide text-accent-green transition hover:bg-accent-green/10"
              >
                Gagné
              </button>
              <button
                onClick={() => onStatus?.(combo, 'lost')}
                title="Marquer ce ticket comme perdu"
                className="rounded border border-accent-red/25 px-1.5 py-0.5 font-mono text-[0.46rem] uppercase tracking-wide text-accent-red transition hover:bg-accent-red/10"
              >
                Perdu
              </button>
              <button
                onClick={() => onDelete?.(combo)}
                title="Supprimer ce ticket de l’historique"
                className="inline-flex items-center gap-0.5 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[0.46rem] uppercase tracking-wide text-gray-400 transition hover:border-accent-red/30 hover:text-accent-red"
              >
                <Trash2 className="h-2.5 w-2.5" /> Supprimer
              </button>
            </div>
          )}
        </div>
      </div>
      {count > 0 && (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-2 text-left text-[0.85rem] font-medium text-gray-200 transition hover:bg-white/[0.03]"
        >
          <span>
            {open ? 'Masquer' : 'Voir'} {count > 1 ? `les ${count} sélections` : 'la sélection'}
            {evaluatedPicks.length > 0 && (
              <span className="ml-2 font-normal text-gray-400">
                {wonPicks} sur {evaluatedPicks.length} validée{wonPicks > 1 ? 's' : ''}
              </span>
            )}
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-accent-gold transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}
      {open && (
        <div id={panelId} className="border-t border-white/[0.06]">
          {evaluatedPicks.length > 0 && (
            <div
              className="border-b border-white/[0.04] px-4 py-2.5"
              data-market-breakdown="true"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
                  Bilan détaillé par marché
                </span>
                <span className="font-mono text-[0.58rem] font-bold text-accent-green">
                  {wonPicks} / {evaluatedPicks.length} marchés validés
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {evaluatedPicks.map(({ pick, evaluation }, index) => {
                  const won = evaluation.status === 'won'
                  return (
                    <span
                      key={`${pick.matchId || 'match'}-${pick.market || index}-${index}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[0.46rem] uppercase tracking-wide ${
                        won
                          ? 'border-accent-green/30 bg-accent-green/[0.06] text-accent-green'
                          : 'border-accent-red/30 bg-accent-red/[0.06] text-accent-red'
                      }`}
                      title={evaluation.detail || ''}
                    >
                      {won ? '✓' : '✗'}{' '}
                      {shortMarketName(pick.marketLabel || pick.market || 'Marché')}
                    </span>
                  )
                })}
              </div>
            </div>
          )}
                {isUserCombo && combo.aiAdvice && (
            <div className="border-b border-white/[0.04] px-4 py-1.5 text-[0.62rem] leading-relaxed text-gray-500">
              <Sparkles className="mr-1 inline h-2.5 w-2.5 text-accent-gold" />
              {combo.aiAdvice}
              {combo.providerUsed && (
                <span className="ml-1.5 font-mono text-[0.46rem] uppercase text-gray-600">
                  · {combo.providerUsed}
                </span>
              )}
            </div>
          )}
          {locked && (
            <p className="border-b border-white/[0.06] px-4 py-2.5 text-[0.85rem] text-gray-300">
              Paris en cours réservés aux abonnés.{' '}
              <Link to="/abonnement" className="font-semibold text-accent-gold underline underline-offset-4">
                Débloquer
              </Link>
            </p>
          )}
          <div className="divide-y divide-white/[0.04]">
            {(combo.picks || []).map((pick, index) => {
              const evaluation = pick.evaluation || { status: 'pending' }
              return (
                <TicketMatchRow
                  key={`${pick.matchId}-${index}`}
                  pick={pick}
                  sport={combo.sport}
                  locked={locked}
                  evaluation={evaluation}
                  showSeparator={index < (combo.picks?.length || 0) - 1}
                />
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/** Ligne d'une analyse individuelle synchronisée (onglet « Mes Analyses »). */
function AnalysisHistoryRow({ analysis }) {
  const payload = analysis.result_payload || {}
  const home =
    analysis.home_team || analysis.home || payload.result?.meta?.home || 'Domicile'
  const away =
    analysis.away_team || analysis.away || payload.result?.meta?.away || 'Extérieur'
  const competition =
    analysis.competition || payload.result?.meta?.competition || 'Compétition'
  const finalScore = analysis.final_score || payload.finalScore || ''
  const status = String(
    analysis.match_status || payload.matchStatus || 'pending',
  ).toLowerCase()
  const profile =
    payload.bettorProfile || analysis.bettor_profile || 'equilibre'
  const date = analysis.updated_at || analysis.at || payload.savedAt
  const hasPro = Boolean(payload.proReport || analysis.proReport)
  const statusLabel =
    status === 'won' ? 'Gagnée' : status === 'lost' ? 'Perdue' : status === 'finished' ? 'Terminée' : 'En cours'
  return (
    <div className="card flex flex-wrap items-start justify-between gap-3 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden="true">{sportById(analysis.sport || 'football')?.emoji || '🏆'}</span>
          <span className="font-archivo text-[0.86rem] font-bold text-white">
            {home} – {away}
          </span>
          {finalScore && <Badge color="gold">Score final {finalScore}</Badge>}
          <Badge color={status === 'won' ? 'green' : status === 'lost' ? 'red' : 'muted'}>
            {statusLabel}
          </Badge>
          {hasPro && <Badge color="gold">Rapport IA Pro</Badge>}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[0.5rem] uppercase tracking-wide text-gray-500">
          <span>{competition}</span>
          <span>· Profil {profile}</span>
          {analysis.confidence != null && <span>· Confiance {analysis.confidence}%</span>}
          {date && (
            <span>
              ·{' '}
              {new Date(date).toLocaleDateString('fr-FR', {
                day: '2-digit',
                month: 'short',
              })}{' '}
              {new Date(date).toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
      </div>
      <Link
        to="/dashboard/analyse"
        state={{ analysis }}
        className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-3 py-2 font-mono text-[0.54rem] uppercase tracking-wide text-accent-red transition hover:bg-accent-red/10"
      >
        Ouvrir l’analyse
      </Link>
    </div>
  )
}

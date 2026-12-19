import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  Send,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { STRATEGY_RULE_CATALOG } from '../lib/bettingStrategy'
import { buildStrategyBoard } from '../lib/strategyBoard'
import {
  BOOKMAKER_LINKS,
  buildComboShareText,
  copyText,
  formatTicketFor1xBet,
  openShare,
  telegramShareUrl,
  whatsappShareUrl,
} from '../lib/share'
import { buildOddsComparison } from '../lib/odds'
import OddsComparisonNote from '../components/OddsComparisonNote'
import TicketMatchRow from '../components/TicketMatchRow'
import {
  deleteUserCombo,
  fetchUserCombos,
  saveGeneratedCombo,
  updateUserComboStatus,
} from '../lib/comboStorage'
import { summarizeHistory } from '../lib/comboHistory'
import { verifyStrategyMatchWithAI } from '../lib/aiAdvisor'
import { useAuth } from '../lib/auth'
import { frNumber } from '../lib/format'
import { competitionOf } from '../lib/pickCompetition.js'
import { Badge } from '../components/ui'

const CATEGORY_TITLES = {
  1: 'Catégorie 1 — Scores exacts 1xBet (Temps réglementaire)',
  2: 'Catégorie 2 — Scores exacts 1xBet (1ère Mi-temps & Hybrides)',
  3: 'Catégorie 3 — Marchés statistiques 1xBet en Totaux (Résistance la plus faible)',
  4: 'Catégorie 4 — Marchés statistiques 1xBet en 1X2',
}

const matchKey = (match) =>
  match?.id || match?.fixtureId || `${match?.home || 'home'}-${match?.away || 'away'}`

const round2 = (value) => Math.round(Number(value) * 100) / 100

const signalToPick = (signal) => {
  const match = signal.match || {}
  return {
    matchId: matchKey(match),
    home: match.home,
    away: match.away,
    kickoff: match.kickoff || '',
    kickoffISO: match.kickoffISO,
    leagueId: match.leagueId || null,
    leagueName: match.leagueName || '',
    competition: match.leagueName || match.competition || '',
    market: `Stratégie 1xBet · R${signal.code || signal.rule}`,
    marketLabel: signal.marketLabel || signal.label,
    selection: signal.selection || signal.tip || signal.label,
    tip: signal.selection || signal.tip || signal.label,
    odds: Number(signal.odds) || 1.01,
    successRate: Number(signal.successRate) || 0,
    confidence: Number(signal.successRate) || 0,
    level: signal.level || 'low',
    rule: signal.rule,
    code: signal.code,
    category: signal.category || null,
    ruleName: signal.ruleName || null,
    ruleLabel: signal.label || signal.marketLabel,
    triggerInfo: signal.triggerInfo || null,
    aiScore: signal.aiScore ?? null,
    aiTier: signal.aiTier || null,
    palier: signal.palier || null,
    variant: Boolean(signal.variant),
    oddsComparison: buildOddsComparison({
      probability: (Number(signal.successRate) || 0) / 100,
      marketOdd: Number(signal.odds) || 1.01,
      market: `R${signal.code || signal.rule}`,
      selection: signal.selection || signal.tip || signal.label,
      source: 'Calibration 1xBet',
      observedAt: new Date(),
    }),
    status: 'pending',
  }
}

const calcTotalOdds = (picks) =>
  picks.length ? round2(picks.reduce((acc, pick) => acc * (Number(pick.odds) || 1), 1)) : 0

const calcAverage = (picks) =>
  picks.length
    ? Math.round(
        picks.reduce((acc, pick) => acc + (Number(pick.successRate) || 0), 0) / picks.length,
      )
    : 0

export default function Strategie({ embedded = false }) {
  const { user } = useAuth()
  const { matches: worldMatches, loading: worldLoading } = useWorldMatches()
  const [strategyHistory, setStrategyHistory] = useState([])
  const [strategyStats, setStrategyStats] = useState({
    total: 0,
    won: 0,
    lost: 0,
    pending: 0,
    winRate: 0,
    avgWinningOdds: 0,
    loaded: false,
  })
  const [selectedPicks, setSelectedPicks] = useState([])
  const [openRules, setOpenRules] = useState({})
  const [builderError, setBuilderError] = useState(null)
  const [strategyAudits, setStrategyAudits] = useState({})
  const [customCopied, setCustomCopied] = useState(false)
  const [saveState, setSaveState] = useState({ saving: false, saved: false, error: null })
  const [actionError, setActionError] = useState(null)
  const [manualForm, setManualForm] = useState({
    matchId: '',
    market: '1N2',
    selection: '',
    odds: '',
  })

  const loadStrategyHistory = async () => {
    try {
      const staticRequest = fetch('/data/history.json', { cache: 'no-cache' })
        .then((response) => (response.ok ? response.json() : { combos: [] }))
        .catch(() => ({ combos: [] }))
      const userRequest = fetchUserCombos(user?.id).catch(() => [])
      const [data, userCombos] = await Promise.all([staticRequest, userRequest])
      const combos = [...userCombos, ...(data.combos || [])].filter(
        (combo) => combo.sport === 'strategie-1xbet',
      )
      setStrategyHistory(combos)
      setStrategyStats({ ...summarizeHistory(combos), loaded: true })
    } catch {
      setStrategyStats((current) => ({ ...current, loaded: true }))
    }
  }

  useEffect(() => {
    loadStrategyHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  useEffect(() => {
    setSaveState({ saving: false, saved: false, error: null })
  }, [selectedPicks])

  useEffect(() => {
    setCustomCopied(false)
  }, [selectedPicks])

  const board = useMemo(
    () =>
      buildStrategyBoard(
        (worldMatches || []).filter(
          (match) => match.sport === 'football' && match.status !== 'finished',
        ),
      ),
    [worldMatches],
  )

  const boardGroups = useMemo(() => {
    const byCode = new Map((board.groups || []).map((group) => [group.code, group]))
    return STRATEGY_RULE_CATALOG.map((spec) => {
      const group = byCode.get(spec.code)
      return {
        ...spec,
        rule: group?.rule,
        ruleName: CATEGORY_TITLES[spec.category],
        label: spec.marketLabel,
        signals: group?.signals || [],
      }
    })
  }, [board.groups])

  const categories = useMemo(
    () =>
      [1, 2, 3, 4]
        .map((category) => ({
          category,
          title: CATEGORY_TITLES[category],
          groups: boardGroups.filter((group) => group.category === category),
        }))
        .filter((category) => category.groups.length > 0),
    [boardGroups],
  )

  const analysisMatches = useMemo(
    () => (board.analyses || []).map((entry) => entry.match).filter(Boolean),
    [board.analyses],
  )

  const activePicks = selectedPicks
  const activeTotalOdds = calcTotalOdds(activePicks)
  const activeAverage = calcAverage(activePicks)
  const potentialGain = Math.round(activeTotalOdds * 1000)

  const builtCombo = useMemo(
    () => ({
      id: 'custom-strategie-1xbet',
      sport: 'strategie-1xbet',
      label: 'Ticket 1xBet personnalisé',
      ruleId: 'custom-5',
      ruleLabel: 'Combiné Stratégie (5 max)',
      strategy: true,
      totalOdds: activeTotalOdds,
      averageSuccessRate: activeAverage,
      stake: 1000,
      picks: selectedPicks,
    }),
    [activeTotalOdds, activeAverage, selectedPicks],
  )

  const toggleRule = (code) =>
    setOpenRules((current) => ({ ...current, [code]: !current[code] }))

  const toggleSignal = (signal) => {
    const pick = signalToPick(signal)
    setBuilderError(null)
    if (selectedPicks.some((item) => item.matchId === pick.matchId)) {
      setSelectedPicks((current) =>
        current.filter((item) => item.matchId !== pick.matchId),
      )
      return
    }
    if (selectedPicks.length >= 5) {
      setBuilderError('5 matchs maximum dans un combiné Stratégie (1 sélection par match).')
      return
    }
    setSelectedPicks((current) => [
      ...current.filter((item) => item.matchId !== pick.matchId),
      pick,
    ])
  }

  const auditSignal = async (signal) => {
    const key = `${signal.code}|${matchKey(signal.match)}`
    setStrategyAudits((current) => ({
      ...current,
      [key]: { loading: true, error: '', result: null },
    }))
    try {
      const result = await verifyStrategyMatchWithAI({
        match: signal.match,
        rule: {
          code: signal.code,
          marketLabel: signal.marketLabel || signal.label,
          selection: signal.selection || signal.tip,
          odds: signal.odds,
          aiScore: signal.aiScore,
        },
        context: signal.analysis?.context || {
          competition: signal.match?.leagueName || '',
        },
        marketAvailable: signal.triggerInfo?.marketAvailable !== false,
        availableMarkets:
          signal.triggerInfo?.marketAvailable === false ? [] : undefined,
      })
      setStrategyAudits((current) => ({
        ...current,
        [key]: { loading: false, error: '', result },
      }))
    } catch (error) {
      setStrategyAudits((current) => ({
        ...current,
        [key]: {
          loading: false,
          error: error?.message || 'Audit IA indisponible.',
          result: null,
        },
      }))
    }
  }

  const removeSelectedPick = (matchId) =>
    setSelectedPicks((current) => current.filter((item) => item.matchId !== matchId))

  const addManualPick = () => {
    const match = analysisMatches.find((item) => matchKey(item) === manualForm.matchId)
    const selection = manualForm.selection.trim()
    const odds = Number(manualForm.odds.replace(',', '.'))
    if (!match) {
      setBuilderError('Choisissez un match pour l’ajout manuel.')
      return
    }
    if (!selection) {
      setBuilderError('Renseignez la sélection manuelle.')
      return
    }
    if (!Number.isFinite(odds) || odds <= 1) {
      setBuilderError('La cote manuelle doit être supérieure à 1.')
      return
    }
    if (
      selectedPicks.length >= 5 &&
      !selectedPicks.some((item) => item.matchId === matchKey(match))
    ) {
      setBuilderError('5 matchs maximum dans un combiné Stratégie.')
      return
    }
    const pick = {
      matchId: matchKey(match),
      home: match.home,
      away: match.away,
      kickoff: match.kickoff || '',
      kickoffISO: match.kickoffISO,
      leagueId: match.leagueId || null,
      leagueName: match.leagueName || '',
      competition: match.leagueName || match.competition || '',
      market: manualForm.market,
      marketLabel: manualForm.market,
      selection,
      tip: selection,
      odds: round2(odds),
      successRate: 0,
      confidence: 0,
      rule: 'manual',
      code: null,
      ruleLabel: `Ajout manuel · ${manualForm.market}`,
      oddsComparison: buildOddsComparison({
        probability: 0.5,
        marketOdd: round2(odds),
        market: manualForm.market,
        selection,
        source: 'Cote saisie manuellement',
        observedAt: new Date(),
      }),
      status: 'pending',
    }
    setSelectedPicks((current) => [
      ...current.filter((item) => item.matchId !== pick.matchId),
      pick,
    ])
    setBuilderError(null)
  }

  const copyBuilder = async () => {
    if (!activePicks.length) return
    await copyText(formatTicketFor1xBet(builtCombo))
    setCustomCopied(true)
    setTimeout(() => setCustomCopied(false), 1800)
  }

  const saveBuilder = async () => {
    if (!activePicks.length || saveState.saving || saveState.saved) return
    setSaveState({ saving: true, saved: false, error: null })
    try {
      await saveGeneratedCombo({
        combo: builtCombo,
        sport: 'strategie-1xbet',
        aiAdvice: `Combiné ${builtCombo.label} — ${activeAverage}% de réussite moyenne, cotes calibrées 1xBet.`,
        providerUsed: 'Calibration 1xBet',
        userId: user?.id,
      })
      setSaveState({ saving: false, saved: true, error: null })
      await loadStrategyHistory()
    } catch (error) {
      setSaveState({
        saving: false,
        saved: false,
        error: error?.message || 'Sauvegarde impossible pour le moment.',
      })
    }
  }

  const changeStatus = async (combo, nextStatus) => {
    setActionError(null)
    try {
      const updated = await updateUserComboStatus(combo.id, { status: nextStatus })
      const next = strategyHistory.map((item) =>
        item.historyId === combo.historyId ? { ...item, ...updated } : item,
      )
      setStrategyHistory(next)
      setStrategyStats({ ...summarizeHistory(next), loaded: true })
    } catch (error) {
      setActionError(error?.message || 'Mise à jour du ticket impossible.')
    }
  }

  const removeUserCombo = async (combo) => {
    if (typeof window !== 'undefined' && !window.confirm('Supprimer ce ticket de l’historique ?')) {
      return
    }
    setActionError(null)
    try {
      await deleteUserCombo(combo.id)
      const next = strategyHistory.filter((item) => item.historyId !== combo.historyId)
      setStrategyHistory(next)
      setStrategyStats({ ...summarizeHistory(next), loaded: true })
    } catch (error) {
      setActionError(error?.message || 'Suppression du ticket impossible.')
    }
  }

  const combos = [...board.safeFunCombos, ...board.ruleCombos]

  return (
    <div className="mx-auto max-w-6xl">
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/dashboard/analyse"
            className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-gray-500 transition hover:text-white"
          >
            <ArrowLeft className="h-3 w-3" /> Retour à l'analyseur
          </Link>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Badge
              color={
                strategyStats.won + strategyStats.lost === 0
                  ? 'muted'
                  : strategyStats.winRate >= 50
                    ? 'green'
                    : 'red'
              }
            >
              {strategyStats.loaded
                ? `Réussite vérifiée : ${strategyStats.winRate}%${
                    strategyStats.won + strategyStats.lost > 0
                      ? ` (${strategyStats.won}/${strategyStats.won + strategyStats.lost})`
                      : ''
                  }`
                : 'Réussite vérifiée : …'}
            </Badge>
            <Link
              to="/dashboard/historique?sport=strategie-1xbet"
              className="rounded-lg border border-accent-gold/30 bg-accent-gold/[0.06] px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold"
            >
              Historique Stratégie
            </Link>
            <Link
              to="/dashboard/historique"
              className="font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-500 underline decoration-white/15 hover:text-white"
            >
              Historique & Résultats
            </Link>
          </div>
        </div>
      )}

      <div className="mt-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent-gold" />
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-gold">
            Stratégie Pro 1xBet
          </span>
        </div>
        <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
          4 catégories, 14 règles, combinés 1xBet
        </h1>
        <p className="mt-1 max-w-2xl text-[0.8rem] leading-relaxed text-gray-500">
          Scores exacts, mi-temps, marchés statistiques en Totaux et en 1X2 : sélectionnez
          vos matchs à gauche, puis construisez votre combiné 1xBet à droite (5 matchs max).
        </p>
      </div>

      <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Colonne gauche — accordéons par règle */}
        <section className="card p-4 lg:col-span-7 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-gold">
                Sélections détectées
              </div>
              <h2 className="mt-1 font-archivo text-lg font-black text-white">
                Listes déroulantes par stratégie
              </h2>
            </div>
            <Badge color="muted">{board.signals.length} signaux</Badge>
          </div>

          {worldLoading ? (
            <p className="mt-6 text-center text-[0.76rem] text-gray-500">
              Analyse des matchs du jour…
            </p>
          ) : categories.length === 0 ? (
            <p className="mt-6 text-center text-[0.76rem] text-gray-500">
              Aucun signal détecté pour le moment. Les règles s’activent dès que les cotes
              exactes remplies par les matchs du jour le permettent.
            </p>
          ) : (
            <div className="mt-4 space-y-5">
              {categories.map((category) => (
                <div key={category.category}>
                  <div className="mb-2 flex items-center gap-2">
                    <span className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-gold">
                      {category.title}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {category.groups.map((group) => {
                      const open = Boolean(openRules[group.code])
                      return (
                        <div
                          key={group.code}
                          className="overflow-hidden rounded-xl border border-white/8 bg-white/[0.015]"
                        >
                          <button
                            onClick={() => toggleRule(group.code)}
                            className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left"
                          >
                            <span className="rounded bg-accent-gold/10 px-1.5 py-0.5 font-mono text-[0.55rem] font-bold text-accent-gold">
                              {group.code}
                            </span>
                            <span className="min-w-0 flex-1 text-[0.74rem] leading-snug text-gray-200">
                              {group.marketLabel}
                            </span>
                            <Badge color={group.signals.length ? 'green' : 'muted'}>
                              {group.signals.length} match{group.signals.length > 1 ? 's' : ''}
                            </Badge>
                            {open ? (
                              <ChevronUp className="h-3.5 w-3.5 text-gray-500" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-gray-500" />
                            )}
                          </button>
                          {open && (
                            <div className="border-t border-white/[0.06] px-3 py-2">
                              {group.signals.length === 0 ? (
                                <p className="py-1 text-[0.66rem] text-gray-600">
                                  Aucun match qualifié pour cette règle actuellement.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {group.signals.map((signal) => {
                                    const pick = signalToPick(signal)
                                    const selected = selectedPicks.some(
                                      (item) => item.matchId === pick.matchId,
                                    )
                                    const auditKey = `${signal.code}|${pick.matchId}`
                                    const audit = strategyAudits[auditKey]
                                    return (
                                      <div
                                        key={`${group.code}-${pick.matchId}`}
                                        className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.05] px-2 py-1.5"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="truncate text-[0.72rem] font-semibold text-white">
                                            {pick.home} — {pick.away}
                                          </div>
                                          <div className="mt-0.5 font-mono text-[0.5rem] text-gray-500">
                                            {pick.selection} · cote {frNumber(pick.odds)} ·{' '}
                                            {pick.successRate}%
                                            {pick.competition || pick.leagueName ? ` · ${pick.competition || pick.leagueName}` : ''}
                                          </div>
                                        </div>
                                        <button
                                          onClick={() => toggleSignal(signal)}
                                          className={`rounded-lg border px-2 py-1 font-mono text-[0.52rem] uppercase tracking-wide transition ${
                                            selected
                                              ? 'border-accent-green/40 bg-accent-green/10 text-accent-green'
                                              : 'border-accent-gold/30 bg-accent-gold/[0.06] text-accent-gold hover:bg-accent-gold/10'
                                          }`}
                                        >
                                          {selected ? '✓ Sélectionné' : '+ Choisir'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => auditSignal(signal)}
                                          disabled={Boolean(audit?.loading)}
                                          className="rounded-lg border border-white/10 px-2 py-1 font-mono text-[0.52rem] uppercase tracking-wide text-gray-300 transition hover:border-accent-gold/40 hover:text-accent-gold disabled:opacity-40"
                                        >
                                          {audit?.loading ? 'Audit…' : 'Audit IA'}
                                        </button>
                                        {audit?.result && (
                                          <div className="w-full rounded-lg border border-[#1e2433] bg-[#131620] px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-slate-400">
                                            {audit.result.marketAssigned
                                              ? 'Marché attribué'
                                              : 'Marché non attribué'}{' '}
                                            · IA {audit.result.aiScore}/100 · {audit.result.palier}
                                            {audit.result.palierConfirmed ? ' confirmé' : ' à confirmer'}
                                            {audit.result.targetOddsMin
                                              ? ` · cote cible ≥ ${audit.result.targetOddsMin}`
                                              : ''}
                                          </div>
                                        )}
                                        {audit?.error && (
                                          <div className="w-full text-[0.56rem] text-accent-gold">
                                            {audit.error}
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Colonne droite — constructeur */}
        <section className="card p-4 lg:col-span-5 lg:sticky lg:top-20">
          <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-gold">
            Constructeur
          </div>
          <h2 className="mt-1 font-archivo text-lg font-black text-white">
            Constructeur de Combiné Personnalisé
          </h2>

          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-400">
              Combiné Stratégie (5 max)
            </span>
            <Badge color="muted">{selectedPicks.length}/5 matchs</Badge>
          </div>

          {builderError && (
            <p className="mt-3 rounded-lg border border-accent-gold/20 bg-accent-gold/[0.04] p-2 text-[0.66rem] text-accent-gold">
              {builderError}
            </p>
          )}

          <div className="mt-3">
              {selectedPicks.length === 0 ? (
                <p className="rounded-lg border border-white/8 p-3 text-[0.7rem] text-gray-500">
                  Cliquez sur « + Choisir » dans une liste à gauche pour ajouter un match
                  (5 maximum, 1 sélection par match).
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedPicks.map((pick, index) => (
                    <TicketMatchRow
                      key={pick.matchId}
                      pick={pick}
                      sport="football"
                      showSeparator={index < selectedPicks.length - 1}
                      onRemove={() => removeSelectedPick(pick.matchId)}
                      className="overflow-hidden rounded-xl border border-[#1e2433]"
                    >
                      {pick.oddsComparison && (
                        <OddsComparisonNote
                          comparison={pick.oddsComparison}
                          oneXBetOnly
                          className="text-[0.48rem]"
                        />
                      )}
                    </TicketMatchRow>
                  ))}
                </div>
              )}

              <details className="mt-3 rounded-lg border border-white/8 p-2">
                <summary className="cursor-pointer font-mono text-[0.55rem] uppercase tracking-wide text-gray-400">
                  Ajout manuel optionnel
                </summary>
                <div className="mt-2 space-y-2">
                  <select
                    value={manualForm.matchId}
                    onChange={(event) =>
                      setManualForm((current) => ({ ...current, matchId: event.target.value }))
                    }
                    className="field !py-1.5 !text-[0.68rem]"
                  >
                    <option value="">Choisir un match…</option>
                    {analysisMatches.map((match) => (
                      <option key={matchKey(match)} value={matchKey(match)}>
                        {match.home} — {match.away}
                      </option>
                    ))}
                  </select>
                  <select
                    value={manualForm.market}
                    onChange={(event) =>
                      setManualForm((current) => ({ ...current, market: event.target.value }))
                    }
                    className="field !py-1.5 !text-[0.68rem]"
                  >
                    <option value="1N2">1N2</option>
                    <option value="Double chance">Double chance</option>
                    <option value="Total buts">Total buts</option>
                  </select>
                  <input
                    value={manualForm.selection}
                    onChange={(event) =>
                      setManualForm((current) => ({ ...current, selection: event.target.value }))
                    }
                    placeholder="Sélection (ex. 1X, Plus de (2.5) buts)"
                    className="field !py-1.5 !text-[0.68rem]"
                  />
                  <input
                    value={manualForm.odds}
                    onChange={(event) =>
                      setManualForm((current) => ({ ...current, odds: event.target.value }))
                    }
                    placeholder="Cote 1xBet (ex. 1.55)"
                    inputMode="decimal"
                    className="field !py-1.5 !text-[0.68rem]"
                  />
                  <button
                    onClick={addManualPick}
                    className="rounded-lg border border-white/15 px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-wide text-gray-300 hover:text-white"
                  >
                    + Ajouter au combiné
                  </button>
                </div>
              </details>
            </div>
          <div className="mt-4 rounded-xl border border-white/8 bg-white/[0.02] p-3">
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
                  Cote totale cumulée 1xBet
                </div>
                <div className="font-archivo text-2xl font-black text-accent-green">
                  {activeTotalOdds ? frNumber(activeTotalOdds) : '—'}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
                  Gain potentiel (mise 1 000 F)
                </div>
                <div className="font-archivo text-lg font-black text-white">
                  {potentialGain ? `${frNumber(potentialGain)} F` : '—'}
                </div>
              </div>
            </div>
            <div className="mt-1 font-mono text-[0.5rem] text-gray-500">
              {activePicks.length} sélection{activePicks.length > 1 ? 's' : ''}
              {activeAverage ? ` · réussite moyenne ${activeAverage}%` : ''}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={copyBuilder}
                disabled={activePicks.length === 0}
                aria-label="Copier 1xBet"
                title="Copier ticket 1xBet"
                className="rounded-lg border border-accent-gold/35 bg-accent-gold/[0.07] px-3 py-2 font-mono text-[0.55rem] uppercase tracking-[0.08em] text-accent-gold transition hover:bg-accent-gold/10 disabled:opacity-40"
              >
                {customCopied ? 'Copié ✓' : 'Copier ticket 1xBet'}
              </button>
              <button
                onClick={saveBuilder}
                disabled={
                  activePicks.length === 0 || saveState.saving || saveState.saved
                }
                title="Sauvegarder dans l’historique"
                className="rounded-lg border border-accent-green/35 bg-accent-green/[0.07] px-3 py-2 font-mono text-[0.55rem] uppercase tracking-[0.08em] text-accent-green transition hover:bg-accent-green/10 disabled:opacity-40"
              >
                {saveState.saving
                  ? 'Sauvegarde…'
                  : saveState.saved
                    ? 'Sauvegardé ✓'
                    : "Enregistrer dans l'historique"}
              </button>
            </div>
            {saveState.saved && (
              <p className="mt-2 font-mono text-[0.5rem] uppercase tracking-[0.08em] text-accent-green">
                Sauvegardé dans votre historique
              </p>
            )}
            {saveState.error && (
              <p className="mt-2 text-[0.64rem] text-accent-gold">{saveState.error}</p>
            )}
            <p className="mt-2 text-[0.56rem] leading-relaxed text-gray-600">
              Cotes calibrées 1xBet (à vérifier sur votre coupon 1xBet avant validation)
            </p>
          </div>
        </section>
      </div>

      {/* Combinés automatiques */}
      <section className="card mt-5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-gold">
              Automatique
            </div>
            <h2 className="mt-1 font-archivo text-lg font-black text-white">
              Combinés Stratégie 1xBet
            </h2>
            <p className="mt-0.5 text-[0.66rem] text-gray-500">
              STRATÉGIE SAFE 5, STRATÉGIE FUN 5 et combinés par règle active.
            </p>
          </div>
          <Badge color="muted">{combos.length} combinés</Badge>
        </div>
        {combos.length === 0 ? (
          <p className="mt-4 text-[0.72rem] text-gray-500">
            Aucun combiné automatique disponible sur les matchs analysés.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {combos.map((combo) => (
              <StrategyComboCard key={combo.id} combo={combo} onSaved={loadStrategyHistory} />
            ))}
          </div>
        )}
      </section>

      {/* Historique en bas */}
      <section className="card mt-5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-accent-gold" />
              <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-gold">
                Historique Stratégie
              </span>
            </div>
            <h2 className="mt-1 font-archivo text-lg font-black text-white">
              Combinés personnalisés et archives vérifiées
            </h2>
            <p className="mt-0.5 text-[0.66rem] text-gray-500">
              Vos tickets enregistrés et les combinés SAFE/FUN et par règle évalués avec les
              scores finaux.
            </p>
          </div>
          <Link
            to="/dashboard/historique?sport=strategie-1xbet"
            className="font-mono text-[0.52rem] uppercase tracking-[0.08em] text-accent-gold underline decoration-accent-gold/30"
          >
            Tout l’historique Stratégie
          </Link>
        </div>
        {actionError && (
          <p className="mt-3 text-[0.66rem] text-accent-gold">{actionError}</p>
        )}
        {strategyHistory.length === 0 ? (
          <p className="mt-4 text-[0.72rem] text-gray-500">
            Aucun combiné Stratégie archivé pour le moment. Enregistrez un ticket pour le
            voir apparaître ici.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {strategyHistory.map((combo) => (
              <StrategyHistoryCard
                key={combo.historyId || `${combo.date}-${combo.id}`}
                combo={combo}
                onStatus={changeStatus}
                onDelete={removeUserCombo}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function Mini({ label, value }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] px-2 py-1.5">
      <div className="font-mono text-[0.46rem] uppercase tracking-[0.08em] text-gray-600">
        {label}
      </div>
      <div className="mt-0.5 text-[0.7rem] font-semibold text-gray-200">{value}</div>
    </div>
  )
}

function StrategyComboCard({ combo, onSaved }) {
  const { user } = useAuth()
  const [saveState, setSaveState] = useState({ saving: false, saved: false, error: null })
  const [copied, setCopied] = useState(false)
  const share = () => buildComboShareText(combo, { origin: window.location.origin })
  const copyBookmaker = async () => {
    await copyText(formatTicketFor1xBet(combo))
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  const saveCombo = async () => {
    if (saveState.saving || saveState.saved) return
    setSaveState({ saving: true, saved: false, error: null })
    try {
      await saveGeneratedCombo({
        combo,
        sport: 'strategie-1xbet',
        aiAdvice: `Combiné ${combo.label} — ${combo.averageSuccessRate}% de réussite moyenne, cotes calibrées 1xBet.`,
        providerUsed: 'Calibration 1xBet',
        userId: user?.id,
      })
      setSaveState({ saving: false, saved: true, error: null })
      onSaved?.()
    } catch (error) {
      setSaveState({
        saving: false,
        saved: false,
        error: error?.message || 'Sauvegarde impossible pour le moment.',
      })
    }
  }
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-archivo text-[0.82rem] font-bold text-white">{combo.label}</div>
          <div className="mt-0.5 font-mono text-[0.48rem] uppercase tracking-wide text-gray-500">
            {combo.picks.length} matchs · {combo.averageSuccessRate}% réussite moyenne
            {combo.ruleCode ? ` · R${combo.ruleCode}` : ''}
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-[0.46rem] uppercase text-gray-600">Cote</div>
          <div className="font-archivo text-lg font-black text-accent-green">
            {frNumber(combo.totalOdds)}
          </div>
        </div>
      </div>
      <div className="mt-2 overflow-hidden rounded-xl border border-[#1e2433]">
        {combo.picks.slice(0, 5).map((pick, index) => (
          <TicketMatchRow
            key={`${pick.matchId}-${index}`}
            pick={pick}
            sport={combo.sport || 'football'}
            showSeparator={index < Math.min(combo.picks.length, 5) - 1}
          />
        ))}
      </div>
      {combo.picks?.[0]?.oddsComparison && (
        <OddsComparisonNote
          comparison={combo.picks[0].oddsComparison}
          oneXBetOnly
          className="mt-2 text-[0.46rem]"
        />
      )}
      {combo.ruleLabel && (
        <p className="mt-1.5 text-[0.55rem] leading-relaxed text-gray-600">
          {combo.ruleLabel}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          onClick={copyBookmaker}
          aria-label="Copier 1xBet"
          title="Copier ticket 1xBet"
          className="rounded-lg border border-accent-gold/35 bg-accent-gold/[0.07] px-2.5 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-gold"
        >
          {copied ? 'Copié ✓' : 'Copier ticket 1xBet'}
        </button>
        <button
          onClick={saveCombo}
          disabled={saveState.saving || saveState.saved}
          title="Sauvegarder dans l’historique"
          className="rounded-lg border border-accent-green/35 bg-accent-green/[0.07] px-2.5 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-green disabled:opacity-40"
        >
          {saveState.saving
            ? 'Sauvegarde…'
            : saveState.saved
              ? 'Sauvegardé ✓'
              : "Enregistrer dans l'historique"}
        </button>
        <button
          onClick={() => openShare(BOOKMAKER_LINKS.oneXBet)}
          className="rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-400"
        >
          Ouvrir 1xBet
        </button>
        <a
          href={whatsappShareUrl(share())}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-400"
        >
          <MessageCircle className="h-2.5 w-2.5" /> WhatsApp
        </a>
        <a
          href={telegramShareUrl(share())}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-400"
        >
          <Send className="h-2.5 w-2.5" /> Telegram
        </a>
      </div>
      {saveState.error && (
        <p className="mt-2 text-[0.62rem] text-accent-gold">{saveState.error}</p>
      )}
    </div>
  )
}

function StrategyHistoryCard({ combo, onStatus, onDelete }) {
  const isUserCombo = combo.isUserCombo === true
  const status =
    combo.status === 'won'
      ? { color: 'green', label: 'Gagné' }
      : combo.status === 'lost'
        ? { color: 'red', label: 'Perdu' }
        : { color: 'gold', label: 'En cours' }
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.015] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-archivo text-[0.8rem] font-bold text-white">
              {combo.label}
            </span>
            <Badge color={status.color}>{status.label}</Badge>
            {isUserCombo && <Badge color="muted">Combiné personnalisé</Badge>}
            {combo.ruleId && !isUserCombo && <Badge color="muted">{combo.ruleId}</Badge>}
          </div>
          <div className="mt-0.5 font-mono text-[0.48rem] uppercase tracking-wide text-gray-500">
            {combo.date || '—'} · {combo.picks?.length || 0} sélection(s) · cote{' '}
            {frNumber(combo.totalOdds)}
          </div>
        </div>
        {isUserCombo && (
          <div className="flex flex-wrap gap-1">
            <button
              onClick={() => onStatus?.(combo, 'won')}
              className="rounded border border-accent-green/25 px-1.5 py-0.5 font-mono text-[0.46rem] uppercase text-accent-green hover:bg-accent-green/10"
            >
              Gagné
            </button>
            <button
              onClick={() => onStatus?.(combo, 'lost')}
              className="rounded border border-accent-red/25 px-1.5 py-0.5 font-mono text-[0.46rem] uppercase text-accent-red hover:bg-accent-red/10"
            >
              Perdu
            </button>
            <button
              onClick={() => onDelete?.(combo)}
              className="inline-flex items-center gap-0.5 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[0.46rem] uppercase text-gray-400 hover:text-accent-red"
            >
              <Trash2 className="h-2.5 w-2.5" /> Supprimer
            </button>
          </div>
        )}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer font-mono text-[0.5rem] uppercase tracking-wide text-gray-500">
          Voir les {combo.picks?.length || 0} sélections
        </summary>
        <div className="mt-1.5 overflow-hidden rounded-xl border border-[#1e2433]">
          {(combo.picks || []).map((pick, index) => {
            const evaluation = pick.evaluation || { status: 'pending' }
            return (
              <TicketMatchRow
                key={`${pick.matchId}-${index}`}
                pick={pick}
                sport={combo.sport || 'strategie-1xbet'}
                evaluation={evaluation}
                showSeparator={index < (combo.picks?.length || 0) - 1}
              />
            )
          })}
        </div>
      </details>
    </div>
  )
}

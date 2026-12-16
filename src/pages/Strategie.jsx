import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Filter, MessageCircle, Send, Sparkles } from 'lucide-react'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { buildBettingStrategy } from '../lib/bettingStrategy'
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
import { saveGeneratedCombo, fetchUserCombos } from '../lib/comboStorage'
import { summarizeHistory } from '../lib/comboHistory'
import { useAuth } from '../lib/auth'
import { frNumber } from '../lib/format'
import { Badge } from '../components/ui'

const MANUAL_ODDS = [
  { key: 'tr:0-0', label: '0-0 TR' },
  { key: 'tr:3-2', label: '3-2 favori' },
  { key: 'tr:2-2', label: '2-2 TR' },
  { key: 'tr:1-0', label: '1-0 TR' },
  { key: 'tr:0-1', label: '0-1 TR' },
  { key: 'ht1:0-0', label: '0-0 1re MT' },
  { key: 'ht1:1-1', label: '1-1 1re MT' },
  { key: 'ht1:2-2', label: '2-2 1re MT' },
  { key: 'ht2:2-2', label: '2-2 2e MT' },
  { key: 'dc12', label: 'Double chance 12' },
  { key: 'ht1Under25', label: 'Total -2,5 1re MT' },
]

const TABLE = [
  { range: '2 – 5', tip: '-2,5 buts' },
  { range: '6 – 9', tip: '-3,5 buts' },
  { range: '10 – 17', tip: '+1,5 buts' },
  { range: '18 – 25', tip: '+2,5 buts' },
  { range: '26+', tip: '+2,5 buts et plus' },
]

export default function Strategie({ embedded = false }) {
  const { user } = useAuth()
  const { matches: worldMatches, loading: worldLoading } = useWorldMatches()
  const [strategyStats, setStrategyStats] = useState({
    total: 0,
    won: 0,
    lost: 0,
    pending: 0,
    winRate: 0,
    avgWinningOdds: 0,
    loaded: false,
  })
  const [manual, setManual] = useState({})
  const [ruleFilter, setRuleFilter] = useState('all')
  const [calcMatchId, setCalcMatchId] = useState('')
  const [customPicks, setCustomPicks] = useState([])
  const [customCopied, setCustomCopied] = useState(false)
  const [customSave, setCustomSave] = useState({ saving: false, saved: false, error: null })

  useEffect(() => {
    let alive = true
    const staticRequest = fetch('/data/history.json', { cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : { combos: [] }))
      .catch(() => ({ combos: [] }))
    const userRequest = fetchUserCombos(user?.id).catch(() => [])
    Promise.all([staticRequest, userRequest]).then(([data, userCombos]) => {
      if (!alive) return
      const strategyCombos = [...userCombos, ...(data.combos || [])].filter(
        (combo) => combo.sport === 'strategie-1xbet',
      )
      const stats = summarizeHistory(strategyCombos)
      setStrategyStats({ ...stats, loaded: true })
    })
    return () => {
      alive = false
    }
  }, [user?.id])

  const board = useMemo(
    () =>
      buildStrategyBoard(
        (worldMatches || []).filter(
          (match) => match.sport === 'football' && match.status !== 'finished',
        ),
      ),
    [worldMatches],
  )
  const calcEntry =
    board.analyses.find((entry) => entry.match.id === calcMatchId) || board.analyses[0] || null
  const referencePrediction =
    calcEntry?.prediction || {
      home: 'Favori',
      away: 'Outsider',
      expectedGoals: { homeGoals: 1.45, awayGoals: 1.1, totalGoals: 2.55 },
      probs: { home: 0.45, draw: 0.27, away: 0.28 },
    }
  const calculator = useMemo(
    () =>
      referencePrediction
        ? buildBettingStrategy(referencePrediction, { overrides: manual })
        : null,
    [referencePrediction, manual],
  )

  const customCombo = useMemo(() => {
    const totalOdds = customPicks.length
      ? Math.round(customPicks.reduce((acc, pick) => acc * pick.odds, 1) * 100) / 100
      : 0
    return {
      id: 'custom-1xbet',
      label: 'TICKET 1xBet PERSONNALISÉ',
      totalOdds,
      picks: customPicks,
    }
  }, [customPicks])

  const addCustomPick = (signal) => {
    if (!calcEntry || !signal?.triggered || !signal.tip || signal.comboEligible === false) return
    const match = calcEntry.match
    const pick = {
      matchId: match.id || `${match.home}-${match.away}`,
      home: match.home,
      away: match.away,
      kickoff: match.kickoff || '',
      leagueName: match.leagueName || '',
      market: `Stratégie 1xBet · R${signal.code || signal.id}`,
      ruleLabel: signal.label,
      selection: signal.tip,
      odds: signal.odds,
      successRate: signal.successRate,
      rule: signal.id,
      status: 'pending',
    }
    setCustomPicks((current) => {
      const withoutMatch = current.filter((item) => item.matchId !== pick.matchId)
      const next = [...withoutMatch, pick]
      return next.slice(-5)
    })
  }

  const copyCustomTicket = async () => {
    if (!customPicks.length) return
    await copyText(formatTicketFor1xBet(customCombo))
    setCustomCopied(true)
    setTimeout(() => setCustomCopied(false), 1800)
  }

  const saveCustomCombo = async () => {
    if (!customPicks.length || customSave.saving || customSave.saved) return
    setCustomSave({ saving: true, saved: false, error: null })
    try {
      await saveGeneratedCombo({
        combo: customCombo,
        sport: 'strategie-1xbet',
        aiAdvice: 'Ticket 1xBet personnalisé à partir des cotes relevées manuellement.',
        providerUsed: 'Cotes 1xBet relevées manuellement',
        userId: user?.id,
      })
      setCustomSave({ saving: false, saved: true, error: null })
    } catch (error) {
      setCustomSave({
        saving: false,
        saved: false,
        error: error?.message || 'Sauvegarde impossible pour le moment.',
      })
    }
  }

  const filteredGroups = useMemo(
    () =>
      ruleFilter === 'all'
        ? board.groups
        : board.groups.filter((group) => String(group.rule) === ruleFilter),
    [board.groups, ruleFilter],
  )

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
                ? `Réussite vérifiée : ${strategyStats.winRate}%${strategyStats.won + strategyStats.lost > 0
                    ? ` (${strategyStats.won}/${strategyStats.won + strategyStats.lost})`
                    : ''}`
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
          13 règles, les matchs du jour, les combinés
        </h1>
        <p className="mt-1 max-w-2xl text-[0.8rem] leading-relaxed text-gray-500">
          Tableau 0-0 informatif, signaux des 13 règles actives sur les matchs mondiaux
          football du jour, puis combinés de 5 matchs — sans repli 1X2 ni tableau 0-0.
        </p>
      </div>

      {/* Bloc 1 — tableau 0-0 + calculateur */}
      <section className="card mt-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Bloc 1 · Tableau informatif
            </div>
            <h2 className="mt-1 font-archivo text-lg font-bold text-white">
              Score 0-0 — Temps réglementaire
            </h2>
          </div>
          <Badge color="gold">Indicatif · hors combinés</Badge>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-white/8">
            <table className="w-full text-left text-[0.78rem]">
              <thead className="bg-white/[0.03] font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
                <tr>
                  <th className="px-3 py-2">Cote 0-0</th>
                  <th className="px-3 py-2">Buts</th>
                  <th className="px-3 py-2">Tip</th>
                </tr>
              </thead>
              <tbody>
                {TABLE.map((row) => (
                  <tr key={row.range} className="border-t border-white/[0.05]">
                    <td className="px-3 py-2 font-mono text-gray-400">{row.range}</td>
                    <td className="px-3 py-2 text-gray-400">{row.tip.replace(' buts', '')}</td>
                    <td className="px-3 py-2 font-semibold text-white">{row.tip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
              Calculateur manuel 1xBet
            </div>
            <label className="mt-2 block">
              <span className="mb-1 block font-mono text-[0.48rem] uppercase tracking-wide text-gray-600">
                Match à analyser (cotes relevées sur 1xBet)
              </span>
              <select
                value={calcEntry?.match.id || ''}
                onChange={(event) => {
                  setCalcMatchId(event.target.value)
                  setManual({})
                }}
                disabled={!board.analyses.length}
                className="field !py-1.5 !text-[0.7rem]"
              >
                {board.analyses.map((entry) => (
                  <option key={entry.match.id} value={entry.match.id}>
                    {entry.match.home} – {entry.match.away} · {entry.match.leagueName}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {MANUAL_ODDS.map((item) => (
                <label key={item.key} className="block">
                  <span className="mb-0.5 block font-mono text-[0.48rem] uppercase tracking-wide text-gray-600">
                    {item.label}
                  </span>
                  <input
                    type="number"
                    min="1.01"
                    step="0.01"
                    value={manual[item.key] ?? ''}
                    onChange={(event) => {
                      const value = event.target.value
                      setManual((current) => {
                        const next = { ...current }
                        if (!value) delete next[item.key]
                        else next[item.key] = Number(value)
                        return next
                      })
                    }}
                    placeholder="—"
                    className="field !px-2 !py-1.5 !text-[0.72rem]"
                  />
                </label>
              ))}
            </div>
            {calculator && (
              <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[0.6rem]">
                <Mini label="0-0" value={calculator.exactScores.tr['0-0']} />
                <Mini label="2-2" value={calculator.exactScores.tr['2-2']} />
                <Mini
                  label="3-2 favori"
                  value={calculator.exactScores.tr[calculator.favoriteHome ? '3-2' : '2-3']}
                />
              </div>
            )}
            <p className="mt-2 text-[0.6rem] leading-relaxed text-gray-500">
              Saisissez les cotes relevées sur 1xBet : le tableau et les cotes de référence se
              recalculent. Le tableau 0-0 reste purement informatif. Ajoutez les signaux validés
              au ticket ci-dessous (1 match par sélection, 5 matchs maximum).
            </p>

            {calculator && (
              <div className="mt-3 max-h-48 space-y-1 overflow-y-auto pr-1">
                {calculator.signals
                  .filter(
                    (signal) =>
                      signal.triggered && signal.tip && signal.comboEligible !== false,
                  )
                  .map((signal) => (
                    <div
                      key={signal.id}
                      className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.02] px-2 py-1.5 text-[0.62rem]"
                    >
                      <span className="min-w-0 flex-1 truncate text-gray-300">
                        R{signal.code || signal.id} · {signal.tip}
                      </span>
                      <span className="font-mono text-accent-green">{frNumber(signal.odds)}</span>
                      <button
                        onClick={() => addCustomPick(signal)}
                        className="rounded border border-accent-gold/30 px-1.5 py-0.5 font-mono text-[0.5rem] text-accent-gold"
                      >
                        + Ajouter
                      </button>
                    </div>
                  ))}
              </div>
            )}

            {customPicks.length > 0 && (
              <div className="mt-3 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.04] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[0.52rem] uppercase tracking-[0.12em] text-accent-gold">
                    Ticket 1xBet personnalisé · {customPicks.length}/5
                  </span>
                  <button
                    onClick={() => setCustomPicks([])}
                    className="font-mono text-[0.5rem] uppercase text-gray-500 hover:text-white"
                  >
                    Vider
                  </button>
                </div>
                <div className="mt-2 space-y-1">
                  {customPicks.map((pick) => (
                    <div key={pick.matchId} className="flex items-center gap-2 text-[0.62rem]">
                      <span className="min-w-0 flex-1 truncate text-gray-300">
                        {pick.home} – {pick.away}
                      </span>
                      <span className="truncate text-gray-400">{pick.selection}</span>
                      <span className="font-mono text-accent-green">{frNumber(pick.odds)}</span>
                      <button
                        onClick={() =>
                          setCustomPicks((current) =>
                            current.filter((item) => item.matchId !== pick.matchId),
                          )
                        }
                        aria-label="Retirer du ticket"
                        className="text-gray-500 hover:text-accent-red"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-white/8 pt-2">
                  <span className="font-mono text-[0.55rem] text-gray-500">
                    Cote totale {frNumber(customCombo.totalOdds)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={saveCustomCombo}
                      disabled={customSave.saving || customSave.saved}
                      className="rounded-md border border-accent-green/30 bg-accent-green/[0.06] px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-accent-green disabled:opacity-50"
                    >
                      {customSave.saving
                        ? 'Sauvegarde…'
                        : customSave.saved
                          ? 'Sauvegardé ✓'
                          : 'Sauvegarder dans l’historique'}
                    </button>
                    <button
                      onClick={copyCustomTicket}
                      className="rounded-md border border-accent-gold/30 bg-accent-gold/[0.08] px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-accent-gold"
                    >
                      {customCopied ? 'Copié ✓' : 'Copier le ticket 1xBet'}
                    </button>
                  </div>
                </div>
                <p className="mt-1 font-mono text-[0.46rem] text-gray-600">
                  Cotes calibrées 1xBet (à vérifier sur votre coupon 1xBet avant validation)
                </p>
                {customSave.saved && (
                  <p className="mt-1 font-mono text-[0.48rem] text-accent-green">
                    Sauvegardé dans votre historique
                  </p>
                )}
                {customSave.error && (
                  <p className="mt-1 text-[0.58rem] text-accent-gold">{customSave.error}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bloc 2 — règles trouvées */}
      <section className="card mt-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Bloc 2 · Analyse des matchs du jour
            </div>
            <h2 className="mt-1 font-archivo text-lg font-bold text-white">
              Règles trouvées / validées
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-gray-500" />
            <select
              value={ruleFilter}
              onChange={(event) => setRuleFilter(event.target.value)}
              className="field !py-1.5 !text-[0.7rem]"
            >
              <option value="all">Toutes les règles ({board.groups.length})</option>
              {board.groups.map((group) => (
                <option key={group.rule} value={String(group.rule)}>
                  R{group.code} · {group.label} ({group.signals.length})
                </option>
              ))}
            </select>
          </div>
        </div>

        {worldLoading ? (
          <p className="mt-4 text-[0.78rem] text-gray-500">Chargement des matchs mondiaux…</p>
        ) : board.groups.length === 0 ? (
          <p className="mt-4 text-[0.78rem] text-gray-500">
            Aucune règle validée sur les matchs disponibles pour le moment.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredGroups.map((group) => (
              <div key={group.rule} className="rounded-xl border border-white/8">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-accent-gold/10 px-1.5 py-0.5 font-mono text-[0.55rem] text-accent-gold">
                      R{group.code}
                    </span>
                    <span className="text-[0.78rem] font-semibold text-white">{group.label}</span>
                  </div>
                  <span className="font-mono text-[0.55rem] text-gray-500">
                    {group.signals.length} match(s)
                  </span>
                </div>
                <div className="divide-y divide-white/[0.04]">
                  {group.signals.slice(0, 12).map((signal, index) => (
                    <div
                      key={`${signal.match?.id}-${index}`}
                      className="flex flex-wrap items-center gap-2 px-3 py-2 text-[0.7rem]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-gray-300">
                          {signal.match?.home} – {signal.match?.away}
                          <span className="text-gray-600"> · {signal.match?.leagueName}</span>
                        </div>
                        <div className="truncate text-[0.55rem] text-gray-600">
                          Condition b) : {signal.condition}
                        </div>
                      </div>
                      <span className="text-gray-400">{signal.tip}</span>
                      <span className="font-mono text-accent-green">{frNumber(signal.odds)}</span>
                      <span className="font-mono text-gray-500">{signal.successRate}%</span>
                      {(() => {
                        const comparison = buildOddsComparison({
                          probability: signal.successRate / 100,
                          marketOdd: signal.odds,
                          market: `R${signal.code}`,
                          selection: signal.tip,
                        })
                        return (
                          <OddsComparisonNote
                            comparison={comparison}
                            oneXBetOnly
                            className="w-full text-[0.5rem]"
                          />
                        )
                      })()}
                      {Array.isArray(signal.options) && (
                        <div className="grid w-full grid-cols-3 gap-1">
                          {signal.options.map((option) => (
                            <span
                              key={option.label}
                              className={`rounded border px-1 py-0.5 font-mono text-[0.48rem] ${
                                option.label === signal.bestOutcome
                                  ? 'border-accent-green/40 bg-accent-green/10 text-accent-green'
                                  : 'border-white/8 text-gray-500'
                              }`}
                            >
                              {option.label} · {frNumber(option.odds)} · {option.successRate}%
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bloc 3 — combinés */}
      <section className="card mt-5 p-5">
        <div>
          <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
            Bloc 3 · Combinés générés
          </div>
          <h2 className="mt-1 font-archivo text-lg font-bold text-white">
            Combinés de 5 matchs issus des règles trouvées
          </h2>
          <p className="mt-1 text-[0.7rem] text-gray-500">
            SAFE 5 ≥ 72 % · cote ≥ 1,25 — FUN 5 ≥ 60 % · cote &gt; 1,35. Un combiné par règle
            lorsqu’au moins 5 matchs la valident. Aucun repli 1X2/tableau 0-0.
          </p>
          <p className="mt-1 font-mono text-[0.5rem] uppercase tracking-[0.08em] text-gray-600">
            Cotes calibrées 1xBet (à vérifier sur votre coupon 1xBet avant validation)
          </p>
        </div>

        {combos.length === 0 ? (
          <p className="mt-4 text-[0.78rem] text-gray-500">
            Aucun combiné qualifié pour le moment.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {combos.map((combo) => (
              <StrategyComboCard key={combo.id} combo={combo} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function Mini({ label, value }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] px-2 py-1.5 text-center">
      <div className="text-[0.45rem] uppercase tracking-wide text-gray-600">{label}</div>
      <div className="font-mono text-[0.68rem] font-bold text-white">{frNumber(value)}</div>
    </div>
  )
}

function StrategyComboCard({ combo }) {
  const { user } = useAuth()
  const [saveState, setSaveState] = useState({ saving: false, saved: false, error: null })
  const share = () => buildComboShareText(combo, { origin: window.location.origin })
  const copyBookmaker = async () => {
    await copyText(formatTicketFor1xBet(combo))
    openShare(BOOKMAKER_LINKS.oneXBet)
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
          <div className="font-archivo text-[0.85rem] font-black text-white">{combo.label}</div>
          <div className="mt-0.5 text-[0.62rem] text-gray-500">{combo.tagline}</div>
        </div>
        <div className="text-right">
          <div className="font-mono text-[0.5rem] uppercase tracking-wide text-gray-600">
            Cote totale
          </div>
          <div className="font-archivo text-lg font-black text-accent-green">
            {frNumber(combo.totalOdds)}
          </div>
        </div>
      </div>

      <div className="mt-2 space-y-1.5">
        {combo.picks.map((pick, index) => (
          <div key={`${pick.matchId}-${index}`} className="text-[0.68rem]">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-gray-300">
                {pick.home} – {pick.away}
              </span>
              <span className="text-gray-400">{pick.selection}</span>
              <span className="font-mono text-accent-green">{frNumber(pick.odds)}</span>
              <span className="font-mono text-gray-500">{pick.successRate}%</span>
            </div>
            {(() => {
              const comparison =
                pick.oddsComparison ||
                buildOddsComparison({
                  probability: pick.successRate / 100,
                  marketOdd: pick.odds,
                  market: pick.market,
                  selection: pick.selection,
                })
              return (
                <OddsComparisonNote
                  comparison={comparison}
                  oneXBetOnly
                  className="text-[0.48rem]"
                />
              )
            })()}
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2">
        <span className="font-mono text-[0.55rem] text-gray-500">
          {combo.averageSuccessRate}% réussite moyenne
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => openShare(whatsappShareUrl(share()))}
            className="inline-flex items-center gap-1 rounded-md border border-accent-green/25 px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-accent-green"
          >
            <MessageCircle className="h-3 w-3" /> WhatsApp
          </button>
          <button
            onClick={() => openShare(telegramShareUrl(share(), ''))}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-gray-300"
          >
            <Send className="h-3 w-3" /> Telegram
          </button>
          <button
            onClick={() => copyBookmaker()}
            className="rounded-md border border-accent-gold/25 px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-accent-gold"
          >
            Copier 1xBet
          </button>
          <button
            onClick={saveCombo}
            disabled={saveState.saving || saveState.saved}
            className="rounded-md border border-accent-green/25 px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-accent-green disabled:opacity-50"
          >
            {saveState.saving
              ? 'Sauvegarde…'
              : saveState.saved
                ? 'Sauvegardé ✓'
                : 'Sauvegarder dans l’historique'}
          </button>
        </div>
      </div>
      <p className="mt-2 font-mono text-[0.44rem] leading-relaxed text-gray-600">
        Cotes calibrées 1xBet (à vérifier sur votre coupon 1xBet avant validation)
      </p>
      {saveState.error && (
        <p className="mt-1 text-[0.58rem] text-accent-gold">{saveState.error}</p>
      )}
    </div>
  )
}

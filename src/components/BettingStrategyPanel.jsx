import { useMemo, useState } from 'react'
import { RefreshCw, Sparkles, Target } from 'lucide-react'
import {
  BOOKMAKER_MARGIN,
  buildBettingStrategy,
} from '../lib/bettingStrategy'
import { Badge } from './ui'
import { frNumber } from '../lib/format'

const MANUAL_ODDS = [
  { key: 'tr:0-0', label: '0-0 TR' },
  { key: 'tr:3-2', label: '3-2 favori' },
  { key: 'tr:2-2', label: '2-2 TR' },
  { key: 'tr:1-1', label: '1-1 TR' },
  { key: 'tr:1-0', label: '1-0 TR' },
  { key: 'tr:0-1', label: '0-1 TR' },
  { key: 'ht1:0-0', label: '0-0 1re MT' },
  { key: 'ht1:1-1', label: '1-1 1re MT' },
  { key: 'ht1:2-2', label: '2-2 1re MT' },
  { key: 'ht2:2-2', label: '2-2 2e MT' },
  { key: 'dc12', label: 'Double chance 12' },
  { key: 'ht1Under25', label: 'Total -2,5 1re MT' },
]

/** Panneau « Stratégie Pro & Signaux 1xBet » de l'analyseur football. */
export default function BettingStrategyPanel({ prediction }) {
  const [manual, setManual] = useState({})
  const base = useMemo(() => buildBettingStrategy(prediction), [prediction])
  const strategy = useMemo(
    () => buildBettingStrategy(prediction, { overrides: manual }),
    [prediction, manual],
  )

  if (!prediction) return null

  const updateManual = (key, value) => {
    setManual((current) => {
      const next = { ...current }
      if (!value) delete next[key]
      else next[key] = Number(value)
      return next
    })
  }

  const defaultValue = (key) => {
    if (key.startsWith('tr:')) return base.exactScores.tr[key.slice(3)]
    if (key.startsWith('ht1:')) return base.exactScores.ht1[key.slice(4)]
    if (key.startsWith('ht2:')) return base.exactScores.ht2[key.slice(4)]
    return ''
  }

  const validated = strategy.signals.filter((signal) => signal.triggered)

  return (
    <div className="card mt-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent-gold" />
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.18em] text-accent-gold">
            Stratégie Pro & Signaux 1xBet
          </span>
          <Badge color="gold" className="!py-0">
            marge {Math.round(BOOKMAKER_MARGIN * 1000) / 10} %
          </Badge>
        </div>
        <ButtonReset onReset={() => setManual({})} disabled={Object.keys(manual).length === 0} />
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        {/* Tableau de référence 0-0 */}
        <div>
          <div className="flex items-center gap-1.5 font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
            <Target className="h-3 w-3" /> Tableau Score 0-0 (TR)
          </div>
          <div className="mt-2 overflow-hidden rounded-xl border border-white/8">
            <table className="w-full text-left text-[0.72rem]">
              <thead className="bg-white/[0.03] font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
                <tr>
                  <th className="px-3 py-2">Cote 0-0</th>
                  <th className="px-3 py-2">Tip</th>
                </tr>
              </thead>
              <tbody>
                {strategy.tableZeroZero.map((row) => (
                  <tr key={row.range} className="border-t border-white/[0.05]">
                    <td className="px-3 py-1.5 font-mono text-gray-400">{row.range}</td>
                    <td className="px-3 py-1.5 font-semibold text-white">{row.tip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[0.62rem]">
            <ScoreBox label="0-0 TR" odds={strategy.exactScores.tr['0-0']} />
            <ScoreBox label="2-2 TR" odds={strategy.exactScores.tr['2-2']} />
            <ScoreBox label="3-2 favori" odds={strategy.exactScores.tr[strategy.favoriteHome ? '3-2' : '2-3']} />
            <ScoreBox label="1-0 TR" odds={strategy.exactScores.tr['1-0']} />
            <ScoreBox label="0-1 TR" odds={strategy.exactScores.tr['0-1']} />
            <ScoreBox label="0-0 1re MT" odds={strategy.exactScores.ht1['0-0']} />
          </div>
        </div>

        {/* Calculateur manuel */}
        <div>
          <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
            Cotes relevées sur 1xBet (facultatif)
          </div>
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
                  placeholder={defaultValue(item.key) ? frNumber(defaultValue(item.key)) : '—'}
                  onChange={(event) => updateManual(item.key, event.target.value)}
                  className="field !px-2 !py-1.5 !text-[0.72rem]"
                />
              </label>
            ))}
          </div>
          <p className="mt-2 text-[0.62rem] leading-relaxed text-gray-500">
            Laissez vide pour utiliser les cotes calibrées. Les 13 règles actives
            et le tableau 0-0 informatif se recalculent
            instantanément.
          </p>
        </div>
      </div>

      {/* Signaux */}
      <div className="mt-5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
            Signaux validés ({validated.length}/{strategy.signals.length} · 13 actives + 0-0)
          </span>
          <span className="font-mono text-[0.5rem] uppercase tracking-wide text-gray-600">
            {prediction.meta?.home} – {prediction.meta?.away}
          </span>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {strategy.signals.map((signal) => (
            <div
              key={signal.id}
              className={`rounded-xl border p-2.5 ${
                signal.triggered
                  ? 'border-accent-green/25 bg-accent-green/[0.05]'
                  : 'border-white/8 bg-white/[0.015] opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[0.5rem] text-gray-600">R{signal.code || signal.id}</span>
                  <span
                    className={`font-mono text-[0.5rem] uppercase tracking-wide ${
                      signal.triggered ? 'text-accent-green' : 'text-gray-600'
                    }`}
                  >
                    {signal.triggered ? 'Validé' : 'Non validé'}
                  </span>
                  <span className="font-mono text-[0.5rem] text-gray-500">
                    {signal.successRate}% ·{' '}
                    {signal.level === 'ultra-safe'
                      ? 'très solide'
                      : signal.level === 'safe'
                        ? 'solide'
                        : 'faible'}
                  </span>
                </div>
                {signal.odds && (
                  <span className="font-mono text-[0.68rem] font-bold text-accent-green">
                    {frNumber(signal.odds)}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[0.72rem] font-semibold text-white">{signal.label}</div>
              <div className="mt-0.5 text-[0.64rem] text-gray-400">
                {signal.tip || 'Aucun tip'}
              </div>
              {Array.isArray(signal.options) && signal.options.length > 0 && (
                <div className="mt-1 grid grid-cols-3 gap-1">
                  {signal.options.map((option) => (
                    <div
                      key={option.label}
                      className={`rounded-md border px-1 py-0.5 text-center ${
                        option.label === signal.bestOutcome
                          ? 'border-accent-green/40 bg-accent-green/10 text-accent-green'
                          : 'border-white/8 text-gray-500'
                      }`}
                    >
                      <div className="font-mono text-[0.5rem]">{option.label}</div>
                      <div className="font-mono text-[0.48rem]">
                        {frNumber(option.odds)} · {option.successRate}%
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {signal.id === 14 && !signal.comboEligible && (
                <div className="mt-0.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-600">
                  Indicatif — Tableau 0-0 exclu des combinés
                </div>
              )}
              <div className="mt-1 text-[0.55rem] leading-relaxed text-gray-600">{signal.rule}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function ScoreBox({ label, odds }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] px-2 py-1.5 text-center">
      <div className="text-[0.48rem] uppercase tracking-wide text-gray-600">{label}</div>
      <div className="mt-0.5 font-mono text-[0.7rem] font-bold text-white">{frNumber(odds)}</div>
    </div>
  )
}

function ButtonReset({ onReset, disabled }) {
  return (
    <button
      onClick={onReset}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-400 transition hover:bg-white/5 disabled:opacity-40"
    >
      <RefreshCw className="h-3 w-3" /> Cotes calibrées
    </button>
  )
}

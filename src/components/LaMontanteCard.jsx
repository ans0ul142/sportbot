import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  Clock,
  Copy,
  Plus,
  RefreshCw,
  TrendingUp,
  XCircle,
} from 'lucide-react'
import {
  MONTANTE_MIN_ODDS,
  MONTANTE_MAX_ODDS,
  MONTANTE_TARGET_SOLIDITY,
  computeSingleSurePickStats,
  formatSingleSurePick,
} from '../lib/singleSurePick.js'
import { copyText } from '../lib/share.js'
import { frNumber } from '../lib/format.js'
import { formatKickoffInUserTimezone } from '../lib/timezone.js'
import { sportById } from '../data/sports.js'

const money = (value) => `${new Intl.NumberFormat('fr-FR').format(Math.round(Number(value) || 0))} FCFA`

const statusMeta = (status) => {
  if (status === 'won') return { label: 'Gagné', color: 'text-accent-green', Icon: CheckCircle2 }
  if (status === 'lost') return { label: 'Perdu', color: 'text-accent-red', Icon: XCircle }
  return { label: 'En cours', color: 'text-accent-gold', Icon: Clock }
}

/** Mini-courbe SVG de l'évolution de la bankroll témoin. */
function EvolutionCurve({ evolution = [] }) {
  const points = evolution.length
    ? evolution
    : [{ step: 0, bankroll: 10000, label: 'Départ' }]
  const values = points.map((point) => Number(point.bankroll) || 0)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(1, max - min)
  const width = 320
  const height = 76
  const padX = 8
  const padY = 8
  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (index * (width - padX * 2)) / (points.length - 1)
    const y = padY + ((max - (Number(point.bankroll) || 0)) / span) * (height - padY * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const last = points[points.length - 1]
  const positive = (Number(last?.bankroll) || 10000) >= 10000
  return (
    <div className="relative mt-2 overflow-hidden rounded-lg border border-white/[0.06] bg-[#0b0c12] px-2 pb-1 pt-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[76px] w-full"
        role="img"
        aria-label="Évolution de la bankroll LA MONTANTE"
      >
        <line
          x1={padX}
          x2={width - padX}
          y1={padY + (height - padY * 2) / 2}
          y2={padY + (height - padY * 2) / 2}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke={positive ? '#4ade80' : '#f87171'}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.join(' ')}
        />
        {coords.map((coord, index) => {
          const [x, y] = coord.split(',').map(Number)
          const point = points[index]
          return (
            <circle
              key={`${point.step}-${index}`}
              cx={x}
              cy={y}
              r={index === coords.length - 1 ? 3.4 : 2.2}
              fill={point.status === 'lost' ? '#f87171' : point.status === 'won' ? '#4ade80' : '#f2a43a'}
            />
          )
        })}
      </svg>
      <div className="flex items-center justify-between font-mono text-[0.44rem] uppercase tracking-wide text-gray-600">
        <span>Départ {money(points[0]?.bankroll ?? 10000)}</span>
        <span className={positive ? 'text-accent-green' : 'text-accent-red'}>
          {money(last?.bankroll ?? 10000)}
        </span>
      </div>
    </div>
  )
}

/** Ligne d'un palier archivé de LA MONTANTE. */
function MontanteHistoryRow({ pick }) {
  const meta = statusMeta(pick.status)
  const Icon = meta.Icon
  const kickoff = formatKickoffInUserTimezone(pick.kickoffISO || pick.kickoff_iso)
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2"
      data-montante-history-row="true"
    >
      <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] font-mono text-[0.58rem] font-bold text-accent-gold">
        {pick.stepNumber || pick.step_number || '—'}
      </span>
      <span aria-hidden="true" title={sportById(pick.sport || 'football')?.name || ''}>
        {sportById(pick.sport || 'football')?.emoji || '🏆'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[0.7rem] font-semibold text-white">
          {pick.homeTeam || pick.home_team || pick.home || 'Domicile'} —{' '}
          {pick.awayTeam || pick.away_team || pick.away || 'Extérieur'}
        </div>
        <div className="mt-0.5 truncate font-mono text-[0.48rem] uppercase tracking-wide text-gray-500">
          {pick.market} · {pick.selection}
          {kickoff ? ` · ${kickoff}` : ''}
        </div>
      </div>
      <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-1.5">
        <span className="font-mono text-[0.58rem] font-bold text-accent-green">
          {pick.probabilityPct ?? Math.round((Number(pick.probability) || 0) * 100)} %
        </span>
        <span className="font-mono text-[0.5rem] text-gray-500">
          cote 1xBet ~{frNumber(pick.odds, 2)}
        </span>
        {pick.final_score || pick.finalScore ? (
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[0.48rem] font-bold text-white">
            {pick.final_score || pick.finalScore}
          </span>
        ) : null}
        <span
          className={`inline-flex items-center gap-1 font-mono text-[0.5rem] font-bold uppercase tracking-wide ${meta.color}`}
        >
          <Icon className="h-2.5 w-2.5" /> {meta.label}
        </span>
      </div>
    </div>
  )
}

export default function LaMontanteCard({
  state = {},
  activePick = null,
  history = null,
  stats = null,
  loading = false,
  historyOnly = false,
  onAdd = null,
  onRefresh = null,
  className = '',
}) {
  const [copied, setCopied] = useState(false)
  const active = activePick || state.activePick || null
  const list = Array.isArray(history) ? history : Array.isArray(state.history) ? state.history : []
  const computed =
    stats ||
    state.stats ||
    computeSingleSurePickStats([...(list || []), ...(active ? [active] : [])])
  const resolved = [...(list || [])]
    .filter((item) => item && item.status !== 'pending')
    .sort((a, b) => (Number(b.stepNumber ?? b.step_number) || 0) - (Number(a.stepNumber ?? a.step_number) || 0))
  const step = active?.stepNumber || active?.step_number || computed.currentStep || 1
  const probabilityPct =
    active?.probabilityPct ?? Math.round((Number(active?.probability) || 0) * 100)
  const solidity = active?.confidence ?? active?.solidity ?? MONTANTE_TARGET_SOLIDITY
  const odds = Number(active?.odds) || 0
  const kickoff = active
    ? formatKickoffInUserTimezone(active.kickoffISO || active.kickoff_iso)
    : ''
  const activeSport = sportById(active?.sport || 'football')

  const handleCopy = async () => {
    if (!active) return
    const ok = await copyText(formatSingleSurePick(active))
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }
  }

  return (
    <section
      className={`overflow-hidden rounded-2xl border border-accent-gold/25 bg-gradient-to-br from-[#1b1710] via-[#131620] to-[#0d0f15] ${className}`}
      data-la-montante="true"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-accent-gold/15 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-gold/15">
            <TrendingUp className="h-4 w-4 text-accent-gold" />
          </span>
          <div>
            <div className="font-archivo text-[1.02rem] font-black uppercase tracking-wide text-accent-gold">
              LA MONTANTE
            </div>
            <div className="font-mono text-[0.46rem] uppercase tracking-[0.12em] text-gray-500">
              {historyOnly
                ? 'Suivi LA MONTANTE'
                : `Palier #${step} · 1 Match · Cote ${MONTANTE_MIN_ODDS.toFixed(2)}–${MONTANTE_MAX_ODDS.toFixed(2)}`}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-accent-green/30 bg-accent-green/[0.08] px-2 py-0.5 font-mono text-[0.46rem] uppercase tracking-wide text-accent-green">
            <RefreshCw className="h-2.5 w-2.5" /> Renouvellement auto dès la fin du match
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Actualiser LA MONTANTE"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-gray-400 transition hover:border-accent-gold/40 hover:text-accent-gold"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {!historyOnly && (
        <div className="p-4">
          {loading ? (
            <p className="text-[0.74rem] text-gray-500">
              Recherche du prochain palier qualifié (1 match · cote 1.48–1.65)…
            </p>
          ) : active ? (
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-accent-gold/30 bg-accent-gold/[0.08] px-2 py-0.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-gold">
                    Palier #{step} · 1 Match · Cote 1.48–1.65
                  </span>
                  <span
                    className="rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 font-mono text-[0.5rem] uppercase tracking-wide text-white"
                    data-montante-sport={active?.sport || 'football'}
                  >
                    {activeSport?.emoji || '🏆'} {activeSport?.name || active?.sport || 'Football'}
                  </span>
                  {active.competition && (
                    <span className="font-mono text-[0.5rem] uppercase tracking-wide text-gray-500">
                      {active.competition}
                    </span>
                  )}
                  {kickoff && (
                    <span className="font-mono text-[0.5rem] uppercase tracking-wide text-gray-500">
                      {kickoff}
                    </span>
                  )}
                </div>
                <div className="mt-2 truncate font-archivo text-[1.05rem] font-black text-white">
                  {active.homeTeam || active.home_team || active.home} —{' '}
                  {active.awayTeam || active.away_team || active.away}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-accent-green/40 bg-accent-green/15 px-2.5 py-1 text-[0.74rem] font-bold text-accent-green">
                    {probabilityPct} %
                  </span>
                  <span className="text-[0.8rem] font-semibold text-white">
                    {active.market} : {active.selection}
                  </span>
                  <span className="font-mono text-[0.56rem] text-gray-500">
                    cote 1xBet ~{frNumber(odds, 2)} · implicite ~
                    {odds > 1 ? Math.round(100 / odds) : '—'} %
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-accent-gold/35 bg-accent-gold/[0.08] px-2 py-0.5 font-mono text-[0.5rem] font-bold uppercase tracking-wide text-accent-gold">
                    Solidité {solidity}%+ <span className="text-gray-500">· cible 90%+</span>
                  </span>
                  <span className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                    Probabilité estimée ≠ indice de solidité
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
                  <div className="font-mono text-[0.46rem] uppercase tracking-[0.12em] text-gray-500">
                    Probabilité estimée
                  </div>
                  <div className="mt-0.5 flex items-end gap-1.5">
                    <span className="font-archivo text-3xl font-black leading-none text-accent-green">
                      {probabilityPct}
                    </span>
                    <span className="pb-0.5 font-archivo text-lg font-black text-accent-green">%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-accent-green"
                      style={{ width: `${Math.min(100, probabilityPct)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[0.48rem] text-gray-500">
                    <span>Cote repère 1xBet</span>
                    <span className="font-bold text-accent-gold">{frNumber(odds, 2)}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-accent-gold/35 bg-accent-gold/[0.08] px-2.5 py-2 font-mono text-[0.52rem] uppercase tracking-wide text-accent-gold transition hover:bg-accent-gold/15"
                  >
                    <Copy className="h-3 w-3" /> {copied ? 'Copié ✓' : 'Copier 1xBet'}
                  </button>
                  {onAdd && (
                    <button
                      type="button"
                      onClick={() => onAdd(active)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-accent-green/35 bg-accent-green/[0.08] px-2.5 py-2 font-mono text-[0.52rem] uppercase tracking-wide text-accent-green transition hover:bg-accent-green/15"
                    >
                      <Plus className="h-3 w-3" /> + Panier
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/10 p-4 text-[0.72rem] leading-relaxed text-gray-500">
              Aucun palier qualifié pour le moment. LA MONTANTE attend un match à venir dont la
              sélection la plus probable offre une cote 1xBet comprise entre 1.48 et 1.65.
            </div>
          )}
        </div>
      )}

      <details
        open
        className="group border-t border-white/[0.06] px-4 py-3"
        data-montante-history="true"
      >
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[0.52rem] uppercase tracking-[0.12em] text-accent-gold">
            <TrendingUp className="h-3 w-3" /> Historique & évolution LA MONTANTE
          </span>
          <span className="font-mono text-[0.5rem] text-gray-500">
            {computed.winRateLabel} paliers validés · série {computed.currentStreak}
          </span>
        </summary>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
            <div className="font-mono text-[0.44rem] uppercase tracking-wide text-gray-600">
              Paliers validés
            </div>
            <div className="mt-0.5 font-archivo text-lg font-black text-white">
              {computed.winRateLabel}
            </div>
            <div className="font-mono text-[0.44rem] text-gray-600">
              {computed.won} gagnés · {computed.lost} perdus
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
            <div className="font-mono text-[0.44rem] uppercase tracking-wide text-gray-600">
              Série en cours
            </div>
            <div className="mt-0.5 font-archivo text-lg font-black text-accent-gold">
              {computed.currentStreak}
            </div>
            <div className="font-mono text-[0.44rem] text-gray-600">
              record {computed.bestStreak} · taux {computed.winRate} %
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
            <div className="font-mono text-[0.44rem] uppercase tracking-wide text-gray-600">
              Cote moyenne
            </div>
            <div className="mt-0.5 font-archivo text-lg font-black text-white">
              {computed.avgOdds ? frNumber(computed.avgOdds, 2) : '—'}
            </div>
            <div className="font-mono text-[0.44rem] text-gray-600">
              bankroll {money(computed.bankroll)}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
            <div className="font-mono text-[0.44rem] uppercase tracking-wide text-gray-600">
              Évolution bankroll
            </div>
            <div
              className={`mt-0.5 font-archivo text-lg font-black ${
                computed.profit >= 0 ? 'text-accent-green' : 'text-accent-red'
              }`}
            >
              {computed.profit >= 0 ? '+' : ''}
              {money(computed.profit)}
            </div>
            <div className="font-mono text-[0.44rem] text-gray-600">
              base 10 000 FCFA · mise 1 000 FCFA
            </div>
          </div>
        </div>

        <EvolutionCurve evolution={computed.evolution} />

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
            Derniers paliers
          </span>
          {!historyOnly && (
            <Link
              to="/dashboard/historique?tab=montante"
              className="font-mono text-[0.48rem] uppercase tracking-wide text-accent-gold underline decoration-accent-gold/30 hover:text-white"
            >
              Voir tout l’historique
            </Link>
          )}
        </div>
        {resolved.length === 0 ? (
          <p className="mt-2 rounded-lg border border-dashed border-white/10 px-3 py-3 text-[0.68rem] text-gray-500">
            Aucun palier archivé. Le premier palier gagné ou perdu apparaîtra ici avec son score
            final.
          </p>
        ) : (
          <div className="mt-2 space-y-1.5">
            {resolved.slice(0, 10).map((pick) => (
              <MontanteHistoryRow key={pick.matchId || pick.match_id} pick={pick} />
            ))}
          </div>
        )}
        <p className="mt-3 text-[0.54rem] leading-relaxed text-gray-600">
          LA MONTANTE est une simulation statistique à mise fixe (1 000 FCFA), sans garantie de gain.
          18+ · Jouez de manière responsable. La cote 1xBet est un repère à vérifier avant validation.
        </p>
      </details>
    </section>
  )
}

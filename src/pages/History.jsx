import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Clock, Filter, Trophy, X } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { summarizeHistory } from '../lib/comboHistory'
import { SPORTS, sportById } from '../data/sports'
import LegalDisclaimer from '../components/LegalDisclaimer'
import { Badge } from '../components/ui'
import { frNumber } from '../lib/format'

const STATUS_TABS = [
  { id: 'all', label: 'Tous' },
  { id: 'won', label: 'Gagnés ✅' },
  { id: 'lost', label: 'Perdus ❌' },
  { id: 'pending', label: 'En cours ⏳' },
]

export default function History({ embedded = false }) {
  const { user } = useAuth()
  const [history, setHistory] = useState({ combos: [], generatedAt: null, loading: true })
  const [status, setStatus] = useState('all')
  const [sport, setSport] = useState('all')
  const [date, setDate] = useState('all')

  useEffect(() => {
    let alive = true
    fetch('/data/history.json', { cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : { combos: [] }))
      .then((data) => {
        if (alive) setHistory({ combos: data.combos || [], generatedAt: data.generatedAt, loading: false })
      })
      .catch(() => {
        if (alive) setHistory({ combos: [], generatedAt: null, loading: false })
      })
    return () => {
      alive = false
    }
  }, [])

  const summary = useMemo(() => summarizeHistory(history.combos), [history.combos])
  const dates = useMemo(
    () => [...new Set(history.combos.map((combo) => combo.date).filter(Boolean))].sort().reverse(),
    [history.combos],
  )
  const filtered = useMemo(
    () =>
      history.combos.filter((combo) => {
        if (status !== 'all' && combo.status !== status) return false
        if (sport !== 'all' && combo.sport !== sport) return false
        if (date !== 'all' && combo.date !== date) return false
        return true
      }),
    [history.combos, status, sport, date],
  )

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
        </select>
      </div>

      {history.loading ? (
        <p className="mt-8 text-center text-[0.8rem] text-gray-500">Chargement de l’historique…</p>
      ) : filtered.length === 0 ? (
        <div className="card mt-6 p-8 text-center text-[0.8rem] text-gray-500">
          Aucun combiné archivé pour ces filtres.
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {filtered.map((combo) => (
            <HistoryCombo key={combo.historyId || `${combo.date}-${combo.id}`} combo={combo} />
          ))}
        </div>
      )}

      <LegalDisclaimer className="mt-6" />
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

function HistoryCombo({ combo }) {
  const sport = sportById(combo.sport)
  const badge =
    combo.status === 'won'
      ? { color: 'green', label: 'GAGNÉ', icon: Check }
      : combo.status === 'lost'
        ? { color: 'red', label: 'PERDU', icon: X }
        : { color: 'gold', label: 'EN COURS', icon: Clock }
  const Icon = badge.icon
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-archivo text-[0.85rem] font-bold text-white">{combo.label}</span>
          <span className="text-[0.65rem] text-gray-500">
            {sport?.emoji} {combo.date}
          </span>
          <Badge color={badge.color}>
            <Icon className="h-2.5 w-2.5" /> {badge.label}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[0.55rem] text-gray-500">
            {combo.picks?.length || 0} sélection(s)
          </span>
          <span className="font-mono text-[0.75rem] font-bold text-accent-green">
            {frNumber(combo.totalOdds)}
          </span>
        </div>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {(combo.picks || []).map((pick, index) => {
          const evaluation = pick.evaluation || { status: 'pending' }
          return (
            <div key={`${pick.matchId}-${index}`} className="flex flex-wrap items-center gap-2 px-4 py-2">
              <span
                className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full ${
                  evaluation.status === 'won'
                    ? 'bg-accent-green/15 text-accent-green'
                    : evaluation.status === 'lost'
                      ? 'bg-accent-red/15 text-accent-red'
                      : 'bg-accent-gold/15 text-accent-gold'
                }`}
              >
                {evaluation.status === 'won' ? (
                  <Check className="h-3 w-3" />
                ) : evaluation.status === 'lost' ? (
                  <X className="h-3 w-3" />
                ) : (
                  <Clock className="h-3 w-3" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-[0.74rem] text-gray-300">
                {pick.home} – {pick.away}
                <span className="text-gray-600"> · {pick.selection}</span>
              </span>
              <span className="font-mono text-[0.6rem] text-gray-500">
                {evaluation.actual || pick.evaluation?.actual || '—'}
              </span>
              <span className="font-mono text-[0.7rem] text-white">{frNumber(pick.odds)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

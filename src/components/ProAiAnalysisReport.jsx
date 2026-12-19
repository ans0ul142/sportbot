import { AlertTriangle, BarChart3, Check, Plus, ShieldAlert, Target, TrendingUp } from 'lucide-react'
import { Badge } from './ui'
import { frNumber } from '../lib/format'
import PostMatchReview from './PostMatchReview'

const asList = (value) => {
  if (Array.isArray(value)) return value.filter(Boolean)
  if (value === null || value === undefined || value === '') return []
  return [value]
}

const textOf = (value) => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function TeamBlock({ label, team }) {
  if (!team) return null
  const strengths = asList(team.strengths)
  const weaknesses = asList(team.weaknesses)
  if (!strengths.length && !weaknesses.length && !team.summary) return null
  return (
    <div className="rounded-lg border border-[#1e2433] bg-[#131620] p-3">
      <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-slate-500">
        {label}
      </div>
      {team.summary && <p className="mt-1 text-[0.72rem] text-slate-300">{textOf(team.summary)}</p>}
      {strengths.length > 0 && (
        <div className="mt-2">
          <div className="font-mono text-[0.48rem] uppercase tracking-wide text-accent-green">
            Forces
          </div>
          <ul className="mt-1 space-y-0.5">
            {strengths.map((item, index) => (
              <li key={index} className="text-[0.68rem] leading-relaxed text-slate-400">
                + {textOf(item)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {weaknesses.length > 0 && (
        <div className="mt-2">
          <div className="font-mono text-[0.48rem] uppercase tracking-wide text-accent-red">
            Faiblesses
          </div>
          <ul className="mt-1 space-y-0.5">
            {weaknesses.map((item, index) => (
              <li key={index} className="text-[0.68rem] leading-relaxed text-slate-400">
                − {textOf(item)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Rapport IA Pro multi-sport : forces/faiblesses, scénarios, value bets, pièges, limites. */
export default function ProAiAnalysisReport({
  report,
  loading = false,
  error = '',
  onAdd = null,
  review = null,
  reviewSaving = false,
  reviewSaved = false,
}) {
  const data = report?.analysis_data || report?.report || report || {}
  const teams = data.teams_analysis || {}
  const homeTeam = teams.home || teams.homeTeam || null
  const awayTeam = teams.away || teams.awayTeam || null
  const scenarios = asList(data.probable_scenarios || data.scenarios)
  const valueBets = asList(data.value_bets || data.valueBets)
  const traps = asList(data.traps_to_avoid || data.traps)
  const contextFactors = asList(data.context_and_tournament_factors || data.context_factors)
  const missing = asList(data.missing_data || data.missingData)
  const risk = data.risk_level || data.riskLevel || '—'
  const confidence = Number(data.confidence)
  const selected = data.selection_label || data.selection || ''
  const odds = Number(data.odds)

  if (loading) {
    return (
      <div className="rounded-xl border border-[#1e2433] bg-[#131620] p-4 text-[0.72rem] text-slate-400">
        Analyse IA Pro en cours : lecture du marché, du contexte et des risques…
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-accent-gold/25 bg-accent-gold/[0.05] p-3 text-[0.7rem] leading-relaxed text-accent-gold">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
        <span>{error}</span>
      </div>
    )
  }
  if (!report) return null

  return (
    <div className="space-y-3">
      {review?.finished && (
        <PostMatchReview
          review={review}
          saving={reviewSaving}
          saved={reviewSaved}
          compact
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-accent-gold" />
          <span className="font-archivo text-[0.86rem] font-bold text-white">
            Rapport IA Pro
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge color="muted">Risque : {risk}</Badge>
          {Number.isFinite(confidence) && confidence > 0 && (
            <Badge color="gold">Confiance {Math.round(confidence)}%</Badge>
          )}
          {data.profile && <Badge color="muted">Profil : {data.profile}</Badge>}
        </div>
      </div>

      {(selected || Number.isFinite(odds)) && (
        <div className="rounded-xl border border-accent-red/30 bg-accent-red/[0.07] p-3">
          <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-slate-500">
            Sélection IA retenue
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-[0.8rem] font-semibold text-white">{selected || '—'}</span>
            {Number.isFinite(odds) && odds > 0 && (
              <span className="rounded-full border border-accent-red/40 bg-accent-red/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-green">
                {frNumber(odds)}
              </span>
            )}
            {data.selected_market_id && (
              <span className="truncate font-mono text-[0.5rem] text-slate-500">
                {data.selected_market_id}
              </span>
            )}
          </div>
          {data.reasoning && (
            <p className="mt-2 text-[0.72rem] leading-relaxed text-slate-300">{textOf(data.reasoning)}</p>
          )}
        </div>
      )}

      {(homeTeam || awayTeam) && (
        <div className="grid gap-2 sm:grid-cols-2">
          <TeamBlock label="Équipe domicile" team={homeTeam} />
          <TeamBlock label="Équipe extérieur" team={awayTeam} />
        </div>
      )}

      {contextFactors.length > 0 && (
        <div className="rounded-xl border border-[#1e2433] bg-[#131620] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-slate-500">
            <Target className="h-3 w-3 text-accent-gold" /> Contexte & tournoi
          </div>
          <ul className="mt-1.5 space-y-1">
            {contextFactors.map((item, index) => (
              <li key={index} className="text-[0.7rem] leading-relaxed text-slate-300">
                • {textOf(item)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {scenarios.length > 0 && (
        <div className="rounded-xl border border-[#1e2433] bg-[#131620] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-slate-500">
            <TrendingUp className="h-3 w-3 text-accent-gold" /> Scénarios probables
          </div>
          <ul className="mt-1.5 space-y-1">
            {scenarios.map((item, index) => (
              <li key={index} className="text-[0.7rem] leading-relaxed text-slate-300">
                {index + 1}. {textOf(item)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {valueBets.length > 0 && (
        <div className="rounded-xl border border-accent-green/20 bg-accent-green/[0.03] p-3">
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-green">
            Value bets détectés
          </div>
          <div className="mt-2 space-y-2">
            {valueBets.map((bet, index) => {
              const betOdds = Number(bet?.odds)
              return (
                <div
                  key={`${bet?.selection || bet?.label || index}-${index}`}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#1e2433] bg-[#131620] p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[0.74rem] font-semibold text-white">
                      {bet?.selection || bet?.label || 'Sélection'}
                    </div>
                    {bet?.market && (
                      <div className="mt-0.5 font-mono text-[0.5rem] uppercase tracking-wide text-slate-500">
                        {bet.market}
                        {Number.isFinite(betOdds) ? ` · cote ${frNumber(betOdds)}` : ''}
                        {bet?.confidence ? ` · ${Math.round(Number(bet.confidence))}%` : ''}
                      </div>
                    )}
                    {bet?.reasoning && (
                      <p className="mt-1 text-[0.66rem] leading-relaxed text-slate-400">
                        {textOf(bet.reasoning)}
                      </p>
                    )}
                  </div>
                  {onAdd && (
                    <button
                      type="button"
                      onClick={() => onAdd(bet)}
                      className="inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-accent-green/30 bg-accent-green/[0.06] px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-green transition hover:bg-accent-green/10"
                    >
                      {bet?.added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}{' '}
                      {bet?.added ? 'Dans le panier' : '+ Panier'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {traps.length > 0 && (
        <div className="rounded-xl border border-accent-red/25 bg-accent-red/[0.04] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-red">
            <ShieldAlert className="h-3 w-3" /> Pièges à éviter
          </div>
          <ul className="mt-1.5 space-y-1">
            {traps.map((item, index) => (
              <li key={index} className="text-[0.7rem] leading-relaxed text-slate-300">
                ! {textOf(item)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {missing.length > 0 && (
        <div className="rounded-xl border border-[#1e2433] bg-[#0e1017] p-3">
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-slate-500">
            Limites &amp; données manquantes
          </div>
          <ul className="mt-1.5 space-y-1">
            {missing.map((item, index) => (
              <li key={index} className="text-[0.68rem] leading-relaxed text-slate-400">
                • {textOf(item)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[0.58rem] leading-relaxed text-slate-600">
        18+ · Analyse statistique et IA sans garantie de gain. Posture critique : aucune sélection
        n’est « sûre » ni « garantie ». Jouez de manière responsable.
      </p>
    </div>
  )
}

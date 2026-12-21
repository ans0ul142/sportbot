import { matchById } from '../data/matches.js'
import { sportById } from '../data/sports.js'
import { competitionOf } from '../lib/pickCompetition.js'
import { formatOdds } from '../lib/format.js'
import { formatKickoffInUserTimezone } from '../lib/timezone.js'
import { probabilityPctOf, oneXBetOddOf } from '../lib/probability.js'

const STATUS_LABELS = {
  won: 'Gagné',
  lost: 'Perdu',
  pending: 'En cours',
}

/**
 * Ligne de sélection unifiée style coupon 1xBet (charte sombre Sportbot).
 * Utilisée par toutes les cartes de combinés : Dashboard, détail, Stratégie,
 * Pronos, MultiAnalyse et Historique.
 */
export default function TicketMatchRow({
  pick = {},
  sport: sportProp,
  onRemove = null,
  showSeparator = false,
  locked = false,
  evaluation = null,
  className = '',
  children = null,
}) {
  const match = matchById(pick?.matchId)
  const sport = sportById(sportProp || pick?.sport || match?.sport)
  const home = pick?.home || match?.home || 'Équipe 1'
  const away = pick?.away || match?.away || 'Équipe 2'
  const competition = competitionOf(pick) || 'Compétition'
  const kickoffLabel = formatKickoffInUserTimezone(
    pick?.date || pick?.kickoff || pick?.startTime || pick?.kickoffISO,
  )
  const market = pick?.marketLabel || pick?.ruleLabel || pick?.market || 'Marché'
  const selection = pick?.selection || pick?.tip || ''
  const rawScore = Number(pick?.aiScore ?? pick?.ai_score ?? pick?.confidenceScore)
  const aiScore = Number.isFinite(rawScore) && rawScore > 0 ? Math.round(rawScore) : null
  const status = evaluation?.status || pick?.status
  const probabilityPct = probabilityPctOf(pick)
  const oneXBetOdd = oneXBetOddOf(pick)
  const statusLabel = STATUS_LABELS[status] || null
  const statusClass =
    status === 'won'
      ? 'border-accent-green/30 bg-accent-green/10 text-accent-green'
      : status === 'lost'
        ? 'border-accent-red/30 bg-accent-red/10 text-accent-red'
        : 'border-accent-gold/30 bg-accent-gold/10 text-accent-gold'

  return (
    <div
      className={`relative overflow-visible bg-[#131620] ${
        showSeparator
          ? 'border-b border-dashed border-slate-700/70'
          : 'border-b-0'
      } ${className}`}
      data-ticket-row="true"
    >
      <div className="px-3 py-3">
        {/* Ligne 1 — sport, compétition, retrait */}
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="flex-shrink-0 text-sm">
            {sport?.emoji || '🏆'}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-1 text-xs text-slate-400">
            <span className="min-w-0 truncate" title={competition}>
              {competition}
            </span>
            {kickoffLabel && (
              <span className="flex-shrink-0 whitespace-nowrap text-slate-500" title={kickoffLabel}>
                · {kickoffLabel}
              </span>
            )}
          </span>
          {statusLabel && (
            <span
              className={`flex-shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[0.46rem] uppercase tracking-wide ${statusClass}`}
            >
              {statusLabel}
            </span>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                onRemove(pick)
              }}
              aria-label="Retirer ce match"
              title="Retirer ce match"
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-[#1e2433] text-sm leading-none text-slate-400 transition hover:border-accent-red/50 hover:text-accent-red"
            >
              ×
            </button>
          )}
        </div>

        {/* Ligne 2 — affiche */}
        <div className="mt-1.5 truncate text-sm font-semibold text-white">
          {home} - {away}
        </div>

        {/* Ligne 3 — probabilité en vedette, cote 1xBet en repère secondaire */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span
            className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-accent-green/40 bg-accent-green/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-green"
            data-probability-pill="true"
          >
            {locked ? '?? %' : probabilityPct !== null ? `${probabilityPct} %` : '— %'}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-slate-300">
            <span className="text-slate-500">{market}:</span>{' '}
            {locked ? (
              <span className="select-none blur-[3px]">Sélection masquée</span>
            ) : (
              selection || '—'
            )}
          </span>
          <span className="flex-shrink-0 font-mono text-[0.52rem] text-gray-500">
            {locked
              ? '· cote 1xBet ~?.??'
              : oneXBetOdd
                ? `· cote 1xBet ~${formatOdds(oneXBetOdd)}`
                : '· cote 1xBet —'}
          </span>
          {!locked && aiScore && (
            <span className="flex-shrink-0 rounded-full border border-[#1e2433] bg-[#0e1017] px-2 py-0.5 font-mono text-[0.48rem] font-bold uppercase tracking-wide text-accent-gold">
              IA {aiScore}/100
            </span>
          )}
        </div>

        {children && <div className="mt-1.5">{children}</div>}
      </div>

      {showSeparator && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2 -left-2 h-4 w-4 rounded-full bg-dark-bg"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2 -right-2 h-4 w-4 rounded-full bg-dark-bg"
          />
        </>
      )}
    </div>
  )
}

import { matchById } from '../data/matches.js'
import { leagueById } from '../data/leagues.js'
import { sportById } from '../data/sports.js'
import { competitionOf } from '../lib/pickCompetition.js'
import { formatOdds } from '../lib/format.js'
import { formatKickoffCardDate } from '../lib/timezone.js'
import { probabilityPctOf, oneXBetOddOf } from '../lib/probability.js'
import { shortMarketName, shortSelection } from '../lib/marketLabels.js'
import TeamCrest from './TeamCrest.jsx'

const shortCompetition = (competition = '') => {
  const map = {
    'Premier League': 'EPL',
    'La Liga': 'Liga',
    'Serie A': 'Serie A',
    'Ligue 1': 'Ligue 1',
    Bundesliga: 'Bundesliga',
    'Champions League': 'UCL',
    'Europa League': 'UEL',
    'Conference League': 'UECL',
    'Coupe du Monde': 'CDM',
  }
  if (map[competition]) return map[competition]
  if (/premier league/i.test(competition)) return 'EPL'
  if (/la ?liga/i.test(competition)) return 'Liga'
  const cleaned = String(competition || '').trim()
  return cleaned.length > 18 ? `${cleaned.slice(0, 16)}…` : cleaned || 'Compétition'
}

const parseScore = (value) => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'string') {
    const match = value.trim().match(/(\d+)\s*[-:]\s*(\d+)/)
    if (!match) return null
    return { home: Number(match[1]), away: Number(match[2]) }
  }
  if (Array.isArray(value) && value.length >= 2) {
    const home = Number(value[0])
    const away = Number(value[1])
    return Number.isFinite(home) && Number.isFinite(away) ? { home, away } : null
  }
  if (typeof value === 'object') {
    const home = Number(value.home ?? value.homeScore ?? value.home_goals)
    const away = Number(value.away ?? value.awayScore ?? value.away_goals)
    return Number.isFinite(home) && Number.isFinite(away) ? { home, away } : null
  }
  return null
}

const LIVE_RE = /live|1h|2h|ht|halftime|in progress|en cours/i
const FINISHED_RE = /finished|fulltime|full-time|ft|post|completed|aet|pen|termin/i

/**
 * Carte de sélection structurée en 3 zones — charte Kôrô Kalkul :
 * 1) en-tête discipline · pays · compétition + date/heure + pilule compétition ;
 * 2) confrontation centrée équipes + score (ou VS) + détail mi-temps/périodes ;
 * 3) cartouche marché/probabilité/cote + ligne Statut Gain / Perte / En cours.
 * Utilisée par tous les combinés : Dashboard, détail, Stratégie, Pronos,
 * MultiAnalyse, Historique et LA MONTANTE.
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
  const league = leagueById(pick?.leagueId || match?.leagueId)
  const home = pick?.home || match?.home || 'Équipe 1'
  const away = pick?.away || match?.away || 'Équipe 2'
  const competition = competitionOf(pick) || match?.leagueName || league?.name || 'Compétition'
  const country = pick?.country || match?.country || league?.country || ''
  const discipline = sport?.name || 'Football'
  const label = [discipline, country, competition].filter(Boolean).join(' · ')
  const kickoffISO =
    pick?.kickoffISO ||
    pick?.kickoff_iso ||
    pick?.date ||
    pick?.startTime ||
    match?.kickoffISO ||
    match?.date ||
    pick?.kickoff ||
    ''
  const dateLabel = formatKickoffCardDate(kickoffISO) || '—'
  const rawMarket = pick?.marketLabel || pick?.ruleLabel || pick?.market || 'Marché'
  const rawSelection = pick?.selection || pick?.tip || ''
  const market = shortMarketName(rawMarket)
  const selection = shortSelection({
    market: rawMarket,
    selection: rawSelection,
    home,
    away,
  })
  const rawScore = Number(pick?.aiScore ?? pick?.ai_score ?? pick?.confidenceScore)
  const aiScore = Number.isFinite(rawScore) && rawScore > 0 ? Math.round(rawScore) : null
  const status = evaluation?.status || pick?.status
  const probabilityPct = probabilityPctOf(pick)
  const oneXBetOdd = oneXBetOddOf(pick)
  const homeBadge = pick?.homeBadge || pick?.homeLogo || match?.homeBadge || match?.homeLogo || null
  const awayBadge = pick?.awayBadge || pick?.awayLogo || match?.awayBadge || match?.awayLogo || null

  const scoreSource =
    pick?.matchScore ??
    pick?.score ??
    pick?.finalScore ??
    pick?.final_score ??
    pick?.evaluation?.score ??
    pick?.evaluation?.actual ??
    match?.score ??
    match?.finalScore
  const score = parseScore(scoreSource)
  const matchStatusRaw = String(
    pick?.matchStatus || pick?.match_status || match?.status || (score ? 'finished' : ''),
  ).toLowerCase()
  const selectionStatus = String(status || '').toLowerCase()
  const isWon = selectionStatus === 'won'
  const isLost = selectionStatus === 'lost'
  const isExpired = selectionStatus === 'expired' || Boolean(pick?.expired)
  const isVoid = selectionStatus === 'void' || selectionStatus === 'cancelled'
  const isLive = Boolean(pick?.isLive) || LIVE_RE.test(matchStatusRaw)
  const isFinished =
    isExpired ||
    FINISHED_RE.test(matchStatusRaw) ||
    (!isLive && (isWon || isLost)) ||
    (Boolean(score) && !isLive && !/upcoming|scheduled|ns/i.test(matchStatusRaw))
  const showScore = isLive || isFinished
  const scoreText = score ? `${score.home}:${score.away}` : '—'

  const rawDetail =
    pick?.scoreDetail ||
    pick?.score_detail ||
    pick?.periodScores ||
    pick?.period_scores ||
    pick?.periods ||
    pick?.halfScore ||
    pick?.half_score ||
    pick?.evaluation?.halfScore ||
    match?.halfScore ||
    match?.htScore ||
    match?.halftime
  let detailText = ''
  if (typeof rawDetail === 'string' && rawDetail.trim()) {
    detailText = rawDetail.trim()
  } else if (Array.isArray(rawDetail) && rawDetail.length) {
    const parts = rawDetail
      .map((item) => parseScore(item))
      .filter(Boolean)
      .map((item) => `${item.home}:${item.away}`)
    if (parts.length) detailText = `(${parts.join(', ')})`
  } else {
    const half = parseScore(rawDetail)
    if (half) detailText = `(${half.home}:${half.away})`
  }

  const showStatus = isWon || isLost || isLive || isFinished || isExpired || isVoid
  const statusText = isWon
    ? 'Gain'
    : isLost
      ? 'Perte'
      : isExpired
        ? 'Expiré'
        : isVoid
          ? 'Annulé'
          : 'En cours'
  const statusClass = isWon
    ? 'text-accent-green font-bold'
    : isLost
      ? 'text-red-400 font-bold'
      : isExpired || isVoid
        ? 'text-slate-400 font-bold'
        : 'text-amber-400'

  return (
    <div
      className={`relative overflow-visible bg-[#131620] ${
        showSeparator
          ? 'border-b border-dashed border-slate-700/70'
          : 'border-b-0'
      } ${className}`}
      data-ticket-row="true"
      data-ticket-status={statusText.toLowerCase()}
    >
      {/* Zone 1 — en-tête sélection */}
      <div className="flex items-start justify-between gap-2 px-3 pb-2 pt-3" data-ticket-zone="header">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span aria-hidden="true" className="flex-shrink-0 text-sm">
              {sport?.emoji || '🏆'}
            </span>
            <span className="min-w-0 break-words font-medium text-slate-300" title={label}>
              {label}
            </span>
          </div>
          <div
            className="mt-0.5 font-mono text-[0.62rem] text-slate-500"
            data-ticket-date="true"
          >
            {dateLabel}
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <span
            className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[0.48rem] font-bold uppercase tracking-wide text-slate-300"
            data-ticket-competition="true"
            title={competition}
          >
            {shortCompetition(competition)}
          </span>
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
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-[#1e2433] bg-[#0b0d13] text-sm leading-none text-slate-400 transition hover:border-accent-red/50 hover:text-accent-red"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Zone 2 — confrontation centrée */}
      <div
        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3"
        data-ticket-zone="match"
      >
        <div className="flex min-w-0 items-center justify-end gap-2">
          <span className="min-w-0 truncate text-right text-sm font-semibold text-white">
            {home}
          </span>
          <TeamCrest name={home} src={homeBadge} size={28} />
        </div>
        <div className="flex min-w-[62px] flex-col items-center justify-center px-1 text-center">
          {showScore ? (
            <>
              <span
                className="font-archivo text-xl font-black leading-none text-white"
                data-ticket-score="true"
              >
                {scoreText}
              </span>
              {detailText && (
                <span
                  className="mt-0.5 text-[0.5rem] leading-tight text-gray-500"
                  data-ticket-score-detail="true"
                >
                  {detailText}
                </span>
              )}
              {isLive && (
                <span className="mt-1 inline-flex items-center gap-1 font-mono text-[0.44rem] font-bold uppercase tracking-wide text-amber-400">
                  <span className="h-1 w-1 animate-pulse rounded-full bg-amber-400" /> En direct
                </span>
              )}
            </>
          ) : (
            <>
              <span className="font-archivo text-base font-black leading-none text-white">
                VS
              </span>
              <span className="mt-1 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[0.42rem] uppercase tracking-wide text-slate-500">
                À venir
              </span>
            </>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <TeamCrest name={away} src={awayBadge} size={28} />
          <span className="min-w-0 truncate text-left text-sm font-semibold text-white">
            {away}
          </span>
        </div>
      </div>

      {/* Zone 3 — cartouche marché / probabilité / cote / statut */}
      <div
        className="border-t border-white/[0.06] bg-[#0b0d13] px-3 py-2.5"
        data-ticket-zone="market"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-start gap-1.5">
            <span
              className="inline-flex flex-shrink-0 items-center rounded-full border border-accent-green/40 bg-accent-green/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-green"
              data-probability-pill="true"
            >
              {locked ? '?? %' : probabilityPct !== null ? `${probabilityPct} %` : '— %'}
            </span>
            <span
              className="min-w-0 flex-1 whitespace-normal break-words text-xs leading-snug text-slate-200"
              data-ticket-market="true"
            >
              {locked ? (
                <>
                  <span className="text-slate-500">{market} :</span>{' '}
                  <span className="select-none blur-[3px]">Sélection masquée</span>
                </>
              ) : (
                <>
                  <span className="text-slate-500">{market} :</span> {selection || '—'}
                </>
              )}
            </span>
          </div>
          <div className="flex flex-shrink-0 items-center gap-1.5">
            {!locked && aiScore && (
              <span className="rounded-full border border-[#1e2433] bg-[#0e1017] px-1.5 py-0.5 font-mono text-[0.44rem] font-bold uppercase tracking-wide text-accent-gold">
                IA {aiScore}/100
              </span>
            )}
            <span
              className="font-mono text-sm font-black text-accent-green"
              data-ticket-odds="true"
              title="Cote calibrée 1xBet"
            >
              {locked ? '??.??' : oneXBetOdd ? formatOdds(oneXBetOdd) : '—'}
            </span>
          </div>
        </div>

        {showStatus && (
          <div
            className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-2"
            data-ticket-status-row="true"
          >
            <span className="font-mono text-[0.56rem] uppercase tracking-wide text-slate-400">
              Statut :
            </span>
            <span className={`font-mono text-[0.62rem] ${statusClass}`}>{statusText}</span>
          </div>
        )}

        {children && <div className="mt-2">{children}</div>}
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

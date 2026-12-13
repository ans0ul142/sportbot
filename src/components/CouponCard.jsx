import { Check, Lock, MessageCircle, Send } from 'lucide-react'
import { comboStyles } from '../data/combos'
import { matchById } from '../data/matches'
import { leagueById } from '../data/leagues'
import { sportById } from '../data/sports'
import { useAuth } from '../lib/auth'
import {
  BOOKMAKER_LINKS,
  buildComboShareText,
  copyText,
  formatTicketFor1xBet,
  formatTicketForBetclic,
  openShare,
  telegramShareUrl,
  whatsappShareUrl,
} from '../lib/share'
import { buildOddsComparison, formatOddsComparison } from '../lib/odds'
import TeamCrest from './TeamCrest'
import { formatOdds } from '../lib/format'

/**
 * Carte de combiné — utilisée sur la landing (étape 1), le dashboard
 * et la page détail. `locked` masque les sélections (paywall).
 */
export default function CouponCard({
  combo,
  locked = false,
  compact = false,
  showConfidence = true,
  className = '',
}) {
  const style = comboStyles[combo.styleKey] || comboStyles.equilibre
  const picks = combo.picks || []
  const sport = sportById(combo.sport)
  const { user } = useAuth()

  const shareText = () =>
    buildComboShareText(combo, { ref: user?.referralCode || null, locked })

  const copyBookmakerTicket = async (provider) => {
    const ticket =
      provider === 'oneXBet' ? formatTicketFor1xBet(combo) : formatTicketForBetclic(combo)
    await copyText(ticket)
    openShare(BOOKMAKER_LINKS[provider])
  }

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d14] ${className}`}
      style={{ boxShadow: `0 20px 50px -30px ${style.glow}` }}
    >
      {/* En-tête */}
      <div className="flex items-center justify-between px-4 pb-3 pt-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="font-archivo text-[0.95rem] font-extrabold uppercase tracking-wide"
            style={{ color: style.accent }}
          >
            {combo.label}
          </span>
          {sport && (
            <span
              className="flex-shrink-0 rounded border border-white/8 px-1.5 py-0.5 font-mono text-[0.5rem] uppercase tracking-[0.08em] text-gray-500"
              title={sport.name}
            >
              <span aria-hidden="true">{sport.emoji}</span> {sport.short}
            </span>
          )}
        </div>
        {combo.status === 'won' ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[0.6rem] font-bold uppercase tracking-[0.08em] text-accent-green">
            <Check className="h-3.5 w-3.5" strokeWidth={3} /> Validé
          </span>
        ) : (
          <span className="whitespace-nowrap font-mono text-[0.6rem] uppercase tracking-[0.1em] text-gray-500">
            {combo.picks.length} sélections
          </span>
        )}
      </div>

      {/* Sélections */}
      <div className="px-4">
        {picks.map((pick, i) => {
          const m = matchById(pick.matchId)
          // Les combinés générés référencent des matchs réels absents de
          // `src/data/matches.js` : on retombe sur les champs du pick.
          const home = m?.home || pick.home || '—'
          const away = m?.away || pick.away || '—'
          const kickoff = m?.kickoff || pick.kickoff || '—'
          const leagueName = (m && leagueById(m.leagueId)?.name) || pick.leagueName || '—'

          return (
            <div key={`${pick.matchId}-${pick.market}-${i}`} className="relative">
              <div className="flex items-start gap-3 py-2.5">
                <div className="w-9 pt-0.5 font-mono text-[0.6rem] leading-tight text-gray-500">
                  {kickoff}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 truncate font-mono text-[0.54rem] uppercase tracking-[0.1em] text-gray-600">
                    {leagueName}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <TeamCrest name={home} size={14} />
                    <span className="truncate text-[0.76rem] font-semibold text-white">{home}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <TeamCrest name={away} size={14} />
                    <span className="truncate text-[0.76rem] font-semibold text-white">{away}</span>
                  </div>
                  <div className="mt-1.5 text-[0.72rem] font-medium text-gray-300">
                    {locked ? <span className="blur-[3px] select-none">Victoire équipe</span> : pick.selection}
                  </div>
                  {pick.rule && pick.rule !== 'Repli' && (
                    <div className="mt-1 font-mono text-[0.48rem] uppercase tracking-[0.08em] text-accent-gold/80">
                      R{pick.rule} · {pick.ruleLabel}
                      {pick.successRate ? ` · ${pick.successRate}%` : ''}
                    </div>
                  )}
                  {!locked && (() => {
                    const comparison =
                      pick.oddsComparison ||
                      buildOddsComparison({
                        probability: pick.probability || 1 / Number(pick.odds),
                        marketOdd: pick.odds,
                        market: pick.market,
                        selection: pick.selection,
                      })
                    return (
                      <>
                        <div
                          className="mt-1 font-mono text-[0.46rem] leading-relaxed text-gray-600"
                          title={comparison.explanation}
                        >
                          {comparison.source} · {comparison.observedTime} · {formatOddsComparison(comparison)}
                        </div>
                        <div className="mt-0.5 truncate text-[0.44rem] text-gray-600" title={comparison.explanation}>
                          {comparison.explanation}
                        </div>
                      </>
                    )
                  })()}
                </div>

                <div className="flex flex-col items-end pt-0.5">
                  <span className="font-mono text-[0.85rem] font-bold text-white">
                    {locked ? '?.??' : formatOdds(pick.odds)}
                  </span>
                  <span className="font-mono text-[0.6rem] text-gray-500">{pick.confidence}%</span>
                </div>
              </div>
              {i < picks.length - 1 && <div className="h-px w-full bg-white/[0.06]" />}
            </div>
          )
        })}
      </div>

      {/* Pied : cote totale */}
      <div className="mt-1 flex items-center justify-between border-t border-white/[0.07] bg-black/40 px-4 py-3">
        <div className="flex items-center gap-2">
          {locked && <Lock className="h-3.5 w-3.5 text-gray-600" />}
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gray-500">
            Cote
          </span>
          <div className="ml-1 flex items-center gap-1">
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                openShare(whatsappShareUrl(shareText()))
              }}
              title="Partager sur WhatsApp"
              aria-label="Partager sur WhatsApp"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-white/8 text-gray-500 transition hover:border-accent-green/40 hover:text-accent-green"
            >
              <MessageCircle className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                const text = shareText()
                openShare(telegramShareUrl(text, ''))
              }}
              title="Partager sur Telegram"
              aria-label="Partager sur Telegram"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-white/8 text-gray-500 transition hover:border-accent-green/40 hover:text-accent-green"
            >
              <Send className="h-3 w-3" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {showConfidence && combo.averageSuccessRate > 0 && (
            <span className="font-mono text-[0.62rem] text-accent-gold">
              {combo.averageSuccessRate}% réussite
            </span>
          )}
          {showConfidence && (
            <span className="font-mono text-[0.62rem] text-gray-500">{combo.confidence}% conf.</span>
          )}
          <span className="font-archivo text-xl font-black leading-none text-accent-green">
            {locked ? '??.??' : formatOdds(combo.totalOdds)}
          </span>
        </div>
      </div>

      {!locked && (
        <div className="flex gap-1.5 border-t border-white/[0.07] px-4 py-2">
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              copyBookmakerTicket('oneXBet')
            }}
            className="flex-1 rounded-md border border-accent-gold/25 bg-accent-gold/[0.05] px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-accent-gold"
          >
            Copier 1xBet
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              copyBookmakerTicket('betclic')
            }}
            className="flex-1 rounded-md border border-white/10 px-2 py-1 font-mono text-[0.5rem] uppercase tracking-wide text-gray-400"
          >
            Copier Betclic
          </button>
        </div>
      )}
    </div>
  )
}

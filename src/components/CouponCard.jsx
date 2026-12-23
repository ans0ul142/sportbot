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
import { buildOddsComparison, comboTotalOdds } from '../lib/odds'
import OddsComparisonNote from './OddsComparisonNote'
import TeamCrest from './TeamCrest'
import TicketMatchRow from './TicketMatchRow'
import { formatOdds } from '../lib/format'
import { displayLabel } from '../lib/marketLabels'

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
            {displayLabel(combo.label)}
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
      <div className="px-0">
        {picks.map((pick, i) => (
          <TicketMatchRow
            key={`${pick.matchId}-${pick.market}-${i}`}
            pick={pick}
            sport={combo.sport}
            locked={locked}
            showSeparator={i < picks.length - 1}
          />
        ))}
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
            {locked ? '??.??' : formatOdds(comboTotalOdds(combo))}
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

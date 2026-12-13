import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, MessageCircle, Send, Sparkles, Wand2 } from 'lucide-react'
import { fetchWorldMatches } from '../lib/api'
import { analyzeWorldMatch } from '../lib/strategyBoard'
import {
  MAX_MULTI_MATCHES,
  MIN_MULTI_ODDS,
  bestMultiMarket,
  buildMultiCoupon,
} from '../lib/multiCoupon'
import { openShare, telegramShareUrl, whatsappShareUrl, copyText, formatTicketFor1xBet, formatTicketForBetclic, BOOKMAKER_LINKS } from '../lib/share'
import { buildOddsComparison, formatOddsComparison } from '../lib/odds'
import { frNumber } from '../lib/format'
import { Badge } from '../components/ui'

export default function MultiAnalyse() {
  const [world, setWorld] = useState({ matches: [], loading: true, error: null })
  const [selected, setSelected] = useState([])
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let alive = true
    fetchWorldMatches()
      .then((data) => {
        if (!alive) return
        setWorld({
          matches: (data.matches || []).filter(
            (match) => match.sport === 'football' && match.status !== 'finished',
          ),
          loading: false,
          error: data.error || null,
        })
      })
      .catch((error) => {
        if (alive) setWorld({ matches: [], loading: false, error: error.message })
      })
    return () => {
      alive = false
    }
  }, [])

  const entries = useMemo(
    () =>
      world.matches
        .map((match) => {
          const analysis = analyzeWorldMatch(match)
          if (!analysis) return null
          return {
            match,
            prediction: analysis.prediction,
            best: bestMultiMarket(analysis.prediction, { sport: 'football' }),
          }
        })
        .filter(Boolean),
    [world.matches],
  )

  const eligible = useMemo(() => entries.filter((entry) => entry.best), [entries])

  useEffect(() => {
    if (!eligible.length) return
    setSelected((current) => {
      if (current.length) return current
      return eligible.slice(0, MAX_MULTI_MATCHES).map((entry) => entry.match.id)
    })
  }, [eligible])

  const selectedEntries = selected
    .map((id) => entries.find((entry) => entry.match.id === id))
    .filter(Boolean)
  const coupon = buildMultiCoupon(entries, { selectedIds: selected })
  const counter = selectedEntries.length

  const toggleMatch = (id) => {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id)
      if (current.length >= MAX_MULTI_MATCHES) return current
      return [...current, id]
    })
  }

  const autoFill = () => {
    setSelected(eligible.slice(0, MAX_MULTI_MATCHES).map((entry) => entry.match.id))
  }

  const couponText = () => {
    if (!coupon.picks.length) return ''
    return [
      `🔥 ${coupon.label} — Sportbot`,
      '',
      ...coupon.picks.map(
        (pick) =>
          `• ${pick.home} – ${pick.away} : ${pick.selection} (${pick.market}) @ ${frNumber(pick.odds)}`,
      ),
      '',
      `Cote totale : ${frNumber(coupon.totalOdds)} · ${coupon.count}/${MAX_MULTI_MATCHES} matchs`,
    ].join('\n')
  }

  const copyCoupon = async () => {
    try {
      await navigator.clipboard.writeText(couponText())
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* clipboard indisponible */
    }
  }

  const copyBookmaker = async (provider) => {
    const ticket =
      provider === 'oneXBet' ? formatTicketFor1xBet(coupon) : formatTicketForBetclic(coupon)
    await copyText(ticket)
    openShare(BOOKMAKER_LINKS[provider])
  }

  return (
    <div className="mt-5">
      <div className="rounded-2xl border border-accent-gold/25 bg-accent-gold/[0.06] p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent-gold" />
          <span className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-accent-gold">
            Analyse Pro · Max 15
          </span>
          <Badge color="gold">Cote &gt; 1,50</Badge>
        </div>
        <p className="mt-2 text-[0.78rem] leading-relaxed text-gray-300">
          <strong className="text-white">Maximum 15 matchs par combiné</strong> — Sélectionnez
          jusqu'à 15 matchs (ou remplissage auto) pour générer directement votre coupon combiné
          unique. Tous les marchés sont explorés et filtrés à <strong>cote &gt; 1,50</strong>.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono text-[0.68rem] uppercase tracking-[0.1em] text-gray-300">
          {counter} / {MAX_MULTI_MATCHES} matchs sélectionnés
        </div>
        <button
          onClick={autoFill}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/30 bg-accent-gold/[0.06] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold"
        >
          <Wand2 className="h-3.5 w-3.5" /> Remplissage auto
        </button>
      </div>

      {world.loading ? (
        <p className="mt-4 text-[0.78rem] text-gray-500">Chargement des matchs…</p>
      ) : eligible.length === 0 ? (
        <p className="mt-4 text-[0.78rem] text-gray-500">
          Aucun marché avec une cote &gt; 1,50 pour le moment.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_360px]">
          <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
            {eligible.map((entry) => {
              const id = entry.match.id
              const checked = selected.includes(id)
              return (
                <button
                  key={id}
                  onClick={() => toggleMatch(id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                    checked
                      ? 'border-accent-green/30 bg-accent-green/[0.06]'
                      : 'border-white/8 bg-white/[0.02] hover:bg-white/[0.04]'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-accent-green bg-accent-green/20 text-accent-green'
                        : 'border-white/20'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.76rem] font-medium text-white">
                      {entry.match.home} – {entry.match.away}
                    </span>
                    <span className="block truncate font-mono text-[0.52rem] text-gray-500">
                      {entry.match.leagueName} · {entry.match.kickoff}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[0.62rem] text-gray-300">
                      {entry.best.selection}
                    </span>
                    <span className="font-mono text-[0.62rem] text-accent-green">
                      {frNumber(entry.best.odds)}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
                Coupon unique
              </span>
              <span className="font-mono text-[0.55rem] text-gray-500">
                {coupon.count}/{MAX_MULTI_MATCHES}
              </span>
            </div>
            <div className="mt-2 space-y-1.5">
              {coupon.picks.length ? (
                coupon.picks.map((pick) => (
                  <div key={pick.matchId} className="flex items-start gap-2 text-[0.68rem]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-gray-300">
                        {pick.home} – {pick.away}
                      </span>
                      <span className="block truncate text-[0.58rem] text-gray-500">
                        {pick.selection} · {pick.market}
                      </span>
                      {(() => {
                        const comparison =
                          pick.oddsComparison ||
                          buildOddsComparison({
                            probability: pick.probability,
                            marketOdd: pick.odds,
                            market: pick.market,
                            selection: pick.selection,
                          })
                        return (
                          <>
                            <span className="block text-[0.48rem] text-gray-600">
                              {comparison.source} · {comparison.observedTime} · {formatOddsComparison(comparison)}
                            </span>
                            <span className="block truncate text-[0.46rem] text-gray-600">
                              {comparison.explanation}
                            </span>
                          </>
                        )
                      })()}
                    </span>
                    <span className="font-mono text-accent-green">{frNumber(pick.odds)}</span>
                  </div>
                ))
              ) : (
                <p className="text-[0.72rem] text-gray-500">
                  Sélectionnez des matchs pour générer le coupon.
                </p>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2">
              <span className="font-mono text-[0.55rem] uppercase tracking-wide text-gray-500">
                Cote totale
              </span>
              <span className="font-archivo text-xl font-black text-accent-green">
                {coupon.totalOdds ? frNumber(coupon.totalOdds) : '—'}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              <button
                onClick={copyCoupon}
                disabled={!coupon.picks.length}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-300 disabled:opacity-40"
              >
                <Copy className="h-3 w-3" /> {copied ? 'Copié' : 'Copier'}
              </button>
              <button
                onClick={() => {
                  const text = couponText()
                  openShare(whatsappShareUrl(text))
                }}
                disabled={!coupon.picks.length}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-accent-green/25 px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-green disabled:opacity-40"
              >
                <MessageCircle className="h-3 w-3" /> WhatsApp
              </button>
              <button
                onClick={() => {
                  const text = couponText()
                  openShare(telegramShareUrl(text, ''))
                }}
                disabled={!coupon.picks.length}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-300 disabled:opacity-40"
              >
                <Send className="h-3 w-3" /> Telegram
              </button>
              <button
                onClick={() => copyBookmaker('oneXBet')}
                disabled={!coupon.picks.length}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-accent-gold/25 px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-accent-gold disabled:opacity-40"
              >
                Copier 1xBet
              </button>
              <button
                onClick={() => copyBookmaker('betclic')}
                disabled={!coupon.picks.length}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 px-2 py-1.5 font-mono text-[0.5rem] uppercase tracking-wide text-gray-300 disabled:opacity-40"
              >
                Copier Betclic
              </button>
            </div>
            <p className="mt-2 text-center font-mono text-[0.5rem] text-gray-600">
              Cote minimale &gt; {MIN_MULTI_ODDS} · maximum {MAX_MULTI_MATCHES} matchs
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

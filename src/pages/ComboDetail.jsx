import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Clock, MessageCircle, Send, ShieldCheck, ShoppingBag, X } from 'lucide-react'
import { comboById, comboStyles } from '../data/combos'
import { leagueById } from '../data/leagues'
import { matchById } from '../data/matches'
import { sportById } from '../data/sports'
import { useBasket } from '../lib/basket'
import { useAuth } from '../lib/auth'
import { combosFromPrevisions, loadPrevisions } from '../lib/previsions'
import {
  BOOKMAKER_LINKS,
  buildComboShareText,
  comboShareUrl,
  copyText,
  formatTicketFor1xBet,
  formatTicketForBetclic,
  openShare,
  telegramShareUrl,
  whatsappShareUrl,
} from '../lib/share'
import { buildOddsComparison, formatOddsComparison } from '../lib/odds'
import CouponCard from '../components/CouponCard'
import LegalDisclaimer from '../components/LegalDisclaimer'
import TeamCrest from '../components/TeamCrest'
import { Badge, Button, ConfidenceRing, SectionHead } from '../components/ui'
import { frNumber } from '../lib/format'

export default function ComboDetail() {
  const { id } = useParams()
  const { add, has } = useBasket()
  const { user } = useAuth()

  const copyBookmakerTicket = async (provider) => {
    const ticket =
      provider === 'oneXBet' ? formatTicketFor1xBet(combo) : formatTicketForBetclic(combo)
    await copyText(ticket)
    openShare(BOOKMAKER_LINKS[provider])
  }
  // Repli instantané sur le combiné statique, remplacé par celui du jour.
  const [combo, setCombo] = useState(() => comboById(id))
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)

    loadPrevisions()
      .then((previsions) => {
        const daily = combosFromPrevisions(previsions)
        const found = daily?.find((item) => item.id === id)
        if (alive && found) setCombo(found)
      })
      .catch(() => {
        /* fichier absent : le statique reste affiché */
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [id])

  if (!combo) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        {loading ? (
          <p className="font-mono text-[0.62rem] uppercase tracking-[0.16em] text-gray-500">
            Chargement du combiné…
          </p>
        ) : (
          <>
            <p className="text-sm text-gray-400">Ce combiné n'existe pas.</p>
            <Button to="/dashboard" className="mt-5">
              Retour au dashboard
            </Button>
          </>
        )}
      </div>
    )
  }

  const style = comboStyles[combo.styleKey]
  const sport = sportById(combo.sport)

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-gray-500 transition hover:text-white"
      >
        <ArrowLeft className="h-3 w-3" /> Tous les combinés
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className="font-archivo text-2xl font-black uppercase tracking-wide"
              style={{ color: style.accent }}
            >
              {combo.label}
            </span>
            {combo.status === 'won' && (
              <Badge color="green">
                <Check className="h-2.5 w-2.5" strokeWidth={4} /> Validé
              </Badge>
            )}
          </div>
          <p className="mt-1 text-[0.82rem] text-gray-400">{combo.tagline}</p>
          {sport && (
            <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
              <span className="rounded border border-white/8 px-1.5 py-0.5">
                <span aria-hidden="true">{sport.emoji}</span> {sport.name}
              </span>
              <span>{combo.picks.length} sélection{combo.picks.length > 1 ? 's' : ''}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center">
            <ConfidenceRing value={combo.confidence} size={54} color={style.accent} />
            <span className="absolute font-mono text-[0.6rem] font-bold text-white">
              {combo.confidence}%
            </span>
          </div>
          <div>
            <div className="font-mono text-[0.52rem] uppercase tracking-[0.14em] text-gray-500">
              Cote totale
            </div>
            <div className="font-archivo text-2xl font-black leading-tight text-accent-green">
              {frNumber(combo.totalOdds)}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={() => {
            const text = buildComboShareText(combo, { ref: user?.referralCode || null })
            openShare(whatsappShareUrl(text))
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-green/25 bg-accent-green/[0.06] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-green transition hover:bg-accent-green/10"
        >
          <MessageCircle className="h-3.5 w-3.5" /> Partager WhatsApp
        </button>
        <button
          onClick={() => {
            const text = buildComboShareText(combo, { ref: user?.referralCode || null })
            const url = comboShareUrl(combo, { ref: user?.referralCode || null })
            openShare(telegramShareUrl(text, url))
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-300 transition hover:bg-white/5"
        >
          <Send className="h-3.5 w-3.5" /> Partager Telegram
        </button>
        <button
          onClick={() => copyBookmakerTicket('oneXBet')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/25 bg-accent-gold/[0.05] px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold"
        >
          Copier 1xBet
        </button>
        <button
          onClick={() => copyBookmakerTicket('betclic')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-300"
        >
          Copier Betclic
        </button>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]">
        {/* Sélections */}
        <div className="space-y-3">
          {combo.picks.map((pick, i) => {
            const m = matchById(pick.matchId)
            // Combinés générés : champs embarqués dans le pick (matchs réels).
            const home = m?.home || pick.home || '—'
            const away = m?.away || pick.away || '—'
            const kickoff = m?.kickoff || pick.kickoff || '—'
            const leagueName = (m && leagueById(m.leagueId)?.name) || pick.leagueName || '—'
            const inBasket = has(`${pick.matchId}-${pick.market}`)
            return (
              <div key={`${pick.matchId}-${pick.market}-${i}`} className="card p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-gray-500">
                    <span>{leagueName}</span>
                    <span className="text-gray-700">·</span>
                    <Clock className="h-3 w-3" />
                    <span>{kickoff}</span>
                  </div>
                  <Badge color={pick.status === 'won' ? 'green' : 'muted'}>{pick.status}</Badge>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <TeamCrest name={home} size={20} />
                      <span className="text-[0.88rem] font-semibold text-white">{home}</span>
                      {m?.status === 'live' && (
                        <span className="font-mono text-[0.6rem] text-accent-red">
                          {m.score?.home}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <TeamCrest name={away} size={20} />
                      <span className="text-[0.88rem] font-semibold text-white">{away}</span>
                      {m?.status === 'live' && (
                        <span className="font-mono text-[0.6rem] text-accent-red">
                          {m.score?.away}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-right">
                    <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
                      {pick.market}
                    </div>
                    <div className="mt-0.5 text-[0.8rem] font-semibold text-white">
                      {pick.selection}
                    </div>
                    {pick.rule && pick.rule !== 'Repli' && (
                      <div className="mt-0.5 font-mono text-[0.5rem] uppercase tracking-[0.08em] text-accent-gold/80">
                        R{pick.rule} · {pick.ruleLabel}
                        {pick.successRate ? ` · ${pick.successRate}%` : ''}
                      </div>
                    )}
                    {(() => {
                      const comparison =
                        pick.oddsComparison ||
                        buildOddsComparison({
                          probability: pick.probability || 1 / Number(pick.odds),
                          marketOdd: pick.odds,
                          market: pick.market,
                          selection: pick.selection,
                        })
                      return (
                        <div className="mt-1 text-left">
                          <div className="font-mono text-[0.5rem] text-gray-500">
                            {comparison.source} · {comparison.observedTime} · {formatOddsComparison(comparison)}
                          </div>
                          <div className="mt-0.5 text-[0.58rem] leading-relaxed text-gray-500">
                            {comparison.explanation}
                          </div>
                        </div>
                      )
                    })()}
                    <div className="mt-1 flex items-center justify-end gap-2">
                      <span className="font-mono text-[0.82rem] font-bold text-accent-green">
                        {frNumber(pick.odds)}
                      </span>
                      <span className="font-mono text-[0.55rem] text-gray-500">
                        {pick.confidence}%
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() =>
                    add({
                      matchId: pick.matchId,
                      market: pick.market,
                      selection: pick.selection,
                      odds: pick.odds,
                      home,
                      away,
                      kickoff,
                    })
                  }
                  disabled={inBasket}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/8 py-2 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-gray-400 transition hover:border-accent-red/40 hover:text-white disabled:opacity-40"
                >
                  {inBasket ? (
                    <>
                      <Check className="h-3 w-3 text-accent-green" /> Dans le panier
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="h-3 w-3" /> Ajouter au panier
                    </>
                  )}
                </button>
              </div>
            )
          })}
        </div>

        {/* Colonne récap */}
        <div className="space-y-3">
          <CouponCard combo={combo} showConfidence={false} />

          <div className="card p-4">
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Mise conseillée
            </div>
            <div className="mt-1 font-archivo text-xl font-black text-white">
              {frNumber(combo.stake, 0)} FCFA
            </div>
            <div className="mt-3 space-y-1.5 border-t border-white/8 pt-3 text-[0.72rem]">
              <Row label="Gain potentiel" value={`${frNumber(combo.stake * combo.totalOdds, 0)} FCFA`} green />
              <Row label="Sélections" value={String(combo.picks.length)} />
              <Row label="Confiance IA" value={`${combo.confidence}%`} />
              {combo.averageSuccessRate > 0 && (
                <Row label="Taux de réussite moyen" value={`${combo.averageSuccessRate}%`} green />
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[0.66rem] leading-relaxed text-gray-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-gray-600" />
            Pronostic indicatif. Aucun gain n'est garanti — jouez avec modération (18+).
          </div>
        </div>
      </div>

      <LegalDisclaimer className="mt-4" />
    </div>
  )
}

function Row({ label, value, green }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-gray-500">{label}</span>
      <span className={`font-mono font-bold ${green ? 'text-accent-green' : 'text-white'}`}>
        {value}
      </span>
    </div>
  )
}

import { useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  Check,
  ClipboardList,
  Layers,
  ListChecks,
  Plus,
  ShieldAlert,
  Target,
  TrendingUp,
} from 'lucide-react'
import { Badge } from './ui'
import { frNumber } from '../lib/format'
import PostMatchReview from './PostMatchReview'
import { buildProfileRecommendations } from '../lib/profileRecommendations'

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

const clampPct = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round(Math.max(0, Math.min(100, number <= 1 ? number * 100 : number)))
}

const probabilityPct = (value) => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return null
  return clampPct(number <= 1 ? number * 100 : number)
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

const TABS = [
  { id: 'synthese', label: 'Synthèse', Icon: BarChart3 },
  { id: 'marches', label: 'Marchés', Icon: Layers },
  { id: 'scenarios', label: 'Scénarios', Icon: TrendingUp },
  { id: 'bilan', label: 'Bilan', Icon: ClipboardList },
]

/** Rapport IA Pro en 4 onglets : Synthèse, Marchés, Scénarios, Bilan. */
export default function ProAiAnalysisReport({
  report,
  loading = false,
  error = '',
  onAdd = null,
  review = null,
  reviewSaving = false,
  reviewSaved = false,
  prediction = null,
  bettorProfile = '',
}) {
  const [tab, setTab] = useState('synthese')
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
  const profile = bettorProfile || data.profile || 'Équilibré'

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

  const profileRecommendation = buildProfileRecommendations({
    prediction,
    profile,
    markets: null,
  })
  const profileMain = profileRecommendation?.recommended || null

  const mainSelection = profileMain?.selection || data.selection_label || data.selection || ''
  const mainMarket = profileMain?.market || data.market || data.selected_market_id || ''
  const mainProbability =
    profileMain?.probabilityPct ??
    probabilityPct(data.probabilityPct) ??
    probabilityPct(data.probability) ??
    (Number.isFinite(confidence) && confidence > 0 ? Math.round(confidence) : null)
  const mainOdds = Number(
    profileMain?.odds ?? data.odds ?? data.cote ?? data.cote_1xbet ?? NaN,
  )
  const mainOddsValid = Number.isFinite(mainOdds) && mainOdds > 0
  const implicitPct = mainOddsValid && mainOdds > 1 ? Math.round(100 / mainOdds) : null
  const mainRisk = profileMain?.riskLevel || risk
  const mainConfidence = Number.isFinite(confidence) ? confidence : profileMain?.confidence

  const resultProbs = prediction?.result || data.probabilities || data.result_probs || data.result || {}
  const probs = {
    home: Number(resultProbs.home),
    draw: Number(resultProbs.draw),
    away: Number(resultProbs.away),
  }
  const hasProbs = [probs.home, probs.draw, probs.away].some(
    (value) => Number.isFinite(value) && value > 0,
  )
  const verdict =
    textOf(data.reasoning) ||
    textOf(data.verdict) ||
    textOf(data.summary) ||
    (mainSelection
      ? `${mainSelection} ressort comme la lecture la plus probable pour ce match.`
      : '')

  const addMain = () => {
    if (!onAdd || !mainSelection) return
    onAdd({
      market: mainMarket || 'Sélection IA',
      selection: mainSelection,
      odds: mainOddsValid ? mainOdds : 1.5,
      probability: mainProbability ?? undefined,
    })
  }

  const tabs = [
    { ...TABS[0], count: null },
    { ...TABS[1], count: valueBets.length || null },
    { ...TABS[2], count: scenarios.length + traps.length || null },
    { ...TABS[3], count: review?.finished ? 1 : null },
  ]

  return (
    <div className="space-y-3" data-pro-report="true">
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
          <Badge color="muted">Profil : {profile}</Badge>
        </div>
      </div>

      {/* 4 onglets */}
      <div
        role="tablist"
        aria-label="Rapport IA Pro"
        className="flex flex-wrap gap-1 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1"
      >
        {tabs.map(({ id, label, Icon, count }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-report-tab={id}
            onClick={() => setTab(id)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-mono text-[0.54rem] uppercase tracking-[0.08em] transition ${
              tab === id
                ? 'bg-accent-gold/15 text-accent-gold'
                : 'text-gray-400 hover:bg-white/[0.04] hover:text-white'
            }`}
          >
            <Icon className="h-3 w-3" /> {label}
            {count ? (
              <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[0.42rem] text-gray-300">
                {count}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* ---------------- Onglet 1 — Synthèse ---------------- */}
      {tab === 'synthese' && (
        <div className="space-y-3" data-report-panel="synthese">
          {(verdict || mainSelection) && (
            <div className="rounded-xl border border-accent-gold/20 bg-gradient-to-br from-accent-gold/[0.08] to-transparent p-3">
              <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-accent-gold">
                Verdict tactique
              </div>
              <p className="mt-1.5 text-[0.84rem] font-semibold leading-relaxed text-white">
                {verdict ||
                  `${mainSelection} est la sélection la plus probable pour ce match.`}
              </p>
            </div>
          )}

          {hasProbs && (
            <div className="rounded-xl border border-[#1e2433] bg-[#131620] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-slate-500">
                  Répartition 1N2
                </span>
                <span className="font-mono text-[0.46rem] text-gray-600">
                  probabilités estimées
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[
                  { label: 'Domicile', value: probs.home, color: 'bg-accent-green' },
                  { label: 'Nul', value: probs.draw, color: 'bg-accent-gold' },
                  { label: 'Extérieur', value: probs.away, color: 'bg-accent-red' },
                ].map((item) => {
                  const value = clampPct(item.value) ?? 0
                  return (
                    <div key={item.label} className="rounded-lg border border-white/[0.05] bg-white/[0.02] p-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[0.58rem] text-gray-400">{item.label}</span>
                        <span className="font-mono text-[0.72rem] font-bold text-white">
                          {value} %
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className={`h-full rounded-full ${item.color}`}
                          style={{ width: `${value}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {(mainSelection || mainOddsValid) && (
            <div className="rounded-xl border border-accent-red/30 bg-accent-red/[0.07] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-slate-500">
                  Pari principal adapté au profil {profile}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge color="muted">Risque : {mainRisk}</Badge>
                  {Number.isFinite(mainConfidence) && mainConfidence > 0 && (
                    <Badge color="gold">Confiance {Math.round(mainConfidence)}%</Badge>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-accent-green/40 bg-accent-green/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-green">
                  {mainProbability !== null ? `${mainProbability} %` : '— %'}
                </span>
                <span className="text-[0.86rem] font-semibold text-white">
                  {mainSelection || '—'}
                </span>
                {mainMarket && (
                  <span className="font-mono text-[0.5rem] uppercase tracking-wide text-slate-500">
                    {mainMarket}
                  </span>
                )}
                {mainOddsValid && (
                  <span className="font-mono text-[0.56rem] text-gray-500">
                    cote 1xBet ~{frNumber(mainOdds)}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-white/[0.08] bg-black/20 px-2.5 py-1.5 font-mono text-[0.52rem] text-gray-300">
                  Probabilité Sportbot :{' '}
                  <span className="font-bold text-accent-green">
                    {mainProbability !== null ? `${mainProbability} %` : '—'}
                  </span>
                </span>
                <span className="rounded-lg border border-white/[0.08] bg-black/20 px-2.5 py-1.5 font-mono text-[0.52rem] text-gray-300">
                  Implicite 1xBet :{' '}
                  <span className="font-bold text-accent-gold">
                    {implicitPct !== null ? `${implicitPct} %` : '—'}
                  </span>
                </span>
                {mainOddsValid && (
                  <span className="rounded-lg border border-accent-gold/25 bg-accent-gold/[0.06] px-2.5 py-1.5 font-mono text-[0.52rem] text-accent-gold">
                    Cote repère 1xBet : {frNumber(mainOdds)}
                  </span>
                )}
              </div>
              {onAdd && mainSelection && (
                <button
                  type="button"
                  onClick={addMain}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-accent-green/30 bg-accent-green/[0.06] px-3 py-1.5 font-mono text-[0.52rem] uppercase tracking-wide text-accent-green transition hover:bg-accent-green/10"
                >
                  <Plus className="h-3 w-3" /> + Panier
                </button>
              )}
              {textOf(data.reasoning) && mainSelection && (
                <p className="mt-2 text-[0.68rem] leading-relaxed text-slate-400">
                  {textOf(data.reasoning)}
                </p>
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
                  <li key={index} className="text-[0.68rem] leading-relaxed text-slate-300">
                    • {textOf(item)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* ---------------- Onglet 2 — Marchés ---------------- */}
      {tab === 'marches' && (
        <div className="space-y-3" data-report-panel="marches">
          {(data.selected_market_id || data.selection_label) && (
            <div className="rounded-xl border border-accent-red/25 bg-accent-red/[0.05] p-3">
              <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-slate-500">
                Sélection IA retenue
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-accent-green/40 bg-accent-green/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-green">
                  {mainProbability !== null ? `${mainProbability} %` : '— %'}
                </span>
                <span className="text-[0.8rem] font-semibold text-white">
                  {data.selection_label || data.selection || mainSelection || '—'}
                </span>
                {mainOddsValid && (
                  <span className="font-mono text-[0.52rem] text-gray-500">
                    cote 1xBet ~{frNumber(mainOdds)}
                  </span>
                )}
                {data.selected_market_id && (
                  <span className="truncate font-mono text-[0.5rem] text-slate-500">
                    {data.selected_market_id}
                  </span>
                )}
              </div>
              {textOf(data.reasoning) && (
                <p className="mt-2 text-[0.7rem] leading-relaxed text-slate-300">
                  {textOf(data.reasoning)}
                </p>
              )}
            </div>
          )}

          {valueBets.length > 0 ? (
            <div className="rounded-xl border border-accent-green/20 bg-accent-green/[0.03] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-green">
                  Value bets détectés
                </span>
                <span className="font-mono text-[0.46rem] text-gray-600">
                  probabilité estimée · cote 1xBet en repère
                </span>
              </div>
              <div className="mt-2 space-y-2">
                {valueBets.map((bet, index) => {
                  const betOdds = Number(bet?.odds)
                  const betProbability =
                    probabilityPct(bet?.probability) ??
                    probabilityPct(bet?.probabilityPct) ??
                    probabilityPct(bet?.confidence)
                  return (
                    <div
                      key={`${bet?.selection || bet?.label || index}-${index}`}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#1e2433] bg-[#131620] p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-full border border-accent-green/40 bg-accent-green/15 px-2 py-0.5 font-mono text-[0.62rem] font-bold text-accent-green">
                            {betProbability !== null ? `${betProbability} %` : '— %'}
                          </span>
                          <span className="text-[0.74rem] font-semibold text-white">
                            {bet?.selection || bet?.label || 'Sélection'}
                          </span>
                        </div>
                        {bet?.market && (
                          <div className="mt-0.5 font-mono text-[0.5rem] uppercase tracking-wide text-slate-500">
                            {bet.market}
                            {Number.isFinite(betOdds) && betOdds > 1
                              ? ` · cote 1xBet ~${frNumber(betOdds)}`
                              : ''}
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
          ) : (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-[0.7rem] text-gray-500">
              Aucun value bet supplémentaire détecté pour ce match. Le pari principal reste la
              lecture de référence.
            </p>
          )}
        </div>
      )}

      {/* ---------------- Onglet 3 — Scénarios ---------------- */}
      {tab === 'scenarios' && (
        <div className="space-y-3" data-report-panel="scenarios">
          {scenarios.length > 0 ? (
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
          ) : (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-[0.7rem] text-gray-500">
              Aucun scénario détaillé fourni pour ce match.
            </p>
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
        </div>
      )}

      {/* ---------------- Onglet 4 — Bilan ---------------- */}
      {tab === 'bilan' && (
        <div className="space-y-3" data-report-panel="bilan">
          {review?.finished ? (
            <PostMatchReview
              review={review}
              saving={reviewSaving}
              saved={reviewSaved}
              compact
            />
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center gap-1.5 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-accent-gold">
                <ListChecks className="h-3 w-3" /> Bilan post-match en attente
              </div>
              <p className="mt-1.5 text-[0.7rem] leading-relaxed text-gray-500">
                Le bilan détaillé par marché (X / N validés), le score final et les points forts
                validés s’afficheront ici dès que le match sera terminé. Les leçons alimenteront
                ensuite la calibration.
              </p>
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
        </div>
      )}

      <p className="text-[0.58rem] leading-relaxed text-slate-600">
        18+ · Analyse statistique et IA sans garantie de gain. Posture critique : aucune sélection
        n’est « sûre » ni « garantie ». Jouez de manière responsable.
      </p>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Copy,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  Zap,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { saveGeneratedCombo } from '../lib/comboStorage'
import {
  buildSafe50ShareLinks,
  copyText,
  formatTicketFor1xBet,
  openShare,
} from '../lib/share'
import { SAFE50_MAX_DAYS, buildSafe50Combo, rebuildSafe50Combo, refillSafe50 } from '../lib/safe50Builder'
import { buildCustomPicks, matchesForPreferences, realMatches } from '../lib/realCandidates'
import { usePrevisions } from '../hooks/usePrevisions'
import { followedLeagueNames, profileLabel } from '../config/preferences'
import { deepFilterSafe50WithAI } from '../lib/aiAdvisor'
import { shortSelection } from '../lib/marketLabels'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { DEFAULT_SPORT, sportById } from '../data/sports'
import { comboStyles } from '../data/combos'
import SportSelector from '../components/SportSelector'
import CouponCard from '../components/CouponCard'
import TicketMatchRow from '../components/TicketMatchRow'
import { Badge, Button } from '../components/ui'
import { frNumber } from '../lib/format'

/** Combiné personnalisé : le profil fixe le nombre de matchs, la probabilité
 *  minimale et la cote visée par sélection. Vraies prévisions uniquement. */
const PROFILES = {
  prudent: { picks: 2, threshold: 0.68, targetOdds: 1.35, label: 'PRUDENT', styleKey: 'ultra-safe' },
  equilibre: { picks: 3, threshold: 0.55, targetOdds: 1.7, label: 'ÉQUILIBRÉ', styleKey: 'equilibre' },
  audacieux: { picks: 4, threshold: 0.42, targetOdds: 2.1, label: 'AUDACIEUX', styleKey: 'agressif' },
}

/** Assemble l'objet combiné consommé par CouponCard. */
function finaliseCombo(picks, rule, sportId) {
  const totalOdds = picks.reduce((acc, p) => acc * p.odds, 1)
  const totalProb = picks.reduce((acc, p) => acc * p.probability, 1)
  const confidence = Math.round(
    (picks.reduce((acc, p) => acc + p.probability, 0) / Math.max(picks.length, 1)) * 100,
  )

  return {
    id: `generated-${sportId}`,
    sport: sportId,
    label: rule.label,
    styleKey: rule.styleKey,
    tagline: 'Combiné généré sur mesure',
    confidence,
    totalOdds,
    totalProb,
    stake: 2000,
    picks,
  }
}

function buildCombo(previsions, sportId, profile, seed, preferences = {}) {
  const rule = PROFILES[profile] || PROFILES.equilibre
  const choices = { leagues: followedLeagueNames(preferences.leagues, sportId), club: preferences.club }
  const picks = buildCustomPicks(matchesForPreferences(previsions, { sport: sportId, ...choices }), rule, seed, choices)
  return finaliseCombo(picks, rule, sportId)
}

export default function Pronos() {
  const { onboarding, user } = useAuth()
  const { previsions, loading: previsionsLoading } = usePrevisions()
  const { lastUpdatedAt } = useWorldMatches({
    days: 3,
    includeYesterday: true,
  })
  const [sportId, setSportId] = useState(onboarding.sport || DEFAULT_SPORT)
  const [seed, setSeed] = useState(0)
  const profile = onboarding.profile || 'equilibre'
  const [combo, setCombo] = useState(() => buildCombo(null, onboarding.sport || DEFAULT_SPORT, profile, 0))
  const [saveState, setSaveState] = useState({ saving: false, saved: false, error: null })
  const savedKeys = useRef(new Set())
  const [safe50Scope, setSafe50Scope] = useState('multi')
  const [safe50, setSafe50] = useState(null)
  const [safe50State, setSafe50State] = useState({ loading: false, error: null })
  const [safe50Save, setSafe50Save] = useState({ saving: false, saved: false, error: null })
  const [safe50Copied, setSafe50Copied] = useState(false)
  const safe50SavedKeys = useRef(new Set())

  // Dès que le flux mondial se met à jour, retire les sélections dont le match
  // a commencé/terminé (Pronos ne propose jamais un match déjà lancé).
  useEffect(() => {
    setSafe50((current) => {
      if (!current) return current
      const kept = current.picks.filter((pick) => {
        const kickoff = Date.parse(pick.kickoffISO || pick.date || '')
        return !Number.isFinite(kickoff) || kickoff > Date.now()
      })
      if (kept.length === current.picks.length) return current
      return rebuildSafe50Combo(current, kept)
    })
  }, [lastUpdatedAt])

  /** Sauvegarde automatique du combiné généré dans user_combos. */
  const persistCombo = async (nextCombo, nextSportId, nextSeed) => {
    if (!nextCombo?.picks?.length) return
    const key = `${nextSportId}|${nextCombo.label}|${nextSeed}`
    if (savedKeys.current.has(key)) return
    savedKeys.current.add(key)
    setSaveState({ saving: true, saved: false, error: null })
    try {
      const saved = await saveGeneratedCombo({
        combo: nextCombo,
        sport: nextSportId,
        aiAdvice: `Combiné ${nextCombo.label} généré sur mesure par le moteur Kôrô Kalkul.`,
        providerUsed: 'Moteur local Kôrô Kalkul',
        userId: user?.id,
      })
      setSaveState({ saving: false, saved: Boolean(saved), error: null })
    } catch (error) {
      savedKeys.current.delete(key)
      setSaveState({
        saving: false,
        saved: false,
        error: error?.message || 'Sauvegarde de l’historique indisponible.',
      })
    }
  }

  /** Génère un combiné puis le sauvegarde automatiquement. */
  /** Clé de déduplication de la sauvegarde automatique Safe 50. */
  const safe50Key = (target) =>
    `${target.scope || 'multi'}|${target.picks.map((pick) => pick.matchId).join(',')}|${target.totalOdds}`

  /** Sauvegarde automatique du Combiné Sécurisé 50 dans l'historique. */
  const persistSafe50 = async (target) => {
    if (!target?.picks?.length) return
    const key = safe50Key(target)
    if (safe50SavedKeys.current.has(key)) {
      setSafe50Save({ saving: false, saved: true, error: null })
      return
    }
    safe50SavedKeys.current.add(key)
    setSafe50Save({ saving: true, saved: false, error: null })
    try {
      await saveGeneratedCombo({
        combo: target,
        sport: 'strategie-1xbet',
        aiAdvice: '',
        providerUsed: 'Moteur Safe 50 + filtre IA silencieux',
        userId: user?.id,
      })
      setSafe50Save({ saving: false, saved: true, error: null })
    } catch (error) {
      safe50SavedKeys.current.delete(key)
      setSafe50Save({
        saving: false,
        saved: false,
        error: error?.message || 'Sauvegarde du Combiné 50 indisponible.',
      })
    }
  }

  /** Charge les matchs, construit le ticket, filtre les pièges en silence et l'archive. */
  const generateSafe50 = async (scope = safe50Scope || 'multi') => {
    if (safe50State.loading) return
    setSafe50Scope(scope)
    setSafe50State({ loading: true, error: null })
    setSafe50Save({ saving: false, saved: false, error: null })
    setSafe50Copied(false)
    try {
      const scoped = realMatches(previsions, {
        sport: scope === 'single' ? sportId : null,
        days: SAFE50_MAX_DAYS,
      })
      const base = buildSafe50Combo(scoped, {
        scope,
        sport: scope === 'single' ? sportId : null,
      })
      let picks = base.picks
      if (picks.length) {
        try {
          const filtered = await deepFilterSafe50WithAI(picks, {
            scope,
            sport: scope === 'single' ? sportId : null,
          })
          // L'IA peut écarter un match piège : il est remplacé, on garde 50 matchs.
          if (Array.isArray(filtered) && filtered.length) picks = refillSafe50(filtered, base)
        } catch {
          /* filtre IA silencieux indisponible : on conserve le pré-filtre */
        }
      }
      const next = rebuildSafe50Combo(
        {
          ...base,
          reserve: undefined,
          scope,
          scopeLabel:
            scope === 'single'
              ? `Discipline active : ${sport?.name || sportId}`
              : 'Tous les sports calculés',
          label:
            scope === 'single'
              ? `COMBINÉ SÉCURISÉ 50 · ${sport?.name || sportId}`
              : base.label,
        },
        picks,
      )
      setSafe50(next)
      if (!next.picks.length) {
        setSafe50State({
          loading: false,
          error:
            scope === 'single'
              ? `Aucun pari assez sûr avec de vraies statistiques pour ${sport?.name || sportId} en ce moment.`
              : 'Aucun pari assez sûr avec de vraies statistiques en ce moment.',
        })
        return
      }
      setSafe50State({ loading: false, error: null })
      // L'IA a déjà filtré et ordonné les candidats ; aucun commentaire n'est affiché.
      await persistSafe50(next)
    } catch (error) {
      setSafe50State({
        loading: false,
        error: error?.message || 'Génération du Combiné 50 impossible pour le moment.',
      })
    }
  }

  const removeSafe50Pick = (matchId) => {
    setSafe50((current) => {
      if (!current) return current
      const picks = current.picks.filter((pick) => pick.matchId !== matchId)
      return rebuildSafe50Combo(current, picks)
    })
    setSafe50Save({ saving: false, saved: false, error: null })
    setSafe50Copied(false)
  }

  const copySafe50 = async () => {
    if (!safe50?.picks?.length) return
    await copyText(formatTicketFor1xBet(safe50))
    setSafe50Copied(true)
    setTimeout(() => setSafe50Copied(false), 1800)
  }

  const saveSafe50Now = async () => {
    if (!safe50?.picks?.length || safe50Save.saving || safe50Save.saved) return
    await persistSafe50(safe50)
  }

  const generateAICombo = async (nextSportId = sportId, nextSeed = seed) => {
    const nextCombo = buildCombo(previsions, nextSportId, profile, nextSeed, onboarding)
    setSportId(nextSportId)
    setSeed(nextSeed)
    setCombo(nextCombo)
    await persistCombo(nextCombo, nextSportId, nextSeed)
    return nextCombo
  }

  useEffect(() => {
    // Premier combiné dès que les vraies prévisions sont chargées (et archivé).
    if (previsions) void generateAICombo(sportId, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previsions])

  const changeSport = (id) => {
    void generateAICombo(id, 0)
  }

  const regenerate = () => {
    void generateAICombo(sportId, seed + 1)
  }

  const style = comboStyles[combo.styleKey] || comboStyles.equilibre
  const sport = sportById(sportId)
  const rule = PROFILES[profile] || PROFILES.equilibre
  const safe50Dates = (safe50?.picks || []).map((pick) => Date.parse(pick.kickoffISO)).filter(Number.isFinite)
  const shortDay = (time) => new Date(time).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  const safe50Period = safe50Dates.length
    ? `du ${shortDay(Math.min(...safe50Dates))} au ${shortDay(Math.max(...safe50Dates))}`
    : ''
  const safe50Share =
    safe50?.picks?.length
      ? buildSafe50ShareLinks(safe50, {
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        })
      : null

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center gap-2">
        <Wand2 className="h-4 w-4 text-accent-red" />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          Générateur IA · {sport?.name}
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Mes pronos sur mesure
      </h1>
      <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
        Le générateur prend d’abord ton club et tes compétitions, calcule chaque pari à partir des vrais
        résultats de la saison, puis garde ceux qui correspondent à ton profil.
      </p>

      <div className="mt-5">
        <SportSelector value={sportId} onChange={changeSport} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge color="muted">Profil : {profileLabel(onboarding.profile)}</Badge>
        <Badge color="muted">Passion : {onboarding.passion}/10</Badge>
        {onboarding.club && <Badge color="muted">Favori : {onboarding.club}</Badge>}
        <Badge color="muted">
          {followedLeagueNames(onboarding.leagues, sportId).join(', ') || 'Toutes les compétitions'}
        </Badge>
        <Link to="/dashboard/profil" className="self-center text-[0.78rem] font-semibold text-accent-gold">
          Modifier
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={regenerate}>
          <RefreshCw className="h-4 w-4" /> Régénérer
        </Button>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gray-600">
          Génération #{seed + 1} · cote {frNumber(combo.totalOdds)}
        </span>
        {saveState.saving && (
          <span className="font-mono text-[0.55rem] uppercase tracking-[0.08em] text-gray-500">
            Sauvegarde…
          </span>
        )}
        {saveState.saved && (
          <span className="inline-flex items-center gap-1 font-mono text-[0.55rem] uppercase tracking-[0.08em] text-accent-green">
            <Sparkles className="h-3 w-3" /> Sauvegardé dans votre historique
          </span>
        )}
        {saveState.error && (
          <span className="text-[0.62rem] text-accent-gold">{saveState.error}</span>
        )}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_300px]">
        {combo.picks.length > 0 ? (
          <CouponCard combo={combo} />
        ) : (
          <p className="card p-5 text-[0.88rem] leading-relaxed text-gray-300">
            {previsionsLoading
              ? 'Chargement des matchs…'
              : `Pas assez de vraies statistiques en ${sport?.name.toLowerCase()} pour les 5 prochains jours. Choisis un autre sport : on préfère ne rien proposer plutôt qu’inventer.`}
          </p>
        )}

        <div className="space-y-3">
          <div className="card p-4">
            <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              <Sparkles className="h-3 w-3 text-accent-red" /> Le calcul
            </div>
            <ul className="mt-3 space-y-2 text-[0.72rem] leading-relaxed text-gray-400">
              <li>· Probabilités calculées sur les vrais résultats des équipes.</li>
              <li>· Probabilité minimale : {Math.round(rule.threshold * 100)} % par pari.</li>
              <li>· Cote visée : {frNumber(rule.targetOdds)} par pari.</li>
              <li>· Un seul pari par match.</li>
            </ul>
          </div>

          <div className="card p-4">
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Probabilité du combiné
            </div>
            <div className="mt-1 font-archivo text-2xl font-black" style={{ color: style.accent }}>
              {combo.picks.length ? `${(combo.totalProb * 100).toFixed(1).replace('.', ',')} %` : '—'}
            </div>
            <p className="mt-1 text-[0.66rem] leading-relaxed text-gray-500">
              {combo.picks.length} sélection{combo.picks.length > 1 ? 's' : ''} indépendante
              {combo.picks.length > 1 ? 's' : ''}. Plus la cote est élevée, plus cette probabilité
              baisse : c'est mécanique.
            </p>
            <div className="mt-2 flex items-center gap-1.5 font-mono text-[0.55rem] uppercase tracking-wide text-gray-600">
              <Zap className="h-3 w-3 text-accent-gold" /> Gain potentiel :{' '}
              {Math.round(combo.stake * combo.totalOdds).toLocaleString('fr-FR')} FCFA
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[0.66rem] leading-relaxed text-gray-500">
            Les cotes sont des repères calculés, pas celles d’un bookmaker : vérifie la vraie cote avant
            de valider.
          </div>
        </div>
      </div>
      {/* Combiné Sécurisé 50 — déplacé depuis Stratégie */}
      <section className="card mt-6 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-accent-gold" />
              <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-gold">
                Mega Safe 50
              </span>
            </div>
            <h2 className="mt-1 font-archivo text-lg font-black text-white">
              Combiné Sécurisé 50 (1.10 et +)
            </h2>
            <p className="mt-0.5 max-w-2xl text-[0.68rem] leading-relaxed text-gray-500">
              50 matchs, un seul pari par match : le plus sûr à cote repère d’au moins 1.10. La période
              s’allonge autant qu’il faut pour réunir 50 matchs avec de vraies statistiques. Sur les
              matchs déjà joués, ces paris ont gagné 83 % du temps, mais tous les gagner ensemble reste
              très rare.
            </p>
          </div>
          <Badge color="gold">1.10 et +</Badge>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => generateSafe50('single')}
            disabled={safe50State.loading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-accent-gold/45 bg-accent-gold/10 px-3.5 py-2.5 font-mono text-[0.56rem] uppercase tracking-[0.06em] text-accent-gold transition hover:bg-accent-gold/15 disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {safe50State.loading && safe50Scope === 'single'
              ? 'Chargement…'
              : 'Générer Combiné 50 · Discipline active'}
          </button>
          <button
            type="button"
            onClick={() => generateSafe50('multi')}
            disabled={safe50State.loading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-accent-green/40 bg-accent-green/[0.07] px-3.5 py-2.5 font-mono text-[0.56rem] uppercase tracking-[0.06em] text-accent-green transition hover:bg-accent-green/10 disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {safe50State.loading && safe50Scope === 'multi'
              ? 'Chargement…'
              : 'Générer Combiné 50 · Multi-Discipline'}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {safe50Save.saving && (
            <span className="font-mono text-[0.52rem] uppercase tracking-[0.08em] text-gray-500">
              Sauvegarde automatique…
            </span>
          )}
          {safe50Save.saved && (
            <span className="inline-flex items-center gap-1 font-mono text-[0.52rem] uppercase tracking-[0.08em] text-accent-green">
              <Sparkles className="h-3 w-3" /> Sauvegardé automatiquement dans votre historique
            </span>
          )}
          {safe50Save.error && (
            <span className="text-[0.62rem] text-accent-gold">{safe50Save.error}</span>
          )}
        </div>

        {safe50State.error && (
          <p className="mt-2 text-[0.68rem] leading-relaxed text-accent-gold">{safe50State.error}</p>
        )}

        {safe50 && safe50.picks.length > 0 && (
          <div className="mt-4 rounded-xl border border-white/8 bg-white/[0.02] p-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="font-archivo text-[0.86rem] font-black text-white">
                  {safe50.label}
                </div>
                <div className="mt-0.5 font-mono text-[0.48rem] uppercase tracking-wide text-gray-500">
                  {safe50.picks.length} match{safe50.picks.length > 1 ? 's' : ''} ·{' '}
                  {safe50.scopeLabel || 'Multi-sport'}
                  {safe50Period && ` · ${safe50Period}`}
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <div className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                    Cote totale cumulée
                  </div>
                  <div className="font-archivo text-xl font-black text-accent-green">
                    {frNumber(safe50.totalOdds)}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                    Gain potentiel (mise {frNumber(safe50.stake || 1000)} F)
                  </div>
                  <div className="font-archivo text-lg font-black text-white">
                    {Math.round((safe50.stake || 1000) * safe50.totalOdds).toLocaleString('fr-FR')} F
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-[0.8rem] leading-relaxed text-gray-300">
              Chance que tout passe :{' '}
              <strong className="text-white">
                {safe50.allWinProbability >= 0.01
                  ? `${Math.round(safe50.allWinProbability * 100)} %`
                  : `environ 1 sur ${Math.round(1 / safe50.allWinProbability).toLocaleString('fr-FR')}`}
              </strong>
              . Retire des matchs pour l’augmenter.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={copySafe50}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/35 bg-accent-gold/[0.07] px-3 py-2 font-mono text-[0.54rem] uppercase tracking-[0.08em] text-accent-gold transition hover:bg-accent-gold/10"
              >
                <Copy className="h-3 w-3" />
                {safe50Copied ? 'Copié ✓' : 'Copier ticket 1xBet'}
              </button>
              <button
                onClick={saveSafe50Now}
                disabled={safe50Save.saving || safe50Save.saved}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent-green/35 bg-accent-green/[0.07] px-3 py-2 font-mono text-[0.54rem] uppercase tracking-[0.08em] text-accent-green transition hover:bg-accent-green/10 disabled:opacity-40"
              >
                {safe50Save.saving
                  ? 'Sauvegarde…'
                  : safe50Save.saved
                    ? 'Sauvegardé ✓'
                    : "Enregistrer dans l'historique"}
              </button>
              {safe50Share && (
                <>
                  <button
                    onClick={() => openShare(safe50Share.whatsapp)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent-green/30 bg-accent-green/[0.05] px-3 py-2 font-mono text-[0.54rem] uppercase tracking-[0.08em] text-accent-green transition hover:bg-accent-green/10"
                  >
                    <MessageCircle className="h-3 w-3" /> Partager WhatsApp
                  </button>
                  <button
                    onClick={() => openShare(safe50Share.telegram)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent-gold/30 bg-accent-gold/[0.05] px-3 py-2 font-mono text-[0.54rem] uppercase tracking-[0.08em] text-accent-gold transition hover:bg-accent-gold/10"
                  >
                    <Send className="h-3 w-3" /> Partager Telegram
                  </button>
                </>
              )}
            </div>

            <div className="mt-3 overflow-hidden rounded-xl border border-[#1e2433]">
              {safe50.picks.map((pick, index) => {
                return (
                  <TicketMatchRow
                    key={pick.matchId}
                    pick={pick}
                    sport={pick.sport}
                    onRemove={() => removeSafe50Pick(pick.matchId)}
                    showSeparator={index < safe50.picks.length - 1}
                  />
                )
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

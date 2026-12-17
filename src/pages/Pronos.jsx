import { useEffect, useRef, useState } from 'react'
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
import { buildSafe50Combo, loadSafe50Matches } from '../lib/safe50Builder'
import { matches } from '../data/matches'
import { leagueById } from '../data/leagues'
import { DEFAULT_SPORT, sportById } from '../data/sports'
import { predictFromOdds } from '../lib/prediction'
import { comboStyles } from '../data/combos'
import SportSelector from '../components/SportSelector'
import CouponCard from '../components/CouponCard'
import { Badge, Button } from '../components/ui'
import { frNumber } from '../lib/format'

/**
 * Générateur local de combiné.
 *
 *  · Football : les λ sont déduites des cotes du marché (inversion), puis le
 *    modèle de Poisson produit les probabilités.
 *  · Autres sports : les marchés statistiques du jour (handicap, total, sets,
 *    jeux, période…) fournissent directement probabilité et cote cible.
 *
 * Le profil choisi pendant le tunnel détermine le nombre de sélections et le
 * seuil de probabilité.
 */

const PROFILES = {
  prudent: { picks: 2, threshold: 0.68, targetOdds: 1.35, label: 'ULTRA SAFE', styleKey: 'ultra-safe' },
  equilibre: { picks: 3, threshold: 0.55, targetOdds: 1.7, label: 'ÉQUILIBRÉ', styleKey: 'equilibre' },
  audacieux: { picks: 4, threshold: 0.42, targetOdds: 2.1, label: 'AGRESSIF', styleKey: 'agressif' },
}

/** Toutes les sélections possibles d'un match de football, avec leur probabilité. */
function candidatesFor(match) {
  const p = predictFromOdds({
    home: match.home,
    away: match.away,
    competition: leagueById(match.leagueId)?.name || '',
    odds: match.odds,
  })
  const dc = p.doubleChance
  const g = p.goals

  const list = [
    { market: 'Double chance', selection: `1X — ${match.home} ou nul`, prob: dc['1X'] },
    { market: 'Double chance', selection: `X2 — ${match.away} ou nul`, prob: dc.X2 },
    { market: 'Double chance', selection: '12 — pas de nul', prob: dc['12'] },
    { market: '1X2', selection: `Victoire ${match.home}`, prob: p.result.home },
    { market: '1X2', selection: `Victoire ${match.away}`, prob: p.result.away },
    { market: 'Buts', selection: 'Plus de 1,5 but', prob: g.over15 },
    { market: 'Buts', selection: 'Moins de 3,5 buts', prob: 1 - g.over35 },
    { market: 'Buts', selection: 'Plus de 2,5 buts', prob: g.over25 },
    { market: 'Buts', selection: 'Moins de 2,5 buts', prob: 1 - g.over25 },
    { market: 'BTTS', selection: 'Les deux équipes marquent', prob: g.bttsYes },
    { market: 'BTTS', selection: 'Au moins une ne marque pas', prob: g.bttsNo },
  ]

  return list.filter((c) => c.prob >= 0.35)
}

/**
 * Combiné football (Poisson) : pour chaque match on retient la sélection dont la
 * cote équitable est la plus proche de la cote cible du profil, sous contrainte
 * de probabilité minimale. Un seul pari par match, puis on garde les N meilleurs.
 */
function buildFootballCombo(profile = 'equilibre', seed = 0) {
  const rule = PROFILES[profile] || PROFILES.equilibre

  const pool = matches
    .filter((m) => m.sport === 'football' && m.status !== 'finished')
    .map((match) => {
      const best = candidatesFor(match)
        .filter((c) => c.prob >= rule.threshold)
        .sort(
          (a, b) =>
            Math.abs(1 / a.prob - rule.targetOdds) - Math.abs(1 / b.prob - rule.targetOdds),
        )[0]
      return best ? { match, pick: best } : null
    })
    .filter(Boolean)
    .sort((a, b) => b.pick.prob - a.pick.prob)

  // Rotation déterministe pour que « Régénérer » propose une autre combinaison.
  const offset = pool.length ? seed % pool.length : 0
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)]
  const chosen = rotated.slice(0, rule.picks)

  const picks = chosen.map((entry) => ({
    matchId: entry.match.id,
    home: entry.match.home,
    away: entry.match.away,
    kickoff: entry.match.kickoff || '',
    leagueName: leagueById(entry.match.leagueId)?.name || '',
    competition: leagueById(entry.match.leagueId)?.name || '',
    market: entry.pick.market,
    selection: entry.pick.selection,
    odds: Number((1 / entry.pick.prob).toFixed(2)),
    confidence: Math.round(entry.pick.prob * 100),
    status: 'pending',
    probability: entry.pick.prob,
  }))

  return finaliseCombo(picks, rule, 'football')
}

/**
 * Combiné multi-sport : sélectionne les marchés du jour les plus proches de la
 * cote cible du profil, sur des matchs distincts (pas de corrélation).
 */
function buildMarketCombo(sportId, profile = 'equilibre', seed = 0) {
  const rule = PROFILES[profile] || PROFILES.equilibre

  const entries = matches
    .filter((m) => m.sport === sportId && m.status !== 'finished')
    .flatMap((match) => (match.markets || []).map((market) => ({ match, ...market })))
    .filter((entry) => entry.probability >= rule.threshold)
    .sort(
      (a, b) =>
        Math.abs(1 / a.probability - rule.targetOdds) -
        Math.abs(1 / b.probability - rule.targetOdds),
    )

  // Un seul marché par match, en tournant d'une génération à l'autre.
  const offset = entries.length ? seed % entries.length : 0
  const rotated = [...entries.slice(offset), ...entries.slice(0, offset)]
  const used = new Set()
  const chosen = []
  for (const entry of rotated) {
    if (chosen.length >= rule.picks) break
    if (used.has(entry.match.id)) continue
    used.add(entry.match.id)
    chosen.push(entry)
  }

  const picks = chosen.map((entry) => ({
    matchId: entry.match.id,
    home: entry.match.home,
    away: entry.match.away,
    kickoff: entry.match.kickoff || '',
    leagueName: leagueById(entry.match.leagueId)?.name || '',
    competition: leagueById(entry.match.leagueId)?.name || '',
    market: entry.market,
    selection: entry.selection,
    odds: Number((1 / entry.probability).toFixed(2)),
    confidence: Math.round(entry.probability * 100),
    status: 'pending',
    probability: entry.probability,
  }))

  return finaliseCombo(picks, rule, sportId)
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

function buildCombo(sportId, profile, seed) {
  return sportId === 'football'
    ? buildFootballCombo(profile, seed)
    : buildMarketCombo(sportId, profile, seed)
}

export default function Pronos() {
  const { onboarding, user } = useAuth()
  const [sportId, setSportId] = useState(onboarding.sport || DEFAULT_SPORT)
  const [seed, setSeed] = useState(0)
  const profile = onboarding.profile || 'equilibre'
  const [combo, setCombo] = useState(() => buildCombo(onboarding.sport || DEFAULT_SPORT, profile, 0))
  const [saveState, setSaveState] = useState({ saving: false, saved: false, error: null })
  const savedKeys = useRef(new Set())
  const [safe50Scope, setSafe50Scope] = useState('multi')
  const [safe50, setSafe50] = useState(null)
  const [safe50State, setSafe50State] = useState({ loading: false, error: null })
  const [safe50Save, setSafe50Save] = useState({ saving: false, saved: false, error: null })
  const [safe50Copied, setSafe50Copied] = useState(false)
  const safe50SavedKeys = useRef(new Set())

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
        aiAdvice: `Combiné ${nextCombo.label} généré sur mesure par le moteur Sportbot.`,
        providerUsed: 'Moteur local Sportbot',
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
        aiAdvice: `Combiné Sécurisé 50 généré sur mesure (cotes 1.10–1.30) — ${target.scopeLabel || 'Multi-sport'}.`,
        providerUsed: 'Moteur Mega Safe 50',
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

  /** Charge les matchs 2 j Foot / 3 j autres sports, construit et archive le ticket. */
  const generateSafe50 = async () => {
    if (safe50State.loading) return
    setSafe50State({ loading: true, error: null })
    setSafe50Save({ saving: false, saved: false, error: null })
    setSafe50Copied(false)
    try {
      const pool = await loadSafe50Matches()
      const scoped = safe50Scope === 'sport' ? pool.filter((match) => match.sport === sportId) : pool
      const combo = buildSafe50Combo(scoped)
      const next = {
        ...combo,
        scope: safe50Scope,
        scopeLabel:
          safe50Scope === 'sport'
            ? `Discipline sélectionnée : ${sport?.name || sportId}`
            : 'Multi-sport (5 disciplines)',
        label:
          safe50Scope === 'sport'
            ? `COMBINÉ SÉCURISÉ 50 · ${sport?.name || sportId}`
            : combo.label,
      }
      setSafe50(next)
      if (!next.picks.length) {
        setSafe50State({
          loading: false,
          error:
            safe50Scope === 'sport'
              ? `Aucune sélection 1.10–1.30 pour ${sport?.name || sportId} sur la fenêtre 2 j / 3 j.`
              : 'Aucune sélection 1.10–1.30 trouvée sur la fenêtre 2 j / 3 j.',
        })
        return
      }
      setSafe50State({ loading: false, error: null })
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
      const totalOdds = picks.length
        ? Math.round(picks.reduce((acc, pick) => acc * pick.odds, 1) * 100) / 100
        : 0
      return {
        ...current,
        picks,
        count: picks.length,
        totalOdds,
        averageSuccessRate: picks.length
          ? Math.round(
              picks.reduce((acc, pick) => acc + (Number(pick.successRate) || 0), 0) / picks.length,
            )
          : 0,
      }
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
    const nextCombo = buildCombo(nextSportId, profile, nextSeed)
    setSportId(nextSportId)
    setSeed(nextSeed)
    setCombo(nextCombo)
    await persistCombo(nextCombo, nextSportId, nextSeed)
    return nextCombo
  }

  useEffect(() => {
    // Le premier combiné affiché est lui aussi archivé dans l'historique.
    void persistCombo(combo, sportId, seed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changeSport = (id) => {
    void generateAICombo(id, 0)
  }

  const regenerate = () => {
    void generateAICombo(sportId, seed + 1)
  }

  const style = comboStyles[combo.styleKey] || comboStyles.equilibre
  const sport = sportById(sportId)
  const rule = PROFILES[profile] || PROFILES.equilibre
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
        {sportId === 'football'
          ? "Le générateur part des cotes réelles du marché, en déduit les buts attendus de chaque équipe, puis retient les sélections qui correspondent à ton profil."
          : `Le générateur retient les marchés statistiques ${sport?.name.toLowerCase()} du jour (handicap, total, période…) les plus proches de la cote cible de ton profil.`}
      </p>

      <div className="mt-5">
        <SportSelector value={sportId} onChange={changeSport} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge color="muted">Profil : {onboarding.profile || 'équilibré'}</Badge>
        <Badge color="muted">Passion : {onboarding.passion}/10</Badge>
        {onboarding.club && <Badge color="muted">Favori : {onboarding.club}</Badge>}
        <Badge color="muted">{onboarding.leagues?.length || 0} compétition(s) suivie(s)</Badge>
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
        <CouponCard combo={combo} />

        <div className="space-y-3">
          <div className="card p-4">
            <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              <Sparkles className="h-3 w-3 text-accent-red" /> Le calcul
            </div>
            <ul className="mt-3 space-y-2 text-[0.72rem] leading-relaxed text-gray-400">
              {sportId === 'football' ? (
                <>
                  <li>· Cotes 1X2 converties en probabilités, marge du bookmaker retirée.</li>
                  <li>· λ recherchés par inversion : le couple qui colle le mieux au marché.</li>
                  <li>· Seuil de sélection : {Math.round(rule.threshold * 100)} % minimum.</li>
                  <li>· Un seul pari par match, pour éviter les corrélations.</li>
                </>
              ) : (
                <>
                  <li>· Marchés du jour triés par proximité avec la cote cible ({frNumber(rule.targetOdds)}).</li>
                  <li>· Probabilité minimale : {Math.round(rule.threshold * 100)} %.</li>
                  <li>· Un seul marché par match, pour éviter les corrélations.</li>
                  <li>· Cote retenue : la cote du marché quand elle est disponible.</li>
                </>
              )}
            </ul>
          </div>

          <div className="card p-4">
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              Probabilité du combiné
            </div>
            <div className="mt-1 font-archivo text-2xl font-black" style={{ color: style.accent }}>
              {(combo.totalProb * 100).toFixed(1).replace('.', ',')} %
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
            Générateur local : les cotes équitables (1/probabilité) ne sont pas des cotes de
            bookmaker. Le modèle est décrit dans
            <code className="mx-1 rounded bg-white/5 px-1 text-accent-red">MODELE.md</code>.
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
              Combiné Sécurisé 50 (1.10–1.30)
            </h2>
            <p className="mt-0.5 max-w-2xl text-[0.68rem] leading-relaxed text-gray-500">
              Une sélection par match, parmi 1N2, Total de buts / points et Double chance :
              l’issue la plus probable dont la cote 1xBet reste entre 1.10 et 1.30.
              Fenêtre 2 jours pour le football (J, J+1) et 3 jours pour les autres sports
              (J, J+1, J+2).
            </p>
          </div>
          <Badge color="gold">1.10–1.30</Badge>
        </div>

        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          <button
            onClick={() => setSafe50Scope('multi')}
            className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[0.54rem] uppercase tracking-wide transition ${
              safe50Scope === 'multi'
                ? 'border-accent-gold/50 bg-accent-gold/10 text-white'
                : 'border-white/10 text-gray-500 hover:text-white'
            }`}
          >
            Multi-sport (5 disciplines, 2j Foot / 3j autres)
            <span className="mt-0.5 block text-[0.5rem] normal-case tracking-normal text-gray-500">
              Tous les matchs des 5 disciplines
            </span>
          </button>
          <button
            onClick={() => setSafe50Scope('sport')}
            className={`rounded-lg border px-2.5 py-2 text-left font-mono text-[0.54rem] uppercase tracking-wide transition ${
              safe50Scope === 'sport'
                ? 'border-accent-gold/50 bg-accent-gold/10 text-white'
                : 'border-white/10 text-gray-500 hover:text-white'
            }`}
          >
            Discipline sélectionnée uniquement : {sport?.name || sportId}
            <span className="mt-0.5 block text-[0.5rem] normal-case tracking-normal text-gray-500">
              Périmètre limité au sport actif ci-dessus
            </span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={generateSafe50}
            disabled={safe50State.loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-accent-gold/40 bg-accent-gold/10 px-3.5 py-2.5 font-mono text-[0.58rem] uppercase tracking-[0.08em] text-accent-gold transition hover:bg-accent-gold/15 disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {safe50State.loading
              ? 'Chargement des matchs 2 j / 3 j…'
              : 'Générer Combiné 50 (1.10–1.30)'}
          </button>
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

            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {safe50.picks.map((pick) => {
                const pickSport = sportById(pick.sport)
                return (
                  <div
                    key={pick.matchId}
                    className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.015] p-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[0.7rem] font-semibold text-white">
                          {pick.home} — {pick.away}
                        </span>
                        <Badge color="muted">
                          {pickSport?.emoji} {pickSport?.name || pick.sport}
                        </Badge>
                        <span className="truncate font-mono text-[0.46rem] uppercase tracking-wide text-gray-600">
                          · {pick.competition || pick.leagueName || '—'}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[0.52rem] text-gray-400">
                        {pick.market} · {pick.selection}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge color="green">cote {frNumber(pick.odds)}</Badge>
                        <Badge color="gold">
                          {Math.round(Number(pick.probability) * 100)}% probabilité
                        </Badge>
                      </div>
                    </div>
                    <button
                      onClick={() => removeSafe50Pick(pick.matchId)}
                      title="Retirer ce match du combiné"
                      className="text-gray-500 transition hover:text-accent-red"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Sparkles, Wand2, Zap } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { isSupabaseEnabled } from '../lib/supabase'
import { saveGeneratedCombo } from '../lib/comboStorage'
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

  /** Sauvegarde automatique du combiné généré dans user_combos. */
  const persistCombo = async (nextCombo, nextSportId, nextSeed) => {
    if (!nextCombo?.picks?.length) return
    const key = `${nextSportId}|${nextCombo.label}|${nextSeed}`
    if (savedKeys.current.has(key)) return
    savedKeys.current.add(key)
    if (!isSupabaseEnabled) {
      setSaveState({ saving: false, saved: false, error: 'Historique cloud indisponible.' })
      return
    }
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
    </div>
  )
}

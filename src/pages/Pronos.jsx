import { useState } from 'react'
import { RefreshCw, Sparkles, Wand2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { matches } from '../data/matches'
import { comboStyles } from '../data/combos'
import CouponCard from '../components/CouponCard'
import { Badge, Button } from '../components/ui'
import { frNumber } from '../lib/format'

const PROFILE_RULES = {
  prudent: { picks: 2, label: 'ULTRA SAFE', style: 'ultra-safe' },
  equilibre: { picks: 3, label: 'ÉQUILIBRÉ', style: 'equilibre' },
  audacieux: { picks: 4, label: 'AGRESSIF', style: 'agressif' },
}

/** Générateur local déterministe : simule la sortie du modèle IA. */
function buildCombo(profile = 'equilibre', seed = 0) {
  const rule = PROFILE_RULES[profile] || PROFILE_RULES.equilibre
  const pool = matches.filter((m) => m.status !== 'finished')
  const picks = []

  for (let i = 0; i < rule.picks; i++) {
    const m = pool[(seed * 3 + i * 2) % pool.length]
    const market = i % 3 === 0 ? '1X2' : i % 3 === 1 ? 'Over/Under 2.5' : 'Les deux équipes marquent'
    const selection =
      market === '1X2' ? m.home : market === 'Over/Under 2.5' ? '+2,5 buts' : 'Oui'
    const odds =
      market === '1X2' ? m.odds.home : market === 'Over/Under 2.5' ? m.odds.over25 : m.odds.btts
    picks.push({
      matchId: m.id,
      market,
      selection,
      odds,
      confidence: Math.round(50 + (m.aiEdge || 3) * 3),
      status: 'pending',
    })
  }

  const totalOdds = picks.reduce((acc, p) => acc * p.odds, 1)
  const confidence = Math.round(picks.reduce((a, p) => a + p.confidence, 0) / picks.length)

  return {
    id: 'generated',
    label: rule.label,
    styleKey: rule.style,
    tagline: 'Combiné généré sur mesure',
    confidence,
    totalOdds,
    stake: 2000,
    picks,
  }
}

export default function Pronos() {
  const { onboarding } = useAuth()
  const [seed, setSeed] = useState(0)
  const [combo, setCombo] = useState(() => buildCombo(onboarding.profile || 'equilibre', 0))

  const regenerate = () => {
    const nextSeed = seed + 1
    setSeed(nextSeed)
    setCombo(buildCombo(onboarding.profile || 'equilibre', nextSeed))
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-center gap-2">
        <Wand2 className="h-4 w-4 text-accent-red" />
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
          Générateur IA
        </span>
      </div>
      <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
        Mes pronos sur mesure
      </h1>
      <p className="mt-1 max-w-xl text-[0.8rem] text-gray-500">
        Combine tes ligues, ton profil et les matchs suivis pour générer un combiné personnalisé.
      </p>

      {/* Paramètres pris en compte */}
      <div className="mt-5 flex flex-wrap gap-2">
        <Badge color="muted">Profil : {onboarding.profile || 'équilibré'}</Badge>
        <Badge color="muted">Passion : {onboarding.passion}/10</Badge>
        {onboarding.club && <Badge color="muted">Club : {onboarding.club}</Badge>}
        <Badge color="muted">
          {onboarding.leagues?.length || 0} ligue(s) suivie(s)
        </Badge>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={regenerate}>
          <RefreshCw className="h-4 w-4" /> Régénérer
        </Button>
        <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gray-600">
          Génération #{seed + 1} · cote {frNumber(combo.totalOdds)}
        </span>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_300px]">
        <CouponCard combo={combo} />

        <div className="space-y-3">
          <div className="card p-4">
            <div className="flex items-center gap-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
              <Sparkles className="h-3 w-3 text-accent-red" /> Pourquoi ces choix
            </div>
            <ul className="mt-3 space-y-2 text-[0.72rem] leading-relaxed text-gray-400">
              <li>· Value détectée sur les marchés les moins chargés en marge.</li>
              <li>· Aucune corrélation entre les sélections retenues.</li>
              <li>· Cote cible atteinte sans empiler plus de {combo.picks.length} paris.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[0.66rem] leading-relaxed text-gray-500">
            Ce générateur est un prototype local : branchez votre modèle dans
            <code className="mx-1 rounded bg-white/5 px-1 text-accent-red">src/pages/Pronos.jsx</code>
            (fonction buildCombo).
          </div>
        </div>
      </div>
    </div>
  )
}

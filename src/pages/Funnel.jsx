import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  HelpCircle,
  Loader2,
  Lock,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react'
import site from '../config/site'
import { useAuth } from '../lib/auth'
import { leagues } from '../data/leagues'
import { matches, matchesBySport } from '../data/matches'
import { comboById } from '../data/combos'
import { DEFAULT_SPORT, SPORTS, sportById } from '../data/sports'
import { paymentConfig } from '../lib/payments'
import SportSelector from '../components/SportSelector'
import SportBackdrop from '../components/SportBackdrop'
import CouponCard from '../components/CouponCard'
import TeamCrest from '../components/TeamCrest'
import { Badge, Button, LiveDot, Logo, Progress } from '../components/ui'
import { formatMoney } from '../lib/format'

const TOTAL_STEPS = 10
const FUNNEL_KEY = 'sportbot:funnel'

const PROFILES = [
  { id: 'prudent', label: 'Prudent', desc: 'Petites cotes, hautes probabilités', emoji: '🛡️' },
  { id: 'equilibre', label: 'Équilibré', desc: 'Le bon ratio risque / gain', emoji: '⚖️' },
  { id: 'audacieux', label: 'Audacieux', desc: 'Grosses cotes, gros frissons', emoji: '🔥' },
]

/** Compétitions proposées à l'étape 5, filtrées par le sport choisi. */
const funnelLeagues = (sportId) => leagues.filter((l) => l.sport === sportId)

/** Combiné de démonstration affiché dès la première étape (un par sport). */
function useYesterdayCoupon(sportId) {
  return useMemo(() => {
    const base = comboById(sportId === 'football' ? 'equilibre' : `${sportId}-equilibre`)
    if (!base) return null
    return {
      ...base,
      id: `demo-${sportId}`,
      status: 'won',
      picks: base.picks.map((pick) => ({ ...pick, status: 'won' })),
    }
  }, [sportId])
}

export default function Funnel() {
  const navigate = useNavigate()
  const { user, signIn, signUp, subscribe, onboarding, updateOnboarding } = useAuth()

  const [step, setStep] = useState(() => {
    // Reprise du tunnel après un rafraîchissement ou une coupure réseau.
    try {
      const raw = localStorage.getItem(FUNNEL_KEY)
      const saved = raw ? JSON.parse(raw)?.step : 1
      return Number.isInteger(saved) && saved >= 1 && saved <= TOTAL_STEPS ? saved : 1
    } catch {
      return 1
    }
  })
  const [sportId, setSportId] = useState(onboarding.sport || DEFAULT_SPORT)
  const [club, setClub] = useState(onboarding.club || null)
  const [passion, setPassion] = useState(onboarding.passion ?? 7)
  const [profile, setProfile] = useState(onboarding.profile || null)
  const [selectedLeagues, setSelectedLeagues] = useState(onboarding.leagues || [])
  const [selectedMatches, setSelectedMatches] = useState(onboarding.matches || [])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [planId, setPlanId] = useState('monthly')
  const [authError, setAuthError] = useState('')

  const demoCoupon = useYesterdayCoupon(sportId)

  /** Changer de sport réinitialise les compétitions et matchs sélectionnés. */
  const changeSport = (id) => {
    setSportId(id)
    setSelectedLeagues([])
    setSelectedMatches([])
  }

  const next = () => setStep((s) => Math.min(TOTAL_STEPS, s + 1))
  const back = () => setStep((s) => Math.max(1, s - 1))

  // Mémorise l'étape en cours pour pouvoir reprendre le parcours.
  useEffect(() => {
    try {
      localStorage.setItem(FUNNEL_KEY, JSON.stringify({ step }))
    } catch {
      /* stockage indisponible : on continue sans reprise */
    }
  }, [step])

  // Persiste le tunnel pour le réutiliser dans l'app.
  useEffect(() => {
    updateOnboarding({
      sport: sportId,
      club,
      passion,
      profile,
      leagues: selectedLeagues,
      matches: selectedMatches,
    })
  }, [sportId, club, passion, profile, selectedLeagues, selectedMatches, updateOnboarding])

  const canContinue = {
    2: Boolean(club),
    3: true,
    4: Boolean(profile),
    5: selectedLeagues.length > 0,
    6: selectedMatches.length > 0,
    9: email.includes('@') && password.length >= 6,
  }[step]

  const handleAuth = async () => {
    setAuthError('')
    try {
      const result = await signUp(email, password)
      if (result?.requiresConfirmation) {
        setAuthError(
          'Compte créé. Confirmez votre adresse e-mail, puis reconnectez-vous pour finaliser.',
        )
        return
      }
      next()
    } catch (error) {
      setAuthError(error?.message || 'Inscription impossible pour le moment.')
    }
  }

  const handleSubscribe = async () => {
    const plan = site.plans.find((p) => p.id === planId)

    // Paiement réel (manuel ou agrégateur) : on passe par la page d'abonnement,
    // qui gère le numéro marchand / la redirection. La démo reste locale.
    if (paymentConfig.mode !== 'demo') {
      navigate('/abonnement')
      return
    }

    await subscribe(plan.id, plan.name, { demo: true })
    try {
      localStorage.removeItem(FUNNEL_KEY)
    } catch {
      /* ignore */
    }
    navigate('/payment-success')
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-dark-bg">
      <SportBackdrop />
      {/* halo vert pelouse */}
      <div className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[520px] -translate-x-1/2 pb-glow opacity-70" />

      {/* En-tête : LIVE · progression · aide */}
      <header className="relative z-20 px-5 pt-4">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <Badge color="red" className="!px-2 !py-0.5">
            <LiveDot /> Live
          </Badge>
          <Logo size="sm" to={null} className="!text-lg" />
          <button
            onClick={() => navigate('/presentation')}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-gray-400 transition hover:text-white"
            aria-label="Aide"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mx-auto mt-3 flex max-w-md items-center gap-3">
          <Progress value={(step / TOTAL_STEPS) * 100} className="flex-1" />
          <span className="flex-shrink-0 whitespace-nowrap font-mono text-[0.6rem] tracking-widest text-gray-500">
            {step} / {TOTAL_STEPS}
          </span>
        </div>
        <div className="mx-auto mt-2 max-w-md text-center">
          <Link
            to="/historique"
            className="font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500 underline decoration-white/20 hover:text-white"
          >
            Historique & Résultats
          </Link>
        </div>
      </header>

      {/* Contenu */}
      <main className="relative z-10 flex flex-1 flex-col px-5 pb-48 pt-6">
        <div className="mx-auto w-full max-w-md flex-1">
          {step === 1 && (
            <StepHook coupon={demoCoupon} sportId={sportId} onChangeSport={changeSport} />
          )}
          {step === 2 && <StepClub club={club} setClub={setClub} sportId={sportId} />}
          {step === 3 && (
            <StepPassion value={passion} setValue={setPassion} sportId={sportId} />
          )}
          {step === 4 && <StepProfile value={profile} setValue={setProfile} />}
          {step === 5 && (
            <StepLeagues
              selected={selectedLeagues}
              setSelected={setSelectedLeagues}
              sportId={sportId}
              onChangeSport={changeSport}
            />
          )}
          {step === 6 && (
            <StepMatch
              selected={selectedMatches}
              setSelected={setSelectedMatches}
              sportId={sportId}
              onChangeSport={changeSport}
            />
          )}
          {step === 7 && (
            <StepAnalyse
              club={club}
              passion={passion}
              profile={profile}
              matches={selectedMatches}
              onDone={next}
            />
          )}
          {step === 8 && <StepReveal coupon={demoCoupon} />}
          {step === 9 && (
            <StepAuth
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
            />
          )}
          {step === 10 && <StepPlan planId={planId} setPlanId={setPlanId} />}
        </div>
      </main>

      {/* Barre d'action */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/5 bg-gradient-to-t from-dark-bg via-dark-bg/95 to-transparent px-5 pb-5 pt-4">
        <div className="mx-auto max-w-md">
          {step > 1 && step !== 7 && (
            <button
              onClick={back}
              className="mb-3 inline-flex items-center gap-1 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-gray-500 hover:text-white"
            >
              <ChevronLeft className="h-3 w-3" /> Retour
            </button>
          )}

          {step === 1 && (
            <CtaButton onClick={next}>Voir ce que l'IA prédit pour moi</CtaButton>
          )}
          {step === 2 && (
            <CtaButton onClick={next} disabled={!canContinue}>
              Continuer
            </CtaButton>
          )}
          {step === 3 && <CtaButton onClick={next}>Continuer</CtaButton>}
          {step === 4 && (
            <CtaButton onClick={next} disabled={!canContinue}>
              Continuer
            </CtaButton>
          )}
          {step === 5 && (
            <CtaButton onClick={next} disabled={!canContinue}>
              Continuer
            </CtaButton>
          )}
          {step === 6 && (
            <CtaButton onClick={next} disabled={!canContinue}>
              Analyser ce match
            </CtaButton>
          )}
          {step === 7 && (
            <CtaButton onClick={next}>
              <Lock className="h-4 w-4" /> Débloquer le coupon
            </CtaButton>
          )}
          {step === 8 && <CtaButton onClick={next}>Créer mon compte gratuit</CtaButton>}
          {step === 9 && (
            <CtaButton onClick={handleAuth} disabled={!canContinue}>
              Créer mon compte
            </CtaButton>
          )}
          {step === 10 && (
            <CtaButton onClick={handleSubscribe}>
              S'abonner ·{' '}
              {formatMoney(
                site.plans.find((p) => p.id === planId)?.price ?? 0,
                site.plans.find((p) => p.id === planId)?.currency,
              )}
            </CtaButton>
          )}

          <p className="mt-3 text-center font-mono text-[0.55rem] uppercase tracking-[0.1em] text-gray-600">
            {site.legal.warning}
          </p>
          {authError && (
            <p className="mt-2 text-center text-[0.7rem] leading-relaxed text-accent-red">
              {authError}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- CTA */

function CtaButton({ children, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent-red to-accent-red-deep px-6 py-4 font-archivo text-[0.95rem] font-bold text-dark-bg shadow-[0_12px_40px_-14px_rgba(232,181,59,0.75)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-35"
    >
      {children}
    </button>
  )
}

/* ---------------------------------------------------------------- Étape 1 */

function StepHook({ coupon, sportId, onChangeSport }) {
  const [count, setCount] = useState(22330)
  const sport = sportById(sportId)

  useEffect(() => {
    const id = setInterval(() => setCount((c) => c + Math.floor(Math.random() * 3)), 4000)
    return () => clearInterval(id)
  }, [])

  const yesterday = useMemo(() => {
    const d = new Date(Date.now() - 864e5)
    return d
      .toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
      .toUpperCase()
      .replace(/\./g, '')
  }, [])

  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">IA · MULTI-SPORT</div>

      <h1 className="font-archivo text-[2.1rem] font-black leading-[1.05] tracking-tight text-white sm:text-[2.6rem]">
        Ton grand frère qui
        <br />
        <span className="text-accent-red">calcule</span> tes matchs.
      </h1>

      <div className="mt-5">
        <div className="mb-2 font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-600">
          Choisis ton sport
        </div>
        <SportSelector value={sportId} onChange={onChangeSport} compact />
      </div>

      <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-accent-red/25 bg-accent-red/[0.07] px-3 py-1.5">
        <LiveDot />
        <span className="font-mono text-[0.72rem] font-bold text-white">
          {count.toLocaleString('fr-FR')}
        </span>
        <span className="font-mono text-[0.6rem] uppercase tracking-wide text-gray-400">
          parieurs actifs · CI/BJ/SN
        </span>
      </div>

      <p className="mt-5 text-[0.8rem] text-gray-400">
        Hier soir ({yesterday}), en {sport?.name.toLowerCase()}, l'IA a validé :
      </p>

      <div className="mt-3">{coupon && <CouponCard combo={coupon} />}</div>

      <div className="mt-4 flex items-center gap-2 text-[0.7rem] text-gray-500">
        <Sparkles className="h-3.5 w-3.5 text-accent-red" />
        Jusqu’à 3 formats courts haute précision par sport, {SPORTS.length} disciplines couvertes chaque jour.
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 2 */

/** Équipes / joueurs du jour pour un sport donné. */
const participantsFor = (sportId) => {
  const names = matchesBySport(sportId).flatMap((m) => [m.home, m.away])
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'fr'))
}

function StepClub({ club, setClub, sportId }) {
  const [query, setQuery] = useState('')
  const sport = sportById(sportId)
  const noun = sport?.participants === 'joueurs' ? 'joueur' : 'équipe'
  const list = participantsFor(sportId)
    .map((name) => ({ name }))
    .filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Personnalisation</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Ton {noun} préféré ?
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        L'IA en tiendra compte pour prioriser les matchs de {sport?.name.toLowerCase() || 'ton sport'} qui
        t'intéressent.
      </p>

      <div className="relative mt-5">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Rechercher un ${noun}...`}
          className="field !pl-9"
        />
      </div>

      <div className="mt-4 font-mono text-[0.56rem] uppercase tracking-[0.18em] text-gray-600">
        Populaires
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {list.map((c) => {
          const active = club === c.name
          return (
            <button
              key={c.name}
              onClick={() => setClub(c.name)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-[0.78rem] font-medium transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/10 text-white'
                  : 'border-white/8 bg-white/[0.02] text-gray-300 hover:border-white/20'
              }`}
            >
              {active ? (
                <Check className="h-3.5 w-3.5 flex-shrink-0 text-accent-red" strokeWidth={3} />
              ) : (
                <TeamCrest name={c.name} size={18} />
              )}
              <span className="truncate">{c.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 3 */

function StepPassion({ value, setValue, sportId }) {
  const sport = sportById(sportId)
  const discipline = sport ? sport.name.toLowerCase() : 'sport'

  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Personnalisation</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Sur 1 à 10,
        <br />
        ta passion {discipline} ?
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        Aide l'IA à te proposer les combos qui te correspondent.
      </p>

      <div className="mt-10 flex items-center justify-center gap-6">
        <button
          onClick={() => setValue(Math.max(1, value - 1))}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 text-xl text-gray-300 transition hover:bg-white/5"
        >
          −
        </button>
        <div className="font-archivo text-[5rem] font-black leading-none text-white">{value}</div>
        <button
          onClick={() => setValue(Math.min(10, value + 1))}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 text-xl text-gray-300 transition hover:bg-white/5"
        >
          +
        </button>
      </div>

      <div className="mt-8">
        <input
          type="range"
          min={1}
          max={10}
          step={1}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
          className="w-full accent-accent-red"
        />
        <div className="mt-2 flex justify-between font-mono text-[0.55rem] uppercase tracking-[0.16em] text-gray-500">
          <span>Curieux</span>
          <span>Ultra fan</span>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 4 */

function StepProfile({ value, setValue }) {
  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Personnalisation</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Quel parieur es-tu ?
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        L'IA adaptera ses combinés à ton style.
      </p>

      <div className="mt-6 space-y-3">
        {PROFILES.map((p) => {
          const active = value === p.id
          return (
            <button
              key={p.id}
              onClick={() => setValue(p.id)}
              className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/[0.08]'
                  : 'border-white/8 bg-white/[0.02] hover:border-white/20'
              }`}
            >
              <span className="text-xl">{p.emoji}</span>
              <span className="flex-1">
                <span className="block font-archivo text-[0.95rem] font-bold text-white">
                  {p.label}
                </span>
                <span className="mt-0.5 block text-[0.72rem] text-gray-400">{p.desc}</span>
              </span>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                  active ? 'border-accent-red bg-accent-red' : 'border-white/15'
                }`}
              >
                {active && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 5 */

function StepLeagues({ selected, setSelected, sportId, onChangeSport }) {
  const competitions = funnelLeagues(sportId)
  const toggle = (name) =>
    setSelected((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]))

  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Personnalisation</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Tes terrains de jeu ?
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        Choisis au moins une compétition — l'IA concentrera ses analyses dessus.
      </p>

      <div className="mt-4">
        <SportSelector value={sportId} onChange={onChangeSport} compact />
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {competitions.map(({ id, name, emoji }) => {
          const active = selected.includes(name)
          return (
            <button
              key={id}
              onClick={() => toggle(name)}
              className={`rounded-lg border px-3 py-2 text-[0.75rem] font-medium transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/10 text-white'
                  : 'border-white/8 bg-white/[0.02] text-gray-300 hover:border-white/20'
              }`}
            >
              {active && <Check className="mr-1 inline h-3 w-3 text-accent-red" strokeWidth={3} />}
              <span aria-hidden="true" className="mr-1">{emoji}</span>
              {name}
            </button>
          )
        })}
      </div>

      <p className="mt-4 font-mono text-[0.58rem] uppercase tracking-[0.14em] text-gray-600">
        {selected.length} compétition{selected.length > 1 ? 's' : ''} sélectionnée
        {selected.length > 1 ? 's' : ''}
      </p>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 6 */

function StepMatch({ selected, setSelected, sportId, onChangeSport }) {
  const sport = sportById(sportId)
  const pool = matchesBySport(sportId)
    .filter((m) => m.status !== 'finished')
    .slice(0, 12)

  const toggle = (id) =>
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 5) return prev
      return [...prev, id]
    })

  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Match cible</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Quel match
        <br />
        tu veux prédire ?
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        Matchs à venir · {sport?.name || 'tous sports'} · choisis-en jusqu'à 5 ({selected.length}/5)
      </p>

      <div className="mt-4">
        <SportSelector value={sportId} onChange={onChangeSport} compact />
      </div>

      <div className="mt-4 space-y-2">
        {pool.map((m) => {
          const active = selected.includes(m.id)
          const league = leagues.find((l) => l.id === m.leagueId)
          return (
            <button
              key={m.id}
              onClick={() => toggle(m.id)}
              className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/[0.08]'
                  : 'border-white/8 bg-white/[0.02] hover:border-white/20'
              }`}
            >
              <div className="w-11 font-mono text-[0.55rem] leading-tight text-gray-500">
                {league?.short}
                <br />
                {m.kickoff}
              </div>
              <div className="flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <TeamCrest name={m.home} size={13} />
                  <span className="text-[0.75rem] font-medium text-white">{m.home}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <TeamCrest name={m.away} size={13} />
                  <span className="text-[0.75rem] font-medium text-white">{m.away}</span>
                </div>
              </div>
              {active && <Check className="h-4 w-4 text-accent-red" strokeWidth={3} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 7 */

function StepAnalyse({ club, passion, profile, matches: selectedIds, onDone }) {
  const [progress, setProgress] = useState(0)
  const [lines, setLines] = useState([])

  const first = selectedIds[0]
  const label = useMemo(() => {
    const m = matches.find((x) => x.id === first)
    return m ? `${m.home} · ${m.away}` : 'les matchs sélectionnés'
  }, [first])

  const script = [
    `Analyse en cours sur ${label}...`,
    'Croisement de 148 variables statistiques...',
    `Application du profil ${PROFILES.find((p) => p.id === profile)?.label || 'Équilibré'} · passion ${passion}/10`,
    'Comparaison aux cotes repères estimées...',
    'Impression de ton 1er combiné...',
  ]

  useEffect(() => {
    const timers = []
    script.forEach((line, i) => {
      timers.push(setTimeout(() => setLines((l) => [...l, line]), 600 + i * 850))
    })
    const tick = setInterval(() => setProgress((p) => Math.min(100, p + 4)), 180)
    const done = setTimeout(() => {
      setProgress(100)
      onDone()
    }, 5200)
    return () => {
      timers.forEach(clearTimeout)
      clearInterval(tick)
      clearTimeout(done)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="animate-fade-up pt-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="relative flex h-12 w-12 items-center justify-center rounded-xl bg-accent-red/10">
          <Loader2 className="h-6 w-6 animate-spin text-accent-red" />
        </div>
        <div>
          <div className="font-mono text-[0.58rem] uppercase tracking-[0.2em] text-accent-red">
            Analyse IA
          </div>
          <h2 className="font-archivo text-xl font-bold text-white">L'IA travaille déjà pour toi</h2>
        </div>
      </div>

      <Progress value={progress} className="!h-1.5" />
      <div className="mt-2 text-right font-mono text-[0.6rem] text-gray-500">{progress}%</div>

      <div className="mt-6 space-y-2.5">
        {lines.map((line, i) => (
          <div key={i} className="flex items-start gap-2 text-[0.75rem] text-gray-400">
            <Check className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-green" strokeWidth={3} />
            {line}
          </div>
        ))}
      </div>

      {progress === 100 && (
        <div className="mt-6 rounded-xl border border-accent-green/25 bg-accent-green/[0.06] p-4">
          <p className="text-[0.8rem] font-medium text-white">Ton combiné est prêt.</p>
          <p className="mt-1 text-[0.7rem] text-gray-400">
            {club ? `${club} · ` : ''}
            {selectedIds.length} match{selectedIds.length > 1 ? 's' : ''} analysé
            {selectedIds.length > 1 ? 's' : ''}
          </p>
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 8 */

function StepReveal({ coupon }) {
  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Résultat</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Ton premier
        <br />
        combiné est prêt.
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        Crée ton compte pour voir les sélections complètes et recevoir les combinés chaque matin.
      </p>

      <div className="relative mt-5">
        <div className="pointer-events-none opacity-60 blur-[1.5px]">
          {coupon ? <CouponCard combo={coupon} locked /> : <div className="card h-40" />}
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-accent-red/30 bg-dark-bg/90">
            <Lock className="h-5 w-5 text-accent-red" />
          </div>
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.16em] text-gray-300">
            Contenu verrouillé
          </span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        {[
          { k: '3', v: 'formats max / sport' },
          { k: String(SPORTS.length), v: 'sports' },
          { k: '02:00', v: 'mise à jour' },
        ].map((s) => (
          <div key={s.v} className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-center">
            <div className="font-archivo text-lg font-black text-white">{s.k}</div>
            <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-500">
              {s.v}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 9 */

function StepAuth({ email, setEmail, password, setPassword }) {
  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Dernière étape</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Crée ton compte.
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        Gratuit, 30 secondes. Aucune carte requise à cette étape.
      </p>

      <div className="mt-6 space-y-3">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ton@email.com"
          className="field"
          autoComplete="email"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mot de passe (6 caractères min.)"
          className="field"
          autoComplete="new-password"
        />
      </div>

      <div className="mt-4 flex items-start gap-2 text-[0.65rem] leading-relaxed text-gray-500">
        <Zap className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
        Prototype : n'importe quel e-mail valide fonctionne, les données restent dans votre navigateur.
      </div>

      <div className="mt-6 rounded-xl border border-white/8 bg-white/[0.02] p-4">
        <div className="font-mono text-[0.56rem] uppercase tracking-[0.16em] text-gray-500">
          Récapitulatif
        </div>
        <ul className="mt-2 space-y-1 text-[0.72rem] text-gray-300">
          <li className="flex items-center gap-2">
            <Check className="h-3 w-3 text-accent-green" /> Combinés débloqués
          </li>
          <li className="flex items-center gap-2">
            <Check className="h-3 w-3 text-accent-green" /> Alertes live
          </li>
          <li className="flex items-center gap-2">
            <Check className="h-3 w-3 text-accent-green" /> Sans engagement
          </li>
        </ul>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Étape 10 */

function StepPlan({ planId, setPlanId }) {
  return (
    <div className="animate-fade-up">
      <div className="section-label mb-3 text-[0.6rem]">Abonnement</div>
      <h2 className="font-archivo text-[1.9rem] font-black leading-tight text-white">
        Choisis ton accès.
      </h2>
      <p className="mt-2 text-[0.82rem] text-gray-400">
        Paiement Mobile Money. Résiliable à tout moment.
      </p>

      <div className="mt-6 space-y-3">
        {site.plans.map((p) => {
          const active = planId === p.id
          return (
            <button
              key={p.id}
              onClick={() => setPlanId(p.id)}
              className={`w-full rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-accent-red/60 bg-accent-red/[0.07]'
                  : 'border-white/8 bg-white/[0.02] hover:border-white/20'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-archivo text-base font-bold text-white">{p.name}</span>
                    {p.badge && <Badge color="red">{p.badge}</Badge>}
                  </div>
                  <div className="mt-1 font-mono text-[0.6rem] uppercase tracking-wide text-gray-500">
                    {p.features.length} avantages
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-archivo text-xl font-black text-white">
                    {formatMoney(p.price, p.currency)}
                  </div>
                  <div className="font-mono text-[0.55rem] text-gray-500">/ {p.period}</div>
                </div>
              </div>
              <ul className="mt-3 space-y-1">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-[0.7rem] text-gray-400">
                    <Check className="h-3 w-3 flex-shrink-0 text-accent-green" /> {f}
                  </li>
                ))}
              </ul>
            </button>
          )
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {site.paymentMethods.map((m) => (
          <span
            key={m.id}
            className="rounded-md border border-white/8 bg-white/[0.02] px-2 py-1 font-mono text-[0.55rem] text-gray-400"
          >
            {m.name}
          </span>
        ))}
      </div>
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, ChevronLeft, MailCheck } from 'lucide-react'
import site from '../config/site'
import { useAuth } from '../lib/auth'
import { authMessage } from '../lib/authMessages'
import { BETTOR_PROFILES, DEFAULT_PROFILE, leaguesForSport } from '../config/preferences'
import { DEFAULT_SPORT, sportById } from '../data/sports'
import { paymentConfig } from '../lib/payments'
import { dailyCombosForSport } from '../lib/previsions'
import { usePrevisions } from '../hooks/usePrevisions'
import SportSelector from '../components/SportSelector'
import SportBackdrop from '../components/SportBackdrop'
import CouponCard from '../components/CouponCard'
import { Badge, Logo, Progress } from '../components/ui'
import { formatMoney } from '../lib/format'

/** Accueil → goûts → compte → formule. */
const TOTAL_STEPS = 4
const STEP_ACCOUNT = 3
// Nouvelle clé : les étapes de l'ancien parcours (10) ne correspondent plus.
const FUNNEL_KEY = 'korokalkul:inscription'

export default function Funnel() {
  const navigate = useNavigate()
  const { user, signUp, subscribe, onboarding, updateOnboarding } = useAuth()
  const { previsions, loading } = usePrevisions()

  const [step, setStep] = useState(() => {
    // Reprise après un rafraîchissement ou une coupure réseau.
    try {
      const saved = JSON.parse(localStorage.getItem(FUNNEL_KEY) || '{}').step
      return Number.isInteger(saved) && saved >= 1 && saved <= STEP_ACCOUNT ? saved : 1
    } catch {
      return 1
    }
  })
  const [sportId, setSportId] = useState(onboarding.sport || DEFAULT_SPORT)
  const [profile, setProfile] = useState(onboarding.profile || DEFAULT_PROFILE)
  const [leagues, setLeagues] = useState(() => {
    const known = leaguesForSport(onboarding.sport || DEFAULT_SPORT).map((league) => league.id)
    return (onboarding.leagues || []).filter((id) => known.includes(id))
  })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [planId, setPlanId] = useState('monthly')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mustConfirm, setMustConfirm] = useState(false)

  const plan = site.plans.find((item) => item.id === planId)
  const accountReady = /^\S+@\S+\.\S+$/.test(email.trim()) && password.length >= 6

  useEffect(() => {
    try {
      localStorage.setItem(FUNNEL_KEY, JSON.stringify({ step }))
    } catch {
      /* stockage indisponible : on continue sans reprise */
    }
    window.scrollTo(0, 0)
  }, [step])

  useEffect(() => {
    updateOnboarding({ sport: sportId, profile, leagues })
  }, [sportId, profile, leagues, updateOnboarding])

  // Déjà connecté : l'étape « compte » n'a pas lieu d'être.
  useEffect(() => {
    if (step === STEP_ACCOUNT && user) setStep(TOTAL_STEPS)
  }, [step, user])

  const changeSport = (id) => {
    setSportId(id)
    setLeagues([])
  }

  const goBack = () => {
    setError('')
    setMustConfirm(false)
    setStep(step === TOTAL_STEPS && user ? 2 : Math.max(1, step - 1))
  }

  const createAccount = async () => {
    setError('')
    setBusy(true)
    try {
      const result = await signUp(email.trim(), password)
      if (result?.requiresConfirmation) setMustConfirm(true)
      else setStep(TOTAL_STEPS)
    } catch (failure) {
      setError(authMessage(failure, 'Inscription impossible pour le moment.'))
    } finally {
      setBusy(false)
    }
  }

  const choosePlan = async () => {
    // Paiement réel : la page d'abonnement gère l'opérateur et la redirection.
    if (paymentConfig.mode !== 'demo') {
      navigate(`/abonnement?plan=${plan.id}`)
      return
    }
    await subscribe(plan.id, plan.name, { demo: true })
    navigate('/payment-success')
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-dark-bg">
      <SportBackdrop />

      <header className="relative z-20 px-5 pt-4">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3">
          <Logo size="sm" to={null} />
          {!user && (
            <Link to="/login" className="inline-flex min-h-11 items-center text-[0.85rem] font-semibold text-gray-200 underline underline-offset-4">
              J’ai déjà un compte
            </Link>
          )}
        </div>
        <div className="mx-auto mt-2 flex max-w-md items-center gap-3">
          <Progress value={(step / TOTAL_STEPS) * 100} className="flex-1" />
          <span className="shrink-0 text-[0.8rem] tabular-nums text-gray-400">
            Étape {step} sur {TOTAL_STEPS}
          </span>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col px-5 pb-52 pt-7">
        <div className="mx-auto w-full max-w-md flex-1">
          {step === 1 && (
            <StepWelcome sportId={sportId} onChangeSport={changeSport} previsions={previsions} loading={loading} />
          )}
          {step === 2 && (
            <StepTastes sportId={sportId} profile={profile} setProfile={setProfile} leagues={leagues} setLeagues={setLeagues} />
          )}
          {step === STEP_ACCOUNT &&
            (mustConfirm ? (
              <StepConfirm email={email.trim()} />
            ) : (
              <StepAccount
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                onSubmit={() => accountReady && !busy && createAccount()}
              />
            ))}
          {step === TOTAL_STEPS && <StepPlan planId={planId} setPlanId={setPlanId} />}
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-dark-bg via-dark-bg/95 to-transparent px-5 pb-5 pt-8">
        <div className="mx-auto max-w-md">
          {error && (
            <p role="alert" className="mb-3 text-center text-[0.88rem] font-medium text-accent-gold">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={goBack}
                aria-label="Retour"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-dark-bg text-gray-200 transition hover:border-white/30"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            {step === 1 && <MainButton onClick={() => setStep(2)}>Commencer</MainButton>}
            {step === 2 && <MainButton onClick={() => setStep(user ? TOTAL_STEPS : STEP_ACCOUNT)}>Continuer</MainButton>}
            {step === STEP_ACCOUNT &&
              (mustConfirm ? (
                <MainButton onClick={() => navigate(`/login?redirect=${encodeURIComponent('/abonnement')}`)}>Me connecter</MainButton>
              ) : (
                <MainButton onClick={createAccount} disabled={!accountReady || busy}>
                  {busy ? 'Création…' : 'Créer mon compte'}
                </MainButton>
              ))}
            {step === TOTAL_STEPS && (
              <MainButton onClick={choosePlan}>Payer {formatMoney(plan.price, plan.currency)}</MainButton>
            )}
          </div>
          <p className="mt-3 text-center text-[0.74rem] text-gray-400">{site.legal.warning}</p>
        </div>
      </div>
    </div>
  )
}

function MainButton({ children, ...props }) {
  return (
    <button
      type="button"
      className="flex h-14 w-full items-center justify-center rounded-xl bg-accent-gold px-6 text-[1rem] font-bold text-dark-bg transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  )
}

const Title = ({ children }) => (
  <h1 className="font-archivo text-[1.9rem] font-black leading-tight tracking-tight text-white">{children}</h1>
)

/* --------------------------------------------------------------- 1. Accueil */

/** Vrai combiné du jour, sélections masquées ; rien d'inventé s'il n'y en a pas. */
function StepWelcome({ sportId, onChangeSport, previsions, loading }) {
  const sport = sportById(sportId)
  const combo = useMemo(() => dailyCombosForSport(previsions, sportId)[0] || null, [previsions, sportId])
  return (
    <div className="animate-fade-up">
      <Title>Ton grand frère qui calcule tes matchs.</Title>
      <p className="mt-3 text-[0.95rem] leading-relaxed text-gray-300">
        Des combinés calculés chaque jour sur de vrais résultats. Le bilan est public, échecs compris.{' '}
        <Link to="/historique" className="font-semibold text-accent-gold underline underline-offset-4">
          Voir le bilan
        </Link>
      </p>

      <h2 className="mt-7 text-[0.95rem] font-semibold text-white">Choisis ton sport</h2>
      <div className="mt-2">
        <SportSelector value={sportId} onChange={onChangeSport} />
      </div>

      {combo ? (
        <div className="mt-6">
          <p className="mb-2 text-[0.85rem] text-gray-400">Un combiné du jour. Les paris s’affichent avec l’abonnement.</p>
          <CouponCard combo={combo} locked />
        </div>
      ) : (
        !loading && (
          <p className="mt-6 text-[0.9rem] leading-relaxed text-gray-400">
            Pas de combiné en {sport?.name.toLowerCase()} aujourd’hui. On publie seulement quand les vraies
            statistiques suffisent.
          </p>
        )
      )}
    </div>
  )
}

/* ----------------------------------------------------------------- 2. Goûts */

function StepTastes({ sportId, profile, setProfile, leagues, setLeagues }) {
  const toggle = (id) => setLeagues((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]))
  return (
    <div className="animate-fade-up">
      <Title>Tes goûts</Title>
      <p className="mt-2 text-[0.95rem] text-gray-300">Tu pourras tout changer dans ton profil.</p>

      <h2 className="mt-7 text-[0.95rem] font-semibold text-white">Tu joues comment ?</h2>
      <div className="mt-2 space-y-2">
        {BETTOR_PROFILES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={profile === item.id}
            onClick={() => setProfile(item.id)}
            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
              profile === item.id ? 'border-accent-gold bg-accent-gold/10' : 'border-white/10 hover:border-white/25'
            }`}
          >
            <span>
              <span className="block text-[0.95rem] font-semibold text-white">{item.label}</span>
              <span className="mt-0.5 block text-[0.82rem] text-gray-400">{item.desc}</span>
            </span>
            {profile === item.id && <Check className="h-5 w-5 shrink-0 text-accent-gold" aria-hidden="true" />}
          </button>
        ))}
      </div>

      <h2 className="mt-7 text-[0.95rem] font-semibold text-white">Tes compétitions</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip active={leagues.length === 0} onClick={() => setLeagues([])}>
          Toutes
        </Chip>
        {leaguesForSport(sportId).map((league) => (
          <Chip key={league.id} active={leagues.includes(league.id)} onClick={() => toggle(league.id)}>
            {league.name}
          </Chip>
        ))}
      </div>
    </div>
  )
}

function Chip({ active, children, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-4 text-[0.88rem] font-medium transition ${
        active ? 'border-accent-gold bg-accent-gold text-dark-bg' : 'border-white/12 text-gray-300 hover:border-white/30'
      }`}
    >
      {children}
    </button>
  )
}

/* ---------------------------------------------------------------- 3. Compte */

function StepAccount({ email, setEmail, password, setPassword, onSubmit }) {
  return (
    <form
      className="animate-fade-up"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <Title>Crée ton compte</Title>
      <p className="mt-2 text-[0.95rem] text-gray-300">C’est gratuit. Tu choisis ta formule juste après.</p>

      <label htmlFor="inscription-email" className="mt-7 block text-[0.9rem] font-medium text-gray-200">
        E-mail
      </label>
      <input
        id="inscription-email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="ton@email.com"
        className="field mt-1.5 !text-base"
      />
      <label htmlFor="inscription-mdp" className="mt-4 block text-[0.9rem] font-medium text-gray-200">
        Mot de passe
      </label>
      <input
        id="inscription-mdp"
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        aria-describedby="inscription-aide"
        className="field mt-1.5 !text-base"
      />
      <p id="inscription-aide" className="mt-1.5 text-[0.82rem] text-gray-400">
        6 caractères minimum.
      </p>
      <p className="mt-6 text-[0.85rem] leading-relaxed text-gray-400">
        Réservé aux 18 ans et plus. Voir les{' '}
        <Link to="/cgu" className="text-gray-200 underline underline-offset-4">
          conditions générales
        </Link>{' '}
        et la{' '}
        <Link to="/confidentialite" className="text-gray-200 underline underline-offset-4">
          confidentialité
        </Link>
        .
      </p>
      <button type="submit" className="sr-only" tabIndex={-1}>
        Valider
      </button>
    </form>
  )
}

function StepConfirm({ email }) {
  return (
    <div className="animate-fade-up">
      <MailCheck className="h-9 w-9 text-accent-green" aria-hidden="true" />
      <div className="mt-4">
        <Title>Vérifie ta boîte mail</Title>
      </div>
      <p className="mt-3 text-[0.95rem] leading-relaxed text-gray-300">
        On a envoyé un lien à <strong className="text-white">{email}</strong>. Ouvre-le pour confirmer ton
        compte, puis reviens te connecter. Regarde aussi dans les spams.
      </p>
    </div>
  )
}

/* --------------------------------------------------------------- 4. Formule */

function StepPlan({ planId, setPlanId }) {
  return (
    <div className="animate-fade-up">
      <Title>Choisis ta formule</Title>
      <p className="mt-2 text-[0.95rem] text-gray-300">
        {site.paymentMethods.map((method) => method.name).join(', ')}.
      </p>
      <div className="mt-6 space-y-3">
        {site.plans.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={planId === item.id}
            onClick={() => setPlanId(item.id)}
            className={`w-full rounded-xl border p-4 text-left transition ${
              planId === item.id ? 'border-accent-gold bg-accent-gold/10' : 'border-white/10 hover:border-white/25'
            }`}
          >
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[1rem] font-bold text-white">
                {item.name}
                {item.badge && <Badge color="gold">{item.badge}</Badge>}
              </span>
              <span className="text-[1rem] font-bold tabular-nums text-white">
                {formatMoney(item.price, item.currency)}
                <span className="text-[0.82rem] font-normal text-gray-400"> / {item.period}</span>
              </span>
            </span>
            <ul className="mt-3 space-y-1.5">
              {item.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-[0.86rem] text-gray-300">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-green" aria-hidden="true" /> {feature}
                </li>
              ))}
            </ul>
          </button>
        ))}
      </div>
    </div>
  )
}

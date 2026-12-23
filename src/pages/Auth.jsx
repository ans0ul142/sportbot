import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { authMessage } from '../lib/authMessages'
import { authReturn, normalizeReferralCode } from '../lib/supabase'
import { Logo } from '../components/ui'

const TITLES = { login: 'Connexion', signup: 'Créer un compte', forgot: 'Mot de passe oublié' }

export default function Auth() {
  const [params] = useSearchParams()
  const [mode, setMode] = useState(params.get('mode') === 'oubli' ? 'forgot' : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(authReturn.error ? 'Ce lien n’est plus valable. Connecte-toi ou demande un nouveau lien.' : '')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const { signIn, signUp, requestPasswordReset, mode: authMode } = useAuth()
  const navigate = useNavigate()
  const referral = normalizeReferralCode(params.get('ref'))
  const forgot = mode === 'forgot'

  const changeMode = (next) => {
    setMode(next)
    setError('')
    setNotice('')
  }

  const submit = async (event) => {
    event.preventDefault()
    const address = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError('Adresse e-mail invalide.')
    if (!forgot && password.length < 6) return setError('6 caractères minimum.')

    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (forgot) {
        await requestPasswordReset(address)
        // Même réponse que le compte existe ou non.
        setNotice(`Si un compte existe avec ${address}, un lien vient d’être envoyé. Regarde aussi dans les spams.`)
      } else if (mode === 'login') {
        await signIn(address, password)
        navigate(params.get('redirect') || '/dashboard')
      } else {
        const result = await signUp(address, password)
        if (result?.requiresConfirmation) setNotice('Compte créé. Ouvre le lien reçu par e-mail, puis connecte-toi.')
        else navigate(params.get('redirect') || '/dashboard')
      }
    } catch (failure) {
      setError(authMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center bg-dark-bg px-5 pb-10 pt-5">
      <div className="w-full max-w-sm">
        <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 text-[0.88rem] text-gray-300 hover:text-white">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Accueil
        </Link>
        <div className="mt-5">
          <Logo size="md" to={null} />
        </div>
        {referral && <p className="mt-4 text-[0.88rem] font-medium text-accent-gold">Parrainage : {referral}</p>}

        {!forgot && (
          <div className="mt-8 grid grid-cols-2 gap-1 rounded-xl border border-white/10 p-1">
            {[
              { id: 'login', label: 'Connexion' },
              { id: 'signup', label: 'Inscription' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={mode === tab.id}
                onClick={() => changeMode(tab.id)}
                className={`min-h-11 rounded-lg text-[0.9rem] font-semibold transition ${
                  mode === tab.id ? 'bg-accent-gold text-dark-bg' : 'text-gray-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} className="mt-7" noValidate>
          <h1 className="font-archivo text-2xl font-black text-white">{TITLES[mode]}</h1>
          {forgot && (
            <p className="mt-2 text-[0.95rem] leading-relaxed text-gray-300">
              Écris ton e-mail : on t’envoie un lien pour choisir un nouveau mot de passe.
            </p>
          )}

          <label htmlFor="auth-email" className="mt-5 block text-[0.9rem] font-medium text-gray-200">
            E-mail
          </label>
          <input
            id="auth-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="ton@email.com"
            className="field mt-1.5 !text-base"
          />

          {!forgot && (
            <>
              <label htmlFor="auth-mdp" className="mt-4 block text-[0.9rem] font-medium text-gray-200">
                Mot de passe
              </label>
              <input
                id="auth-mdp"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="field mt-1.5 !text-base"
              />
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => changeMode('forgot')}
                  className="mt-1 inline-flex min-h-11 items-center text-[0.9rem] font-semibold text-accent-gold underline underline-offset-4"
                >
                  Mot de passe oublié ?
                </button>
              )}
            </>
          )}

          {error && (
            <p role="alert" className="mt-3 text-[0.9rem] font-medium text-accent-gold">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-3 break-words text-[0.9rem] leading-relaxed text-accent-green">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-5 flex h-14 w-full items-center justify-center rounded-xl bg-accent-gold text-[1rem] font-bold text-dark-bg transition active:scale-[0.99] disabled:opacity-40"
          >
            {busy ? 'Patiente…' : forgot ? 'Recevoir le lien' : mode === 'login' ? 'Se connecter' : 'Créer mon compte'}
          </button>
          {forgot && (
            <button
              type="button"
              onClick={() => changeMode('login')}
              className="mt-3 flex min-h-11 w-full items-center justify-center text-[0.9rem] font-semibold text-gray-200 underline underline-offset-4"
            >
              Retour à la connexion
            </button>
          )}
        </form>

        {authMode !== 'supabase' && (
          <p className="mt-6 text-[0.82rem] leading-relaxed text-gray-400">
            Mode démo local : n’importe quel e-mail fonctionne ; admin@… ouvre la console d’administration.
          </p>
        )}
      </div>
    </main>
  )
}

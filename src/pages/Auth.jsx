import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Mail, Lock, Zap } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { normalizeReferralCode } from '../lib/supabase'
import { Logo } from '../components/ui'

export default function Auth() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const { signIn, signUp, mode: authMode } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const referral = normalizeReferralCode(params.get('ref'))

  const submit = async (e) => {
    e.preventDefault()
    if (!email.includes('@')) return setError('Adresse e-mail invalide.')
    if (password.length < 6) return setError('6 caractères minimum.')

    setError('')
    setNotice('')
    setBusy(true)

    try {
      if (mode === 'login') {
        await signIn(email, password)
        navigate(params.get('redirect') || '/dashboard')
      } else {
        const result = await signUp(email, password)
        if (result?.requiresConfirmation) {
          setNotice('Compte créé. Confirmez votre adresse e-mail pour vous connecter.')
        } else {
          navigate(params.get('redirect') || '/dashboard')
        }
      }
    } catch (err) {
      setError(err?.message || 'Opération impossible pour le moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-dark-bg px-5 py-10">
      <div className="pointer-events-none absolute left-1/2 top-0 h-[380px] w-[460px] -translate-x-1/2 pb-glow opacity-60" />

      <Link
        to="/"
        className="absolute left-5 top-5 inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-gray-500 hover:text-white"
      >
        <ArrowLeft className="h-3 w-3" /> Accueil
      </Link>

      <div className="relative z-10 w-full max-w-sm">
        <div className="text-center">
          <Logo size="lg" to={null} />
          <p className="mt-2 font-mono text-[0.55rem] uppercase tracking-[0.2em] text-gray-600">
            Pronostics IA · 18+
          </p>
          {referral && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-accent-gold/25 bg-accent-gold/10 px-2.5 py-1 font-mono text-[0.55rem] uppercase tracking-wide text-accent-gold">
              Parrainage · {referral}
            </p>
          )}
        </div>

        <div className="mt-8 rounded-2xl border border-white/10 bg-[#0d0d14] p-5">
          <div className="mb-5 flex rounded-lg border border-white/8 bg-white/[0.02] p-1">
            {[
              { id: 'login', label: 'Connexion' },
              { id: 'signup', label: 'Inscription' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setMode(t.id)}
                className={`flex-1 rounded-md py-2 font-mono text-[0.62rem] uppercase tracking-[0.1em] transition ${
                  mode === t.id ? 'bg-accent-red text-dark-bg' : 'text-gray-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-3">
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-600" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ton@email.com"
                className="field !pl-9"
                autoComplete="email"
              />
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-600" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mot de passe"
                className="field !pl-9"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            {error && <p className="text-[0.7rem] text-accent-red">{error}</p>}
            {notice && <p className="text-[0.7rem] text-accent-green">{notice}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-r from-accent-red to-accent-red-deep py-3 font-archivo text-[0.85rem] font-bold text-dark-bg transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? 'Patientez…'
                : mode === 'login'
                  ? 'Se connecter'
                  : 'Créer mon compte'}
            </button>
          </form>

          <div className="mt-4 flex items-start gap-2 rounded-lg border border-white/8 bg-white/[0.02] p-2.5 text-[0.62rem] leading-relaxed text-gray-500">
            <Zap className="mt-0.5 h-3 w-3 flex-shrink-0 text-accent-red" />
            {authMode === 'supabase' ? (
              <span>
                Authentification Supabase. Un e-mail de confirmation peut être requis avant la
                première connexion.
              </span>
            ) : (
              <span>
                Mode démo local : n'importe quel e-mail valide fonctionne. Utilisez
                <code className="mx-1 rounded bg-white/5 px-1 text-accent-red">admin@…</code>
                pour tester la console admin.
              </span>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-[0.65rem] text-gray-600">
          Pas encore de compte ?{' '}
          <Link to="/" className="text-accent-red hover:underline">
            Faire le questionnaire
          </Link>
        </p>
      </div>
    </div>
  )
}

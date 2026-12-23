import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { authReturn } from '../lib/supabase'
import { authMessage } from '../lib/authMessages'
import { Logo } from '../components/ui'

/** Ouverte depuis le lien reçu par e-mail : la session est créée par ce lien. */
export default function NewPassword() {
  const { user, loading, updatePassword } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (password.length < 6) return setError('6 caractères minimum.')
    if (password !== repeat) return setError('Les deux mots de passe sont différents.')
    setError('')
    setBusy(true)
    try {
      await updatePassword(password)
      setDone(true)
    } catch (failure) {
      setError(authMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const expired = !loading && !done && (!user || Boolean(authReturn.error))

  return (
    <main className="flex min-h-dvh flex-col items-center bg-dark-bg px-5 pb-10 pt-12">
      <div className="w-full max-w-sm">
        <Logo size="md" to={null} />
        {loading && !done ? (
          <p role="status" className="mt-10 text-[0.95rem] text-gray-300">
            Vérification du lien…
          </p>
        ) : done ? (
          <>
            <h1 className="mt-10 font-archivo text-2xl font-black text-white">Mot de passe changé</h1>
            <p className="mt-2 text-[0.95rem] text-gray-300">Tu es connecté.</p>
            <button type="button" onClick={() => navigate('/dashboard')} className={BUTTON}>
              Aller aux combinés
            </button>
          </>
        ) : expired ? (
          <>
            <h1 className="mt-10 font-archivo text-2xl font-black text-white">Ce lien n’est plus valable</h1>
            <p className="mt-2 text-[0.95rem] leading-relaxed text-gray-300">
              Un lien sert une seule fois et expire vite. Demande-en un nouveau.
            </p>
            <Link to="/login?mode=oubli" className={BUTTON}>
              Recevoir un nouveau lien
            </Link>
          </>
        ) : (
          <form onSubmit={submit}>
            <h1 className="mt-10 font-archivo text-2xl font-black text-white">Nouveau mot de passe</h1>
            <p className="mt-2 break-words text-[0.95rem] text-gray-300">Pour {user.email}</p>
            <label htmlFor="nouveau-mdp" className="mt-6 block text-[0.9rem] font-medium text-gray-200">
              Nouveau mot de passe
            </label>
            <input id="nouveau-mdp" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="field mt-1.5 !text-base" />
            <p className="mt-1.5 text-[0.82rem] text-gray-400">6 caractères minimum.</p>
            <label htmlFor="repete-mdp" className="mt-4 block text-[0.9rem] font-medium text-gray-200">
              Répète le mot de passe
            </label>
            <input id="repete-mdp" type="password" autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} className="field mt-1.5 !text-base" />
            {error && (
              <p role="alert" className="mt-3 text-[0.88rem] font-medium text-accent-gold">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className={BUTTON}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}

const BUTTON =
  'mt-6 flex h-14 w-full items-center justify-center rounded-xl bg-accent-gold px-6 text-[1rem] font-bold text-dark-bg transition active:scale-[0.99] disabled:opacity-40'

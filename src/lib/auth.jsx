import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

/**
 * Authentification locale (prototype).
 * Aucune requête réseau : tout est stocké dans localStorage.
 * Remplacez les fonctions signIn/signUp par vos appels Supabase / API.
 */

const STORAGE_KEY = 'pronobot:user'
const ONBOARDING_KEY = 'pronobot:onboarding'

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => read(STORAGE_KEY, null))
  const [onboarding, setOnboarding] = useState(() =>
    read(ONBOARDING_KEY, {
      club: null,
      passion: 7,
      profile: null,
      leagues: [],
      matches: [],
    }),
  )

  useEffect(() => {
    if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
    else localStorage.removeItem(STORAGE_KEY)
  }, [user])

  useEffect(() => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(onboarding))
  }, [onboarding])

  const signIn = useCallback((email, password) => {
    // Prototype : n'importe quel e-mail / mot de passe non vide fonctionne.
    const name = email.split('@')[0]
    setUser({
      id: 'u_' + Math.random().toString(36).slice(2, 9),
      email,
      name: name.charAt(0).toUpperCase() + name.slice(1),
      plan: 'monthly',
      planLabel: 'Mensuel',
      subscribedUntil: new Date(Date.now() + 30 * 864e5).toISOString(),
      isAdmin: /admin@/i.test(email),
      createdAt: new Date().toISOString(),
    })
    return true
  }, [])

  const signUp = useCallback(
    (email, password) => {
      const ok = signIn(email, password)
      setUser((u) => (u ? { ...u, isNew: true, plan: null, planLabel: null } : u))
      return ok
    },
    [signIn],
  )

  const signOut = useCallback(() => setUser(null), [])

  const subscribe = useCallback((planId, planLabel) => {
    setUser((u) =>
      u
        ? {
            ...u,
            plan: planId,
            planLabel,
            subscribedUntil: new Date(Date.now() + 30 * 864e5).toISOString(),
          }
        : u,
    )
  }, [])

  const updateOnboarding = useCallback((patch) => {
    setOnboarding((prev) => ({ ...prev, ...patch }))
  }, [])

  const value = useMemo(
    () => ({ user, onboarding, signIn, signUp, signOut, subscribe, updateOnboarding }),
    [user, onboarding, signIn, signUp, signOut, subscribe, updateOnboarding],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}

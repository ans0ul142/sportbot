import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  clearStoredReferral,
  isSupabaseEnabled,
  mapProfileToUser,
  nameFromEmail,
  pickActiveSubscription,
  readReferralFromUrl,
  rememberReferral,
  resolveReferral,
  supabase,
} from './supabase'

/**
 * ============================================================================
 *  AUTHENTIFICATION — Supabase Auth avec repli « mode démo »
 * ============================================================================
 *  · Supabase configuré (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY) :
 *      signUp / signInWithPassword / signOut / onAuthStateChange,
 *      profil lu dans public.profiles, abonnement actif dans public.subscriptions.
 *      Le code de parrainage `?ref=CODE` est mémorisé puis transmis à l'inscription.
 *
 *  · Sinon : comportement historique du prototype, 100 % local (localStorage),
 *      aucune requête réseau. L'application reste utilisable telle quelle.
 * ============================================================================
 */

const STORAGE_KEY = 'sportbot:user'
const ONBOARDING_KEY = 'sportbot:onboarding'

const DEFAULT_ONBOARDING = {
  sport: 'football',
  club: null,
  passion: 7,
  profile: null,
  leagues: [],
  matches: [],
}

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
  const [user, setUser] = useState(() => (isSupabaseEnabled ? null : read(STORAGE_KEY, null)))
  const [onboarding, setOnboarding] = useState(() => read(ONBOARDING_KEY, DEFAULT_ONBOARDING))
  const [loading, setLoading] = useState(isSupabaseEnabled)
  const [authError, setAuthError] = useState('')

  /* ------------------------------------------------ persistance locale (démo) */

  useEffect(() => {
    if (isSupabaseEnabled) return
    try {
      if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
      else localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* stockage indisponible */
    }
  }, [user])

  useEffect(() => {
    try {
      localStorage.setItem(ONBOARDING_KEY, JSON.stringify(onboarding))
    } catch {
      /* stockage indisponible */
    }
  }, [onboarding])

  /* ------------------------------------------------------ parrainage (?ref=) */

  useEffect(() => {
    if (typeof window === 'undefined') return
    const code = readReferralFromUrl(window.location.search)
    if (code) rememberReferral(code)
    // Le mode Supabase ne doit pas ressusciter un utilisateur de démonstration.
    if (isSupabaseEnabled) {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Profil (`public.profiles`) + abonnement actif (`public.subscriptions`,
   * expires_at > now()). En cas d'erreur de table, on garde les métadonnées
   * du compte pour ne pas bloquer l'utilisateur.
   */
  const loadAccount = useCallback(async (authUser) => {
    if (!supabase || !authUser) return null

    const [profileResult, subscriptionsResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, email, full_name, referral_code, referred_by, is_admin, created_at')
        .eq('id', authUser.id)
        .maybeSingle(),
      supabase
        .from('subscriptions')
        .select('plan_id, plan_label, expires_at, status')
        .eq('user_id', authUser.id)
        .gt('expires_at', new Date().toISOString())
        .order('expires_at', { ascending: false })
        .limit(3),
    ])

    const subscription = pickActiveSubscription(subscriptionsResult.data || [])
    const mapped = mapProfileToUser({
      authUser,
      profile: profileResult.data || null,
      subscription,
    })

    if (profileResult.error) {
      console.warn('[Sportbot] profil Supabase indisponible :', profileResult.error.message)
    }
    if (subscriptionsResult.error) {
      console.warn('[Sportbot] abonnements Supabase indisponibles :', subscriptionsResult.error.message)
    }

    setUser(mapped)
    return mapped
  }, [])

  /* ------------------------------------- session Supabase + onAuthStateChange */

  useEffect(() => {
    if (!isSupabaseEnabled || !supabase) {
      setLoading(false)
      return undefined
    }

    let alive = true

    const applySession = (session) => {
      if (!alive) return
      if (!session?.user) {
        setUser(null)
        setLoading(false)
        return
      }
      setLoading(true)
      loadAccount(session.user)
        .catch(() => {
          if (alive) setUser(mapProfileToUser({ authUser: session.user }))
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }

    supabase.auth
      .getSession()
      .then(({ data }) => applySession(data?.session))
      .catch(() => alive && setLoading(false))

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Différé : supabase-js verrouille son client pendant le callback.
      setTimeout(() => applySession(session), 0)
    })

    return () => {
      alive = false
      data?.subscription?.unsubscribe?.()
    }
  }, [loadAccount])

  /* ------------------------------------------------------------------ actions */

  const signIn = useCallback(
    async (email, password) => {
      setAuthError('')

      if (!isSupabaseEnabled) {
        // Mode démo : n'importe quel e-mail / mot de passe non vide fonctionne.
        const name = nameFromEmail(email)
        setUser({
          id: 'u_' + Math.random().toString(36).slice(2, 9),
          email,
          name,
          plan: 'monthly',
          planLabel: 'Mensuel',
          subscribedUntil: new Date(Date.now() + 30 * 864e5).toISOString(),
          isSubscribed: true,
          isAdmin: /admin@/i.test(email),
          createdAt: new Date().toISOString(),
          source: 'local',
        })
        return { ok: true, demo: true }
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(email).trim(),
        password,
      })
      if (error) {
        setAuthError(error.message)
        throw error
      }
      if (data?.user) await loadAccount(data.user)
      clearStoredReferral()
      return { ok: true }
    },
    [loadAccount],
  )

  const signUp = useCallback(
    async (email, password) => {
      setAuthError('')

      if (!isSupabaseEnabled) {
        const name = nameFromEmail(email)
        setUser({
          id: 'u_' + Math.random().toString(36).slice(2, 9),
          email,
          name,
          plan: null,
          planLabel: null,
          subscribedUntil: null,
          isSubscribed: false,
          isAdmin: /admin@/i.test(email),
          createdAt: new Date().toISOString(),
          isNew: true,
          source: 'local',
        })
        return { ok: true, demo: true, requiresConfirmation: false }
      }

      const referral =
        resolveReferral(typeof window !== 'undefined' ? window.location.search : '') || null

      const { data, error } = await supabase.auth.signUp({
        email: String(email).trim(),
        password,
        options: {
          data: {
            referral_code: referral,
            full_name: nameFromEmail(email),
          },
          emailRedirectTo:
            typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined,
        },
      })

      if (error) {
        setAuthError(error.message)
        throw error
      }

      if (data?.session?.user) await loadAccount(data.session.user)
      clearStoredReferral()

      return {
        ok: true,
        user: data?.user || null,
        requiresConfirmation: !data?.session,
        referral,
      }
    },
    [loadAccount],
  )

  const signOut = useCallback(async () => {
    if (isSupabaseEnabled && supabase) {
      try {
        await supabase.auth.signOut()
      } catch {
        /* déconnexion locale quand même */
      }
    }
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignore */
    }
    setUser(null)
    setAuthError('')
  }, [])

  const subscribe = useCallback(async (planId, planLabel, options = {}) => {
    // Mode démo explicite, ou Supabase absent : accès simulé localement.
    const forceDemo = options.demo === true || !isSupabaseEnabled

    if (!forceDemo) {
      // Paiement manual/aggregator : aucun accès payant local. L'accès réel
      // vient uniquement d'une ligne active dans public.subscriptions.
      setUser((current) =>
        current
          ? { ...current, pendingPlan: planId, pendingPlanLabel: planLabel }
          : current,
      )
      return { pending: true, planId, planLabel }
    }

    setUser((current) =>
      current
        ? {
            ...current,
            plan: planId,
            planLabel,
            subscribedUntil: new Date(Date.now() + 30 * 864e5).toISOString(),
            isSubscribed: true,
            pendingPlan: null,
            pendingPlanLabel: null,
          }
        : current,
    )
    return { pending: false, planId, planLabel, demo: true }
  }, [])

  const updateOnboarding = useCallback((patch) => {
    setOnboarding((prev) => ({ ...prev, ...patch }))
  }, [])

  /** Recharge profil + abonnement (après un paiement, une action admin…). */
  const refreshAccount = useCallback(async () => {
    if (!supabase) return null
    const { data } = await supabase.auth.getUser()
    if (data?.user) return loadAccount(data.user)
    return null
  }, [loadAccount])

  const value = useMemo(
    () => ({
      user,
      onboarding,
      loading,
      authError,
      mode: isSupabaseEnabled ? 'supabase' : 'local',
      isSupabaseEnabled,
      signIn,
      signUp,
      signOut,
      subscribe,
      updateOnboarding,
      refreshAccount,
    }),
    [
      user,
      onboarding,
      loading,
      authError,
      signIn,
      signUp,
      signOut,
      subscribe,
      updateOnboarding,
      refreshAccount,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}

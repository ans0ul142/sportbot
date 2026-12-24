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
  supabaseConfig,
} from './supabase'
import { setDataAccess } from './previsions'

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

/** Message d'aide quand PostgREST ne trouve pas le schéma / la table. */
function accountErrorHint(error, fallback) {
  if (['PGRST106', 'PGRST205'].includes(error?.code)) {
    return `Schéma « ${supabaseConfig.schema} » non exposé ou table absente. Vérifiez Supabase → Settings → API → Exposed schemas, puis exécutez supabase/schema.sql.`
  }
  return fallback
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
   * Profil (`public.profiles`) + abonnements du compte.
   *
   * On ne filtre plus côté PostgREST sur `expires_at > now()` : un abonnement
   * `status = 'active'` sans date de fin (ou avec une date passée à vérifier)
   * doit être évalué en JS. Chaque erreur est loguée explicitement — une policy
   * RLS manquante renvoie sinon 0 ligne sans erreur et l'utilisateur retombait
   * silencieusement sur « Gratuit ».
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
        .select('plan_id, plan_label, status, expires_at, created_at')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ])

    const profile = profileResult.data || null
    const subscriptionRows = Array.isArray(subscriptionsResult.data)
      ? subscriptionsResult.data
      : []
    const subscription = pickActiveSubscription(subscriptionRows)

    if (profileResult.error) {
      console.error('[Kôrô] Lecture du profil impossible :', {
        message: profileResult.error.message,
        code: profileResult.error.code,
        schema: supabaseConfig.schema,
        hint: accountErrorHint(
          profileResult.error,
          'Vérifiez public.profiles + policy profiles_select_own (auth.uid() = id).',
        ),
      })
    } else if (!profile) {
      console.warn(
        '[Kôrô] Aucune ligne de profil retournée pour ce compte — profil absent ou policy RLS manquante.',
        { userId: authUser.id },
      )
    }

    if (subscriptionsResult.error) {
      console.error('[Kôrô] Lecture des abonnements impossible :', {
        message: subscriptionsResult.error.message,
        code: subscriptionsResult.error.code,
        schema: supabaseConfig.schema,
        hint: accountErrorHint(
          subscriptionsResult.error,
          'Vérifiez public.subscriptions + policy subscriptions_select_own (auth.uid() = user_id).',
        ),
      })
    } else if (subscriptionRows.length === 0) {
      console.warn('[Kôrô] Aucun abonnement enregistré pour ce compte.', {
        userId: authUser.id,
      })
    } else if (!subscription) {
      console.warn(
        '[Kôrô] Abonnements trouvés mais aucun actif :',
        subscriptionRows.map((row) => ({
          plan: row.plan_id,
          status: row.status,
          expires_at: row.expires_at,
        })),
      )
    }

    const mapped = mapProfileToUser({ authUser, profile, subscription })

    console.info('[Kôrô] Compte chargé :', {
      userId: authUser.id,
      profileLoaded: mapped.profileLoaded,
      isAdmin: mapped.isAdmin,
      isSubscribed: mapped.isSubscribed,
      plan: mapped.plan,
      subscriptions: subscriptionRows.length,
    })

    setDataAccess(mapped.isSubscribed)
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
        .catch((error) => {
          console.error(
            '[Kôrô] Échec du chargement du profil/abonnement :',
            error?.message || error,
          )
          if (alive) setUser(mapProfileToUser({ authUser: session.user }))
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }

    supabase.auth
      .getSession()
      .then(({ data }) => applySession(data?.session))
      .catch((error) => {
        console.error('[Kôrô] getSession a échoué :', error?.message || error)
        if (alive) setLoading(false)
      })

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
      if (data?.user) {
        try {
          await loadAccount(data.user)
        } catch (error) {
          // La connexion reste valide ; le prochain onAuthStateChange réessaiera.
          console.error(
            '[Kôrô] Compte connecté mais profil/abonnement non chargé :',
            error?.message || error,
          )
        }
      }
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

      if (data?.session?.user) {
        try {
          await loadAccount(data.session.user)
        } catch (error) {
          console.error(
            '[Kôrô] Compte créé mais profil/abonnement non chargé :',
            error?.message || error,
          )
        }
      }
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

  /** Envoie le lien de réinitialisation ; il ouvre /nouveau-mot-de-passe. */
  const requestPasswordReset = useCallback(async (email) => {
    if (!supabase) throw new Error('Réinitialisation impossible en mode démo.')
    const { error } = await supabase.auth.resetPasswordForEmail(String(email).trim(), {
      redirectTo: `${window.location.origin}/nouveau-mot-de-passe`,
    })
    if (error) throw error
  }, [])

  const updatePassword = useCallback(async (password) => {
    if (!supabase) throw new Error('Changement impossible en mode démo.')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  }, [])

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
      requestPasswordReset,
      updatePassword,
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
      requestPasswordReset,
      updatePassword,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}

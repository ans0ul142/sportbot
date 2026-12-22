import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchWorldMatches } from '../lib/api.js'

/** Fenêtre globale : J-1 + J + J+1 ; rafraîchissement auto toutes les 45 s. */
export const AUTO_REFRESH_MS = 45 * 1000
const CACHE_TTL = AUTO_REFRESH_MS

const EMPTY = {
  matches: [],
  bySport: {},
  loading: true,
  error: null,
  via: null,
  lastUpdatedAt: null,
  isRefreshing: false,
}

let cache = null
let inflight = null
const subscribers = new Set()

const normalize = (data = {}) => ({
  matches: Array.isArray(data.matches) ? data.matches : [],
  bySport: data.bySport || {},
  error: data.error || null,
  via: data.via || null,
  lastUpdatedAt: data.lastUpdatedAt || Date.now(),
})

const broadcast = (data) => {
  const payload = {
    ...normalize(data),
    lastUpdatedAt: Date.now(),
  }
  cache = { at: Date.now(), data: payload }
  for (const listener of subscribers) listener(payload)
}

const loadWorld = async ({ force = false, days = 3, includeYesterday = true } = {}) => {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL) return cache.data
  if (!force && inflight) return inflight

  let request
  request = fetchWorldMatches({ force, days, includeYesterday })
    .then((raw) => {
      const data = normalize(raw)
      // On ne met pas en cache une réponse en erreur sans matchs : un prochain
      // montage pourra retenter immédiatement.
      if (data.matches.length > 0 || !data.error) broadcast(data)
      return data
    })
    .finally(() => {
      if (inflight === request) inflight = null
    })
  inflight = request
  return request
}

/**
 * Charge les matchs mondiaux (J-1 + J + J+1) et les rafraîchit automatiquement
 * toutes les 45 s tant que l'onglet est visible. Un retour sur l'onglet
 * (visibilitychange / focus) déclenche aussi une actualisation.
 *
 * `lastUpdatedAt` et `isRefreshing` permettent à Dashboard, LA MONTANTE et
 * History de se mettre à jour sans rechargement manuel de la page.
 */
export function useWorldMatches({ enabled = true } = {}) {
  const [state, setState] = useState(() =>
    cache
      ? {
          ...cache.data,
          loading: false,
          lastUpdatedAt: cache.data.lastUpdatedAt || cache.at,
          isRefreshing: false,
        }
      : { ...EMPTY, loading: enabled },
  )
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    if (!enabled) {
      setState((current) => ({ ...current, loading: false }))
      return () => {
        alive.current = false
      }
    }

    let refreshing = false
    const listener = (data) => {
      if (alive.current) {
        setState((current) => ({
          ...current,
          ...data,
          loading: false,
          lastUpdatedAt: data.lastUpdatedAt || Date.now(),
        }))
      }
    }
    subscribers.add(listener)

    if (cache) listener(cache.data)

    const initial = async () => {
      if (cache && Date.now() - cache.at < CACHE_TTL) return
      setState((current) => ({ ...current, loading: true, error: null }))
      try {
        const data = await loadWorld()
        if (alive.current) {
          setState((current) => ({
            ...current,
            ...data,
            loading: false,
            lastUpdatedAt: data.lastUpdatedAt || Date.now(),
          }))
        }
      } catch (error) {
        if (alive.current) {
          setState((current) => ({
            ...current,
            loading: false,
            error: error?.message || 'Matchs mondiaux indisponibles.',
          }))
        }
      }
    }
    initial()

    const refresh = async () => {
      if (refreshing) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      refreshing = true
      if (alive.current) setState((current) => ({ ...current, isRefreshing: true }))
      try {
        const data = await loadWorld({ force: true })
        if (alive.current) {
          setState((current) => ({
            ...current,
            ...data,
            loading: false,
            isRefreshing: false,
            lastUpdatedAt: Date.now(),
          }))
        }
      } catch (error) {
        if (alive.current) {
          setState((current) => ({
            ...current,
            isRefreshing: false,
            error: error?.message || 'Matchs mondiaux indisponibles.',
          }))
        }
      } finally {
        refreshing = false
      }
    }

    const timer =
      typeof window !== 'undefined' ? window.setInterval(refresh, AUTO_REFRESH_MS) : null
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh()
    }
    const onFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh()
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus)
    }

    return () => {
      alive.current = false
      subscribers.delete(listener)
      if (timer) clearInterval(timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus)
      }
    }
  }, [enabled])

  const reload = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, isRefreshing: true, error: null }))
    try {
      const data = await loadWorld({ force: true })
      if (alive.current) {
        setState((current) => ({
          ...current,
          ...data,
          loading: false,
          isRefreshing: false,
          lastUpdatedAt: Date.now(),
        }))
      }
      return data
    } catch (error) {
      if (alive.current) {
        setState((current) => ({
          ...current,
          loading: false,
          isRefreshing: false,
          error: error?.message || 'Matchs mondiaux indisponibles.',
        }))
      }
      return null
    }
  }, [])

  return {
    ...state,
    lastUpdatedAt: state.lastUpdatedAt || (cache ? cache.at : null),
    isRefreshing: Boolean(state.isRefreshing),
    reload,
  }
}

export const WORLD_MATCHES_CACHE_TTL = CACHE_TTL

/** Aides de test : inspection/contrôle du cache mémoire sans rendu React. */
export function __resetWorldMatchesCache() {
  cache = null
  inflight = null
  subscribers.clear()
}

export function __seedWorldMatchesCache(data, at = Date.now()) {
  cache = { at, data: normalize(data) }
}

export async function __loadWorldMatchesForTests(options = {}) {
  return loadWorld(options)
}

export default useWorldMatches

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchWorldMatches } from '../lib/api.js'

/** Fenêtre globale : J-1 + J + J+1 ; rafraîchissement auto toutes les 45 s. */
export const AUTO_REFRESH_MS = 45 * 1000
export const WORLD_MATCHES_UPDATED_EVENT = 'sportbot:world-matches-updated'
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
  // Événement global : LaMontanteCard, History, Dashboard et tout abonné
  // peuvent réagir immédiatement dès qu'un match passe à finished.
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(WORLD_MATCHES_UPDATED_EVENT, {
          detail: {
            matches: payload.matches,
            bySport: payload.bySport,
            lastUpdatedAt: payload.lastUpdatedAt,
            error: payload.error,
          },
        }),
      )
    } catch {
      /* CustomEvent indisponible : l'état partagé reste la source */
    }
  }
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
 * Abonnement au flux mondial partagé (hors React) : reçoit chaque mise à jour
 * de cache, y compris quand un match passe à finished.
 */
export function subscribeWorldMatches(listener) {
  if (typeof listener !== 'function') return () => {}
  subscribers.add(listener)
  if (cache) listener(cache.data)
  return () => subscribers.delete(listener)
}

/**
 * Charge les matchs mondiaux (J-1 + J + J+1) et les rafraîchit automatiquement
 * toutes les 45 s (30 s pour Live via `intervalMs`) tant que l'onglet est
 * visible. Un retour sur l'application (visibilitychange, focus, pageshow —
 * indispensable sur iPhone/Android PWA) déclenche un `reload({ silent: true })`.
 *
 * `lastUpdatedAt` et `isRefreshing` permettent à Dashboard, LA MONTANTE et
 * History de se mettre à jour sans rechargement manuel de la page.
 */
export function useWorldMatches({ enabled = true, intervalMs = AUTO_REFRESH_MS } = {}) {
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
  const busy = useRef(false)

  const reload = useCallback(async ({ silent = false } = {}) => {
    if (busy.current) return null
    busy.current = true
    if (!silent && alive.current) {
      setState((current) => ({
        ...current,
        loading: true,
        isRefreshing: true,
        error: null,
      }))
    }
    try {
      const data = await loadWorld({ force: true })
      if (alive.current) {
        setState((current) => ({
          ...current,
          ...data,
          loading: false,
          isRefreshing: false,
          error: null,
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
          error: silent
            ? current.error
            : error?.message || 'Matchs mondiaux indisponibles.',
        }))
      }
      return null
    } finally {
      busy.current = false
    }
  }, [])

  useEffect(() => {
    alive.current = true
    if (!enabled) {
      setState((current) => ({ ...current, loading: false }))
      return () => {
        alive.current = false
      }
    }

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

    const safeInterval = Math.max(10 * 1000, Number(intervalMs) || AUTO_REFRESH_MS)
    const onTick = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        reload({ silent: true })
      }
    }
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        reload({ silent: true })
      }
    }
    const onFocus = () => {
      // Ne pas relancer un onglet caché ; `!== 'visible'` couvre les états
      // intermédiaires de Safari/Chrome mobiles.
      const hidden = typeof document !== 'undefined' && document.visibilityState !== 'visible'
      if (!hidden) reload({ silent: true })
    }
    // iOS/Android PWA : pageshow est le seul événement fiable au retour arrière
    // ou après mise en veille (bfcache).
    const onPageShow = () => {
      reload({ silent: true })
    }

    const timer =
      typeof window !== 'undefined' ? window.setInterval(onTick, safeInterval) : null
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus)
      window.addEventListener('pageshow', onPageShow)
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
        window.removeEventListener('pageshow', onPageShow)
      }
    }
  }, [enabled, intervalMs, reload])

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

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchWorldMatches } from '../lib/api.js'

const CACHE_TTL = 5 * 60 * 1000

const EMPTY = {
  matches: [],
  bySport: {},
  loading: true,
  error: null,
  via: null,
}

let cache = null
let inflight = null
const subscribers = new Set()

const normalize = (data = {}) => ({
  matches: Array.isArray(data.matches) ? data.matches : [],
  bySport: data.bySport || {},
  error: data.error || null,
  via: data.via || null,
})

const broadcast = (data) => {
  cache = { at: Date.now(), data }
  for (const listener of subscribers) listener(data)
}

const loadWorld = async ({ force = false } = {}) => {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL) return cache.data
  if (!force && inflight) return inflight

  let request
  request = fetchWorldMatches({ force })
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
 * Charge les matchs mondiaux une seule fois pour tous les composants montés.
 * Le cache mémoire est partagé (Analyse, Stratégie, Live, MultiAnalyse) et
 * `reload()` force un rafraîchissement sans recharger la page.
 */
export function useWorldMatches({ enabled = true } = {}) {
  const [state, setState] = useState(() =>
    cache ? { ...cache.data, loading: false } : { ...EMPTY, loading: enabled },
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

    const listener = (data) => {
      if (alive.current) setState({ ...data, loading: false })
    }
    subscribers.add(listener)

    if (cache && Date.now() - cache.at < CACHE_TTL) {
      listener(cache.data)
      return () => {
        alive.current = false
        subscribers.delete(listener)
      }
    }

    setState((current) => ({ ...current, loading: true, error: null }))
    loadWorld()
      .then((data) => {
        if (alive.current) setState({ ...data, loading: false })
      })
      .catch((error) => {
        if (alive.current) {
          setState((current) => ({
            ...current,
            loading: false,
            error: error?.message || 'Matchs mondiaux indisponibles.',
          }))
        }
      })

    return () => {
      alive.current = false
      subscribers.delete(listener)
    }
  }, [enabled])

  const reload = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }))
    try {
      const data = await loadWorld({ force: true })
      if (alive.current) setState({ ...data, loading: false })
      return data
    } catch (error) {
      if (alive.current) {
        setState((current) => ({
          ...current,
          loading: false,
          error: error?.message || 'Matchs mondiaux indisponibles.',
        }))
      }
      return null
    }
  }, [])

  return { ...state, reload }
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

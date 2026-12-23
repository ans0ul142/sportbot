import { useEffect, useState } from 'react'
import { loadPrevisions } from '../lib/previsions.js'

/** Fichier de prévisions de la nuit, partagé (cache de `loadPrevisions`). */
export function usePrevisions() {
  const [state, setState] = useState({ previsions: null, loading: true })
  useEffect(() => {
    let alive = true
    loadPrevisions().then((previsions) => alive && setState({ previsions, loading: false }))
    return () => {
      alive = false
    }
  }, [])
  return state
}

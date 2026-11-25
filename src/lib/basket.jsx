import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

/**
 * Panier de paris (sélections ajoutées depuis les matchs ou les combinés).
 * Persisté dans localStorage — remplacez par votre back-end si besoin.
 */

const KEY = 'pronobot:basket'
const BasketContext = createContext(null)

const readBasket = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

export function BasketProvider({ children }) {
  const [items, setItems] = useState(readBasket)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(items))
  }, [items])

  const add = useCallback((item) => {
    setItems((prev) => {
      const exists = prev.some((p) => p.matchId === item.matchId && p.market === item.market)
      return exists ? prev : [...prev, { ...item, id: `${item.matchId}-${item.market}` }]
    })
  }, [])

  const remove = useCallback((id) => setItems((prev) => prev.filter((p) => p.id !== id)), [])
  const clear = useCallback(() => setItems([]), [])

  const totalOdds = useMemo(
    () => items.reduce((acc, p) => acc * Number(p.odds || 1), 1),
    [items],
  )

  const value = useMemo(
    () => ({
      items,
      add,
      remove,
      clear,
      totalOdds,
      has: (id) => items.some((p) => p.id === id),
    }),
    [items, add, remove, clear, totalOdds],
  )

  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>
}

export function useBasket() {
  const ctx = useContext(BasketContext)
  if (!ctx) throw new Error('useBasket doit être utilisé dans <BasketProvider>')
  return ctx
}

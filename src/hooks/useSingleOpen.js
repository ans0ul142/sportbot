import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/**
 * Liste déroulante à un seul élément ouvert : ouvrir l'un ferme les autres.
 * Fermer un long ticket placé au-dessus ferait sauter la page ; le bouton
 * touché reste donc à la même hauteur à l'écran.
 *
 * @returns {[string|null, (id: string, event?: object) => void]}
 */
export function useSingleOpen() {
  const [openId, setOpenId] = useState(null)
  const anchor = useRef(null)

  const toggle = useCallback((id, event) => {
    const button = event?.currentTarget
    anchor.current = button ? { button, top: button.getBoundingClientRect().top } : null
    setOpenId((current) => (current === id ? null : id))
  }, [])

  useLayoutEffect(() => {
    if (!anchor.current) return
    const { button, top } = anchor.current
    anchor.current = null
    const shift = button.getBoundingClientRect().top - top
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' })
  }, [openId])

  return [openId, toggle]
}

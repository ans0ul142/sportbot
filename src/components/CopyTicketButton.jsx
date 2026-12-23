import { useEffect, useRef, useState } from 'react'
import { Copy } from 'lucide-react'
import { copyText, formatTicketFor1xBet } from '../lib/share'

/**
 * Copie le ticket en texte, à envoyer ou à recopier chez le bookmaker. Aucun
 * bookmaker ne remplit un coupon à partir d'un texte : le bouton ne le promet pas.
 */
export default function CopyTicketButton({ combo, className = '' }) {
  const [state, setState] = useState('idle')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async (event) => {
    // La carte entière est parfois un lien.
    event.preventDefault()
    event.stopPropagation()
    const ok = await copyText(formatTicketFor1xBet(combo))
    setState(ok ? 'done' : 'error')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-accent-gold/30 bg-accent-gold/[0.06] px-3 text-[0.8rem] font-semibold text-accent-gold transition hover:bg-accent-gold/10 ${className}`}
    >
      <Copy className="h-4 w-4" aria-hidden="true" />
      <span aria-live="polite">
        {state === 'done' ? 'Ticket copié ✓' : state === 'error' ? 'Copie impossible' : 'Copier le ticket'}
      </span>
    </button>
  )
}

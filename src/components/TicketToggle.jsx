import { ChevronDown } from 'lucide-react'

/** Bouton « Voir les N sélections » d'un ticket déroulable. */
export default function TicketToggle({ open, onToggle, count, panelId, note = '' }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={panelId}
      className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-2 text-left text-[0.85rem] font-medium text-gray-200 transition hover:bg-white/[0.03]"
    >
      <span>
        {open ? 'Masquer' : 'Voir'} {count > 1 ? `les ${count} sélections` : 'la sélection'}
        {note && <span className="ml-2 font-normal text-gray-400">{note}</span>}
      </span>
      <ChevronDown
        className={`h-4 w-4 shrink-0 text-accent-gold transition-transform ${open ? 'rotate-180' : ''}`}
      />
    </button>
  )
}

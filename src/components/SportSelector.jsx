import { SPORTS } from '../data/sports'

/**
 * Sélecteur de sport réutilisable (accueil, dashboard, matchs, blog…).
 * Sur mobile, la liste défile horizontalement ; à partir de `sm`, elle passe
 * sur plusieurs lignes pour rester lisible sans casser la mise en page.
 */
export default function SportSelector({
  value,
  onChange,
  includeAll = false,
  allLabel = 'Tous les sports',
  compact = false,
  className = '',
}) {
  const items = includeAll
    ? [{ id: 'all', name: allLabel, short: 'Tous', emoji: '🏆' }, ...SPORTS]
    : SPORTS

  return (
    <div
      role="group"
      aria-label="Filtrer par sport"
      className={`flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible ${className}`}
    >
      {items.map((sport) => {
        const active = value === sport.id
        return (
          <button
            key={sport.id}
            type="button"
            onClick={() => onChange(sport.id)}
            aria-pressed={active}
            className={`flex flex-shrink-0 items-center gap-1.5 rounded-lg border font-medium transition ${
              compact ? 'px-2.5 py-1.5 text-[0.7rem]' : 'px-3 py-2 text-[0.76rem]'
            } ${
              active
                ? 'border-accent-red/60 bg-accent-red/10 text-white'
                : 'border-white/8 bg-white/[0.02] text-gray-400 hover:border-white/20 hover:text-white'
            }`}
          >
            <span aria-hidden="true">{sport.emoji}</span>
            <span className="whitespace-nowrap">{compact ? sport.short : sport.name}</span>
          </button>
        )
      })}
    </div>
  )
}

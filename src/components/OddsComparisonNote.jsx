import { formatOddsComparison, formatOneXBetComparison } from '../lib/odds'

/**
 * Affichage unifié d'une comparaison de cotes :
 * source + heure de relevé + 1xBet / Betclic (ou 1xBet seul) + explication courte.
 */
export default function OddsComparisonNote({
  comparison,
  oneXBetOnly = false,
  showExplanation = true,
  className = '',
}) {
  if (!comparison) return null
  const text = oneXBetOnly
    ? formatOneXBetComparison(comparison)
    : formatOddsComparison(comparison)
  return (
    <div className={`font-mono leading-relaxed text-gray-600 ${className}`} title={comparison.explanation}>
      <div>
        {comparison.source}
        {comparison.observedTime ? ` · ${comparison.observedTime}` : ''} · {text}
      </div>
      {showExplanation && comparison.explanation && (
        <div className="mt-0.5 truncate text-[0.44rem] text-gray-600">
          {comparison.explanation}
        </div>
      )}
    </div>
  )
}

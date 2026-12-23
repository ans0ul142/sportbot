import { ShieldAlert } from 'lucide-react'

/**
 * Mention légale complète (variante unique) :
 * affichée dans le pied de page global et sur la page Mentions légales.
 */
export default function LegalDisclaimer({ variant = 'full', className = '' }) {
  if (variant !== 'full') return null

  return (
    <div
      className={`rounded-xl border border-white/8 bg-white/[0.02] p-4 text-[0.68rem] leading-relaxed text-gray-500 ${className}`}
    >
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-gold" />
        <div>
          <strong className="text-gray-300">
            18+ · Jeu responsable & limitation de responsabilité.
          </strong>{' '}
          Kôrô Kalkul est un outil indépendant d’aide à la décision statistique. Kôrô Kalkul n’est pas un
          opérateur de jeux d’argent et n’est affilié officiellement à aucun bookmaker cité à titre
          comparatif (1xBet, Betclic ou autres). Les analyses, probabilités et cotes indicatives ne
          garantissent aucun gain ; les cotes évoluent en temps réel et peuvent différer de celles
          affichées. Les performances passées ne préjugent pas des résultats futurs. L’accès est
          strictement réservé aux personnes majeures (18 ans et plus). Jouez de manière responsable
          et fixez-vous des limites.
        </div>
      </div>
    </div>
  )
}

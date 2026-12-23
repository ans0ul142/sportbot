import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import site from '../config/site'

/**
 * Titre d'onglet par route (utile au partage, à l'historique et au SEO).
 * Complétez la table pour vos nouvelles pages.
 */
const TITLES = {
  '/': 'Pronostics multi-sport par IA',
  '/login': 'Connexion',
  '/nouveau-mot-de-passe': 'Nouveau mot de passe',
  '/presentation': 'Le service',
  '/dashboard': 'Combinés du jour',
  '/dashboard/analyse': 'Analyse de match',
  '/dashboard/strategie': 'Stratégie Pro 1xBet',
  '/dashboard/matchs': 'Matchs',
  '/dashboard/live': 'Analyse LIVE',
  '/dashboard/pronos': 'Mes pronos',
  '/dashboard/profil': 'Profil',
  '/basket': 'Panier',
  '/abonnement': 'Abonnement',
  '/blog': 'Blog',
  '/install': 'Installer l’application',
  '/admin': 'Administration',
  '/dashboard/cotes': 'Cotes anormales',
  '/payment-success': 'Vérification du paiement',
  '/cgu': 'Conditions générales',
  '/confidentialite': 'Confidentialité',
  '/mentions-legales': 'Mentions légales',
  '/remboursement': 'Remboursement',
  '/partenaires': 'Espace partenaire',
  '/partenaires/conditions': 'Programme partenaires',
}

export default function RouteTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    const key = pathname.startsWith('/blog/') && pathname !== '/blog' ? '/blog-article' : pathname
    const label = TITLES[key] || (key === '/blog-article' ? 'Article' : null)
    document.title = label ? `${label} · ${site.fullName}` : `${site.fullName} — Pronostics multi-sport IA`
  }, [pathname])

  return null
}

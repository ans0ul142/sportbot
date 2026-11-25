/**
 * ============================================================================
 *  CONFIGURATION DU SITE — point d'entrée pour personnaliser le prototype.
 * ============================================================================
 *  Tout ce qui est « éditorial » (nom, contacts, prix, textes marketing)
 *  se règle ici, sans toucher aux composants.
 *
 *  Les couleurs et les polices se règlent dans  src/index.css  (bloc @theme).
 */

export const site = {
  // --- Identité -------------------------------------------------------------
  brandPrefix: 'PRONO', // affiché en blanc
  brandSuffix: 'BOT', // affiché en rouge
  fullName: 'Pronobot',
  tagline: 'Pronostics football intelligents',
  claim: "L'IA qui analyse. Vous pariez avec méthode.",
  description:
    "Pronobot génère chaque jour des combinés football basés sur l'intelligence artificielle, les cotes réelles du marché et l'analyse statistique de centaines de matchs dans plus de 30 compétitions majeures.",

  // --- Contact & réseaux ----------------------------------------------------
  email: 'contact@pronobot.ai',
  socials: [
    { label: 'Facebook', href: 'https://www.facebook.com/people/PronoBot-ai/61590909931910/' },
    { label: 'WhatsApp', href: 'https://whatsapp.com/channel/0029VbBwoTE6LwHbYWGCI611' },
    { label: 'Telegram', href: 'https://t.me/pronobotai' },
    { label: 'TikTok', href: 'https://www.tiktok.com/@pronobot.ai' },
  ],

  // --- Chiffres affichés sur la landing ------------------------------------
  stats: [
    { value: '67 %', label: '% Taux de réussite' },
    { value: '31', label: 'Ligues surveillées' },
    { value: '4 200+', label: 'Matchs analysés / mois' },
  ],

  heroBadges: [
    '+30 ligues analysées',
    '4 types de coupons',
    'Mis à jour chaque jour',
  ],

  // --- Abonnements ----------------------------------------------------------
  plans: [
    {
      id: 'weekly',
      name: 'Hebdomadaire',
      price: 2500,
      currency: 'FCFA',
      period: 'semaine',
      highlight: false,
      features: [
        'Tous les combinés du jour',
        '13 coupons (classiques + IA)',
        'Analyse LIVE en temps réel',
        'Sans engagement',
      ],
    },
    {
      id: 'monthly',
      name: 'Mensuel',
      price: 8000,
      currency: 'FCFA',
      period: 'mois',
      highlight: true,
      badge: 'Le plus choisi',
      features: [
        'Tous les combinés du jour',
        '13 coupons (classiques + IA)',
        'Analyse LIVE en temps réel',
        'Historique & statistiques',
        'Programme partenaire',
      ],
    },
  ],

  paymentMethods: [
    { id: 'wave', name: 'Wave', color: '#1DC3F3' },
    { id: 'orange', name: 'Orange Money', color: '#FF7900' },
    { id: 'mtn', name: 'MTN Money', color: '#FFCC00' },
    { id: 'moov', name: 'Moov Money', color: '#0075C9' },
  ],

  // --- Réseaux / mentions légales ------------------------------------------
  legal: {
    company: 'Pronobot SAS',
    country: "Côte d'Ivoire",
    warning: '18+ · Jouer comporte des risques · Pronostics indicatifs sans garantie',
  },
}

export default site

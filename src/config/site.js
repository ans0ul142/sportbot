/**
 * ============================================================================
 *  CONFIGURATION DU SITE — point d'entrée pour personnaliser l'application.
 * ============================================================================
 *  Tout ce qui est « éditorial » (nom, contacts, prix, textes marketing)
 *  se règle ici, sans toucher aux composants.
 *
 *  Le catalogue des sports se règle dans  src/data/sports.js.
 *  Les couleurs et les polices se règlent dans  src/index.css  (bloc @theme).
 */

export const site = {
  // --- Identité -------------------------------------------------------------
  brandPrefix: 'SPORT', // affiché en blanc
  brandSuffix: 'BOT', // affiché en vert pelouse
  fullName: 'Sportbot',
  tagline: 'Pronostics multi-sport par IA',
  claim: "L'IA qui analyse. Vous pariez avec méthode.",
  shareUrl: 'https://sportbot-nine.vercel.app',
  description:
    "Sportbot génère chaque jour des combinés sur 5 sports — football, basketball, volleyball, tennis et hockey sur glace — à partir de l'intelligence artificielle, des cotes réelles du marché et de l'analyse statistique de centaines de matchs.",
  sportsLine: 'Football · Basketball · Volleyball · Tennis · Hockey sur glace',

  // --- Contact & réseaux ----------------------------------------------------
  email: 'contact@sportbot.ai',
  socials: [
    { label: 'Facebook', href: 'https://www.facebook.com/people/SportBot-ai/61590909931910/' },
    { label: 'WhatsApp', href: 'https://whatsapp.com/channel/0029VbBwoTE6LwHbYWGCI611' },
    { label: 'Telegram', href: 'https://t.me/sportbotai' },
    { label: 'TikTok', href: 'https://www.tiktok.com/@sportbot.ai' },
  ],

  // --- Chiffres affichés sur la landing ------------------------------------
  stats: [
    { value: '5', label: 'Sports couverts' },
    { value: '67 %', label: '% Taux de réussite' },
    { value: '67', label: 'Combinés analysés / jour' },
  ],

  heroBadges: [
    '5 sports analysés',
    '67 coupons / jour',
    'Mis à jour chaque jour',
  ],

  // --- Abonnements ----------------------------------------------------------
  // Commission partenaires : 25 % du montant net (≈563 FCFA/semaine, 1 875 FCFA/mois).
  affiliateRate: 0.25,
  plans: [
    {
      id: 'weekly',
      name: 'Hebdomadaire',
      price: 2250,
      currency: 'FCFA',
      period: 'semaine',
      highlight: false,
      features: [
        'Tous les combinés des 5 sports',
        '67 coupons (13 par sport + 2 stratégies)',
        'Analyse LIVE en temps réel',
        'Sans engagement',
      ],
    },
    {
      id: 'monthly',
      name: 'Mensuel',
      price: 7500,
      currency: 'FCFA',
      period: 'mois',
      highlight: true,
      badge: 'Le plus choisi',
      features: [
        'Tous les combinés des 5 sports',
        '67 coupons (13 par sport + 2 stratégies)',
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
    company: 'Sportbot SAS',
    country: "Côte d'Ivoire",
    warning: '18+ · Jouer comporte des risques · Pronostics indicatifs sans garantie',
  },
}

export default site

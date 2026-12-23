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
  brandPrefix: 'KÔRÔ', // ligne principale du logo
  brandSuffix: 'KALKUL', // ligne secondaire, en or
  fullName: 'Kôrô Kalkul',
  tagline: 'Le grand frère qui calcule tes matchs',
  claim: "Des probabilités calculées, expliquées simplement. Bilan publié, échecs compris.",
  shareUrl: 'https://sportbot-nine.vercel.app',
  description:
    "Kôrô Kalkul calcule chaque jour des probabilités sur 5 sports — football, basketball, volleyball, tennis et hockey sur glace — à partir des vrais résultats des équipes, et les explique simplement. Les cotes affichées sont des repères estimés, pas les cotes des bookmakers.",
  sportsLine: 'Football · Basketball · Volleyball · Tennis · Hockey sur glace',

  // --- Contact & réseaux ----------------------------------------------------
  // ⚠️ Comptes hérités de l’ancienne marque : à remplacer par les comptes Kôrô Kalkul.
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
    { value: 'Public', label: 'Bilan publié, échecs compris' },
    { value: '3', label: 'Produits clairs : Duo, Trio, Pari Valeur' },
  ],

  heroBadges: [
    '5 sports analysés',
    'Bilan publié',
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
        'Duo Kôrô, Trio Kôrô et Pari Valeur chaque jour',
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
        'Duo Kôrô, Trio Kôrô et Pari Valeur chaque jour',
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
    company: 'Kôrô Kalkul (raison sociale à compléter)',
    country: "Côte d'Ivoire",
    warning: '18+ · Jouer comporte des risques · Pronostics indicatifs sans garantie',
  },
}

export default site

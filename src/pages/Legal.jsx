import { useLocation } from 'react-router-dom'
import site from '../config/site'
import { SectionHead } from '../components/ui'

const UPDATED = '25 novembre 2026'

/** Contenu des pages légales — modifiez librement les textes ci-dessous. */
const PAGES = {
  cgu: {
    title: "Conditions générales d'utilisation",
    intro:
      "Les présentes conditions régissent l'accès et l'utilisation du service de pronostics sportifs édité par " +
      site.legal.company +
      '.',
    sections: [
      {
        h: '1. Objet du service',
        p: [
          "Le service fournit des analyses statistiques et des pronostics sportifs à titre informatif. Il ne constitue ni une incitation à parier, ni une garantie de résultat.",
          "Les pronostics couvrent cinq disciplines : football, basketball, volleyball, tennis et hockey sur glace. Chaque discipline dispose de ses propres marchés et de ses propres combinés.",
          "Aucun gain n'est promis ni garanti. Les performances passées ne préjugent pas des performances futures.",
        ],
      },
      {
        h: '2. Accès et compte',
        p: [
          "L'accès nécessite la création d'un compte avec une adresse e-mail valide. L'utilisateur s'engage à fournir des informations exactes et à préserver la confidentialité de ses identifiants.",
          "Le service est strictement réservé aux personnes majeures (18 ans et plus).",
        ],
      },
      {
        h: '3. Abonnement et résiliation',
        p: [
          "L'abonnement est souscrit pour la durée choisie (hebdomadaire ou mensuelle). Il est résiliable à tout moment depuis l'espace personnel, sans frais, et prend effet à la fin de la période en cours.",
        ],
      },
      {
        h: '4. Responsabilité',
        p: [
          "L'éditeur ne peut être tenu responsable des décisions de pari prises par l'utilisateur, ni des pertes financières qui en résultent. Le jeu comporte des risques : endettement, isolement, dépendance.",
        ],
      },
      {
        h: '6. Limitation de responsabilité & Protection des mineurs (18+)',
        p: [
          "Sportbot n'est pas un opérateur de jeux d'argent. Il n'est affilié officiellement à aucun bookmaker cité à titre comparatif, notamment 1xBet ou Betclic. Les cotes affichées sont indicatives, évoluent en temps réel et peuvent différer de celles proposées par les opérateurs.",
          "L'accès au service et à ses analyses est strictement réservé aux personnes majeures (18 ans et plus). Toute utilisation par un mineur est interdite. Si vous ou un proche présentez un comportement de jeu problématique, éloignez-vous des paris et demandez de l'aide.",
          "Les analyses, probabilités et combinés ne garantissent aucun gain. Les performances passées ne préjugent pas des résultats futurs.",
        ],
      },
      {
        h: '7. Droit applicable',
        p: [
          `Les présentes conditions sont soumises au droit ivoirien. Tout litige relève des tribunaux compétents d'Abidjan, après tentative de résolution amiable.`,
        ],
      },
    ],
  },
  confidentialite: {
    title: 'Politique de confidentialité',
    intro:
      'Nous collectons le minimum de données nécessaires au fonctionnement du service, et nous ne les revendons jamais.',
    sections: [
      {
        h: 'Données collectées',
        p: [
          "Adresse e-mail, mot de passe (stocké sous forme de hachage), préférences déclarées lors du questionnaire (sport, équipe favorite, compétitions suivies, profil de parieur) et données techniques de connexion.",
        ],
      },
      {
        h: 'Finalités',
        p: [
          "Authentification, personnalisation des pronostics, envoi des combinés du jour, support client et prévention de la fraude.",
        ],
      },
      {
        h: 'Durée de conservation',
        p: [
          "Les données de compte sont conservées pendant la durée de l'abonnement, puis 12 mois après la dernière connexion, avant suppression définitive.",
        ],
      },
      {
        h: 'Vos droits',
        p: [
          `Vous disposez d'un droit d'accès, de rectification, de portabilité et d'effacement. Toute demande peut être adressée à ${site.email}.`,
        ],
      },
      {
        h: 'Cookies',
        p: [
          "Seuls des cookies techniques et de mesure d'audience anonymisée sont utilisés. Aucun cookie publicitaire tiers n'est déposé sans consentement.",
        ],
      },
    ],
  },
  'mentions-legales': {
    title: 'Mentions légales',
    intro: 'Informations relatives à l’éditeur du site et à l’hébergement.',
    sections: [
      {
        h: 'Éditeur',
        p: [
          `${site.legal.company} — ${site.legal.country}. Contact : ${site.email}.`,
          "Responsable de la publication : la direction de la publication.",
        ],
      },
      {
        h: 'Hébergement',
        p: ['Le site est hébergé sur une infrastructure cloud (edge network), avec certificat TLS.'],
      },
      {
        h: 'Propriété intellectuelle',
        p: [
          "La marque, les textes, les éléments graphiques et les bases de données sont protégés. Toute reproduction non autorisée est interdite.",
        ],
      },
      {
        h: 'Jeu responsable',
        p: [site.legal.warning + '. Interdit aux mineurs.'],
      },
    ],
  },
  remboursement: {
    title: 'Politique de remboursement',
    intro:
      'Nous voulons que chaque abonné soit satisfait. Voici les règles applicables aux remboursements.',
    sections: [
      {
        h: 'Premier abonnement',
        p: [
          "Un remboursement intégral peut être demandé dans les 48 heures suivant le premier paiement, si aucun combiné n'a été consulté.",
        ],
      },
      {
        h: 'Renouvellements',
        p: [
          "Les renouvellements ne sont pas remboursables, sauf erreur de facturation ou double prélèvement. La résiliation reste possible à tout moment.",
        ],
      },
      {
        h: 'Procédure',
        p: [
          `Écrivez à ${site.email} avec l'identifiant de transaction Mobile Money. Le traitement est effectué sous 48 heures ouvrées.`,
        ],
      },
    ],
  },
  'partenaires-conditions': {
    title: 'Programme partenaires — conditions',
    intro:
      'Touchez une commission sur chaque filleul abonné, avec un tableau de bord dédié et des retraits via Mobile Money.',
    sections: [
      {
        h: 'Commission',
        p: [
          "La commission est de 25 % du montant net de chaque abonnement souscrit par un filleul, pendant les 12 premiers mois : 563 FCFA pour un abonnement hebdomadaire (2 250 FCFA) et 1 875 FCFA pour un abonnement mensuel (7 500 FCFA).",
        ],
      },
      {
        h: 'Paiement',
        p: [
          'Les retraits sont effectués via Wave, Orange Money, MTN Money ou Moov Money. Le traitement intervient sous 48 heures après demande.',
        ],
      },
      {
        h: 'Interdictions',
        p: [
          "Sont interdits : la publicité trompeuse, les promesses de gains garantis, le spam, et toute communication ciblant les mineurs.",
        ],
      },
    ],
  },
}

/** Associe l'URL à une page légale. */
const ROUTE_TO_PAGE = {
  '/cgu': 'cgu',
  '/confidentialite': 'confidentialite',
  '/mentions-legales': 'mentions-legales',
  '/remboursement': 'remboursement',
  '/partenaires/conditions': 'partenaires-conditions',
}

export default function Legal() {
  const { pathname } = useLocation()
  const data = PAGES[ROUTE_TO_PAGE[pathname]]

  if (!data) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-24 text-center">
        <h1 className="font-archivo text-2xl font-black text-white">Page introuvable</h1>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-5 py-12">
      <SectionHead label="Informations légales" title={data.title} description={data.intro} />

      <div className="mt-4 font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-600">
        Dernière mise à jour : {UPDATED}
      </div>

      <div className="mt-8 space-y-7">
        {data.sections.map((s) => (
          <section key={s.h}>
            <h2 className="font-archivo text-base font-bold text-white">{s.h}</h2>
            <div className="mt-2 space-y-2.5">
              {s.p.map((p, i) => (
                <p key={i} className="text-[0.84rem] leading-[1.75] text-gray-400">
                  {p}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

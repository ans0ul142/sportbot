import { useLocation } from 'react-router-dom'
import site from '../config/site'
import { SectionHead } from '../components/ui'
import LegalDisclaimer from '../components/LegalDisclaimer'

const UPDATED = '24 décembre 2026'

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
          "Les combinés portent principalement sur le football, la NBA et la NHL. Ils ne sont publiés que pour les sports et les jours où les données disponibles sont suffisantes.",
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
        h: '3. Abonnement',
        p: [
          "L'abonnement est payé en une fois pour la durée choisie : 7 jours (hebdomadaire) ou 30 jours (mensuel). Il n'y a ni prélèvement ni renouvellement automatique : l'accès s'arrête à la fin de la période, sans démarche.",
          "Un nouveau paiement effectué avant la fin ajoute les nouveaux jours aux jours restants.",
        ],
      },
      {
        h: '4. Responsabilité',
        p: [
          "L'éditeur ne peut être tenu responsable des décisions de pari prises par l'utilisateur, ni des pertes financières qui en résultent. Le jeu comporte des risques : endettement, isolement, dépendance.",
        ],
      },
      {
        h: '5. Droit applicable',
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
          "Adresse e-mail, nom s'il est renseigné, mot de passe (stocké sous forme de hachage), préférences choisies (sports, compétitions, profil de jeu), combinés et analyses enregistrés, code de parrainage et données techniques de connexion.",
          "Pour un paiement : numéro Mobile Money, montant, formule et référence de la transaction. Votre code secret Mobile Money n'est jamais demandé ni conservé.",
        ],
      },
      {
        h: 'Finalités',
        p: [
          "Connexion au compte, personnalisation des pronostics, gestion des paiements et du parrainage, assistance et prévention de la fraude.",
        ],
      },
      {
        h: 'Prestataires',
        p: [
          "Les données sont traitées par nos prestataires techniques, uniquement pour faire fonctionner le service : Vercel (hébergement du site), Supabase (comptes et base de données), GeniusPay (paiements) et Google (envoi des e-mails). Elles peuvent être hébergées hors de Côte d'Ivoire.",
          "Si vous vous inscrivez avec un lien de parrainage, votre parrain est informé de votre inscription et de vos abonnements.",
        ],
      },
      {
        h: 'Durée de conservation',
        p: [
          "Les données sont conservées tant que le compte existe. Vous pouvez demander sa suppression à tout moment ; les preuves de paiement peuvent être gardées plus longtemps si la loi l'exige.",
        ],
      },
      {
        h: 'Vos droits',
        p: [
          `Vous disposez d'un droit d'accès, de rectification, de portabilité et d'effacement. Toute demande peut être adressée à ${site.email}.`,
        ],
      },
      {
        h: 'Cookies et stockage local',
        p: [
          "Le site garde dans votre navigateur ce qui est nécessaire à son fonctionnement : connexion, préférences, combinés enregistrés. Il n'utilise ni publicité ni mesure d'audience.",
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
        ],
      },
      {
        h: 'Hébergement',
        p: ['Site : Vercel Inc., États-Unis (vercel.com). Comptes et base de données : Supabase Inc. (supabase.com).'],
      },
      {
        h: 'Propriété intellectuelle',
        p: [
          "La marque, les textes, les éléments graphiques et les bases de données sont protégés. Toute reproduction non autorisée est interdite.",
        ],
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
        h: 'Paiements suivants',
        p: [
          "Les paiements suivants ne sont pas remboursables, sauf erreur ou double paiement. Rien n'est prélevé automatiquement : il suffit de ne pas repayer pour arrêter.",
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
          "La commission est de 25 % du prix de chaque abonnement souscrit par un filleul, pendant les 12 premiers mois : 563 FCFA pour un abonnement hebdomadaire (2 250 FCFA) et 1 875 FCFA pour un abonnement mensuel (7 500 FCFA).",
        ],
      },
      {
        h: 'Paiement',
        p: [
          'Les retraits sont effectués via Wave, Orange Money, MTN Money ou Moov Money. Le traitement intervient sous 48 heures après demande.',
          `Pour demander un retrait, écrivez à ${site.email} depuis l'adresse de votre compte.`,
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

      <LegalDisclaimer variant="full" className="mt-8" />
    </div>
  )
}

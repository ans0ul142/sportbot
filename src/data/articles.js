/**
 * Articles du blog (contenu rédactionnel de démonstration).
 * Ajoutez un objet pour publier un article : il apparaît automatiquement
 * dans la liste et dispose de sa page /blog/:slug.
 */
export const articles = [
  {
    slug: 'pronostic-football-ia-comment-ca-marche',
    sport: 'football',
    title: 'Pronostic football par IA : pourquoi ça change tout',
    category: 'IA & Méthode',
    date: '2026-05-17',
    readTime: 7,
    excerpt:
      "Le value betting, l'edge statistique, et pourquoi l'IA bat l'intuition humaine sur le long terme.",
    sections: [
      {
        heading: "L'intuition est un mauvais modèle probabiliste",
        paragraphs: [
          "Un parieur classique regarde la forme récente, la dernière confrontation et l'état d'esprit supposé d'une équipe. Trois variables, beaucoup de bruit, et une confiance qui n'a aucun rapport avec la probabilité réelle de l'événement.",
          "Un modèle statistique fait l'inverse : il pondère des dizaines de variables mesurables (xG, xGA, rythme de jeu, absences, calendrier, fatigue, arbitre, contexte de déplacement) puis compare ses propres probabilités aux cotes proposées par le marché.",
        ],
      },
      {
        heading: 'Le value betting, seule source de rentabilité durable',
        paragraphs: [
          "La cote d\'un bookmaker est une probabilité déguisée : 2,00 correspond à 50 % de chances, 1,50 à 66,7 %. Cette conversion inclut la marge du bookmaker, généralement 4 à 8 % sur le marché du 1X2.",
          "Il n'existe qu'une seule façon de gagner sur le long terme : miser quand votre probabilité estimée est supérieure à la probabilité implicite de la cote. On appelle ça l'expected value (EV). Un pari à EV positif peut perdre dix fois de suite et rester un bon pari.",
        ],
      },
      {
        heading: "Ce que l'IA apporte concrètement",
        paragraphs: [
          "Trois choses : la vitesse (des centaines de matchs analysés chaque nuit), la cohérence (aucune décision prise sous le coup de l'émotion) et la traçabilité (chaque sélection est justifiée par des chiffres, pas par un sentiment).",
          "L'IA ne prédit pas l'avenir. Elle réduit l'incertitude et élimine les paris où le marché a déjà raison. C'est déjà énorme : la majorité des parieurs perdent parce qu'ils jouent des marchés où ils n'ont aucun edge.",
        ],
      },
      {
        heading: 'Les limites à connaître',
        paragraphs: [
          "Un modèle reste un modèle : blessures annoncées tardivement, compositions inattendues, arbitrage, météo. Aucun système ne peut garantir un gain, et quiconque vous promet le contraire vous ment.",
          "La bonne approche est donc la discipline : des mises constantes, un plafond mensuel, et l'acceptation de la variance. Le résultat se juge sur 500 paris, jamais sur un week-end.",
        ],
      },
    ],
  },
  {
    slug: 'comprendre-cotes-bookmakers-paris-foot',
    sport: 'football',
    title: 'Comprendre les cotes des bookmakers : guide complet 2026',
    category: 'Bases',
    date: '2026-05-17',
    readTime: 8,
    excerpt:
      'Probabilité implicite, marge bookmaker, line shopping : tout ce que la cote raconte sans le dire.',
    sections: [
      {
        heading: 'Décoder une cote en trois secondes',
        paragraphs: [
          'Probabilité implicite = 1 / cote. Une cote de 2,50 vaut 40 %, une cote de 1,30 vaut 77 %. Faites la somme des probabilités implicites des trois issues d\'un 1X2 : vous n\'obtiendrez jamais 100 %.',
          "L'écart au-dessus de 100 % est la marge du bookmaker. Sur un match de Premier League, elle tourne autour de 4 à 6 %. Sur les marchés exotiques (score exact, buteur), elle peut dépasser 15 %.",
        ],
      },
      {
        heading: 'Trouver la meilleure cote change tout',
        paragraphs: [
          "Comparer trois bookmakers sur le même pari peut représenter 5 à 12 % de cote supplémentaire. Sur 200 paris par an, c'est la différence entre perdre et être à l'équilibre.",
          "La règle est simple : pour un même pari, ne prenez jamais la première cote affichée. Notez la meilleure cote disponible, puis comparez-la à votre probabilité estimée.",
        ],
      },
      {
        heading: 'Les marchés où la marge est la plus faible',
        paragraphs: [
          'Le 1X2 des grands championnats, l\'Over/Under 2,5 et le handicap asiatique sont les marchés les plus concurrentiels, donc les moins chers. À l\'inverse, le score exact et le « premier buteur » sont des pièges à marge.',
          "Débuter sur les marchés chers, c'est commencer avec 10 % de retard. Le même travail d'analyse sur un marché à faible marge produit deux fois plus de valeur.",
        ],
      },
    ],
  },
  {
    slug: 'combiné-football-5-erreurs-qui-te-font-perdre',
    sport: 'football',
    title: 'Combiné football : 5 erreurs qui font perdre 90 % des parieurs',
    category: 'Stratégie',
    date: '2026-05-18',
    readTime: 6,
    excerpt: 'Les pièges classiques du combiné et comment les éviter sans renoncer au plaisir.',
    sections: [
      {
        heading: '1. Empiler les sélections sans limite',
        paragraphs: [
          "Chaque sélection ajoutée multiplie la cote... et divise la probabilité. Un combiné de 8 sélections à 70 % de chances chacune n'a plus que 5,7 % de chances de passer.",
          "Règle pratique : au-delà de 3 sélections, vous ne faites plus du value betting, vous achetez un ticket de loterie. C'est acceptable pour le fun coupon, pas pour votre bankroll principale.",
        ],
      },
      {
        heading: '2. Mélanger les marchés corrélés',
        paragraphs: [
          "« Victoire de l'équipe A » + « Plus de 2,5 buts » + « Buteur de l'équipe A » ne sont pas trois paris indépendants : le second et le troisième dépendent du premier. Les bookmakers calculent ces corrélations, vous non.",
          "Un combiné corrélé est presque toujours un combiné à EV négatif, même si chaque sélection prise séparément est correcte.",
        ],
      },
      {
        heading: '3. Chasser les grosses cotes',
        paragraphs: [
          'Un combiné à 30 de cote est excitant. Il est aussi statistiquement perdant pour la quasi-totalité des parieurs. Les combinés à forte cote doivent représenter une part minuscule (1 à 2 %) de vos mises.',
        ],
      },
      {
        heading: '4 & 5. Miser à chaud, et ne jamais suivre ses résultats',
        paragraphs: [
          "Miser juste après une perte pour « se refaire » est le comportement le plus destructeur du pari sportif. La deuxième erreur est de ne pas tenir de journal : sans données, vous ne pouvez pas savoir si votre méthode est bonne.",
          'Tenez un tableau simple : date, match, marché, cote, mise, résultat. Au bout de 100 paris, la vérité apparaît.',
        ],
      },
    ],
  },
  {
    slug: 'bankroll-management-paris-sportifs',
    sport: 'multi',
    title: 'Bankroll management : gérer son budget paris comme un pro',
    category: 'Bankroll',
    date: '2026-05-18',
    readTime: 7,
    excerpt: 'Règle du 1 %, Kelly Criterion, plafond mensuel : la méthode qui protège votre capital.',
    sections: [
      {
        heading: 'Définir sa bankroll, vraiment',
        paragraphs: [
          "Votre bankroll est l'argent que vous pouvez perdre entièrement sans que cela change votre vie. Ce n'est pas votre épargne, ce n'est pas l'argent du loyer, ce n'est pas de l'argent emprunté.",
          "Une bonne bankroll de départ se situe entre 50 et 100 fois votre mise unitaire. Si vous misez 1 000 FCFA par pari, prévoyez 50 000 à 100 000 FCFA de capital dédié.",
        ],
      },
      {
        heading: 'La règle du 1 à 2 %',
        paragraphs: [
          'La mise standard est de 1 à 2 % de la bankroll. Cette fourchette permet d\'absorber une série de 20 pertes consécutives sans être éliminé, ce qui arrive statistiquement à tout le monde.',
          "Quand votre bankroll baisse, la mise diminue automatiquement. C'est une protection intégrée contre la spirale de la perte.",
        ],
      },
      {
        heading: 'Kelly Criterion, version prudente',
        paragraphs: [
          "La formule de Kelly donne la mise optimale en fonction de votre edge : mise = (cote × probabilité − 1) / (cote − 1). En pratique, on utilise un quart ou un demi-Kelly, car surestimer sa probabilité est l'erreur la plus fréquente.",
        ],
      },
      {
        heading: 'Le plafond mensuel',
        paragraphs: [
          "Fixez un montant maximal par mois avant de commencer, et arrêtez-vous dès qu'il est atteint. Cette règle unique évite 90 % des dérives constatées chez les parieurs réguliers.",
        ],
      },
    ],
  },
  {
    slug: 'pronostic-premier-league-strategie',
    sport: 'football',
    title: 'Pronostic Premier League : la stratégie qui rentre en 2026',
    category: 'Championnats',
    date: '2026-05-18',
    readTime: 6,
    excerpt: 'Marchés à privilégier, pièges à éviter et calendrier : le guide du championnat anglais.',
    sections: [
      {
        heading: 'Pourquoi la Premier League est le championnat le plus efficient',
        paragraphs: [
          "C'est le championnat le plus analysé au monde : les bookmakers y consacrent leurs meilleurs modèles, et la marge y est la plus faible. Trouver un edge y est plus difficile qu'ailleurs, mais les marchés y sont plus liquides.",
          "Conséquence : il faut viser des marchés secondaires (tirs cadrés, cartons, buts par mi-temps) plutôt que le 1X2 des cadors.",
        ],
      },
      {
        heading: 'Le rythme des matchs comme variable clé',
        paragraphs: [
          "Décembre et janvier concentrent les matchs tous les trois jours : rotations massives, blessures, baisse de qualité. Les équipes à effectif court y perdent 8 à 12 points en moyenne par rapport à l'automne.",
          "Les modèles qui n'intègrent pas le calendrier surévaluent systématiquement ces équipes en hiver.",
        ],
      },
      {
        heading: 'Trois marchés à surveiller',
        paragraphs: [
          'Les deux équipes marquent (BTTS) sur les matchs de milieu de tableau, l\'Over 2,5 sur les équipes qui pressent haut, et le handicap asiatique sur les favoris à domicile face à des équipes de bas de tableau.',
        ],
      },
    ],
  },
  {
    slug: 'wave-paris-sportifs-guide-pratique',
    sport: 'multi',
    title: 'Wave pour les paris sportifs : guide pratique 2026',
    category: 'Paiement',
    date: '2026-05-18',
    readTime: 5,
    excerpt: 'Dépôts, retraits, plafonds et frais : comment utiliser Wave sans mauvaise surprise.',
    sections: [
      {
        heading: 'Ce que Wave change pour les parieurs',
        paragraphs: [
          "Wave a rendu les transferts instantanés et gratuits pour la majorité des montants. Pour un parieur, cela signifie des dépôts immédiats et des retraits rapides, sans passer par un guichet.",
        ],
      },
      {
        heading: 'Plafonds et vérifications',
        paragraphs: [
          "Les comptes Wave ont des plafonds de stockage et de transfert. Vérifiez-les avant un gros retrait : un montant supérieur au plafond devra être fractionné sur plusieurs jours.",
          "Conservez toujours les captures d'écran des transactions : en cas de litige, c'est la preuve la plus solide.",
        ],
      },
      {
        heading: 'Bonnes pratiques de sécurité',
        paragraphs: [
          "Ne partagez jamais votre code PIN, même avec un « agent » qui se présente comme du service client. Aucun opérateur légitime ne demande votre code par message.",
        ],
      },
    ],
  },
  {
    slug: 'paris-sportif-cote-divoire-wave-genius',
    sport: 'multi',
    title: "Paris sportif en Côte d'Ivoire : Wave, Genius CI et le cadre légal",
    category: 'Légal',
    date: '2026-05-17',
    readTime: 6,
    excerpt: "LONACI, opérateurs agréés, moyens de paiement : ce qu'il faut savoir avant de miser.",
    sections: [
      {
        heading: 'Le cadre légal ivoirien',
        paragraphs: [
          "Les paris sportifs en Côte d'Ivoire sont encadrés par la LONACI (Loterie Nationale de Côte d'Ivoire). Seuls les opérateurs agréés peuvent légalement proposer des paris sur le territoire.",
          "Jouer chez un opérateur non agréé vous prive de toute protection en cas de litige sur un paiement ou un gain.",
        ],
      },
      {
        heading: 'Les moyens de paiement dominants',
        paragraphs: [
          'Wave et Orange Money couvrent la majorité des transactions. Genius CI propose une passerelle de paiement intégrée à de nombreuses plateformes, avec confirmation par l\'opérateur mobile.',
        ],
      },
      {
        heading: "Ce qu'un service de pronostics n'est pas",
        paragraphs: [
          "Un service de pronostics n'est pas un bookmaker : il ne détient pas vos mises et ne peut pas garantir un gain. Il fournit une analyse. La décision de miser, et le montant, restent entièrement les vôtres.",
        ],
      },
    ],
  },
  {
    slug: 'pari-responsable-eviter-addiction-sportifs',
    sport: 'multi',
    title: "Pari responsable : comment éviter l'addiction",
    category: 'Jeu responsable',
    date: '2026-05-18',
    readTime: 5,
    excerpt: "Signes d'alerte, ressources d'aide et mécanismes d'autocontrôle à mettre en place.",
    sections: [
      {
        heading: 'Les signaux qui doivent alerter',
        paragraphs: [
          "Miser plus que prévu, emprunter pour jouer, mentir sur ses pertes, jouer pour « se refaire », ressentir de l'irritabilité quand on ne peut pas parier : ces comportements sont documentés et mesurables.",
          "Ils n'ont rien à voir avec la force de caractère. Le jeu pathologique est reconnu comme un trouble comportemental, et il se soigne.",
        ],
      },
      {
        heading: 'Des garde-fous concrets',
        paragraphs: [
          "Fixez des limites de dépôt directement chez votre opérateur, supprimez les notifications promotionnelles, et ne jouez jamais sous l'effet de l'alcool ou de la colère.",
          "Le plafond mensuel, décidé à froid et écrit, reste la protection la plus efficace.",
        ],
      },
      {
        heading: "Où trouver de l'aide",
        paragraphs: [
          "Parlez-en à un proche de confiance, et consultez un professionnel de santé si le jeu affecte votre sommeil, vos finances ou vos relations. L'anonymat des lignes d'écoute facilite le premier pas.",
          "Le pari sportif doit rester un loisir dont le coût est prévu à l'avance. S'il devient une nécessité, ce n'est plus un loisir.",
        ],
      },
    ],
  },
  {
    slug: 'paris-basketball-totals-handicap',
    sport: 'basketball',
    title: 'Paris basketball : totals et handicap, les deux marchés qui rentrent',
    category: 'Basketball',
    date: '2026-05-19',
    readTime: 6,
    excerpt:
      "Pace, efficacité offensive et rythme des rotations : comment lire un total NBA ou EuroLigue.",
    sections: [
      {
        heading: 'Le rythme avant les noms',
        paragraphs: [
          "Un match de basketball se résume d'abord à un nombre de possessions. Deux équipes qui jouent vite dépassent régulièrement 220 points ; deux équipes qui ralentissent tombent sous 200. Le total se lit donc sur le pace des deux équipes, pas sur la réputation de leurs attaquants.",
          "Les modèles sérieux travaillent avec le pace ajusté et l'efficacité offensive sur les dix derniers matchs. Une équipe qui change de rythme en cours de saison met deux à trois semaines à le confirmer dans les chiffres.",
        ],
      },
      {
        heading: 'Le handicap points, plus lisible que le moneyline',
        paragraphs: [
          "Le moneyline d'un favori à 1,30 n'offre presque aucune marge : 77 % de probabilité implicite, une fois la marge retirée. Le handicap à -4,5 se situe souvent autour de 50/50, ce qui laisse beaucoup plus de place à un edge réel.",
          "C'est le marché où l'information (blessures, rotation, back-to-back) se paie le mieux : les books ajustent le vainqueur, moins le nombre exact de points d'écart.",
        ],
      },
      {
        heading: 'Les pièges à connaître',
        paragraphs: [
          "Le back-to-back — deux matchs en deux soirs — coûte en moyenne 3 à 5 points d'efficacité à l'équipe qui voyage. Sur un total, cela vaut plusieurs points.",
          "Enfin, un blowout (écart de 25 points) fait souvent exploser le total en fin de match : les remplaçants jouent vite et mal. Ce n'est pas un hasard si les totaux NBA sont si volatils.",
        ],
      },
    ],
  },
  {
    slug: 'paris-volleyball-sets-total-points',
    sport: 'volleyball',
    title: 'Volleyball : le marché des sets est le plus lisible',
    category: 'Volleyball',
    date: '2026-05-19',
    readTime: 5,
    excerpt: 'Pourquoi le total de sets bat le vainqueur sec, et comment lire service et réception.',
    sections: [
      {
        heading: 'Le total de sets, plus stable que le vainqueur',
        paragraphs: [
          "Un match de volleyball se joue en trois sets gagnants. Le total de sets (3, 4 ou 5) dépend moins du talent brut que de la proximité des deux équipes : deux formations du même niveau produisent mécaniquement plus de 3,5 sets.",
          "Le vainqueur sec, lui, concentre toute la variance sur un seul événement. Le total répartit le risque sur un rythme de match, ce qui est plus facile à modéliser.",
        ],
      },
      {
        heading: 'Service et réception : les deux variables qui décident',
        paragraphs: [
          "Au haut niveau, l'écart se fait au service : une équipe qui sert fort et bien casse la réception adverse et enchaîne les side-outs. Les statistiques de blocs et d'aces sur les cinq derniers matchs sont plus prédictives que le classement.",
          "La réception, elle, explique les séries : une équipe qui passe de 55 % à 45 % de réception positive perd un set de plus sur trois matchs en moyenne.",
        ],
      },
      {
        heading: 'Le 3-0 du favori, un pari à éviter',
        paragraphs: [
          "Le score exact en sets est le marché le plus cher en marge. Un 3-0 supposé coûte souvent 4,00 à 5,50 alors que sa probabilité réelle tourne autour de 20 à 25 %.",
          "Mieux vaut combiner un handicap de sets avec un total : deux marchés peu corrélés, une marge plus faible, et un raisonnement qui reste lisible.",
        ],
      },
    ],
  },
  {
    slug: 'paris-tennis-jeux-plutot-que-vainqueur',
    sport: 'tennis',
    title: 'Tennis : jouer les jeux plutôt que le vainqueur',
    category: 'Tennis',
    date: '2026-05-19',
    readTime: 5,
    excerpt: 'Le total de jeux reflète le niveau réel des deux joueurs, bien mieux qu’un 1X2.',
    sections: [
      {
        heading: 'Le nombre de jeux, reflet direct du niveau',
        paragraphs: [
          "Un match de tennis en deux sets gagnants contient entre 18 et 30 jeux selon la qualité du retour et la solidité des services. Le total de jeux est donc une mesure directe de l'équilibre du match.",
          "Deux joueurs du même niveau produisent plus de jeux qu'un favori face à un qualifié. Cette relation est beaucoup plus stable que la simple issue du match.",
        ],
      },
      {
        heading: 'Le handicap sets protège du tie-break',
        paragraphs: [
          "Un tie-break est une loterie de dix points. Le handicap de sets (+1,5) offre une protection contre cet aléa : le joueur peut perdre le match et le pari reste gagnant.",
          "C'est aussi le marché le moins cher du tennis, avec une marge souvent inférieure à 5 %.",
        ],
      },
      {
        heading: 'Surface et endurance',
        paragraphs: [
          "Sur terre battue, les échanges durent plus longtemps, les jeux de service sont moins dominants et les totaux grimpent. Sur gazon, un service dominant raccourcit le match.",
          "Un joueur qui sort de deux matchs en trois sets arrive avec moins de jus : cela se voit d'abord sur les jeux de retour, donc sur le total.",
        ],
      },
    ],
  },
  {
    slug: 'paris-hockey-1x2-handicap-periodes',
    sport: 'hockey',
    title: 'Hockey sur glace : 1X2, handicap et périodes',
    category: 'Hockey',
    date: '2026-05-19',
    readTime: 6,
    excerpt: 'Le 1X2 porte sur le temps réglementaire, pas sur le vainqueur final : un piège classique.',
    sections: [
      {
        heading: 'Le 1X2 du temps réglementaire, pas du match',
        paragraphs: [
          "En hockey, le marché 1X2 se règle sur les 60 minutes réglementaires. Si le match va en prolongation ou aux tirs au but, le pari « nul » gagne. Beaucoup de parieurs découvrent cette règle après coup.",
          "Conséquence : un favori à domicile affiché à 1,85 en 1X2 est souvent à 1,60 en « vainqueur du match ». Ce ne sont pas les mêmes marchés.",
        ],
      },
      {
        heading: 'Le handicap +1,5, le marché le plus fréquenté',
        paragraphs: [
          "Le handicap de buts (+1,5 pour l'outsider) permet de gagner même en perdant d'un but. C'est le marché le plus liquide du hockey, donc celui où la marge est la plus faible.",
          "Il se combine bien avec le total de buts : un match fermé favorise l'outsider +1,5 et le sous 5,5.",
        ],
      },
      {
        heading: 'Périodes et gardiens',
        paragraphs: [
          "Le vainqueur d'une période est un marché très dépendant du gardien titulaire et de la fatigue du voyage. Un gardien remplaçant change radicalement la probabilité d'une première période ouverte.",
          "Sur les back-to-back NHL, l'équipe qui voyage encaisse en moyenne un but de plus par match. C'est l'un des rares signaux vraiment exploitables à court terme.",
        ],
      },
    ],
  },
]

export const articleBySlug = (slug) => articles.find((a) => a.slug === slug)

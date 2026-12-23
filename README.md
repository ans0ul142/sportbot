# Sportbot — prototype modifiable

Réplique fonctionnelle du site **pronobot.ai**, reconstruite en React + Vite + Tailwind CSS 4
et étendue au **multi-sport** : football, basketball, volleyball, tennis et hockey sur glace.
Tout tourne **en local, sans backend** : les données sont fictives, l'authentification et le
paiement sont simulés.

> Ce projet est un **prototype pédagogique**. Ce n'est pas le site officiel, aucun
> argent n'est engagé, et les pronostics affichés sont des données de démonstration.

---

## 1. Ce que contient le prototype

La barre mobile et la sidebar desktop ont **5 onglets** dans l’ordre : Combinés, Matchs, Analyse, Stratégie, Profil.

| Zone | Route | Contenu |
|---|---|---|
| Tunnel d'inscription | `/` | Les 10 étapes du funnel réel (sport, équipe, passion, profil, compétitions, match cible, analyse, révélation, compte, abonnement) |
| Connexion | `/login` | Connexion / inscription locale |
| Dashboard | `/dashboard` | **LA MONTANTE** (1 match · cote 1.48–1.65, renouvellement auto, historique + courbe bankroll), jusqu'à **3 formats courts haute précision par sport** (SAFE DUO, ÉQUILIBRE TRIO, VALUE PICK), zéro remplissage forcé, cotes 1xBet/Betclic, filtre par sport, recherche, paywall |
| Historique | `/historique` · `/dashboard/historique` | **Résultats vérifiés** des combinés (30 jours), bilan, filtres, tickets IA/personnels (Supabase `user_combos` pour les connectés, `localStorage` pour les visiteurs), **Stratégie 1xBet** avec sous-filtre par règle (`Safe 5`, `Fun 5`, règles 1.1–4.3), auto-vérification des scores via ESPN/TheSportsDB et actions Gagné/Perdu/Supprimer |
| **Analyse de match** | `/dashboard/analyse` | **Hub 3 sous-onglets : Analyse Match, Analyse Pro (Max 15), Direct (Live)** · 7 profils de parieurs · rapport IA Pro (forces/faiblesses, scénarios, value bets, pièges, données manquantes) |
| **Stratégie Pro 1xBet** | `/dashboard/strategie` | **Scanner pur** : 4 catégories / 14 règles actives 1xBet en accordéons `1.1`–`4.3`, audit IA et `+ Choisir` ; constructeur **personnalisé 2 à 5 matchs** (probabilité + cote repère 1xBet, copie/enregistrement) ; historique personnel. **Aucun combiné automatique** |
| Détail combiné | `/combines/:id` | Sélections détaillées, mise, gain potentiel |
| Matchs | `/dashboard/matchs` | **Calendriers réels + probabilités calculées** (1N2, +2,5, confiance) ; mode démo avec cotes |
| Live | `/dashboard/live` | Scores, stats, opportunités IA temps réel |
| Pronos | `/dashboard/pronos` | Générateur de combiné personnalisé + **Combiné Sécurisé 50 (1.10–1.30)** : un seul pari par match, tous marchés, probabilité cible 90 % (repli 85 %), filtre IA silencieux, boutons **Discipline active** et **Multi-Discipline**, sauvegarde automatique et copie 1xBet |
| Panier | `/basket` | Composition du coupon, mise, gain potentiel |
| Profil | `/dashboard/profil` | Compte, abonnement, préférences |
| Abonnement | `/abonnement` | Formules + Mobile Money (simulé) |
| Blog | `/blog` | 8 articles rédigés + pages article |
| Légal | `/cgu` … | CGU, confidentialité, mentions, remboursement, partenaires |
| Vitrine | `/presentation` | Page marketing (features, tarifs, FAQ) |
| Installation | `/install` | Instructions PWA Android / iOS |
| Admin | `/admin` | Console : KPI, abonnés, **Statistiques globales** (performance vérifiée historique + `user_combos`, activité IA, revenus, conversion et affiliation) |

Pour tester la console admin : se connecter avec un e-mail commençant par `admin@`.

### L'analyseur de match

La page `/dashboard/analyse` implémente le cahier des charges « data scientist »,
avec un **sélecteur de discipline** : le formulaire, les statistiques demandées et
les marchés affichés changent avec le sport choisi.

- **Football** : Poisson bivarié + Dixon-Coles → 1N2, buts/BTTS, mi-temps, fautes,
  tirs, corners, cartons (8 statistiques par équipe, arbitre, enjeu, absences).
- **Basketball** : modèle de score normal → points, marge, quart-temps, mi-temps,
  écart final (points marqués/encaissés, rythme de possessions).
- **Volleyball** : chaîne de Markov sur les sets → 3-0/3-1/3-2, total de sets,
  total de points, handicap de sets, 1er set.
- **Tennis** : probabilités de set et de jeu → total de jeux, tie-break,
  handicap de sets, score en sets (service / retour / 1re balle).
- **Hockey** : Poisson sur les buts → 1X2 du temps réglementaire, prolongation,
  périodes, total de buts, BTTS, handicap et score exact.
- **Bouton « Charger un match exemple »** pour voir immédiatement le rendu.
- **Résultats** : familles de marchés propres au sport, avec valeur projetée,
  probabilités en %, barres de progression, badges de niveau et indice de confiance.
- **Commentaire** : rédigé localement à partir des facteurs calculés ; une clé
  OpenAI ou Gemini permet de le remplacer par une synthèse LLM (facultatif).
- **Cascade LLM serveur** (`sports-ai-advisor`) : Mistral Small direct → OpenAI OSS Free (OpenRouter) → Groq Llama 3.3 → Gemini Flash Free → Mistral/Qwen Free (OpenRouter) → DeepSeek en dernier recours.
- **Sélections les plus lisibles** : les 3 meilleures opportunités, avec cote
  équitable (`1 / probabilité`) et ajout direct au panier.
- **Analyses récentes** : les 6 dernières analyses sont conservées (`localStorage`)
  et rechargeables en un clic, avec leur sport.
- **Ticket unifié 1xBet** : toutes les sélections (Dashboard, détail, Stratégie, Pronos, MultiAnalyse, Historique) utilisent `TicketMatchRow` — **probabilité estimée en % dans la pilule verte principale**, marché + sélection, puis **cote 1xBet en repère secondaire** ; probabilités également dans les tickets copiés/partagés.
- **Horaires locaux** : date/heure de chaque sélection adaptée au fuseau de l'abonné (`src/lib/timezone.js`, profil « Fuseau horaire des matchs », repli `Africa/Abidjan`, 8 zones Afrique francophone/international) et reprise dans les partages 1xBet/Betclic.
- **Sélection de match en cascade** : carte « Monde » filtrée par continent/zone (International inclus), puis Compétition → Domicile ↔ Extérieur avec priorité aux adversaires programmés et préremplissage automatique du match réel (`src/lib/matchCascade.js`).
- **Sélectivité stricte** : 3 formats courts maximum par discipline (SAFE DUO ≥ 74 %, ÉQUILIBRE TRIO ≥ 66 %, VALUE PICK ≥ 60 % + valeur positive), un seul pari par match, **aucun repli statique ni remplissage forcé**. MyCombi et les combinés Stratégie automatiques ont été supprimés.
- **Boucle post-match & auto-amélioration** : bilan comparatif Prédiction vs Réalité sur les matchs terminés (points forts validés en vert, écarts, pari principal IA), leçons enregistrées dans `sportbot:ai_lessons` et `public.ai_learning_notes`, directives `learning_context` injectées dans les prompts IA, et pondération `marketWeights` des combinés issue de l'historique vérifié.
- **Résilience IA** : CORS complet `sports-ai-advisor` (origines officielles, `*.vercel.app`, `APP_URL`, repli apikey/Referer) ; `aiAdvisor` tente un `fetch` direct puis bascule sur un **repli local déterministe riche** pour le Rapport IA Pro et l'Audit IA (jamais de message technique `Failed to send…`).
- **7 profils immédiats** : la carte de recommandation dans Analyse se met à jour dès le changement de profil (pari principal, sélections filtrées, cotes 1xBet calibrées, risque) et le rapport Pro/les value bets suivent le profil actif.
- **Historique dynamique** : `buildLiveDynamicHistory` fusionne archives + combinés du jour (formats courants uniquement) + tickets personnels, évalue les sélections sur les matchs terminés, bascule immédiatement `won`/`lost`, persiste `user_combos` et enregistre les leçons ; bouton « Actualiser les scores », **bilan détaillé par marché (X / N)**, **bannière Telegram**, onglet **Suivi LA MONTANTE**.
- **Actualisation globale J-1 + J + J+1** : `worldDates(..., includeYesterday)` et `fetchWorldMatches({ days: 3, includeYesterday: true })` ramènent les matchs de la veille ; chaque appel `fetchWorldMatches` fusionne les résultats finaux **J-1/J** (`fetchWorldResultsForDates`), marque `finished`/`expired` tout match passé de plus de **2 h 30** sans score et `live`/`stale` après **2 h**. `/api/world-fixtures` applique la même fusion avant réponse avec `Cache-Control: public, s-maxage=30, stale-while-revalidate=30`. Cache navigateur versionné `sportbot:world_v3:` (purge des anciennes clés `sportbot:world_*` au démarrage).
- **Rafraîchissement tous onglets** : `useWorldMatches` rafraîchit toutes les **45 s** (30 s sur Direct), écoute `visibilitychange`, `focus` et **`pageshow`** (iOS/Android PWA) et déclenche `reload({ silent: true })` ; événement global `sportbot:world-matches-updated` + `subscribeWorldMatches`. `Matches`, `Live`, `Dashboard`, `Analyse`, `Strategie`, `Pronos`, `MultiAnalyse` et `History` consomment ce flux unique ; `Matches` filtre strictement `À venir = upcoming && kickoff > now`, `En direct = live`, `Terminés = finished` ; `LA MONTANTE` clôt les paliers et expire proprement ceux sans score après 2 h 30.
- **Cartes de sélection 3 zones** : [TicketMatchRow.jsx](src/components/TicketMatchRow.jsx) — en-tête `Discipline · Pays · Compétition` + `DD.MM.YYYY (HH:mm)` + pilule compétition, confrontation centrée avec écussons/initiales et score + détail mi-temps/périodes (ou `VS · À venir`), cartouche `#0b0d13` probabilité en pilule verte + **libellé de marché court** (`Double chance : 1X`, `1X2 : V1`, `Total : Plus de (1.5)`, `BTTS : Oui`) sans troncature + cote 1xBet + ligne `Statut : Gain / Perte / En cours`. Utilisée par tous les combinés et l’historique LA MONTANTE.
- **Combiné Sécurisé 50** (`safe50Builder.js`, Pronos) : évalue **tous les marchés** (1X2, Double chance, Totaux buts/points/sets, BTTS, 1re MT, handicaps multi-sport), une seule sélection par match, cote 1xBet **1.10–1.30**, probabilité **≥ 90 %** (repli ≥ 85 % si moins de 10 matchs à 90 %), plafond 50, modes **Discipline active** (`scope: single`) et **Multi-Discipline** (`scope: multi`). Le filtre IA `filter_safe50_events` élimine les matchs pièges et classe les candidats **sans afficher aucun commentaire** sur le ticket ; en cas d’indisponibilité IA, le pré-filtre est conservé.
- **LA MONTANTE multi-sport** : 1 match parmi les **5 disciplines** (football, basketball, tennis, volleyball, hockey), cote 1xBet 1.48–1.65, issue la plus probable toutes disciplines confondues, badge de discipline, renouvellement automatique, leçon post-match, archive `public.single_sure_picks`, historique + courbe de bankroll témoin (base 10 000 FCFA, mise 1 000 FCFA).
- **Seuils par discipline** : football 74 / 66 / 60 % ; basketball, tennis, volley, hockey 64 / 58 / 55 % ; fenêtre de génération **3 jours** (2j football, 3j autres sports) ; un seul match qualifié autorise un ticket à 1 sélection (jamais de liste vide). Repli 3j → 2j automatique si la source est muette. Le tennis hors saison (0 fixture réelle dans la fenêtre) reçoit un repli **démo explicite** `source: demo` pour alimenter la discipline.
- **Analyseur en 4 onglets** : Synthèse (verdict, barres 1N2, pari principal du profil, **Probabilité Sportbot % vs Implicite 1xBet %**, cote repère, + Panier), Marchés, Scénarios, Bilan (X / N marchés validés) ; restauration cloud PC/Android/iPhone via `result_payload`.
- **Stratégie pure** : 14 règles 1xBet, Audit IA, `+ Choisir`, constructeur manuel 2 à 5 matchs et historique personnel ; aucun combiné automatique SAFE/FUN/par règle.
- **Analyses récentes synchronisées** : `public.user_analyses` (RLS `auth.uid() = user_id`, admin en lecture) + `src/lib/analysisStorage.js` ; cache `sportbot:recent_analyses` pour les visiteurs, upsert cloud et fusion local/cloud dédupliquée par `match_key`, badge « Cloud synchronisé », score final et restauration complète (résultat + rapport IA Pro + bilan post-match) sur PC/Android/iPhone ; onglet **« Mes Analyses »** dans l'historique.
- **Remise à zéro** : historique public vierge, cache local visiteur v2 purgé via `resetLocalHistoryCounters()`, bouton admin « Réinitialiser les statistiques IA & tickets » relié à la RPC `admin_reset_stats()` (`SECURITY DEFINER`, `public.is_admin()`).
- **Copier le résumé** : exporte un texte prêt à partager (WhatsApp, Telegram)
  avec projection, marchés principaux et confiance.
- **Section « Facteurs clés & limites de fiabilité »** et note de jeu responsable.

Le générateur de la page `/dashboard/pronos` s'appuie sur le même moteur : il
déduit les forces des équipes à partir des cotes du marché (inversion), puis
compose un combiné adapté au profil choisi pendant le tunnel.

Le détail des formules est dans [MODELE.md](MODELE.md).

---

## 2. Aperçus

| Tunnel (mobile) | Dashboard |
|---|---|
| ![Tunnel](docs/01-tunnel.png) | ![Dashboard](docs/02-dashboard.png) |

| Analyse de match | Abonnement |
|---|---|
| ![Analyse](docs/05-analyse.png) | ![Abonnement](docs/04-abonnement.png) |

| Vitrine | Générateur de pronos |
|---|---|
| ![Vitrine](docs/03-vitrine.png) | ![Pronos](docs/06-pronos.png) |

---

## 3. Installation

Prérequis : **Node.js 20+** et **npm**.

```bash
# 1. se placer dans le dossier
cd pronobot-clone

# 2. installer les dépendances
npm install

# 3. lancer le serveur de développement
npm run dev
```

Ouvrir ensuite **http://localhost:5173**.

### Production

```bash
npm run build          # génère le dossier dist/ (hébergement classique)
npm run preview        # sert le build en local pour vérification
npm run build:single   # génère UN SEUL fichier : dist-single/index.html
npm test               # 19 tests du moteur de prédiction (node:test)
```

`npm run build:single` produit un `index.html` autonome (~515 ko, CSS et JS
inlinés) : il s'ouvre par double-clic, sans serveur ni installation. Le routeur
bascule automatiquement en mode `#/` quand la page est ouverte en `file://`.

### Notes Windows (build et serveur de dev)

Les scripts passent par `scripts/vite-run.mjs`, qui redirige `TEMP`/`TMP` vers
`.tmp/` avant de lancer Vite. Cela évite l'erreur esbuild
`remove ... Accès refusé` que l'on rencontre quand l'antivirus ou une stratégie
de contrôle verrouille le dossier temporaire système.

`vite.config.js` ignore en plus les fichiers temporaires (`.nom.1234.tmpdir/`,
`*.tmp`) dans le watcher : certains éditeurs écrivent de façon atomique, et Vite
plantait en `EBUSY` sur ces fichiers sous Windows. Si votre éditeur utilise un
autre schéma de fichier temporaire, ajoutez son motif dans `server.watch.ignored`.

---

## 4. Où modifier quoi

### Changer l'identité (nom, contacts, prix, réseaux)

➡️ `src/config/site.js`

```js
brandPrefix: 'SPORT',      // partie blanche du logo
brandSuffix: 'BOT',        // partie verte
email: 'contact@sportbot.ai',
plans: [...],              // formules d'abonnement
paymentMethods: [...],     // Wave, Orange Money, MTN, Moov
```

### Arrière-plan sportif

[`src/components/SportBackdrop.jsx`](src/components/SportBackdrop.jsx) dessine en
**SVG pur** (aucune image) un fond fixe très discret, opacité **0.03–0.06** et
dégradé radial vert pelouse (`#16a34a`) :

- accueil, vitrine et pages publiques → composition **multi-sport** (rond central,
  arcs, filet, lignes de fond) ;
- Dashboard et Analyseur → **tracé du sport sélectionné** (pelouse, raquette et
  ligne à 3 points, filet et zone d'attaque, lignes de service, cercle
  d'engagement et ligne bleue).

Le composant est `pointer-events-none`, `aria-hidden="true"`, et se place derrière
le contenu grâce aux parents `relative isolate` (`AppLayout`, `PublicLayout`,
`Funnel`). Un voile sombre haut/bas préserve le contraste des textes et des cartes
sur mobile comme sur desktop.

### Changer les couleurs et les polices

➡️ `src/index.css`, bloc `@theme` en haut du fichier

```css
--color-dark-bg: #07070c;      /* fond général */
--color-accent-red: #16a34a;   /* vert pelouse principal (nom historique) */
--color-accent-red-deep: #15803d; /* survol / dégradé */
--color-accent-red-hi: #22c55e;   /* accents lumineux */
--color-accent-green: #4ade80; /* cotes / gains, plus clairs */
--color-pitch: #16a34a;        /* vert pelouse (arrière-plan sportif) */
--font-display: "Bebas Neue";
--font-archivo: "Archivo";     /* titres */
```

Toutes les classes `bg-dark-bg`, `text-accent-red`, `font-archivo`… en découlent.

### Changer les données (matchs, combinés, articles)

| Fichier | Contenu |
|---|---|
| `src/data/sports.js` | **Catalogue des 5 sports** : identité, marchés statistiques (`kind`), indicateurs mis en avant |
| `src/data/matches.js` | Matchs par sport, cotes, marchés, scores live, forme |
| `src/data/combos.js` | **Combinés legacy** (archives/landing, 8 familles, sans MyCombi) ; la génération quotidienne épurée vit dans `dailyCombos.js` |
| `src/data/leagues.js` | Compétitions couvertes, rattachées à un sport |
| `src/data/articles.js` | Articles du blog (avec leur sport) |
| `src/config/site.js` | Textes marketing, statistiques, tarifs, FAQ |

Un combiné référence ses sélections par `matchId` : modifiez `matches.js` et les
cartes se mettent à jour partout (landing, dashboard, détail). Pour ajouter un sport :
déclarez-le dans `sports.js`, ajoutez ses compétitions dans `leagues.js` et ses matchs
dans `matches.js` — les 13 combinés sont générés automatiquement pour lui.

### Brancher un vrai backend

| Besoin | Fichier à remplacer |
|---|---|
| Authentification | `src/lib/auth.jsx` (`signIn`, `signUp`, `subscribe`) |
| Panier persistant | `src/lib/basket.jsx` |
| Pronostics IA | `src/pages/Pronos.jsx` → fonction `buildCombo` |
| Données sportives | `src/data/matches.js` (remplacer par un fetch SportMonks / API-Football) |
| Paiement | `src/pages/Subscription.jsx` (`pay`) |
| Moteur de prédiction | `src/lib/prediction.js` (constantes `SHRINK`, `LEAGUE_AVG_GOALS`, `ABSENCES`…) |
| Commentaire LLM | `src/pages/Analyse.jsx` → fonction `callLLM` (modèles et endpoints) |

### Brancher Supabase (authentification, abonnement, affiliation)

1. Copier `.env.example` en `.env.local`, puis renseigner :
   `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé **anon** uniquement).
2. Exécuter [`supabase/schema.sql`](supabase/schema.sql) dans le SQL Editor du projet :
   tables `profiles`, `subscriptions`, `affiliate_commissions`, trigger de création
   de profil, politiques RLS et génération du code de parrainage.
3. **Exposer le schéma `public`** dans Supabase → Settings → API → *Exposed schemas*
   (ajouter `public` à côté de `api` / `graphql_public`). Sans cela, PostgREST
   répond `PGRST106`/`PGRST205` et le profil n'est jamais lu (badge « Gratuit » à tort).
4. Relancer `npm run dev` (ou `npm run build`).

**Sans ces variables, rien ne change** : l'application reste en mode démo local,
sans requête réseau, avec l'authentification et le paiement simulés.

Avec Supabase, ce qui bascule automatiquement :

| Zone | Comportement |
|---|---|
| `src/lib/supabase.js` | Client, détection des variables, capture de `?ref=CODE` |
| `src/lib/auth.jsx` | `signUp` (métadonnée `referral_code`), `signInWithPassword`, `signOut`, `onAuthStateChange` ; profil `public.profiles` ; abonnement actif `public.subscriptions` (statut `active` + date de fin) |
| `/partenaires` | Lien `/?ref=CODE`, filleuls (`profiles.referred_by`), commissions (`affiliate_commissions`) |
| `/admin` | Utilisateurs, abonnements actifs et commissions réels (compte `is_admin`) |

### Rafraîchissement, cotes & jeu responsable

Le Dashboard recharge `previsions.json` et les matchs mondiaux, régénère les
combinés si le fichier a plus de 6 h ou si de nouveaux matchs arrivent, et
propose le bouton **Actualiser les pronostics**. Les sélections sont diversifiées
par rotation des marchés. Les cotes sont comparées entre **1xBet (~5,5 % de
marge)**, **Betclic (~7,5 %)** et le consensus, avec source et heure de relevé ;
le bouton **Copier le ticket** copie un texte en termes 1xBet, à envoyer ou à
recopier (aucun bookmaker ne remplit un coupon à partir d'un texte). La mention légale complète 18+ est affichée
uniquement dans le **pied de page global** et sur la page **`/mentions-legales`**,
sans encart sur les pages de pronostics.

### Paiement hybride (Mobile Money)

`VITE_PAYMENT_MODE` pilote trois flux, centralisés dans
[`src/lib/payments.js`](src/lib/payments.js) :

| Mode | Comportement |
|---|---|
| `manual` | Numéro ou lien marchand (`VITE_MERCHANT_WAVE`, `…_ORANGE`, `…_MTN`, `…_MOOV`), montant exact et **référence SMS obligatoire** → insertion dans `payment_transactions` (`status: pending`) → écran « Paiement en cours de vérification (activation sous quelques minutes) ». |
| `aggregator` | `supabase.functions.invoke('create-payment', { body })` → **GeniusPay V3** (`X-API-Key` / `X-API-Secret`) → redirection vers `checkout_url`. Repli automatique sur le paiement manuel si l’API est indisponible. |
| `demo` | Paiement simulé local (aucune base, aucun réseau). |

Règles de repli : mode absent → `aggregator` si Supabase est connecté, sinon `demo` ;
`manual`/`aggregator` sans Supabase retombent automatiquement en `demo`. Le tunnel
d'inscription redirige vers `/abonnement` dès que le mode n'est pas `demo`, pour
éviter tout contournement.

- **Validation manuelle** : table `payment_transactions` + fonction
  `approve_manual_payment(p_tx_id)` dans [`supabase/schema.sql`](supabase/schema.sql).
- **Paiement automatique GeniusPay** : `create-payment` initie le paiement en XOF
  (2 250 / 7 500), enregistre la transaction `pending` et renvoie `checkout_url`.
  `payment-webhook` vérifie **HMAC-SHA256** (`X-Webhook-Signature` +
  `X-Webhook-Timestamp`), passe la transaction à `completed`, prolonge
  l’abonnement de 7/30 jours et crédite la commission parrain de 25 %
  (563 / 1 875 FCFA).
- Secrets Supabase : `GENIUSPAY_API_KEY`, `GENIUSPAY_API_SECRET`,
  `GENIUSPAY_WEBHOOK_SECRET`, `APP_URL`.

### Lancer les tests

```bash
npm test
```

**320 tests, aucune requête réseau**, en moins de deux secondes : moteur de
prédiction (probabilités 1N2, bornes de confiance, arbitre, derby, absences,
déterminisme), couche réseau (normalisation des fournisseurs, saison courante),
statistiques d'équipe et prévisions, **modèle multi-sport** (marchés attendus par
discipline, absence des marchés football hors football), **données des 5 sports et
combinés** (3 formats × 5 sports, sélectivité, zéro repli), **couche Supabase**
(normalisation du code de parrainage, lien `?ref=`, abonnement actif, fusion profil
+ abonnement, cumul des commissions, repli démo) et **couche paiement** (résolution
`manual`/`aggregator`/`demo`, numéros marchands, référence SMS, payloads de
transaction et d'agrégateur, extraction d'URL FedaPay/CinetPay).

---

## 5. Structure du projet

```
pronobot-clone/
├── index.html
├── package.json
├── vite.config.js
├── vercel.json / netlify.toml   # configuration d'hébergement
├── README.md / ANALYSE.md / MODELE.md
├── scripts/
│   ├── vite-run.mjs           # lanceur Vite (dev, build, build:single)
│   └── update-predictions.mjs # génère public/data/previsions.json
├── .github/workflows/
│   ├── deploy.yml             # publication GitHub Pages
│   └── update-predictions.yml # cron quotidien 02:10 UTC
├── tests/
│   ├── prediction.test.mjs      # moteur football (Poisson, marchés)
│   ├── api.test.mjs             # couche réseau
│   ├── predictions.test.mjs     # stats d'équipe + prévisions
│   ├── sports.test.mjs          # données des 5 sports + combinés
│   ├── sportAnalysis.test.mjs   # moteur basket / volley / tennis / hockey
│   ├── supabase.test.mjs        # parrainage, abonnement, commissions
│   └── payments.test.mjs        # modes de paiement, référence SMS, payloads
├── supabase/
│   └── schema.sql             # 🗄️ tables, trigger de profil, RLS, paiements
├── .env.example               # variables VITE_SUPABASE_* (copier en .env.local)
├── public/
│   ├── data/previsions.json   # 📅 prévisions du jour (régénérées chaque nuit)
│   ├── manifest.json          # PWA
│   └── icons/
└── src/
    ├── main.jsx               # point d'entrée + router (HashRouter en file://)
    ├── App.jsx                # toutes les routes
    ├── index.css              # thème Tailwind (@theme) + composants
    ├── config/site.js         # ⚙️ configuration éditoriale
    ├── data/                  # 📊 données de démonstration
    ├── lib/
    │   ├── api.js             # 🌐 fournisseurs réseau (TheSportsDB, OpenFootball)
    │   ├── stats.js           # 📈 stats d'équipe depuis les résultats réels
    │   ├── predictions.js     # 🔮 matchs à venir → probabilités
    │   ├── previsions.js      # 📥 chargement de public/data/previsions.json
    │   ├── prediction.js      # 🧮 moteur Poisson / Dixon-Coles / marchés
    │   ├── sportAnalysis.js   # 🏀🏐🎾🏒 modèles basket, volley, tennis, hockey
    │   ├── supabase.js        # 🔌 client Supabase + repli démo + parrainage
    │   ├── payments.js        # 💳 modes manual / aggregator / demo
    │   ├── auth.jsx           # authentification Supabase ou locale
    │   ├── basket.jsx         # panier persistant
    │   └── format.js          # helpers d'affichage
    ├── components/            # UI réutilisable
    │   └── SportBackdrop.jsx  # 🏟️ fond SVG multi-sport / par discipline
    └── pages/                 # une page par route (Analyse, Partner, Admin…)
```

---

## 6. Connexion Internet

Le site est **connecté à de vraies API multi-sport, sans clé bloquante** :

| Fournisseur | Sports couverts | Clé |
|---|---|---|
| **ESPN Scoreboard** | football, basketball, tennis, hockey | aucune |
| **TheSportsDB** (`json/123`) | football, basketball, volleyball, tennis, hockey | aucune (quota ~30 req/min) |
| **OpenFootball** (JSON GitHub) | football (saisons complètes) | aucune |

La page `/dashboard/matchs` s’appuie sur le proxy **`/api/world-fixtures`**
(ESPN + TheSportsDB) pour l’onglet **Monde**, puis sur TheSportsDB /
OpenFootball pour les filtres par ligue. Le proxy Vercel met en cache
`Cache-Control: s-maxage=180, stale-while-revalidate=300`.

```
src/lib/api.js
├── LEAGUE_SOURCES        ligue interne → TheSportsDB / OpenFootball
├── normalizeEspnEvent / normalizeSportsDbEvent / normalizeOpenFootballMatch
├── fetchWorldFixtures()  ESPN + TheSportsDB, 5 sports, aujourd'hui + demain
├── fetchWorldMatches()   proxy /api/world-fixtures puis repli direct
├── fetchLeagueFixtures()  ligues suivies + cache 15 min
├── fetchLeagueResults()   matchs terminés avec score
├── testConnection()       diagnostic affiché dans Profil
└── clearApiCache()        purge du cache
```

### Ce qui est réel, ce qui ne l'est pas

| Élément | Statut |
|---|---|
| Calendrier, horaires, stades, écussons | ✅ réel |
| Résultats (scores) | ✅ réel quand la source les publie |
| Cotes des bookmakers | ❌ aucune API publique gratuite → mode démo |
| Statistiques d'équipe (xG, fautes, tirs) | ❌ non fournies → saisie manuelle dans l'analyseur |

### Ajouter un fournisseur payant

1. Ouvrir `src/lib/api.js`.
2. Écrire `async function fetchFromMonFournisseur(leagueId, id, limit)` qui renvoie
   des objets au format des normaliseurs existants.
3. L'insérer dans la chaîne de `fetchLeagueFixtures`, avant le repli.
4. Stocker la clé dans une variable d'environnement Vite (`import.meta.env.VITE_…`)
   — jamais en dur dans le code.

### Diagnostic

**Profil → Connexion aux données** : bouton « Tester la connexion » (latence de
chaque fournisseur), dernière synchronisation, purge du cache.

### Matchs mondiaux (5 sports, ESPN + TheSportsDB)

`fetchWorldFixtures()` récupère **aujourd’hui + demain** pour les 5 sports :

- **ESPN Scoreboard** (sans clé), en parallèle : 34 compétitions football
  (Europe : UEFA Champions/Europa/Conference, Premier League, Championship,
  Liga, Serie A, Bundesliga, Ligue 1/2, Eredivisie, Primeira, Süper Lig, Pro
  League, Scottish Premiership ; Afrique : CAF Champions/Confederation,
  Afrique du Sud, Nigeria ; Amériques : Brasileirão, Argentine, Liga MX, MLS,
  Libertadores ; Asie : Saudi Pro League, AFC Champions, J1), `basketball/nba`,
  `basketball/mens-college-basketball`, `tennis/atp`, `tennis/wta`,
  `hockey/nhl` ;
- **TheSportsDB** : `eventsday.php?d=…&s=…` sur les 5 sports, notamment
  volleyball, ligues nationales d’Afrique, d’Europe, d’Asie et d’Amérique.

Le proxy [`api/world-fixtures.js`](api/world-fixtures.js) expose le tout à
`/api/world-fixtures?sport=…&status=…` avec cache CDN
`Cache-Control: s-maxage=180, stale-while-revalidate=300`.

Pays, compétition et logos sont normalisés même si la ligue n’est pas dans
[`src/data/leagues.js`](src/data/leagues.js). Un filtre exclut les équipes
jeunesse/U19/réserves/académies, et le tri place les grandes compétitions avant
le reste du monde, pays par pays. Le budget interne est de **120 requêtes**
(74 principales + 46 de sécurité), sans aucune clé API. Les championnats
africains non couverts par ESPN sont fournis par TheSportsDB.

Les pages **Matchs** (onglet **Monde** par défaut, onglets Tous / En direct /
À venir / Terminés, recherche, filtres Pays/Compétition, regroupement
Compétition/Pays), **Live** et **Analyseur** (sélection directe d’un match
mondial, matchs LIVE en tête, préremplissage automatique et paramètres d’URL)
utilisent ce proxy. Le script nocturne s’appuie sur les mêmes matchs
pour `previsions.json` et les combinés épurés ; les équipes sans historique récent
utilisent les moyennes de leur discipline.

### Profils statistiques — `/api/team-stats`

[`api/team-stats.js`](api/team-stats.js) croise ESPN Team Stats/Standings,
OpenFootball, TheSportsDB et des indices publics (TheStatsDontLie, WhoScored,
SoccerSTATS, FCtables) avec un User-Agent explicite, des délais courts et un
repli immédiat en cas de 403/429. La réponse contient `teamStats` et
`formStats` ; elle est mise en cache CDN **6 h**
(`s-maxage=21600`). Le script enregistre aussi un index `teamStats` par équipe
dans `previsions.json`, utilisé par l’analyseur ; à défaut, une estimation
différenciée selon l’équipe et le niveau de compétition est appliquée.

### Page « Stratégie Pro 1xBet »

`/dashboard/strategie` est accessible depuis l’onglet principal **Stratégie**.
La page est organisée en **2 colonnes desktop** : à gauche, les sélections
détectées en listes déroulantes par règle (`1.1` à `4.3`), classées par
catégorie, avec le nombre de matchs qualifiés et le bouton `+ Choisir` /
`✓ Sélectionné` ; à droite, le **Constructeur de Combiné Stratégie personnalisé (2 à 5 matchs)
(5 max)** alimenté par les clics + ajout manuel optionnel, avec cote totale
cumulée, gain potentiel, copie 1xBet et enregistrement dans l’historique. Le
générateur **Mega Safe 50** a été déplacé dans `/dashboard/pronos` (périmètre
multi-sport ou discipline sélectionnée, cotes 1.10–1.30, fenêtre 2 j foot / 3 j
autres sports, sauvegarde automatique, partage WhatsApp/Telegram avec ticket
1xBet tronqué aux 15 premiers matchs). Aucun combiné automatique : le
constructeur est entièrement manuel, puis l’**Historique Stratégie** fusionne les
tickets personnalisés et les archives historiques
vérifiées, avec actions rapides.

### Prévisions des matchs à venir (5 sports)

Les API publiques ne donnent ni cotes ni statistiques. Le site calcule donc ses
propres projections **à partir des résultats réels** :

```
résultats joués (OpenFootball football ; ESPN / TheSportsDB autres sports)
        ↓
moyennes par équipe (src/lib/sportStats.js) : buts, points, sets, jeux
        ↓
predictFixtureForSport() → Poisson football + modèles basket / volley / tennis / hockey
        ↓
public/data/previsions.json
```

Le fichier est ensuite servi en statique : la page Matchs affiche les
probabilités **sans aucun appel réseau**, sur les 5 onglets de sport, et
« Analyser » pré-remplit l'analyseur correspondant.

### 3 formats courts générés chaque nuit (zéro remplissage)

Le script assemble uniquement les formats réellement qualifiés par les matchs réels du jour
([`src/lib/dailyCombos.js`](src/lib/dailyCombos.js)) :

- **SAFE DUO** : 2 sélections max, probabilité estimée ≥ 74 %, priorité Double Chance 1X/X2 et Total Plus de 1,5 buts ;
- **ÉQUILIBRE TRIO** : 3 sélections max, probabilité estimée ≥ 66 % ;
- **VALUE PICK** : 2 sélections max, probabilité estimée ≥ 60 % avec écart de valeur positif.

Règles : un seul pari par match, pas de MyCombi, pas de SAFE/FUN automatiques, pas de repli
statique. Si un sport n'a pas assez de matchs qualifiés, il n'a simplement aucun combiné ce
jour-là. Les commodités « 13 familles / 67 coupons » ont été retirées des textes produit.

### Stratégie 1xBet (4 catégories, 14 règles actives + tableau 0-0)

### Boucle d'apprentissage IA post-match

Les matchs terminés déclenchent un **Bilan comparatif Prédiction vs Réalité** (`src/lib/postMatchReview.js`) : 1N2, double chance, total, BTTS et pari principal IA sont confrontés au score final. Les points forts validés sont surlignés en vert, les écarts enrichissent `public.ai_learning_notes` (lecture publique, écriture Edge Function). `get_learning_context` agrège les taux réels par discipline/marché et injecte des directives de calibration dans `analyze_match`, `verify_strategy_match`, `generate_combo` et `scan_matches`. `generateDailyCombos` accepte un paramètre optionnel `marketWeights` (0,85–1,15) dérivé de l'historique vérifié.

**Architecture de décision en 3 étapes** : (1) vérification préalable du marché attribué et des seuils 1xBet, (2) score contextuel **IA /100** = base 50 + enjeu 20 + tactique/forme 20 + calendrier/domicile 10 − piège 25, (3) palier **Standard 60–79** ou **Haute Confiance ≥ 80** avec variantes de cotes et décalages Catégorie 3 (`D=2` Corners, `D=3` Fautes, `D=4` Touches, réduits de 1 en Haute Confiance). L’action `verify_strategy_match` audite un marché via `sports-ai-advisor`.

[`src/lib/bettingStrategy.js`](src/lib/bettingStrategy.js) calcule les cotes
calibrées 1xBet selon le type de marché (≈4,5 % sur 1N2/totaux, ≈6,5 % sur les
marchés statistiques et mi-temps, ≈8,5 % sur les scores exacts, plancher
réaliste 1,45), les scores exacts TR / 1re MT / 2e MT et
`analyzeMatchForStrategy(fixture)` qui renvoie **15 signaux** : 14 règles
actives réparties en **4 catégories exactes 1xBet** — Catégorie 1 scores exacts
TR (`1.1`–`1.5`), Catégorie 2 mi-temps et hybrides (`2.1`–`2.3`), Catégorie 3
marchés statistiques en Totaux (`3.1`–`3.3`, décalage de 2 paliers selon
`a`/`b` sur la ligne pivot), Catégorie 4 marchés statistiques en 1X2
(`4.1`–`4.3`, `4.3` Dégagements de but volontairement inversé) — avec
`category`, `code`, `ruleName`, `marketLabel`, `selection`, `triggerInfo`,
`odds` et `successRate`, plus le Tableau 0-0 informatif (id 15, jamais éligible).
Le Tableau 0-0 reste affiché dans l’analyseur mais est **totalement exclu des
combinés**.
Les combinés Stratégie automatiques (`football-strategie-safe`, `football-strategie-fun`, par règle) ont été supprimés : seuls le scanner 14 règles, le constructeur manuel et l’historique personnel subsistent.

```json
{
  "generatedAt": "…",
  "combosGeneratedAt": "…",
  "combos": [ { "id": "football-ultra-safe", "sport": "football", "picks": [] } ]
}
```

Structure du JSON (compatible avec l'ancien format) :

```json
{
  "generatedAt": "…",
  "leagues": { "epl": { "fixtures": [] } },
  "bySport": {
    "football":   { "leagues": {}, "totals": {} },
    "basketball": { "leagues": {}, "totals": {} },
    "volleyball": { "leagues": {}, "totals": {} },
    "tennis":     { "leagues": {}, "totals": {} },
    "hockey":     { "leagues": {}, "totals": {} }
  },
  "totals": { "fixtures": 0, "leagues": 0, "bySport": {} }
}
```

```bash
npm run update:predictions
```

Sortie typique :

```
✓ [football] Premier League    45 matchs joués · 10 prévisions
✓ [basketball] NBA              8 résultats · 6 prévisions (thesportsdb)
✓ [tennis] ATP Masters 1000     5 résultats · 4 prévisions (thesportsdb)
→ 31 prévisions sur 11 ligues (football 10 · basketball 6 · tennis 4 · …)
```

**Lissage bayésien** : après 4 journées, une équipe qui a marqué 1 but n'est pas
une équipe à 0,25 but/match. On mélange ses réalisations avec un prior de
6 matchs à 1,35 but (`PRIOR_MATCHES` dans `src/lib/stats.js`). Plus la saison
avance, plus le poids des données réelles augmente.

**Automatiser la mise à jour**, au choix :

| Méthode | Mise en place |
|---|---|
| GitHub Action (fourni) | `.github/workflows/update-predictions.yml` — chaque nuit à 02:10 UTC |
| Cron Linux | `10 2 * * * cd /var/www/pronobot && npm run update:predictions && npm run build` |
| Windows | Planificateur de tâches → programme `npm.cmd`, arguments `run update:predictions` |
| Manuel | `npm run update:predictions` avant chaque déploiement |

> Le fichier est versionné : un déploiement sans réseau conserve les dernières
> prévisions connues.

> ⚠️ Un appel d'API depuis le navigateur expose la clé à l'utilisateur. Pour un
> fournisseur payant en production, passez par un proxy serveur (route API) qui
> garde la clé côté serveur.

---

## 7. Hébergement

Le site est **entièrement statique** : `npm run build` produit `dist/`, déployable
sur n'importe quel hébergeur. Aucun serveur applicatif n'est nécessaire.

### Vercel (recommandé)

1. Pousser le dépôt sur GitHub.
2. [vercel.com](https://vercel.com) → **Add New Project** → importer le dépôt.
3. Laisser les valeurs détectées (`Vite`, `npm run build`, `dist`) puis **Deploy**.

En ligne de commande :

```bash
npx vercel          # préversion (URL de test)
npx vercel --prod   # production
```

`vercel.json` fournit la réécriture SPA (toutes les routes → `index.html`) et les
en-têtes de cache/sécurité.

### Netlify

```bash
npm run build
npx netlify deploy --prod --dir=dist
```

Ou glisser-déposer le dossier `dist/` sur [app.netlify.com/drop](https://app.netlify.com/drop).
`netlify.toml` gère le build, le repli SPA et les en-têtes.

### GitHub Pages (gratuit)

1. Dépôt → **Settings → Pages → Source : GitHub Actions**.
2. Pousser sur `main`.

Le workflow `.github/workflows/deploy.yml` installe, teste, régénère les
prévisions, construit et publie. Il passe `VITE_BASE=/<nom-du-depot>/` et copie
`index.html` en `404.html` (repli SPA).

### Serveur personnel (VPS, Docker)

```bash
npm ci
npm run build
# servir dist/ — exemple nginx :
#   server {
#     listen 80;
#     root /var/www/pronobot/dist;
#     location / { try_files $uri $uri/ /index.html; }
#   }
```

### Vérifier avant de publier

```bash
npm test
npm run build
npm run preview     # http://localhost:4173
```

---

## 8. Accessibilité et robustesse

- **Skip link** « Aller au contenu » sur les deux layouts (premier élément focusable).
- **Contour de focus** visible uniquement au clavier (`:focus-visible`), pas de
  suppression d'outline.
- **Libellés** sur les champs de statistiques (`aria-label` par équipe) et sur les
  boutons icônes (réinitialiser, vider l'historique).
- **`aria-live`** sur le résumé d'analyse : le résultat est annoncé aux lecteurs d'écran.
- **ErrorBoundary** : une erreur d'exécution affiche un écran lisible avec le message
  et un bouton de rechargement, au lieu d'une page blanche.
- **Titres de page** par route (`src/components/RouteTitle.jsx`), utiles au partage
  et à l'historique.
- **Reprise du tunnel** : l'étape en cours est mémorisée, un rafraîchissement ne
  renvoie plus à l'étape 1.

---

## 9. Stack technique
- **React 19** + **React Router 7**
- **Vite 6** (build ultra-rapide)
- **Tailwind CSS 4** (thème par variables CSS, aucun fichier de config)
- **lucide-react** (icônes)
- **vite-plugin-singlefile** (export en un seul `index.html`)
- **Statistiques** : Poisson bivarié + Dixon-Coles + binomiale négative, écrits à la main
- Persistance : `localStorage` uniquement
- Aucune dépendance de calcul (pas de bibliothèque mathématique externe)

---

## 10. Outils utilisés pour l'analyse

L'analyse du site original a été faite avec un navigateur piloté (Playwright), pour
capturer les pages réelles, parcourir le tunnel et relever les styles calculés.

```bash
# Node.js (si absent) — winget
winget install OpenJS.NodeJS.LTS

# Git (si absent)
winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements

# Playwright + Chromium (analyse / captures)
mkdir outils && cd outils
npm init -y
npm install playwright
npx playwright install chromium
```

> `pnpm` n'est pas nécessaire : le projet fonctionne avec **npm**. Sur cette machine,
> `pnpm.exe` est bloqué par une stratégie de contrôle d'application, utilisez npm.

---

## 11. Notes de sécurité (avant toute mise en ligne)

Ce prototype n'est **pas** prêt pour la production tel quel :

- les mots de passe ne sont pas hachés (auth locale de démonstration) ;
- aucune vérification serveur : un utilisateur peut modifier son statut d'abonnement
  dans `localStorage` ;
- aucun contrôle d'âge réel, aucune limitation de jeu ;
- le paiement est simulé ;
- la clé API LLM saisie dans l'analyseur reste en mémoire de l'onglet, mais un appel
  direct depuis le navigateur expose la clé au réseau local (proxy serveur recommandé
  en production).

Pour un déploiement réel : backend authentifié (Supabase, Firebase…), webhooks de
paiement signés, vérification d'abonnement côté serveur, et conformité à la
réglementation locale sur les jeux d'argent.

---

18+ · Jouer comporte des risques · Pronostics indicatifs sans garantie.

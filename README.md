# Pronobot — prototype modifiable

Réplique fonctionnelle du site **pronobot.ai** (pronostics football par IA), reconstruite
en React + Vite + Tailwind CSS 4. Tout tourne **en local, sans backend** : les données
sont fictives, l'authentification et le paiement sont simulés.

> Ce projet est un **prototype pédagogique**. Ce n'est pas le site officiel, aucun
> argent n'est engagé, et les pronostics affichés sont des données de démonstration.

---

## 1. Ce que contient le prototype

| Zone | Route | Contenu |
|---|---|---|
| Tunnel d'inscription | `/` | Les 10 étapes du funnel réel (club, passion, profil, ligues, match cible, analyse, révélation, compte, abonnement) |
| Connexion | `/login` | Connexion / inscription locale |
| Dashboard | `/dashboard` | Les 13 combinés du jour, filtres, recherche, paywall |
| **Analyse de match** | `/dashboard/analyse` | **Moteur de probabilités : formulaire complet + 7 familles de marchés (1N2, buts/BTTS, mi-temps, fautes, tirs, corners, cartons)** |
| Détail combiné | `/combines/:id` | Sélections détaillées, mise, gain potentiel |
| Matchs | `/dashboard/matchs` | **Calendriers réels + probabilités calculées** (1N2, +2,5, confiance) ; mode démo avec cotes |
| Live | `/dashboard/live` | Scores, stats, opportunités IA temps réel |
| Pronos | `/dashboard/pronos` | Générateur de combiné personnalisé |
| Panier | `/basket` | Composition du coupon, mise, gain potentiel |
| Profil | `/dashboard/profil` | Compte, abonnement, préférences |
| Abonnement | `/abonnement` | Formules + Mobile Money (simulé) |
| Blog | `/blog` | 8 articles rédigés + pages article |
| Légal | `/cgu` … | CGU, confidentialité, mentions, remboursement, partenaires |
| Vitrine | `/presentation` | Page marketing (features, tarifs, FAQ) |
| Installation | `/install` | Instructions PWA Android / iOS |
| Admin | `/admin` | Console : KPI, abonnés, combinés |

Pour tester la console admin : se connecter avec un e-mail commençant par `admin@`.

### L'analyseur de match

La page `/dashboard/analyse` implémente le cahier des charges « data scientist » :

- **Formulaire** : équipes + compétition, 8 statistiques par équipe (buts, xG/xGA,
  fautes commises/subies, tirs, corners), sévérité de l'arbitre, intensité de
  l'enjeu, absences (0 / 1 / plusieurs titulaires), clé API LLM optionnelle.
- **Bouton « Charger un match exemple »** pour voir immédiatement le rendu.
- **Résultats** : 7 familles de marchés, chacune avec valeur projetée,
  probabilités en %, barres de progression, badges de niveau et indice de confiance.
- **Commentaire** : rédigé localement à partir des facteurs calculés ; une clé
  OpenAI ou Gemini permet de le remplacer par une synthèse LLM (facultatif).
- **Sélections les plus lisibles** : les 3 meilleures opportunités, avec cote
  équitable (`1 / probabilité`) et ajout direct au panier.
- **Analyses récentes** : les 6 dernières analyses sont conservées (`localStorage`)
  et rechargeables en un clic.
- **Copier le résumé** : exporte un texte prêt à partager (WhatsApp, Telegram)
  avec score projeté, marchés principaux et confiance.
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
brandPrefix: 'PRONO',      // partie blanche du logo
brandSuffix: 'BOT',        // partie rouge
email: 'contact@pronobot.ai',
plans: [...],              // formules d'abonnement
paymentMethods: [...],     // Wave, Orange Money, ...
```

### Changer les couleurs et les polices

➡️ `src/index.css`, bloc `@theme` en haut du fichier

```css
--color-dark-bg: #07070c;      /* fond général */
--color-accent-red: #e53935;   /* couleur principale */
--color-accent-green: #2ecc71; /* cotes / gains */
--font-display: "Bebas Neue";
--font-archivo: "Archivo";     /* titres */
```

Toutes les classes `bg-dark-bg`, `text-accent-red`, `font-archivo`… en découlent.

### Changer les données (matchs, combinés, articles)

| Fichier | Contenu |
|---|---|
| `src/data/matches.js` | Matchs, cotes, scores live, forme |
| `src/data/combos.js` | Les 13 combinés + styles par famille |
| `src/data/leagues.js` | Compétitions couvertes |
| `src/data/articles.js` | Articles du blog |
| `src/config/site.js` | Textes marketing, statistiques, FAQ |

Un combiné référence ses sélections par `matchId` : modifiez `matches.js` et les
cartes se mettent à jour partout (landing, dashboard, détail).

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

### Lancer les tests

```bash
npm test
```

29 tests couvrent le moteur : normalisation des probabilités (1N2, double chance,
Over/Under, mi-temps), bornes de confiance, effets de l'arbitre, du derby et des
absences, déterminisme du calcul et cas extrêmes. 10 tests supplémentaires portent
sur la couche réseau (normalisation des deux fournisseurs, saison courante,
sélection des matchs à venir) et 12 sur les statistiques d'équipe et les
prévisions (lissage bayésien, rapprochement des noms, cohérence des
probabilités) — **41 tests, aucune requête réseau**. Ils tournent en moins d'une
seconde.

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
│   ├── prediction.test.mjs    # 19 tests du moteur
│   ├── api.test.mjs           # 10 tests de la couche réseau
│   └── predictions.test.mjs   # 12 tests stats + prévisions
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
    │   ├── auth.jsx           # authentification locale
    │   ├── basket.jsx         # panier persistant
    │   └── format.js          # helpers d'affichage
    ├── components/            # UI réutilisable
    └── pages/                 # une page par route (dont Analyse.jsx)
```

---

## 6. Connexion Internet

Le site est **connecté à de vraies API football**, sans clé à créer :

| Fournisseur | Ce qu'il apporte | Limite |
|---|---|---|
| **TheSportsDB** (`json/123`) | Calendriers, écussons des clubs et des ligues, stades | Quota public ~30 req/min |
| **OpenFootball** (JSON sur GitHub) | Saisons complètes (5 grands championnats), résultats | Pas d'écussons |

La page `/dashboard/matchs` bascule automatiquement de l'un à l'autre :
**TheSportsDB → OpenFootball → cache → mode démo**. L'application ne tombe donc
jamais en erreur, même sans réseau.

```
src/lib/api.js
├── LEAGUE_SOURCES        correspondance ligue interne → identifiant fournisseur
├── normalizeSportsDbEvent / normalizeOpenFootballMatch   (fonctions pures, testées)
├── fetchLeagueFixtures()  bascule multi-fournisseurs + cache 15 min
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

### Prévisions des matchs à venir

Les API publiques ne donnent ni cotes ni statistiques. Le site calcule donc ses
propres stats **à partir des résultats réels de la saison** :

```
résultats joués (OpenFootball)
        ↓
moyennes de buts par équipe, lissées vers la moyenne du championnat
        ↓
moteur de Poisson → 1N2, Over 2.5, BTTS, score projeté, confiance
        ↓
public/data/previsions.json
```

Le fichier est ensuite servi en statique : la page Matchs affiche les
probabilités **sans aucun appel réseau**, et « Analyser » pré-remplit l'analyseur
avec les moyennes réelles et lance le calcul.

```bash
npm run update:predictions
```

Sortie typique :

```
✓ Premier League   45 matchs joués · 10 prévisions
✓ La Liga          64 matchs joués · 10 prévisions
→ 49 prévisions sur 5 ligues écrites dans public/data/previsions.json (1,7 s)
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

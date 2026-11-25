# Analyse de pronobot.ai

Notes de reconnaissance réalisées avant la reconstruction du prototype.
Date : 25 novembre 2026.

## 1. Stack détectée

| Élément | Constat |
|---|---|
| Front-end | SPA **Vite + React** (bundle `assets/index-*.js`, découpage par route) |
| Styles | **Tailwind CSS** compilé, thème sombre personnalisé |
| Hébergement | **Vercel** (en-têtes `X-Vercel-*`, cache edge) |
| Backend | **Supabase** (`gxeesvkhtlfavufjogdz.supabase.co`, auth `/auth/v1/`) |
| Données sportives | **SportMonks** (`cdn.sportmonks.com` autorisé dans le CSP) |
| Paiement | **GeniusPay** (`*.geniuspay.ci` dans le CSP `frame-src`) |
| PWA | manifest statique + écrans de lancement iOS + script de boot `pn-boot.js` |

En-têtes notables : CSP stricte (`script-src 'self'`), HSTS preload, `X-Frame-Options: DENY`,
`Permissions-Policy` désactivant caméra / micro / géolocalisation.

## 2. Design system relevé

```css
--pb-bg: #07070C;        --pb-surface: #101018;   --pb-surface-2: #15151F;
--pb-red: #E53935;       --pb-red-hi: #FF5252;    --pb-red-deep: #B71C1C;
--pb-green: #2ECC71;     --pb-gold: #F2B01E;
--pb-text: #F2F3F7;      --pb-muted: #8A8FA0;
--pb-spring: cubic-bezier(.34, 1.4, .4, 1);
```

- Polices : **Bebas Neue** (titres de section), **Archivo** (titres app), **Inter** (texte),
  **JetBrains Mono** (chiffres, labels, cotes).
- Composants : `.card` (dégradé blanc 3 % → 1 %, bordure `#ffffff12`, ombre douce),
  `.section-label` (mono, uppercase, `letter-spacing .2em`, rouge),
  `.section-title` (Bebas 2.25rem, `line-height .95`).

## 3. Cartographie des routes

Publiques : `/`, `/login`, `/install`, `/blog`, `/blog/:slug`, `/cgu`, `/confidentialite`,
`/mentions-legales`, `/remboursement`, `/partenaires/conditions`, `/payment-success`,
`/reset-password`, `/verify-email`.

Application : `/dashboard`, `/combines`, `/matchs`, `/live`, `/pronos`, `/opportunities`,
`/suggestions`, `/profil`, `/basket` (+ `/basket/matchs`, `/basket/live`, `/basket/pronos`,
`/basket/scores`).

Admin : `/admin`, `/admin/notifications`, `/admin/stats-ia`, `/admin/analytics`, `/admin/ads`.

`/lite` : version HTML sans JavaScript (repli pour les navigateurs en mode économie de
données, courant en Afrique de l'Ouest).

## 4. Le tunnel public (10 étapes)

Relevé en parcourant le site avec un navigateur piloté :

1. **Accroche** — badge LIVE, « IA · FOOTBALL », « L'IA qui prédit tes matchs. »,
   compteur de parieurs actifs, coupon de la veille validé (4 sélections, cote totale
   affichée en vert), CTA « Voir ce que l'IA prédit pour moi ».
2. **Club préféré** — recherche + clubs populaires.
3. **Passion foot** — note de 1 à 10 (curieux → ultra fan).
4. **Profil de parieur** — Prudent / Équilibré / Audacieux.
5. **Ligues** — sélection multiple (19 ligues proposées).
6. **Match cible** — jusqu'à 5 matchs à venir.
7. **Analyse** — écran d'attente animé, puis « Débloquer le coupon ».
8. **Révélation** — coupon flouté, invitation à créer un compte.
9. **Compte** — e-mail + mot de passe.
10. **Abonnement** — formule + Mobile Money.

## 5. Offre de combinés

10 combinés classiques — ULTRA SAFE, SAFE, EQUILIBRE, AGRESSIF, DAILY COMBO, MyCombi 1 à 5 —
+ 3 premium IA (COMBINE IA, COUPON FUN, BUTS MATCH). Publication annoncée à **02:00 UTC**.

## 6. Écarts assumés dans le prototype

- Les données sportives sont fictives (pas d'appel SportMonks) pour que le prototype
  fonctionne hors ligne et sans clé API.
- L'authentification et le paiement sont simulés en `localStorage`.
- La direction artistique est respectée (palette, typographies, composants) ; les
  micro-animations du site original (splash, particules, marquee de logos) ne sont pas
  toutes reproduites.
- Les visuels de clubs sont remplacés par des écussons générés à partir des initiales.

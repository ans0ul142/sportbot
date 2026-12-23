# Identité Kôrô Kalkul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer l'identité Sportbot par Kôrô Kalkul (nom, logo, thème « Nuit & Or », noms de produits) et retirer les promesses non vérifiées.

**Architecture:** Bascule par les variables du thème Tailwind (`src/index.css` @theme) sans renommer les classes ; textes centralisés dans `src/config/site.js` ; logo SVG dans `src/components/ui.jsx` ; libellés produits dans `src/lib/dailyCombos.js` et les composants. Identifiants internes et clés `localStorage` (`sportbot:*`) inchangés.

**Tech Stack:** React 19, Vite 6, Tailwind 4, node:test.

**Spec:** `docs/superpowers/specs/2026-12-23-identite-koro-kalkul-design.md`

## Global Constraints

- Palette : fond `#111418`, cartes `#1C2128`, or `#E8B53B` (marque, bouton principal), vert `#2BB673` (probabilités, gains), texte `#F4F4F2`, gris `#8A919C`.
- Polices : Sora (titres, chiffres) + Inter (texte) ; plus aucune référence à Bebas Neue, Archivo, JetBrains Mono.
- Noms : SAFE DUO → « Duo Kôrô », ÉQUILIBRE TRIO → « Trio Kôrô », VALUE PICK → « Pari Valeur », LA MONTANTE → « L'Escalier ».
- Ne jamais changer : ids de combinés (`football-safe-duo`…), clés `sportbot:*`, noms de tables Supabase.
- Aucun texte visible « 67 % », « 67 coupons », « cotes réelles », « Sportbot », « pronobot ».
- Or jamais sur les montants de gains.

## Review Focus

- Historique déjà enregistré (labels « SAFE DUO » dans `public/data/history.json`) : doit s'afficher avec le nouveau nom, pas casser.
- Visiteurs avec un cache `localStorage` existant : l'appli doit charger sans erreur.
- Le nom avec accents « Kôrô » dans les textes partagés WhatsApp/Telegram : rester lisible (UTF-8).
- Lisibilité : texte or sur fond `#111418` et vert sur `#1C2128` (contraste suffisant).
- Le script nocturne (`scripts/update-predictions.mjs`) régénère les labels : doit produire les nouveaux noms.

---

### Task 1: Thème, polices, logo, icônes

**Files:** Modify `src/index.css`, `index.html`, `src/components/ui.jsx`, `public/manifest.json`, `public/icons/icon.svg`, `public/icons/icon-maskable.svg`; Test `tests/identite.test.mjs`

- [ ] Test : `index.css` contient `#111418`, `#E8B53B`, `#2BB673`, `"Sora"` ; ne contient ni `Bebas`, ni `Archivo"`, ni `JetBrains`, ni `Pronobot` ; `manifest.json` a `short_name` « Kôrô » et `theme_color` `#111418`.
- [ ] Lancer, constater l'échec ; implémenter (variables `accent-red*` → or, `accent-green*` → vert, `dark-*` → nuit/ardoise ; `--font-display/archivo/mono` → Sora) ; Logo = symbole SVG + KÔRÔ/KALKUL.
- [ ] Tests verts, commit.

### Task 2: Nom, textes et promesses

**Files:** Modify `src/config/site.js`, `src/lib/share.js`, `src/lib/payments.js`, pages et composants listés par `grep -rn Sportbot src`; Test `tests/identite.test.mjs`

- [ ] Test : `site.fullName === 'Kôrô Kalkul'` ; aucune chaîne visible de `src/` (hors clés `sportbot:` et logs console) ne contient `Sportbot|SPORTBOT|cotes réelles|67 %|67 coupons`.
- [ ] Implémenter ; `site.stats` sans taux inventé ; `legal.company` « Kôrô Kalkul (raison sociale à compléter) ».
- [ ] Tests verts, commit.

### Task 3: Noms des produits

**Files:** Modify `src/lib/dailyCombos.js`, `src/pages/Dashboard.jsx`, `src/components/LaMontanteCard.jsx`, `src/pages/History.jsx`, `src/pages/Presentation.jsx` ; ajouter `displayLabel(label: string) => string` dans `src/lib/marketLabels.js` (anciens libellés → nouveaux, pour l'historique) ; mettre à jour `tests/dailyCombos.test.mjs`, `tests/montante.test.mjs`, `tests/wave5.test.mjs`.

- [ ] Test : `displayLabel('SAFE DUO') === 'Duo Kôrô'`, `displayLabel('ÉQUILIBRE TRIO') === 'Trio Kôrô'`, `displayLabel('VALUE PICK') === 'Pari Valeur'`, `displayLabel('LA MONTANTE') === "L'Escalier"`, `displayLabel('autre') === 'autre'` ; les familles de `dailyCombos` ont les nouveaux libellés et les mêmes ids.
- [ ] Implémenter, appliquer `displayLabel` à l'affichage des combinés et de l'historique.
- [ ] Suite complète + `npm run build` verts, commit.

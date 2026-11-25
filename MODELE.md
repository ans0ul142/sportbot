# Le moteur de prédiction

Implémentation : `src/lib/prediction.js` — fonctions pures, aucune dépendance,
aucun appel réseau. Mêmes entrées → mêmes sorties.

## 1. Buts attendus (λ)

Chaque équipe reçoit un couple **attaque / défense**, mélange de réalisations
réelles et de qualités de création :

```
attaque  = 0,6 × buts marqués   + 0,4 × xG     (0,6/0,4 si xG connu, sinon buts seuls)
défense  = 0,6 × buts encaissés + 0,4 × xGA
```

Puis, à la Dixon-Coles :

```
λ_domicile = 1,35 × ( (attaque_dom / 1,35) × (défense_ext / 1,35) )^0,82 × 1,10
λ_extérieur= 1,35 × ( (attaque_ext / 1,35) × (défense_dom / 1,35) )^0,82 × 0,96
```

- **1,35** = moyenne de buts par équipe et par match (référence grands championnats).
- **1,10 / 0,96** = avantage du terrain.
- **exposant 0,82** = régression vers la moyenne (*shrinkage*). Sans elle, un favori
  cumule « bonne attaque × mauvaise défense adverse » et le modèle sort des
  probabilités irréalistes (> 80 %). C'est exactement le type de correction
  qu'appliquent les modèles de bookmakers.

Puis les facteurs contextuels, multiplicatifs, sont appliqués :

| Facteur | Effet |
|---|---|
| 1 titulaire absent | attaque × 0,93 · défense × 1,05 |
| Plusieurs titulaires absents | attaque × 0,85 · défense × 1,13 |
| Derby | buts × 0,96 · fautes × 1,13 · cartons × 1,12 |
| Match décisif | buts × 0,97 · fautes × 1,08 · cartons × 1,06 |

## 2. Probabilités de score

Matrice de Poisson bivariée `P(i, j)` pour `i, j ∈ [0, 10]`, corrigée par
**Dixon-Coles** (ρ = −0,11) sur les petits scores :

```
P(i,j) = τ(i,j) × Poisson(i | λ_dom) × Poisson(j | λ_ext)
τ(0,0) = 1 − λ_dom·λ_ext·ρ     τ(1,1) = 1 − ρ
τ(0,1) = 1 + λ_dom·ρ           τ(1,0) = 1 + λ_ext·ρ
```

La matrice est ensuite normalisée à 1, puis on en déduit :

- **1N2** : somme des cases sous / sur / dans la diagonale ;
- **Double chance** : `1X = 1 + N`, `12 = 1 + 2`, `X2 = N + 2` ;
- **Over/Under** : somme des cases dont le total de buts dépasse la ligne ;
- **BTTS** : somme des cases où `i > 0` **et** `j > 0` ;
- **Scores exacts** : les 5 cases les plus probables.

## 3. Mi-temps

Les deux périodes sont modélisées comme deux lois de Poisson indépendantes :

```
λ_1re = λ_total × part_1re      λ_2e = λ_total × (1 − part_1re)
part_1re = 0,46  (0,43 en derby, 0,44 en match décisif)
```

D'où `P(1re > 2e)`, `P(2e > 1re)` et `P(égalité)`.

## 4. Marchés de volume

Les comptages réels (fautes, tirs, corners, cartons) sont **sur-dispersés** :
leur variance dépasse leur moyenne. On utilise donc une **binomiale négative**
de paramètre de dispersion `φ` plutôt que Poisson.

```
μ_fautes = (fautes_dom + fautes_ext) × enjeu × arbitre        φ = 1,28
μ_tirs   = Σ tirs_i × (attaque_i / 1,35)^0,55                 φ = 1,20
μ_corners= Σ corners_i × (attaque_i / 1,35)^0,50              φ = 1,12
μ_cartons= μ_fautes × 0,165 × arbitre_cartons × enjeu         φ = 1,15
```

- **Arbitre** : faible → fautes × 0,92 · cartons × 0,80 ; sévère → fautes × 1,09 · cartons × 1,24.
- **Tirs cadrés** : 34 % des tirs (37 % si xG connu, équipes plus structurées).
- **Carton rouge** : probabilité indépendante `0,055 × profil arbitre × (1,45 en derby)`,
  exclue du total de jaunes.

Les lignes proposées sont **adaptatives** : trois paliers « x.5 » autour de la
moyenne projetée (pour les buts, les paliers demandés 1,5 / 2,5 / 3,5 sont
conservés ; 8,5 / 9,5 / 10,5 pour les corners ; 3,5 / 4,5 / 5,5 pour les cartons).

## 5. Indice de confiance

```
confiance = 38 + 30 × complétude + 18 × |p − 0,5| × 2 − pénalité_variance
```

- **complétude** : part des champs statistiques renseignés (0 → 1) ;
- **|p − 0,5|** : une probabilité proche de 50 % est, par nature, moins « sûre » ;
- **pénalité de variance** : buts 0 · tirs 8 · fautes 10 · corners 12 · mi-temps 12 · cartons 16.

Résultat borné à `[20, 90]`, avec trois niveaux : **Élevée** (≥ 70),
**Moyenne** (55-69), **Faible** (< 55).

## 6. Choix assumés

- **Aucun appel réseau** pour les probabilités : le calcul est local, reproductible,
  et fonctionne hors ligne. Une clé API LLM sert uniquement à rédiger le commentaire.
- **Pas de données de blessures nominatives** : les absences sont un forfait
  (0 / 1 / plusieurs titulaires), sans distinction de poste.
- **Pas de marché des cotes** : le modèle produit des probabilités, pas des cotes.
  Pour comparer au marché, convertissez la cote en probabilité implicite
  (`1 / cote`) et retirez la marge.
- **Assumption d'indépendance** entre les buts des deux équipes : discutable en fin
  de match, c'est la limite principale du modèle de Poisson.

## 7. Inversion des cotes (générateur de pronos)

Le générateur de la page `/dashboard/pronos` ne dispose pas des statistiques
détaillées : il part des **cotes 1X2 du marché** et retrouve les λ compatibles.

1. On convertit les cotes en probabilités implicites et on retire la marge
   (`p_i = (1/cote_i) / Σ(1/cote)`).
2. On cherche, sur une grille `λ_dom × λ_ext ∈ [0,2 ; 3,6]` (pas de 0,1), le couple
   qui minimise `Σ (P_modèle(i) − p_i)²`.
3. Le modèle de Poisson reprend ensuite la main pour produire tous les marchés.

Autrement dit : le marché donne le niveau, le modèle donne la structure
(répartition des scores, Over/Under, BTTS).

Le générateur choisit ensuite, par match, la sélection dont la **cote équitable**
(`1 / probabilité`) est la plus proche d'une cible de profil :

| Profil | Sélections | Probabilité minimale | Cote cible par pari |
|---|---|---|---|
| Prudent | 2 | 68 % | 1,35 |
| Équilibré | 3 | 55 % | 1,70 |
| Audacieux | 4 | 42 % | 2,10 |

Un seul pari par match, pour éviter les corrélations.

---

## 8. Comment ajuster

| Réglage | Où |
|---|---|
| Moyenne de buts de la ligue | `LEAGUE_AVG_GOALS` |
| Force du shrinkage | `SHRINK` (0,82) |
| Avantage du terrain | `HOME_ADV` / `AWAY_ADV` |
| Impact des absences | constante `ABSENCES` |
| Impact de l'arbitre / de l'enjeu | constantes `REFEREE` / `INTENSITY` |
| Sur-dispersion des marchés | 3ᵉ argument de `overUnder(...)` |

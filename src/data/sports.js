/**
 * ============================================================================
 *  CATALOGUE DES SPORTS — source unique de vérité pour le multi-sport
 * ============================================================================
 *  Chaque sport déclare :
 *    - son identité visuelle (emoji, couleur d'accent, nom court) ;
 *    - les marchés statistiques qu'on y analyse (`markets`), avec un `kind`
 *      générique qui sert aux filtres et à la construction des combinés :
 *      winner | handicap | total | teamTotal | both | exact | period ;
 *    - les indicateurs mis en avant dans l'interface (`highlights`).
 *
 *  Les matchs (src/data/matches.js), les combinés (src/data/combos.js) et les
 *  compétitions (src/data/leagues.js) référencent ces identifiants.
 * ============================================================================
 */

export const SPORTS = [
  {
    id: 'football',
    name: 'Football',
    short: 'Foot',
    emoji: '⚽',
    accent: '#2ECC71',
    participants: 'équipes',
    scoreUnit: 'buts',
    totalComboLabel: 'BUTS MATCH',
    markets: [
      { key: '1x2', label: '1X2', kind: 'winner' },
      { key: 'double-chance', label: 'Double chance', kind: 'winner' },
      { key: 'ou25', label: 'Over/Under 2.5 buts', kind: 'total' },
      { key: 'btts', label: 'Les deux équipes marquent', kind: 'both' },
      { key: 'handicap', label: 'Handicap', kind: 'handicap' },
      { key: 'score-exact', label: 'Score exact', kind: 'exact' },
      { key: 'mt-fin', label: 'Mi-temps / Fin', kind: 'period' },
    ],
    highlights: ['xG / xGA', 'Buts attendus (Poisson)', 'Forme des 5 derniers matchs', 'Corners & cartons'],
  },
  {
    id: 'basketball',
    name: 'Basketball',
    short: 'Basket',
    emoji: '🏀',
    accent: '#FB923C',
    participants: 'équipes',
    scoreUnit: 'points',
    totalComboLabel: 'POINTS MATCH',
    markets: [
      { key: 'moneyline', label: 'Vainqueur (moneyline)', kind: 'winner' },
      { key: 'handicap-points', label: 'Handicap points', kind: 'handicap' },
      { key: 'total-points', label: 'Total points', kind: 'total' },
      { key: 'total-equipe', label: 'Total points équipe', kind: 'teamTotal' },
      { key: 'mi-temps', label: 'Vainqueur 1re mi-temps', kind: 'period' },
      { key: 'ecart-exact', label: 'Écart exact', kind: 'exact' },
    ],
    highlights: ['Rythme de jeu (pace)', 'Efficacité offensive', 'Rebonds & pertes de balle', 'Back-to-back'],
  },
  {
    id: 'volleyball',
    name: 'Volleyball',
    short: 'Volley',
    emoji: '🏐',
    accent: '#38BDF8',
    participants: 'équipes',
    scoreUnit: 'sets',
    totalComboLabel: 'SETS MATCH',
    markets: [
      { key: 'winner', label: 'Vainqueur du match', kind: 'winner' },
      { key: 'handicap-sets', label: 'Handicap sets', kind: 'handicap' },
      { key: 'total-sets', label: 'Total sets', kind: 'total' },
      { key: 'score-sets', label: 'Score exact en sets', kind: 'exact' },
      { key: 'total-points', label: 'Total points', kind: 'total' },
      { key: 'premier-set', label: 'Vainqueur du 1er set', kind: 'period' },
    ],
    highlights: ['Efficacité au service', 'Réception & side-out', 'Blocs gagnants', 'Rotation des passeurs'],
  },
  {
    id: 'tennis',
    name: 'Tennis',
    short: 'Tennis',
    emoji: '🎾',
    accent: '#F2B01E',
    participants: 'joueurs',
    scoreUnit: 'jeux',
    totalComboLabel: 'JEUX MATCH',
    markets: [
      { key: 'winner', label: 'Vainqueur du match', kind: 'winner' },
      { key: 'handicap-sets', label: 'Handicap sets', kind: 'handicap' },
      { key: 'total-games', label: 'Total jeux', kind: 'total' },
      { key: 'score-sets', label: 'Score exact en sets', kind: 'exact' },
      { key: 'tie-break', label: 'Tie-break dans le match', kind: 'period' },
      { key: 'premier-set', label: 'Vainqueur du 1er set', kind: 'period' },
    ],
    highlights: ['Service & % de 1re balle', 'Retour de service', 'Endurance sur 3 sets', 'Surface du tournoi'],
  },
  {
    id: 'hockey',
    name: 'Hockey sur glace',
    short: 'Hockey',
    emoji: '🏒',
    accent: '#7C8CF8',
    participants: 'équipes',
    scoreUnit: 'buts',
    totalComboLabel: 'BUTS MATCH',
    markets: [
      { key: '1x2', label: '1X2 (temps réglementaire)', kind: 'winner' },
      { key: 'handicap-buts', label: 'Handicap buts', kind: 'handicap' },
      { key: 'total-buts', label: 'Total buts', kind: 'total' },
      { key: 'btts', label: 'Les deux équipes marquent', kind: 'both' },
      { key: 'score-exact', label: 'Score exact', kind: 'exact' },
      { key: 'periode', label: 'Vainqueur d’une période', kind: 'period' },
    ],
    highlights: ['Tirs au but (shots)', 'Power-play', 'Gardien titulaire', 'Déplacements & fatigue'],
  },
]

export const SPORT_IDS = SPORTS.map((s) => s.id)
export const DEFAULT_SPORT = 'football'

export const sportById = (id) => SPORTS.find((s) => s.id === id) || null

export const sportName = (id) => sportById(id)?.name || 'Multi-sport'

export const sportEmoji = (id) => sportById(id)?.emoji || '🏆'

export const sportAccent = (id) => sportById(id)?.accent || '#E53935'

export const isKnownSport = (id) => SPORTS.some((s) => s.id === id)

/** Libellé du 13e combiné (« BUTS MATCH », « POINTS MATCH »…) selon le sport. */
export const totalComboLabel = (id) => sportById(id)?.totalComboLabel || 'TOTAL MATCH'

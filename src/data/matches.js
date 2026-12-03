/**
 * Matchs du jour — données de démonstration réalistes, 5 sports.
 *
 * Chaque match expose :
 *   - `sport`     : identifiant de src/data/sports.js
 *   - `leagueId`  : identifiant de src/data/leagues.js
 *   - `markets`   : marchés statistiques disponibles, avec une probabilité
 *                   estimée (`probability`) et un `kind` générique
 *                   (winner | handicap | total | teamTotal | both | exact | period)
 *
 * Les matchs de football conservent leur objet `odds` d'origine (exploité par
 * l'analyseur et le générateur de combinés), les autres sports n'utilisent que
 * la liste `markets`.
 *
 * status : 'upcoming' | 'live' | 'finished'
 */
import { SPORT_IDS } from './sports.js'

/** Probabilité « juste » approchée à partir d'une cote (marge ~6 %). */
const fairProb = (odds) =>
  Number(Math.min(0.94, Math.max(0.05, 0.94 / Number(odds))).toFixed(3))

/** Marchés dérivés des cotes 1X2 / O-U / BTTS d'un match de football. */
function footballMarkets(match) {
  const { home, away, odds } = match
  const pHome = fairProb(odds.home)
  const pDraw = fairProb(odds.draw)
  const pAway = fairProb(odds.away)
  const pOver = fairProb(odds.over25)
  const pBtts = fairProb(odds.btts)
  const doubleChance = Number(Math.min(0.95, pHome + pDraw).toFixed(3))

  return [
    { market: '1X2', selection: home, odds: odds.home, probability: pHome, kind: 'winner' },
    { market: '1X2', selection: 'Match nul', odds: odds.draw, probability: pDraw, kind: 'winner' },
    { market: '1X2', selection: away, odds: odds.away, probability: pAway, kind: 'winner' },
    { market: 'Over/Under 2.5', selection: '+2,5 buts', odds: odds.over25, probability: pOver, kind: 'total' },
    { market: 'Les deux équipes marquent', selection: 'Oui', odds: odds.btts, probability: pBtts, kind: 'both' },
    {
      market: 'Double chance',
      selection: `1X — ${home} ou nul`,
      odds: Number(Math.max(1.02, 0.94 / doubleChance).toFixed(2)),
      probability: doubleChance,
      kind: 'winner',
    },
  ]
}

/* ============================================================== FOOTBALL */

const FOOTBALL_RAW = [
  {
    id: 'm1',
    leagueId: 'epl',
    home: 'Arsenal',
    away: 'Brentford',
    kickoff: '21:00',
    status: 'upcoming',
    form: { home: 'VVNVV', away: 'NVDVN' },
    odds: { home: 1.45, draw: 4.6, away: 6.5, over25: 1.72, btts: 1.85 },
    aiEdge: 6.4,
  },
  {
    id: 'm2',
    leagueId: 'liga',
    home: 'Real Madrid',
    away: 'Sevilla',
    kickoff: '22:00',
    status: 'upcoming',
    form: { home: 'VVVNV', away: 'DNVDD' },
    odds: { home: 1.38, draw: 5.1, away: 7.2, over25: 1.65, btts: 1.9 },
    aiEdge: 7.8,
  },
  {
    id: 'm3',
    leagueId: 'bundesliga',
    home: 'Bayern Munich',
    away: 'Dortmund',
    kickoff: '19:30',
    status: 'live',
    minute: 63,
    score: { home: 2, away: 1 },
    stats: { possession: [58, 42], shots: [14, 8], shotsOnTarget: [7, 3], corners: [6, 2] },
    form: { home: 'VVVVN', away: 'VNVVD' },
    odds: { home: 1.55, draw: 4.2, away: 5.4, over25: 1.4, btts: 1.55 },
    aiEdge: 9.1,
  },
  {
    id: 'm4',
    leagueId: 'seriea',
    home: 'Inter Milan',
    away: 'Roma',
    kickoff: '20:45',
    status: 'upcoming',
    form: { home: 'VVNVV', away: 'NVVDV' },
    odds: { home: 1.82, draw: 3.6, away: 4.4, over25: 1.88, btts: 1.78 },
    aiEdge: 4.2,
  },
  {
    id: 'm5',
    leagueId: 'ligue1',
    home: 'Paris SG',
    away: 'Lyon',
    kickoff: '20:45',
    status: 'upcoming',
    form: { home: 'VVVVV', away: 'DNVNV' },
    odds: { home: 1.32, draw: 5.4, away: 8.5, over25: 1.58, btts: 2.0 },
    aiEdge: 8.6,
  },
  {
    id: 'm6',
    leagueId: 'ucl',
    home: 'Manchester City',
    away: 'Atlético Madrid',
    kickoff: '21:00',
    status: 'live',
    minute: 34,
    score: { home: 1, away: 0 },
    stats: { possession: [64, 36], shots: [9, 4], shotsOnTarget: [4, 1], corners: [5, 1] },
    form: { home: 'VVNVV', away: 'NVVND' },
    odds: { home: 1.7, draw: 3.5, away: 5.2, over25: 2.05, btts: 2.25 },
    aiEdge: 5.5,
  },
  {
    id: 'm7',
    leagueId: 'brasileirao',
    home: 'Flamengo',
    away: 'Palmeiras',
    kickoff: '23:30',
    status: 'upcoming',
    form: { home: 'VNVVD', away: 'VVNDV' },
    odds: { home: 2.1, draw: 3.3, away: 3.5, over25: 2.1, btts: 1.95 },
    aiEdge: 3.1,
  },
  {
    id: 'm8',
    leagueId: 'can',
    home: "Côte d'Ivoire",
    away: 'Sénégal',
    kickoff: '18:00',
    status: 'upcoming',
    form: { home: 'VVNVV', away: 'VVVDN' },
    odds: { home: 2.4, draw: 3.1, away: 3.0, over25: 2.3, btts: 2.1 },
    aiEdge: 2.4,
  },
  {
    id: 'm9',
    leagueId: 'can',
    home: 'Cameroun',
    away: 'Nigeria',
    kickoff: '18:00',
    status: 'finished',
    score: { home: 1, away: 1 },
    form: { home: 'NVVDV', away: 'VNVNV' },
    odds: { home: 2.9, draw: 3.0, away: 2.6, over25: 2.4, btts: 2.0 },
    aiEdge: 1.2,
  },
  {
    id: 'm10',
    leagueId: 'epl',
    home: 'Liverpool',
    away: 'Chelsea',
    kickoff: '17:30',
    status: 'finished',
    score: { home: 3, away: 2 },
    form: { home: 'VVNVV', away: 'VDVNV' },
    odds: { home: 1.9, draw: 3.8, away: 3.9, over25: 1.62, btts: 1.55 },
    aiEdge: 7.0,
  },
  {
    id: 'm11',
    leagueId: 'eredivisie',
    home: 'PSV Eindhoven',
    away: 'Ajax',
    kickoff: '19:00',
    status: 'upcoming',
    form: { home: 'VVVVN', away: 'NVVDD' },
    odds: { home: 1.75, draw: 4.0, away: 4.2, over25: 1.5, btts: 1.6 },
    aiEdge: 6.9,
  },
  {
    id: 'm12',
    leagueId: 'primeira',
    home: 'Benfica',
    away: 'Porto',
    kickoff: '21:15',
    status: 'live',
    minute: 78,
    score: { home: 0, away: 0 },
    stats: { possession: [51, 49], shots: [8, 11], shotsOnTarget: [2, 4], corners: [3, 6] },
    form: { home: 'VNVNV', away: 'VVNVD' },
    odds: { home: 2.3, draw: 3.2, away: 3.2, over25: 2.6, btts: 2.5 },
    aiEdge: 1.8,
  },
  {
    id: 'm13',
    leagueId: 'ligamx',
    home: 'America',
    away: 'Monterrey',
    kickoff: '02:00',
    status: 'upcoming',
    form: { home: 'VVNVD', away: 'NVVDV' },
    odds: { home: 2.05, draw: 3.4, away: 3.6, over25: 2.0, btts: 1.85 },
    aiEdge: 3.6,
  },
  {
    id: 'm14',
    leagueId: 'mls',
    home: 'Inter Miami',
    away: 'Orlando City',
    kickoff: '01:00',
    status: 'upcoming',
    form: { home: 'NVNVN', away: 'DNVDV' },
    odds: { home: 2.2, draw: 3.5, away: 3.1, over25: 1.7, btts: 1.65 },
    aiEdge: 4.8,
  },
  {
    id: 'm15',
    leagueId: 'seriea',
    home: 'Juventus',
    away: 'Napoli',
    kickoff: '18:00',
    status: 'upcoming',
    form: { home: 'NVVND', away: 'VVNVV' },
    odds: { home: 2.45, draw: 3.1, away: 3.0, over25: 2.2, btts: 2.0 },
    aiEdge: 2.9,
  },
]

/* ============================================================ BASKETBALL */

const BASKETBALL = [
  {
    id: 'b1',
    sport: 'basketball',
    leagueId: 'nba',
    home: 'Boston Celtics',
    away: 'New York Knicks',
    kickoff: '20:00',
    status: 'upcoming',
    form: { home: 'VVVNV', away: 'VNVVD' },
    aiEdge: 5.4,
    markets: [
      { market: 'Vainqueur (moneyline)', selection: 'Boston Celtics', odds: 1.34, probability: 0.7, kind: 'winner' },
      { market: 'Handicap points', selection: 'Boston -4,5', odds: 1.9, probability: 0.52, kind: 'handicap' },
      { market: 'Total points', selection: 'Plus de 218,5 pts', odds: 1.86, probability: 0.53, kind: 'total' },
      { market: 'Total points équipe', selection: 'Boston plus de 112,5 pts', odds: 1.92, probability: 0.51, kind: 'teamTotal' },
      { market: 'Vainqueur 1re mi-temps', selection: 'Boston mène à la pause', odds: 1.8, probability: 0.56, kind: 'period' },
      { market: 'Écart exact', selection: 'Boston de 5 à 9 pts', odds: 4.3, probability: 0.21, kind: 'exact' },
    ],
  },
  {
    id: 'b2',
    sport: 'basketball',
    leagueId: 'nba',
    home: 'Denver Nuggets',
    away: 'Golden State Warriors',
    kickoff: '21:30',
    status: 'upcoming',
    form: { home: 'VVNVV', away: 'NVVDV' },
    aiEdge: 4.1,
    markets: [
      { market: 'Vainqueur (moneyline)', selection: 'Denver Nuggets', odds: 1.5, probability: 0.62, kind: 'winner' },
      { market: 'Handicap points', selection: 'Denver -1,5', odds: 1.9, probability: 0.52, kind: 'handicap' },
      { market: 'Total points', selection: 'Plus de 226,5 pts', odds: 1.88, probability: 0.53, kind: 'total' },
      { market: 'Total points équipe', selection: 'Denver plus de 117,5 pts', odds: 1.95, probability: 0.5, kind: 'teamTotal' },
      { market: 'Vainqueur 1re mi-temps', selection: 'Denver mène à la pause', odds: 1.85, probability: 0.54, kind: 'period' },
      { market: 'Écart exact', selection: 'Golden State de 1 à 4 pts', odds: 5.2, probability: 0.17, kind: 'exact' },
    ],
  },
  {
    id: 'b3',
    sport: 'basketball',
    leagueId: 'nba',
    home: 'Milwaukee Bucks',
    away: 'Miami Heat',
    kickoff: '23:00',
    status: 'upcoming',
    form: { home: 'NVNVV', away: 'VVNDV' },
    aiEdge: 3.2,
    markets: [
      { market: 'Vainqueur (moneyline)', selection: 'Milwaukee Bucks', odds: 1.62, probability: 0.58, kind: 'winner' },
      { market: 'Handicap points', selection: 'Milwaukee -2,5', odds: 1.95, probability: 0.51, kind: 'handicap' },
      { market: 'Total points', selection: 'Moins de 221,5 pts', odds: 1.9, probability: 0.52, kind: 'total' },
      { market: 'Total points équipe', selection: 'Miami plus de 105,5 pts', odds: 1.88, probability: 0.53, kind: 'teamTotal' },
      { market: 'Vainqueur 1re mi-temps', selection: 'Miami mène à la pause', odds: 2.05, probability: 0.48, kind: 'period' },
      { market: 'Écart exact', selection: 'Milwaukee de 1 à 4 pts', odds: 4.6, probability: 0.19, kind: 'exact' },
    ],
  },
  {
    id: 'b4',
    sport: 'basketball',
    leagueId: 'euroligue',
    home: 'Real Madrid Basket',
    away: 'Panathinaïkos',
    kickoff: '20:45',
    status: 'upcoming',
    form: { home: 'VVNVV', away: 'VNVNV' },
    aiEdge: 2.6,
    markets: [
      { market: 'Vainqueur (moneyline)', selection: 'Real Madrid Basket', odds: 1.72, probability: 0.55, kind: 'winner' },
      { market: 'Handicap points', selection: 'Panathinaïkos +3,5', odds: 1.86, probability: 0.53, kind: 'handicap' },
      { market: 'Total points', selection: 'Plus de 159,5 pts', odds: 1.9, probability: 0.52, kind: 'total' },
      { market: 'Total points équipe', selection: 'Panathinaïkos plus de 78,5 pts', odds: 1.95, probability: 0.5, kind: 'teamTotal' },
      { market: 'Vainqueur 1re mi-temps', selection: 'Real mène à la pause', odds: 1.95, probability: 0.51, kind: 'period' },
      { market: 'Écart exact', selection: 'Real de 1 à 4 pts', odds: 4.8, probability: 0.18, kind: 'exact' },
    ],
  },
  {
    id: 'b5',
    sport: 'basketball',
    leagueId: 'euroligue',
    home: 'AS Monaco',
    away: 'Fenerbahçe',
    kickoff: '19:30',
    status: 'upcoming',
    form: { home: 'NVVDV', away: 'VVVNV' },
    aiEdge: 3.8,
    markets: [
      { market: 'Vainqueur (moneyline)', selection: 'Fenerbahçe', odds: 1.65, probability: 0.57, kind: 'winner' },
      { market: 'Handicap points', selection: 'Fenerbahçe -2,5', odds: 1.92, probability: 0.52, kind: 'handicap' },
      { market: 'Total points', selection: 'Moins de 162,5 pts', odds: 1.88, probability: 0.53, kind: 'total' },
      { market: 'Total points équipe', selection: 'Monaco plus de 76,5 pts', odds: 1.9, probability: 0.52, kind: 'teamTotal' },
      { market: 'Vainqueur 1re mi-temps', selection: 'Fenerbahçe mène à la pause', odds: 2.0, probability: 0.49, kind: 'period' },
      { market: 'Écart exact', selection: 'Fenerbahçe de 5 à 9 pts', odds: 4.4, probability: 0.2, kind: 'exact' },
    ],
  },
  {
    id: 'b6',
    sport: 'basketball',
    leagueId: 'betclic',
    home: 'ASVEL',
    away: 'Paris Basketball',
    kickoff: '18:30',
    status: 'upcoming',
    form: { home: 'NVNVD', away: 'VVVVN' },
    aiEdge: 4.9,
    markets: [
      { market: 'Vainqueur (moneyline)', selection: 'Paris Basketball', odds: 1.48, probability: 0.63, kind: 'winner' },
      { market: 'Handicap points', selection: 'Paris -4,5', odds: 1.9, probability: 0.52, kind: 'handicap' },
      { market: 'Total points', selection: 'Plus de 168,5 pts', odds: 1.92, probability: 0.51, kind: 'total' },
      { market: 'Total points équipe', selection: 'Paris plus de 88,5 pts', odds: 1.9, probability: 0.52, kind: 'teamTotal' },
      { market: 'Vainqueur 1re mi-temps', selection: 'Paris mène à la pause', odds: 1.78, probability: 0.56, kind: 'period' },
      { market: 'Écart exact', selection: 'Paris de 5 à 9 pts', odds: 4.5, probability: 0.2, kind: 'exact' },
    ],
  },
]

/* ============================================================== VOLLEYBALL */

const VOLLEYBALL = [
  {
    id: 'v1',
    sport: 'volleyball',
    leagueId: 'ligue-a',
    home: 'Tours VB',
    away: 'Chaumont VB',
    kickoff: '20:00',
    status: 'upcoming',
    form: { home: 'VVVVN', away: 'NVNVV' },
    aiEdge: 4.4,
    markets: [
      { market: 'Vainqueur du match', selection: 'Tours VB', odds: 1.55, probability: 0.61, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Tours -1,5 sets', odds: 2.1, probability: 0.47, kind: 'handicap' },
      { market: 'Total sets', selection: 'Plus de 3,5 sets', odds: 1.72, probability: 0.55, kind: 'total' },
      { market: 'Total points', selection: 'Plus de 172,5 pts', odds: 1.85, probability: 0.53, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Tours 3-1', odds: 3.6, probability: 0.26, kind: 'exact' },
      { market: 'Vainqueur du 1er set', selection: 'Tours VB', odds: 1.8, probability: 0.55, kind: 'period' },
    ],
  },
  {
    id: 'v2',
    sport: 'volleyball',
    leagueId: 'superlega',
    home: 'Itas Trentino',
    away: 'Sir Safety Perugia',
    kickoff: '20:30',
    status: 'upcoming',
    form: { home: 'VVVNV', away: 'VVVVV' },
    aiEdge: 3.7,
    markets: [
      { market: 'Vainqueur du match', selection: 'Sir Safety Perugia', odds: 1.62, probability: 0.59, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Perugia -1,5 sets', odds: 2.05, probability: 0.48, kind: 'handicap' },
      { market: 'Total sets', selection: 'Moins de 4,5 sets', odds: 1.45, probability: 0.66, kind: 'total' },
      { market: 'Total points', selection: 'Moins de 178,5 pts', odds: 1.9, probability: 0.52, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Perugia 3-2', odds: 4.8, probability: 0.19, kind: 'exact' },
      { market: 'Vainqueur du 1er set', selection: 'Perugia', odds: 1.75, probability: 0.56, kind: 'period' },
    ],
  },
  {
    id: 'v3',
    sport: 'volleyball',
    leagueId: 'plusliga',
    home: 'ZAKSA Kędzierzyn',
    away: 'Jastrzębski Węgiel',
    kickoff: '18:00',
    status: 'upcoming',
    form: { home: 'NVVVN', away: 'VVNVN' },
    aiEdge: 2.8,
    markets: [
      { market: 'Vainqueur du match', selection: 'ZAKSA Kędzierzyn', odds: 1.85, probability: 0.52, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Jastrzębski +1,5 sets', odds: 1.7, probability: 0.56, kind: 'handicap' },
      { market: 'Total sets', selection: 'Plus de 3,5 sets', odds: 1.6, probability: 0.6, kind: 'total' },
      { market: 'Total points', selection: 'Plus de 168,5 pts', odds: 1.88, probability: 0.53, kind: 'total' },
      { market: 'Score exact en sets', selection: 'ZAKSA 3-2', odds: 4.6, probability: 0.2, kind: 'exact' },
      { market: 'Vainqueur du 1er set', selection: 'Jastrzębski', odds: 1.9, probability: 0.51, kind: 'period' },
    ],
  },
  {
    id: 'v4',
    sport: 'volleyball',
    leagueId: 'cev',
    home: 'Civitanova',
    away: 'Halkbank Ankara',
    kickoff: '19:00',
    status: 'upcoming',
    form: { home: 'VVNVN', away: 'NVNVV' },
    aiEdge: 2.2,
    markets: [
      { market: 'Vainqueur du match', selection: 'Civitanova', odds: 1.9, probability: 0.51, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Civitanova +1,5 sets', odds: 1.55, probability: 0.61, kind: 'handicap' },
      { market: 'Total sets', selection: 'Moins de 4,5 sets', odds: 1.52, probability: 0.62, kind: 'total' },
      { market: 'Total points', selection: 'Moins de 165,5 pts', odds: 1.86, probability: 0.53, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Civitanova 3-0', odds: 5.5, probability: 0.16, kind: 'exact' },
      { market: 'Vainqueur du 1er set', selection: 'Civitanova', odds: 1.95, probability: 0.5, kind: 'period' },
    ],
  },
  {
    id: 'v5',
    sport: 'volleyball',
    leagueId: 'ligue-a',
    home: 'Nantes Rezé',
    away: 'Montpellier VB',
    kickoff: '19:00',
    status: 'upcoming',
    form: { home: 'NVNVD', away: 'VVVNV' },
    aiEdge: 4.1,
    markets: [
      { market: 'Vainqueur du match', selection: 'Montpellier VB', odds: 1.45, probability: 0.66, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Montpellier -1,5 sets', odds: 1.95, probability: 0.51, kind: 'handicap' },
      { market: 'Total sets', selection: 'Moins de 3,5 sets', odds: 1.8, probability: 0.55, kind: 'total' },
      { market: 'Total points', selection: 'Moins de 158,5 pts', odds: 1.92, probability: 0.51, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Montpellier 3-0', odds: 4.2, probability: 0.22, kind: 'exact' },
      { market: 'Vainqueur du 1er set', selection: 'Montpellier', odds: 1.7, probability: 0.57, kind: 'period' },
    ],
  },
]

/* ================================================================== TENNIS */

const TENNIS = [
  {
    id: 't1',
    sport: 'tennis',
    leagueId: 'atp1000',
    home: 'Jannik Sinner',
    away: 'Carlos Alcaraz',
    kickoff: '14:00',
    status: 'upcoming',
    form: { home: 'VVVVV', away: 'VVVNV' },
    aiEdge: 6.2,
    markets: [
      { market: 'Vainqueur du match', selection: 'Jannik Sinner', odds: 1.36, probability: 0.7, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Sinner -1,5 sets', odds: 1.9, probability: 0.52, kind: 'handicap' },
      { market: 'Total jeux', selection: 'Plus de 22,5 jeux', odds: 1.85, probability: 0.53, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Sinner 2-0', odds: 2.4, probability: 0.4, kind: 'exact' },
      { market: 'Tie-break dans le match', selection: 'Oui', odds: 2.1, probability: 0.46, kind: 'period' },
      { market: 'Vainqueur du 1er set', selection: 'Jannik Sinner', odds: 1.6, probability: 0.59, kind: 'period' },
    ],
  },
  {
    id: 't2',
    sport: 'tennis',
    leagueId: 'atp1000',
    home: 'Alexander Zverev',
    away: 'Daniil Medvedev',
    kickoff: '16:30',
    status: 'upcoming',
    form: { home: 'VNVNV', away: 'VVNVN' },
    aiEdge: 3.4,
    markets: [
      { market: 'Vainqueur du match', selection: 'Daniil Medvedev', odds: 1.72, probability: 0.55, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Medvedev +1,5 sets', odds: 1.45, probability: 0.66, kind: 'handicap' },
      { market: 'Total jeux', selection: 'Plus de 23,5 jeux', odds: 1.95, probability: 0.5, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Medvedev 2-1', odds: 3.8, probability: 0.25, kind: 'exact' },
      { market: 'Tie-break dans le match', selection: 'Oui', odds: 1.95, probability: 0.51, kind: 'period' },
      { market: 'Vainqueur du 1er set', selection: 'Alexander Zverev', odds: 1.9, probability: 0.52, kind: 'period' },
    ],
  },
  {
    id: 't3',
    sport: 'tennis',
    leagueId: 'wta1000',
    home: 'Iga Świątek',
    away: 'Aryna Sabalenka',
    kickoff: '13:00',
    status: 'upcoming',
    form: { home: 'VVVVN', away: 'VVVNV' },
    aiEdge: 5.1,
    markets: [
      { market: 'Vainqueur du match', selection: 'Iga Świątek', odds: 1.42, probability: 0.66, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Świątek -1,5 sets', odds: 1.85, probability: 0.53, kind: 'handicap' },
      { market: 'Total jeux', selection: 'Moins de 21,5 jeux', odds: 1.9, probability: 0.52, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Świątek 2-0', odds: 2.3, probability: 0.42, kind: 'exact' },
      { market: 'Tie-break dans le match', selection: 'Non', odds: 1.85, probability: 0.54, kind: 'period' },
      { market: 'Vainqueur du 1er set', selection: 'Iga Świątek', odds: 1.55, probability: 0.61, kind: 'period' },
    ],
  },
  {
    id: 't4',
    sport: 'tennis',
    leagueId: 'atp500',
    home: 'Holger Rune',
    away: 'Casper Ruud',
    kickoff: '11:00',
    status: 'upcoming',
    form: { home: 'NVNVV', away: 'VVNVD' },
    aiEdge: 3.0,
    markets: [
      { market: 'Vainqueur du match', selection: 'Casper Ruud', odds: 1.58, probability: 0.6, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Rune +1,5 sets', odds: 1.5, probability: 0.63, kind: 'handicap' },
      { market: 'Total jeux', selection: 'Plus de 22,5 jeux', odds: 1.88, probability: 0.53, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Ruud 2-0', odds: 2.7, probability: 0.36, kind: 'exact' },
      { market: 'Tie-break dans le match', selection: 'Oui', odds: 2.05, probability: 0.48, kind: 'period' },
      { market: 'Vainqueur du 1er set', selection: 'Holger Rune', odds: 2.0, probability: 0.49, kind: 'period' },
    ],
  },
  {
    id: 't5',
    sport: 'tennis',
    leagueId: 'wta1000',
    home: 'Coco Gauff',
    away: 'Elena Rybakina',
    kickoff: '15:00',
    status: 'upcoming',
    form: { home: 'VVNVN', away: 'VNVNV' },
    aiEdge: 2.7,
    markets: [
      { market: 'Vainqueur du match', selection: 'Elena Rybakina', odds: 1.66, probability: 0.57, kind: 'winner' },
      { market: 'Handicap sets', selection: 'Gauff +1,5 sets', odds: 1.38, probability: 0.69, kind: 'handicap' },
      { market: 'Total jeux', selection: 'Plus de 21,5 jeux', odds: 1.92, probability: 0.51, kind: 'total' },
      { market: 'Score exact en sets', selection: 'Rybakina 2-1', odds: 3.4, probability: 0.28, kind: 'exact' },
      { market: 'Tie-break dans le match', selection: 'Oui', odds: 1.9, probability: 0.52, kind: 'period' },
      { market: 'Vainqueur du 1er set', selection: 'Elena Rybakina', odds: 1.75, probability: 0.56, kind: 'period' },
    ],
  },
]

/* ================================================================== HOCKEY */

const HOCKEY = [
  {
    id: 'h1',
    sport: 'hockey',
    leagueId: 'nhl',
    home: 'Boston Bruins',
    away: 'Toronto Maple Leafs',
    kickoff: '01:00',
    status: 'upcoming',
    form: { home: 'VVNVV', away: 'NVNVV' },
    aiEdge: 4.6,
    markets: [
      { market: '1X2 (temps réglementaire)', selection: 'Boston Bruins', odds: 1.85, probability: 0.52, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Match nul', odds: 4.2, probability: 0.22, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Toronto Maple Leafs', odds: 3.3, probability: 0.26, kind: 'winner' },
      { market: 'Handicap buts', selection: 'Bruins -1,5', odds: 2.6, probability: 0.35, kind: 'handicap' },
      { market: 'Total buts', selection: 'Plus de 5,5 buts', odds: 1.8, probability: 0.55, kind: 'total' },
      { market: 'Les deux équipes marquent', selection: 'Oui', odds: 1.42, probability: 0.66, kind: 'both' },
      { market: 'Score exact', selection: '3-2 Bruins', odds: 9.5, probability: 0.1, kind: 'exact' },
      { market: 'Vainqueur d’une période', selection: 'Bruins mènent après la 1re période', odds: 1.95, probability: 0.49, kind: 'period' },
    ],
  },
  {
    id: 'h2',
    sport: 'hockey',
    leagueId: 'nhl',
    home: 'Colorado Avalanche',
    away: 'Vegas Golden Knights',
    kickoff: '03:00',
    status: 'upcoming',
    form: { home: 'VVVVN', away: 'VNVVD' },
    aiEdge: 3.9,
    markets: [
      { market: '1X2 (temps réglementaire)', selection: 'Colorado Avalanche', odds: 1.7, probability: 0.53, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Match nul', odds: 3.9, probability: 0.22, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Vegas Golden Knights', odds: 3.2, probability: 0.25, kind: 'winner' },
      { market: 'Handicap buts', selection: 'Knights +1,5', odds: 1.62, probability: 0.58, kind: 'handicap' },
      { market: 'Total buts', selection: 'Plus de 6,5 buts', odds: 2.05, probability: 0.48, kind: 'total' },
      { market: 'Les deux équipes marquent', selection: 'Oui', odds: 1.5, probability: 0.62, kind: 'both' },
      { market: 'Score exact', selection: '3-2 Avalanche', odds: 8.5, probability: 0.11, kind: 'exact' },
      { market: 'Vainqueur d’une période', selection: 'Knights mènent après la 1re période', odds: 2.2, probability: 0.45, kind: 'period' },
    ],
  },
  {
    id: 'h3',
    sport: 'hockey',
    leagueId: 'khl',
    home: 'SKA Saint-Pétersbourg',
    away: 'CSKA Moscou',
    kickoff: '18:30',
    status: 'upcoming',
    form: { home: 'NVNVV', away: 'VVNVN' },
    aiEdge: 2.5,
    markets: [
      { market: '1X2 (temps réglementaire)', selection: 'SKA Saint-Pétersbourg', odds: 2.1, probability: 0.47, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Match nul', odds: 3.8, probability: 0.24, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'CSKA Moscou', odds: 2.9, probability: 0.29, kind: 'winner' },
      { market: 'Handicap buts', selection: 'CSKA +1,5', odds: 1.55, probability: 0.61, kind: 'handicap' },
      { market: 'Total buts', selection: 'Moins de 5,5 buts', odds: 1.95, probability: 0.51, kind: 'total' },
      { market: 'Les deux équipes marquent', selection: 'Non', odds: 1.85, probability: 0.54, kind: 'both' },
      { market: 'Score exact', selection: '2-1 SKA', odds: 9.0, probability: 0.11, kind: 'exact' },
      { market: 'Vainqueur d’une période', selection: 'Période 1 nulle', odds: 3.6, probability: 0.27, kind: 'period' },
    ],
  },
  {
    id: 'h4',
    sport: 'hockey',
    leagueId: 'shl',
    home: 'Frölunda HC',
    away: 'Färjestad BK',
    kickoff: '19:00',
    status: 'upcoming',
    form: { home: 'VVNVD', away: 'NVNVV' },
    aiEdge: 3.3,
    markets: [
      { market: '1X2 (temps réglementaire)', selection: 'Frölunda HC', odds: 1.9, probability: 0.52, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Match nul', odds: 4.1, probability: 0.22, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Färjestad BK', odds: 3.1, probability: 0.26, kind: 'winner' },
      { market: 'Handicap buts', selection: 'Färjestad +1,5', odds: 1.6, probability: 0.58, kind: 'handicap' },
      { market: 'Total buts', selection: 'Plus de 5,5 buts', odds: 1.92, probability: 0.51, kind: 'total' },
      { market: 'Les deux équipes marquent', selection: 'Oui', odds: 1.55, probability: 0.61, kind: 'both' },
      { market: 'Score exact', selection: '2-2', odds: 8.8, probability: 0.11, kind: 'exact' },
      { market: 'Vainqueur d’une période', selection: 'Frölunda mène après la 1re période', odds: 1.85, probability: 0.53, kind: 'period' },
    ],
  },
  {
    id: 'h5',
    sport: 'hockey',
    leagueId: 'magnus',
    home: 'Rouen HE',
    away: 'Grenoble',
    kickoff: '20:15',
    status: 'upcoming',
    form: { home: 'VVNVN', away: 'NVVVN' },
    aiEdge: 1.9,
    markets: [
      { market: '1X2 (temps réglementaire)', selection: 'Rouen HE', odds: 2.3, probability: 0.43, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Match nul', odds: 4.0, probability: 0.23, kind: 'winner' },
      { market: '1X2 (temps réglementaire)', selection: 'Grenoble', odds: 2.6, probability: 0.34, kind: 'winner' },
      { market: 'Handicap buts', selection: 'Rouen +1,5', odds: 1.48, probability: 0.63, kind: 'handicap' },
      { market: 'Total buts', selection: 'Plus de 6,5 buts', odds: 1.95, probability: 0.51, kind: 'total' },
      { market: 'Les deux équipes marquent', selection: 'Oui', odds: 1.45, probability: 0.64, kind: 'both' },
      { market: 'Score exact', selection: '4-3 Rouen', odds: 12.0, probability: 0.08, kind: 'exact' },
      { market: 'Vainqueur d’une période', selection: 'Période 1 nulle', odds: 3.8, probability: 0.26, kind: 'period' },
    ],
  },
]

/* ============================================================== ASSEMBLAGE */

export const matches = [
  ...FOOTBALL_RAW.map((m) => ({ ...m, sport: 'football', markets: footballMarkets(m) })),
  ...BASKETBALL,
  ...VOLLEYBALL,
  ...TENNIS,
  ...HOCKEY,
]

export const matchById = (id) => matches.find((m) => m.id === id)

export const matchesBySport = (sportId) =>
  sportId ? matches.filter((m) => m.sport === sportId) : matches

/** Matchs en cours — la page LIVE est alimentée par les données de football. */
export const liveMatches = matches.filter((m) => m.sport === 'football' && m.status === 'live')

export const upcomingMatches = matches.filter((m) => m.status === 'upcoming')

/** Marchés disponibles pour un sport donné (depuis les matchs du jour). */
export const marketsBySport = (sportId) => {
  const seen = new Map()
  for (const match of matchesBySport(sportId)) {
    for (const market of match.markets || []) {
      if (!seen.has(market.market)) seen.set(market.market, market.kind)
    }
  }
  return Array.from(seen, ([label, kind]) => ({ label, kind }))
}

/** Nombre de matchs programmés par sport (affiché dans les filtres). */
export const countsBySport = () =>
  SPORT_IDS.reduce((acc, id) => {
    acc[id] = matches.filter((m) => m.sport === id && m.status !== 'finished').length
    return acc
  }, {})

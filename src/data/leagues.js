/**
 * Compétitions couvertes, par sport.
 * `sport` fait référence à un identifiant de src/data/sports.js.
 * `logo` accepte une URL distante OU un emoji de repli (aucune dépendance réseau).
 */
export const leagues = [
  /* ------------------------------------------------------------- Football */
  { id: 'ucl', sport: 'football', name: 'Ligue des Champions', short: 'UCL', country: 'Europe', emoji: '🏆', color: '#1E4FD8' },
  { id: 'epl', sport: 'football', name: 'Premier League', short: 'PL', country: 'Angleterre', emoji: '🦁', color: '#3D195B' },
  { id: 'liga', sport: 'football', name: 'La Liga', short: 'LIGA', country: 'Espagne', emoji: '🇪🇸', color: '#EE8707' },
  { id: 'seriea', sport: 'football', name: 'Serie A', short: 'SA', country: 'Italie', emoji: '🇮🇹', color: '#024494' },
  { id: 'bundesliga', sport: 'football', name: 'Bundesliga', short: 'BUN', country: 'Allemagne', emoji: '🇩🇪', color: '#D20515' },
  { id: 'ligue1', sport: 'football', name: 'Ligue 1', short: 'L1', country: 'France', emoji: '🇫🇷', color: '#091C3E' },
  { id: 'brasileirao', sport: 'football', name: 'Brasileirão', short: 'BRA', country: 'Brésil', emoji: '🇧🇷', color: '#009C3B' },
  { id: 'can', sport: 'football', name: 'CAN', short: 'CAN', country: 'Afrique', emoji: '🌍', color: '#F2B01E' },
  { id: 'mls', sport: 'football', name: 'MLS', short: 'MLS', country: 'États-Unis', emoji: '🇺🇸', color: '#0B2343' },
  { id: 'eredivisie', sport: 'football', name: 'Eredivisie', short: 'ERE', country: 'Pays-Bas', emoji: '🇳🇱', color: '#FF6A13' },
  { id: 'ligamx', sport: 'football', name: 'Liga MX', short: 'MX', country: 'Mexique', emoji: '🇲🇽', color: '#0B6E3F' },
  { id: 'primeira', sport: 'football', name: 'Primeira Liga', short: 'PT', country: 'Portugal', emoji: '🇵🇹', color: '#046A38' },

  /* ------------------------------------------------------------ Basketball */
  { id: 'nba', sport: 'basketball', name: 'NBA', short: 'NBA', country: 'États-Unis', emoji: '🏀', color: '#1D428A' },
  { id: 'euroligue', sport: 'basketball', name: 'EuroLigue', short: 'EL', country: 'Europe', emoji: '🏀', color: '#F2B01E' },
  { id: 'betclic', sport: 'basketball', name: 'Betclic Élite', short: 'BE', country: 'France', emoji: '🏀', color: '#0B2343' },
  { id: 'liga-acb', sport: 'basketball', name: 'Liga ACB', short: 'ACB', country: 'Espagne', emoji: '🏀', color: '#E53935' },

  /* ------------------------------------------------------------- Volleyball */
  { id: 'ligue-a', sport: 'volleyball', name: 'Ligue A', short: 'LA', country: 'France', emoji: '🏐', color: '#38BDF8' },
  { id: 'superlega', sport: 'volleyball', name: 'SuperLega', short: 'SL', country: 'Italie', emoji: '🏐', color: '#046A38' },
  { id: 'plusliga', sport: 'volleyball', name: 'PlusLiga', short: 'PL', country: 'Pologne', emoji: '🏐', color: '#DC143C' },
  { id: 'cev', sport: 'volleyball', name: 'Ligue des Champions CEV', short: 'CEV', country: 'Europe', emoji: '🏐', color: '#1E4FD8' },

  /* ----------------------------------------------------------------- Tennis */
  { id: 'atp1000', sport: 'tennis', name: 'ATP Masters 1000', short: 'ATP', country: 'International', emoji: '🎾', color: '#F2B01E' },
  { id: 'atp500', sport: 'tennis', name: 'ATP 500', short: 'ATP', country: 'International', emoji: '🎾', color: '#E53935' },
  { id: 'wta1000', sport: 'tennis', name: 'WTA 1000', short: 'WTA', country: 'International', emoji: '🎾', color: '#7C8CF8' },
  { id: 'grand-chelem', sport: 'tennis', name: 'Grand Chelem', short: 'GS', country: 'International', emoji: '🎾', color: '#2ECC71' },

  /* ----------------------------------------------------------------- Hockey */
  { id: 'nhl', sport: 'hockey', name: 'NHL', short: 'NHL', country: 'Amérique du Nord', emoji: '🏒', color: '#7C8CF8' },
  { id: 'khl', sport: 'hockey', name: 'KHL', short: 'KHL', country: 'Russie', emoji: '🏒', color: '#E53935' },
  { id: 'shl', sport: 'hockey', name: 'SHL', short: 'SHL', country: 'Suède', emoji: '🏒', color: '#F2B01E' },
  { id: 'magnus', sport: 'hockey', name: 'Ligue Magnus', short: 'LM', country: 'France', emoji: '🏒', color: '#38BDF8' },
]

export const leagueById = (id) => leagues.find((l) => l.id === id)

export const leaguesBySport = (sportId) => leagues.filter((l) => l.sport === sportId)

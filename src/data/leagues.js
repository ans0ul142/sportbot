/**
 * Ligues et compétitions couvertes.
 * `logo` accepte une URL distante OU un emoji de repli (aucune dépendance réseau).
 */
export const leagues = [
  { id: 'ucl', name: 'Ligue des Champions', short: 'UCL', country: 'Europe', emoji: '🏆', color: '#1E4FD8' },
  { id: 'epl', name: 'Premier League', short: 'PL', country: 'Angleterre', emoji: '🦁', color: '#3D195B' },
  { id: 'liga', name: 'La Liga', short: 'LIGA', country: 'Espagne', emoji: '🇪🇸', color: '#EE8707' },
  { id: 'seriea', name: 'Serie A', short: 'SA', country: 'Italie', emoji: '🇮🇹', color: '#024494' },
  { id: 'bundesliga', name: 'Bundesliga', short: 'BUN', country: 'Allemagne', emoji: '🇩🇪', color: '#D20515' },
  { id: 'ligue1', name: 'Ligue 1', short: 'L1', country: 'France', emoji: '🇫🇷', color: '#091C3E' },
  { id: 'brasileirao', name: 'Brasileirão', short: 'BRA', country: 'Brésil', emoji: '🇧🇷', color: '#009C3B' },
  { id: 'can', name: 'CAN', short: 'CAN', country: 'Afrique', emoji: '🌍', color: '#F2B01E' },
  { id: 'mls', name: 'MLS', short: 'MLS', country: 'États-Unis', emoji: '🇺🇸', color: '#0B2343' },
  { id: 'eredivisie', name: 'Eredivisie', short: 'ERE', country: 'Pays-Bas', emoji: '🇳🇱', color: '#FF6A13' },
  { id: 'ligamx', name: 'Liga MX', short: 'MX', country: 'Mexique', emoji: '🇲🇽', color: '#0B6E3F' },
  { id: 'primeira', name: 'Primeira Liga', short: 'PT', country: 'Portugal', emoji: '🇵🇹', color: '#046A38' },
]

export const leagueById = (id) => leagues.find((l) => l.id === id)

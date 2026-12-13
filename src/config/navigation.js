/** Navigation principale et sous-onglets du hub Analyse. */
export const MAIN_NAV_LINKS = [
  { to: '/dashboard', label: 'Combinés', icon: 'grid', end: true },
  { to: '/dashboard/matchs', label: 'Matchs', icon: 'calendar' },
  { to: '/dashboard/analyse', label: 'Analyse', icon: 'calculator' },
  { to: '/dashboard/strategie', label: 'Stratégie', icon: 'sparkles' },
  { to: '/dashboard/profil', label: 'Profil', icon: 'user' },
]

export const HUB_TABS = [
  { id: 'match', label: 'Analyse Match', short: 'Match' },
  { id: 'pro', label: 'Analyse Pro (Max 15)', short: 'Pro 15' },
  { id: 'live', label: 'Direct (Live)', short: 'Direct' },
]

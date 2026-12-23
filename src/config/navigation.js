/** Navigation principale et sous-onglets du hub Analyse. */
export const MAIN_NAV_LINKS = [
  { to: '/dashboard', label: 'Combinés', icon: 'grid', end: true },
  { to: '/dashboard/matchs', label: 'Matchs', icon: 'calendar' },
  { to: '/dashboard/analyse', label: 'Analyse', icon: 'calculator' },
  { to: '/dashboard/strategie', label: 'Stratégie', icon: 'sparkles' },
  { to: '/dashboard/profil', label: 'Profil', icon: 'user' },
]

export const HUB_TABS = [
  { id: 'fiche', label: 'Fiche de match', short: 'Fiche' },
  { id: 'match', label: 'Mode expert', short: 'Expert' },
  { id: 'pro', label: 'Analyse Pro (Max 15)', short: 'Pro 15' },
  { id: 'live', label: 'Direct (Live)', short: 'Direct' },
]

/**
 * Onglet du hub Analyse à ouvrir. La fiche est l'entrée par défaut ; une
 * analyse à restaurer ou un formulaire prérempli ouvrent le mode expert.
 */
export function hubTabFor(search = '', state = null) {
  const known = (id) => HUB_TABS.some((tab) => tab.id === id)
  const fromQuery = new URLSearchParams(search).get('tab')
  if (known(fromQuery)) return fromQuery
  if (known(state?.tab)) return state.tab
  return state?.analysis || state?.home || state?.match ? 'match' : 'fiche'
}

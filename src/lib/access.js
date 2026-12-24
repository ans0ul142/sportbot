/** Ce qu'une personne sans abonnement peut voir. */
export const FREE_COMBOS = 2

/** Les 2 premiers combinés du jour, tous sports et filtres confondus. */
export const freeComboIds = (combos) => new Set((combos || []).slice(0, FREE_COMBOS).map((combo) => combo.id))

export const canSeeCombo = (combo, combos, hasAccess) =>
  !combo?.locked && (hasAccess || freeComboIds(combos).has(combo?.id))

/** Historique : les paris en cours sont réservés ; les résultats et ses propres tickets, non. */
export const canSeeHistoryCombo = (combo, hasAccess) =>
  !combo?.locked && (hasAccess || combo?.isUserCombo === true || ['won', 'lost'].includes(combo?.status))

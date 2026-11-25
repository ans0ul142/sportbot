/** Petits utilitaires d'affichage partagés. */

export const formatOdds = (n) => Number(n).toFixed(2)

export const formatMoney = (n, currency = 'FCFA') =>
  new Intl.NumberFormat('fr-FR').format(n) + ' ' + currency

export const formatDateFR = (iso) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })

export const formatDateShort = (iso) =>
  new Date(iso)
    .toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })
    .toUpperCase()

/** 439.72 -> "439,72" */
export const frNumber = (n, digits = 2) =>
  Number(n).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** Couleur sémantique d'un statut de pari. */
export const statusColor = (status) =>
  ({
    won: '#2ECC71',
    lost: '#E53935',
    pending: '#F2B01E',
    void: '#8A8FA0',
  })[status] || '#8A8FA0'

export const statusLabel = (status) =>
  ({ won: 'GAGNÉ', lost: 'PERDU', pending: 'EN COURS', void: 'ANNULÉ' })[status] || status

/** Bandeau de forme : "VVNVD" -> pastilles. */
export const formToArray = (form) => (form ? form.split('') : [])

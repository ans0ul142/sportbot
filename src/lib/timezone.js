/** Fuseau horaire de l'abonné + formatage local des horaires de match. */

export const DEFAULT_TIMEZONE = 'Africa/Abidjan'
export const TIMEZONE_STORAGE_KEY = 'sportbot:timezone'

/** Fuseaux de référence Afrique francophone + international. */
export const COMMON_TIMEZONES = [
  {
    id: 'Africa/Abidjan',
    label: "Africa/Abidjan — Côte d'Ivoire, Sénégal, Mali, Burkina Faso, Guinée, Togo (GMT)",
    offset: 'GMT',
  },
  {
    id: 'Africa/Douala',
    label: 'Africa/Douala — Cameroun, Gabon, Congo, RD Congo Ouest, Bénin, Niger (GMT+1)',
    offset: 'GMT+1',
  },
  {
    id: 'Africa/Casablanca',
    label: 'Africa/Casablanca — Maroc (GMT+1)',
    offset: 'GMT+1',
  },
  {
    id: 'Africa/Tunis',
    label: 'Africa/Tunis — Tunisie, Algérie (GMT+1)',
    offset: 'GMT+1',
  },
  {
    id: 'Africa/Lubumbashi',
    label: 'Africa/Lubumbashi — RD Congo Est, Rwanda, Burundi (GMT+2)',
    offset: 'GMT+2',
  },
  {
    id: 'Indian/Antananarivo',
    label: 'Indian/Antananarivo — Madagascar (GMT+3)',
    offset: 'GMT+3',
  },
  {
    id: 'Europe/Paris',
    label: 'Europe/Paris — France, Belgique, Suisse (CET/CEST)',
    offset: 'CET/CEST',
  },
  {
    id: 'America/Toronto',
    label: 'America/Toronto — Canada / Québec (EST/EDT)',
    offset: 'EST/EDT',
  },
]

export function isValidTimezone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return false
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone }).format(new Date())
    return true
  } catch {
    return false
  }
}

export function getBrowserTimezone() {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    return isValidTimezone(detected) ? detected : DEFAULT_TIMEZONE
  } catch {
    return DEFAULT_TIMEZONE
  }
}

/** Préférence enregistrée ('auto' / vide = automatique). */
export function getTimezonePreference() {
  try {
    if (typeof localStorage === 'undefined') return 'auto'
    const stored = localStorage.getItem(TIMEZONE_STORAGE_KEY)
    if (!stored || stored === 'auto') return 'auto'
    return isValidTimezone(stored) ? stored : 'auto'
  } catch {
    return 'auto'
  }
}

/** Fuseau effectif : override localStorage valide, sinon navigateur, sinon Abidjan. */
export function getUserTimezone() {
  const stored = getTimezonePreference()
  if (stored !== 'auto') return stored
  return getBrowserTimezone()
}

/** Définit un override utilisateur ; 'auto'/vide réactive la détection navigateur. */
export function setUserTimezone(timeZone) {
  const raw = String(timeZone || '').trim()
  try {
    if (!raw || raw === 'auto') {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(TIMEZONE_STORAGE_KEY)
      return getUserTimezone()
    }
    const safe = isValidTimezone(raw) ? raw : DEFAULT_TIMEZONE
    if (typeof localStorage !== 'undefined') localStorage.setItem(TIMEZONE_STORAGE_KEY, safe)
    return safe
  } catch {
    return isValidTimezone(raw) ? raw : DEFAULT_TIMEZONE
  }
}

const DATE_LIKE = /\d{4}-\d{2}-\d{2}|\d{4}\/\d{2}\/\d{2}|\d{1,2}:\d{2}/

/**
 * Formate un horaire de match dans le fuseau de l'abonné.
 * Exemple : « Sam 19 déc · 15:00 ». Ne renvoie jamais « Invalid Date ».
 */
/** Date + heure compacte pour les cartes de sélection : DD.MM.YYYY (HH:mm). */
export function formatKickoffCardDate(rawDate, timeZone = getUserTimezone()) {
  if (rawDate === null || rawDate === undefined || rawDate === '') return ''
  if (typeof rawDate === 'string' && !DATE_LIKE.test(rawDate.trim())) return ''
  const date = rawDate instanceof Date ? rawDate : new Date(rawDate)
  if (Number.isNaN(date.getTime())) return ''
  const tz = isValidTimezone(timeZone) ? timeZone : getUserTimezone()
  try {
    const parts = new Intl.DateTimeFormat('fr-FR', {
      timeZone: tz,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)
    const value = (type) => parts.find((part) => part.type === type)?.value || ''
    const day = value('day')
    const month = value('month')
    const year = value('year')
    const hour = value('hour')
    const minute = value('minute')
    if (!day || !month || !year || !hour || !minute) return ''
    return `${day}.${month}.${year} (${hour}:${minute})`
  } catch {
    return ''
  }
}

export function formatKickoffInUserTimezone(rawDate, timeZone = getUserTimezone()) {
  if (rawDate === null || rawDate === undefined || rawDate === '') return ''
  if (typeof rawDate === 'string' && !DATE_LIKE.test(rawDate.trim())) return rawDate.trim()

  const date = rawDate instanceof Date ? rawDate : new Date(rawDate)
  if (Number.isNaN(date.getTime())) return typeof rawDate === 'string' ? rawDate.trim() : ''

  const tz = isValidTimezone(timeZone) ? timeZone : getUserTimezone()
  try {
    const parts = new Intl.DateTimeFormat('fr-FR', {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)
    const value = (type) => parts.find((part) => part.type === type)?.value || ''
    const weekdayRaw = value('weekday').replace(/\.$/, '')
    const monthRaw = value('month').replace(/\.$/, '')
    const weekday = weekdayRaw ? weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1) : ''
    const month = monthRaw
    const day = value('day')
    const hour = value('hour')
    const minute = value('minute')
    if (!day || !hour || !minute) return typeof rawDate === 'string' ? rawDate.trim() : ''
    return `${weekday ? `${weekday} ` : ''}${day} ${month || ''} · ${hour}:${minute}`.replace(/\s+/g, ' ').trim()
  } catch {
    return typeof rawDate === 'string' ? rawDate.trim() : ''
  }
}

export default formatKickoffInUserTimezone

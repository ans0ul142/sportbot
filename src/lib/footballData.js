/** Lecture des fichiers football-data.co.uk et format compact du site. */

export const FOOTBALL_LEAGUES = [
  { id: 'E0', name: 'Premier League', country: 'Angleterre', calendar: 'en.1', zone: 'Europe/London' },
  { id: 'SP1', name: 'La Liga', country: 'Espagne', calendar: 'es.1', zone: 'Europe/Paris' },
  { id: 'I1', name: 'Serie A', country: 'Italie', calendar: 'it.1', zone: 'Europe/Paris' },
  { id: 'D1', name: 'Bundesliga', country: 'Allemagne', calendar: 'de.1', zone: 'Europe/Paris' },
  { id: 'F1', name: 'Ligue 1', country: 'France', calendar: 'fr.1', zone: 'Europe/Paris' },
  { id: 'P1', name: 'Primeira Liga', country: 'Portugal', calendar: 'pt.1', zone: 'Europe/Lisbon' },
  { id: 'N1', name: 'Eredivisie', country: 'Pays-Bas', calendar: 'nl.1', zone: 'Europe/Paris' },
  { id: 'E1', name: 'Championship', country: 'Angleterre', calendar: 'en.2', zone: 'Europe/London' },
  { id: 'B1', name: 'Pro League', country: 'Belgique' },
  { id: 'T1', name: 'Süper Lig', country: 'Turquie' },
  { id: 'SC0', name: 'Premiership', country: 'Écosse' },
  { id: 'F2', name: 'Ligue 2', country: 'France' },
  { id: 'G1', name: 'Super League', country: 'Grèce' },
]

/** Colonnes conservées, dans l'ordre du fichier compact. */
const COLUMNS = {
  hg: 'FTHG', ag: 'FTAG', hhg: 'HTHG', hag: 'HTAG', hxg: 'HxG', axg: 'AxG',
  hs: 'HS', as: 'AS', hst: 'HST', ast: 'AST', hc: 'HC', ac: 'AC',
  hf: 'HF', af: 'AF', hy: 'HY', ay: 'AY', hr: 'HR', ar: 'AR',
}
const KEYS = Object.keys(COLUMNS)

const number = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Dates « 21/12/2026 » ou « 21/12/26 ». */
export function isoDay(value) {
  const match = String(value || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
  if (!match) return null
  const year = match[3].length === 2 ? `20${match[3]}` : match[3]
  return `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`
}

function csvRecords(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim())
  if (!lines.length) return []
  const header = lines[0].split(',').map((name) => name.trim())
  return lines.slice(1).map((line) => {
    const cells = line.split(',')
    return Object.fromEntries(header.map((name, index) => [name, cells[index]?.trim()]))
  })
}

/** Matchs joués d'un fichier de championnat, du plus ancien au plus récent. */
export function parseResults(text) {
  return csvRecords(text)
    .map((row) => {
      const date = isoDay(row.Date)
      if (!date || !row.HomeTeam || !row.AwayTeam) return null
      const match = { date, home: row.HomeTeam, away: row.AwayTeam }
      for (const key of KEYS) match[key] = number(row[COLUMNS[key]])
      return match.hg === null || match.ag === null ? null : match
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Heure locale d'un pays → instant ISO (gère l'heure d'été). */
export function kickoffISO(day, clock, zone) {
  if (!day || !/^\d{1,2}:\d{2}$/.test(String(clock || ''))) return null
  const guess = new Date(`${day}T${String(clock).padStart(5, '0')}:00Z`)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(guess).map((part) => [part.type, part.value]),
  )
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`)
  return new Date(guess.getTime() - (shown - guess.getTime())).toISOString()
}

/** Prochains matchs annoncés par la source (horaires de Londres). */
export function parseFixtures(text) {
  return csvRecords(text)
    .map((row) => ({ league: row.Div, date: isoDay(row.Date), kickoff: kickoffISO(isoDay(row.Date), row.Time, 'Europe/London'), home: row.HomeTeam, away: row.AwayTeam }))
    .filter((row) => row.date && row.home && row.away)
}

export const packMatches = (matches) =>
  matches.map((match) => [match.date, match.home, match.away, ...KEYS.map((key) => match[key] ?? null)])

export const unpackMatches = (rows) =>
  (rows || []).map(([date, home, away, ...values]) => ({
    date, home, away, ...Object.fromEntries(KEYS.map((key, index) => [key, values[index] ?? null])),
  }))

/** Premier jour de la saison européenne en cours. */
export function seasonStart(day) {
  const [year, month] = String(day).split('-').map(Number)
  return `${month >= 7 ? year : year - 1}-07-01`
}

/** « 2627 » pour la saison 2026-27, décalée de `back` saisons. */
export function seasonCode(day, back = 0) {
  const year = Number(seasonStart(day).slice(0, 4)) - back
  return `${String(year).slice(2)}${String(year + 1).slice(2)}`
}

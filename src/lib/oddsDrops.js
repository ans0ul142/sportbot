/**
 * Cotes anormales : détection des « plus de X buts » qui baissent alors que le
 * score ne bouge pas. Module pur, indépendant des analyses de l'application.
 *
 * Sans but, la cote d'un « plus de » doit monter avec le temps ; seule sa baisse
 * est un signal (celle d'un « moins de » est normale). Une alerte n'est
 * confirmée qu'au contrôle suivant : le score arrive parfois après la cote.
 */
const MINUTE = 6e4

export const DROP_ALERT = 0.1
export const DROP_STRONG = 0.15
const CONFIRM_DROP = 0.06 // baisse chez un autre bookmaker
const WINDOW_MS = 11 * MINUTE
const PENDING_MAX_MS = 6 * MINUTE
const MAX_ODDS = 2.5
const LAST_MINUTE = 85
/** Marge de sécurité ajoutée à la vraie cote. */
export const VALUE_MARGIN = 0.05

/** Bookmaker de référence : le premier disponible sur la ligne. */
export const BOOK_ORDER = ['pinnacle', 'crown', 'sbobet', 'm8bet', 'nova88', 'macau', 'hkjc']
export const BOOK_NAMES = {
  pinnacle: 'Pinnacle', crown: 'Crown', sbobet: 'Sbobet', m8bet: 'M8bet', nova88: 'Nova88', macau: 'Macau', hkjc: 'HKJC',
}
// Ces deux bookmakers affichent les mêmes cotes : une seule confirmation.
const bookFamily = (book) => (book === 'nova88' ? 'm8bet' : book)

/** Grands championnats : trop surveillés pour ce type de signal. */
const MAJOR = new Set([
  'ENPL', 'ED1', 'EFAC', 'EFLC', 'GER', 'GER2', 'SPA', 'SPA2', 'ITA', 'ITA B', 'FRA', 'Fr2', 'HOL', 'PorSL', 'TSL', 'SCO', 'Belgium1',
  'UCL', 'UEL', 'UEFANLP', 'UECL', 'EURO', 'WC', 'BRA', 'MLS',
])
export const isMinorLeague = (league) => !MAJOR.has(String(league || '').trim())

/** « 2nd half 21' » → 66 ; « half-time » → 45 ; null si illisible. */
export function clockMinute(clock) {
  const text = String(clock || '').toLowerCase()
  if (/half-?time/.test(text)) return 45
  const minute = Number(text.match(/(\d+)\s*'/)?.[1] ?? NaN)
  if (!Number.isFinite(minute)) return null
  return text.includes('2nd') ? 45 + minute : Math.min(minute, 45)
}

const usable = (quote) =>
  quote.market_type === 'totals' && quote.period === 'full_time' && quote.status === 'open' &&
  quote.line !== null && quote.prices?.over > 1.05 && quote.prices?.under > 1.05

const mainLine = (rows) =>
  rows.length ? rows.reduce((best, row) => (Math.abs(row.over - row.under) < Math.abs(best.over - best.under) ? row : best)).line : null

/** Vraie cote : marge du bookmaker retirée à partir des deux côtés du pari. */
export const fairOdds = (over, under) => 1 + over / under
/** Cote minimum à trouver sur 1xBet, arrondie au centième supérieur. */
export const minimumFor = (over, under) => Math.ceil(fairOdds(over, under) * (1 + VALUE_MARGIN) * 100 - 1e-9) / 100

const stateKey = (entry) =>
  `${entry.score?.home ?? '?'}-${entry.score?.away ?? '?'}|${entry.red_cards?.home ?? 0}-${entry.red_cards?.away ?? 0}`

/** Meilleure baisse du bookmaker de référence, avec ses confirmations. */
function findDrop(history, now) {
  const current = history.at(-1)
  const before = history.slice(0, -1).filter((shot) => now - shot.at <= WINDOW_MS)
  if (!before.length) return null
  const dropFor = (row) => {
    const past = before.flatMap((shot) => shot.rows.filter((r) => r.book === row.book && r.line === row.line))
    if (!past.length) return null
    const top = past.reduce((best, r) => (r.over > best.over ? r : best))
    return { ...row, from: top.over, drop: 1 - row.over / top.over }
  }
  const moves = current.rows.map(dropFor).filter(Boolean)
  const candidates = [...new Set(moves.map((move) => move.line))]
    .map((line) => BOOK_ORDER.map((book) => moves.find((m) => m.book === book && m.line === line)).find(Boolean))
    .filter((lead) => lead && lead.drop >= DROP_ALERT && lead.over <= MAX_ODDS)
  if (!candidates.length) return null
  // À baisse proche, la ligne la plus équilibrée est la plus facile à jouer.
  const lead = candidates.sort((a, b) => Math.abs(a.over - a.under) - Math.abs(b.over - b.under))[0]
  const others = new Set(
    moves
      .filter((m) => m.line === lead.line && bookFamily(m.book) !== bookFamily(lead.book) && m.drop >= CONFIRM_DROP)
      .map((m) => bookFamily(m.book)),
  )
  const rowsOf = (shot) => shot.rows.filter((row) => row.book === lead.book)
  const startLine = mainLine(rowsOf(before[0]))
  const nowLine = mainLine(rowsOf(current))
  return {
    ...lead,
    others: [...others],
    lineUp: startLine !== null && nowLine !== null && nowLine - startLine >= 0.25 ? { from: startLine, to: nowLine } : null,
  }
}

/**
 * Ajoute un contrôle à un match.
 * @returns {{ track, alert }} alert : null ou { status: 'pending' | 'confirmed' | 'cancelled', … }
 */
export function updateTrack(track, { entry, quotes, now }) {
  const key = stateKey(entry)
  const minute = clockMinute(entry.clock)
  const rows = (quotes || []).filter(usable).map((q) => ({ book: q.bookmaker, line: q.line, over: q.prices.over, under: q.prices.under }))
  const same = track?.key === key
  const history = [...(same ? track.history : []).filter((shot) => now - shot.at <= WINDOW_MS), { at: now, rows }]
  const alert = track?.alert || null
  const next = (value) => ({ track: { key, history, alert: value }, alert: value })

  // But ou carton rouge : la baisse avait une explication.
  if (alert?.status === 'pending' && !same) return next({ ...alert, status: 'cancelled', reason: 'Un but ou un carton rouge explique la baisse.' })
  if (alert?.status === 'confirmed') return next(same ? alert : null)
  if (minute === null || minute >= LAST_MINUTE) return next(null)

  const pending = same && alert?.status === 'pending' ? alert : null
  if (pending) {
    const row = rows.find((r) => r.book === pending.book && r.line === pending.line)
    if (!row) {
      return now - pending.at > PENDING_MAX_MS
        ? next({ ...pending, status: 'cancelled', reason: 'Le pari est resté fermé.' })
        : next({ ...pending, closed: true })
    }
    if (now - pending.at < MINUTE) return next(pending)
    if (1 - row.over / pending.from < DROP_ALERT * 0.8) {
      return next({ ...pending, status: 'cancelled', reason: 'La cote est remontée : fausse alerte.' })
    }
    const fresh = findDrop(history, now)
    const others = new Set([...pending.others, ...(fresh?.line === pending.line ? fresh.others : [])])
    return next({
      ...pending,
      status: 'confirmed',
      confirmedAt: now,
      minute,
      to: row.over,
      drop: 1 - row.over / pending.from,
      minOdds: minimumFor(row.over, row.under),
      others: [...others],
      lineUp: pending.lineUp || fresh?.lineUp || null,
    })
  }

  const found = findDrop(history, now)
  if (!found) return next(null)
  return next({
    id: `${entry.event_id}|${key}|${found.line}`,
    status: 'pending',
    at: now,
    eventId: entry.event_id,
    league: entry.league,
    home: entry.home_team,
    away: entry.away_team,
    kickoffISO: entry.scheduled_at || null,
    score: entry.score,
    minute,
    line: found.line,
    book: found.book,
    from: found.from,
    to: found.over,
    drop: found.drop,
    minOdds: minimumFor(found.over, found.under),
    others: found.others,
    lineUp: found.lineUp,
    minor: isMinorLeague(entry.league),
  })
}

/** Les points de contrôle d'une alerte ; `ok: null` = à vérifier soi-même. */
export function alertChecks(alert) {
  const names = alert.others.map((book) => BOOK_NAMES[book] || book)
  return [
    { ok: alert.drop >= DROP_STRONG, label: `Baisse de ${Math.round(alert.drop * 100)} %${alert.drop >= DROP_STRONG ? '' : ' (moins de 15 %)'}` },
    { ok: true, label: 'Pas de but ni de carton rouge' },
    { ok: alert.minor, label: alert.minor ? 'Petit championnat' : 'Grand championnat : signal peu fiable' },
    {
      ok: names.length > 0 || Boolean(alert.lineUp),
      label: names.length
        ? `Confirmé par ${names.join(', ')}`
        : alert.lineUp
          ? `La ligne monte de ${alert.lineUp.from} à ${alert.lineUp.to}`
          : 'Aucun autre bookmaker ne confirme',
    },
    { ok: null, label: 'Vérifie qu’il n’y a pas de penalty ni de blessure' },
  ]
}

/** Avis selon la cote lue sur 1xBet ; null tant qu'aucune cote n'est saisie. */
export function alertVerdict(alert, typed) {
  if (!typed) return null
  if (typed < alert.minOdds) return { play: false, text: 'Passe : 1xBet a déjà baissé sa cote.' }
  const failed = alertChecks(alert).filter((check) => check.ok === false).length
  if (failed) return { play: false, text: 'Passe : la cote est bonne, mais le signal est trop faible.' }
  return { play: true, text: 'La cote vaut le coup, si aucun penalty ni blessure.' }
}

/** Gain pour 1 misé ; gère les lignes 2, 2,25, 2,5 et 2,75. */
export function settleOver(line, total, odds) {
  const parts = Number.isInteger(line * 2) ? [line] : [line - 0.25, line + 0.25]
  return parts.reduce((sum, part) => sum + (total > part ? odds - 1 : total === part ? 0 : -1), 0) / parts.length
}

/** Bilan des alertes terminées, à la cote de référence et aux cotes saisies. */
export function journalStats(journal) {
  const done = (journal || []).filter((item) => item.result)
  const profit = (item, odds) => settleOver(item.line, item.result.home + item.result.away, odds)
  const typed = done.filter((item) => item.typed)
  const sum = (list, pick) => list.reduce((total, item) => total + profit(item, pick(item)), 0)
  return {
    total: (journal || []).length,
    done: done.length,
    won: done.filter((item) => profit(item, 2) > 0).length,
    yield: done.length ? sum(done, (item) => item.to) / done.length : null,
    typed: typed.length,
    typedYield: typed.length ? sum(typed, (item) => item.typed) / typed.length : null,
  }
}

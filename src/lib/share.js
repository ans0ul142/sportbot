/**
 * Partage d'un combiné sur WhatsApp / Telegram.
 * Texte et URL purs, testables sans navigateur.
 */
import { matchById } from '../data/matches.js'
import { leagueById } from '../data/leagues.js'

export const SHARE_BASE_URL = 'https://sportbot-nine.vercel.app'

export function comboShareUrl(combo, { ref = null, origin = SHARE_BASE_URL } = {}) {
  if (!combo?.id) return origin
  const base = String(origin || SHARE_BASE_URL).replace(/\/+$/, '')
  const url = `${base}/combines/${combo.id}`
  const code = String(ref || '').trim()
  return code ? `${url}?ref=${encodeURIComponent(code)}` : url
}

export function buildComboShareText(combo, { ref = null, origin = SHARE_BASE_URL, locked = false } = {}) {
  if (!combo) return ''
  const url = comboShareUrl(combo, { ref, origin })
  const lines = [`🔥 ${combo.label || 'Combiné'} — Sportbot`]

  if (locked) {
    lines.push(`${combo.picks?.length || 0} sélections · cote ${combo.totalOdds || '—'}`)
  } else {
    for (const pick of combo.picks || []) {
      const match = matchById(pick.matchId)
      const home = match?.home || pick.home || 'Équipe'
      const away = match?.away || pick.away || 'Équipe'
      const league =
        (match && leagueById(match.leagueId)?.name) || pick.leagueName || ''
      lines.push(
        `• ${home} – ${away}${league ? ` (${league})` : ''} : ${pick.selection || '—'} @ ${pick.odds || '—'}`,
      )
    }
    lines.push('', `Cote totale : ${combo.totalOdds || '—'}`)
  }

  lines.push('', `👉 ${url}`)
  return lines.join('\n')
}

export function whatsappShareUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text || '')}`
}

export function telegramShareUrl(text, url) {
  const target = url || ''
  return `https://t.me/share/url?url=${encodeURIComponent(target)}&text=${encodeURIComponent(text || '')}`
}

export function openShare(url) {
  if (typeof window === 'undefined') return
  window.open(url, '_blank', 'noopener,noreferrer')
}

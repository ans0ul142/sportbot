/**
 * Partage et copie de tickets combinés.
 * Formats dédiés 1xBet / Betwinner et Betclic + WhatsApp / Telegram.
 * Texte et URL purs, testables sans navigateur.
 */
import { matchById } from '../data/matches.js'
import { leagueById } from '../data/leagues.js'
import { competitionOf } from './pickCompetition.js'
import { formatKickoffInUserTimezone } from './timezone.js'
import { probabilityLabel } from './probability.js'
import { shortSelection, displayLabel } from './marketLabels.js'
export { probabilityLabel }

export const SHARE_BASE_URL = 'https://sportbot-nine.vercel.app'
export const BET_WARNING =
  '⚠️ 18+ | Analyses statistiques sans garantie de gain · Jeu responsable.'

const env = import.meta.env || {}
export const BOOKMAKER_LINKS = {
  oneXBet: env.VITE_1XBET_URL || 'https://1xbet.ci',
  betclic: env.VITE_BETCLIC_URL || 'https://betclic.ci',
}

export function comboShareUrl(combo, { ref = null, origin = SHARE_BASE_URL } = {}) {
  if (!combo?.id) return origin
  const base = String(origin || SHARE_BASE_URL).replace(/\/+$/, '')
  const url = `${base}/combines/${combo.id}`
  const code = String(ref || '').trim()
  return code ? `${url}?ref=${encodeURIComponent(code)}` : url
}

function pickNames(pick) {
  const match = matchById(pick.matchId)
  return {
    home: match?.home || pick.home || 'Équipe 1',
    away: match?.away || pick.away || 'Équipe 2',
    league: (match && leagueById(match.leagueId)?.name) || pick.leagueName || '',
  }
}

function matchDisplay(pick) {
  const { home, away } = pickNames(pick)
  const competition = competitionOf(pick)
  const kickoff = formatKickoffInUserTimezone(
    pick?.date || pick?.kickoff || pick?.startTime || pick?.kickoffISO,
  )
  const details = [competition, kickoff].filter(Boolean).join(' · ')
  return details ? `${home} – ${away} (${details})` : `${home} – ${away}`
}

function sideOf(pick, selection) {
  const text = String(selection || '').toLowerCase()
  if (/^v1$/.test(text)) return 'home'
  if (/^v2$/.test(text)) return 'away'
  if (/^(x|n)$/.test(text)) return 'draw'
  if (/nul/.test(text) && !/au moins/.test(text)) return 'draw'
  if (pick.home && text.includes(String(pick.home).toLowerCase())) return 'home'
  if (pick.away && text.includes(String(pick.away).toLowerCase())) return 'away'
  return null
}

function ticketUrl(combo) {
  return comboShareUrl(combo)
}

function header(combo) {
  return `🔥 ${displayLabel(combo?.label) || 'Combiné'} — Kôrô Kalkul`
}

function footer(combo) {
  return ['', `👉 ${ticketUrl(combo)}`, '', BET_WARNING].join('\n')
}

/** Terminologie exacte 1xBet / Betwinner. */
export function formatTicketFor1xBet(combo) {
  if (!combo) return ''
  const lines = [header(combo), '']
  for (const pick of combo.picks || []) {
    const { home, away } = pickNames(pick)
    const marketText = `${pick.market || ''} ${pick.ruleLabel || ''}`.toLowerCase()
    const market = marketText
    const selection = String(pick.selection || '')
    const side = sideOf(pick, selection)
    let term = selection

    if (/touches\s*->\s*1x2/.test(market)) {
      term = `Touches : ${selection}`
    } else if (/tirs cadr[ée]s\s*->\s*1x2/.test(market)) {
      term = `Tirs cadrés : ${selection}`
    } else if (/d[ée]gagements? de but\s*->\s*1x2/.test(market)) {
      term = `Dégagements de but : ${selection}`
    } else if (/touches\s*->\s*total/.test(market)) {
      term = `Touches : ${selection}`
    } else if (/fautes\s*->\s*total/.test(market)) {
      term = `Fautes : ${selection}`
    } else if (/corners\s*->\s*total/.test(market)) {
      term = `Corners : ${selection}`
    } else if (/but dans chaque mi-temps/.test(market)) {
      term = `But dans chaque mi-temps : ${/oui/i.test(selection) ? 'Oui' : 'Non'}`
    } else if (/match nul dans au moins une mi-temps/.test(market)) {
      term = `Match nul dans au moins une mi-temps : ${/oui/i.test(selection) ? 'Oui' : 'Non'}`
    } else if (/[12](?:ère|ème|re|e)\s+mi-temps\s*->\s*total/.test(market)) {
      term = `${/1(?:ère|re)\s/.test(market) ? '1re' : '2e'} mi-temps : ${selection}`
    } else if (/1x2|1n2|résultat|resultat|vainqueur/.test(market)) {
      term = side === 'home' ? 'V1' : side === 'away' ? 'V2' : 'X'
    } else if (/double chance/.test(market)) {
      if (/1x|domicile ou nul/i.test(selection)) term = '1X'
      else if (/12|pas de nul/i.test(selection)) term = '12'
      else if (/x2|extérieur ou nul/i.test(selection)) term = 'X2'
    } else if (/total|over\/under|buts|points/i.test(market)) {
      term = shortSelection({ market: pick.market || pick.marketLabel || '', selection, home, away })
    } else if (/deux équipes|btts/i.test(market)) {
      term = /non|ne marque/i.test(selection) ? 'Non' : 'Oui'
    } else if (/touches/.test(market)) {
      term = `Touches : ${side === 'home' ? 'V1' : side === 'away' ? 'V2' : selection}`
    } else if (/tirs/.test(market)) {
      term = `Tirs cadrés : ${side === 'home' ? 'V1' : side === 'away' ? 'V2' : selection}`
    } else if (/dégagement|degage/.test(market)) {
      term = `Dégagements de but : ${side === 'home' ? 'V1' : side === 'away' ? 'V2' : selection}`
    } else if (/score dans chaque|mi-temps.*[<>=]/.test(market)) {
      const triple = selection.match(/1\s*[<>=]\s*2/)
      term = `Score dans chaque mi-temps : ${triple?.[0] || selection.replace(/.*:\s*/, '')}`
    }
    const probability = probabilityLabel(pick)
    lines.push(
      `• ${matchDisplay(pick)} | ${term}${probability ? ` (${probability})` : ''} | cote ${pick.odds ?? '—'}`,
    )
  }
  lines.push('', `Cote totale : ${combo.totalOdds ?? '—'}`)
  return [lines.join('\n'), footer(combo)].join('\n')
}

/** Terminologie exacte Betclic. */
export function formatTicketForBetclic(combo) {
  if (!combo) return ''
  const lines = [header(combo), '']
  let special = false

  for (const pick of combo.picks || []) {
    const { home, away } = pickNames(pick)
    const marketText = `${pick.market || ''} ${pick.ruleLabel || ''}`.toLowerCase()
    const market = marketText
    const selection = String(pick.selection || '')
    const side = sideOf(pick, selection)
    let term = selection

    if (/1x2|1n2|résultat|resultat|vainqueur/.test(market)) {
      term = side === 'home' ? 'Équipe 1' : side === 'away' ? 'Équipe 2' : 'Nul'
      term = `Résultat du match : ${term}`
    } else if (/double chance/.test(market)) {
      if (/1x|domicile ou nul/i.test(selection)) term = '1 ou N'
      else if (/12|pas de nul/i.test(selection)) term = '1 ou 2'
      else if (/x2|extérieur ou nul/i.test(selection)) term = 'N ou 2'
    } else if (/total|over\/under|buts|points/i.test(market)) {
      const line = selection.match(/(\d+[.,]\d+)/)?.[1]?.replace('.', ',')
      term = /moins/i.test(selection) ? `-${line || '2,5'}` : `+${line || '2,5'}`
      term = `Nombre total de buts : ${term}`
    } else if (/deux équipes|btts/i.test(market)) {
      term = `But pour les 2 équipes : ${/non|ne marque/i.test(selection) ? 'Non' : 'Oui'}`
    } else if (/1re|première|mi-temps/i.test(market)) {
      term = /0,5|0.5/.test(selection) ? '1re mi-temps : +0,5 but' : selection
    } else if (/touches|tirs|dégagement|degage/i.test(market)) {
      special = true
      term = `${selection} (marché spécial 1xBet)`
    }
    const probability = probabilityLabel(pick)
    lines.push(
      `• ${matchDisplay(pick)} | ${term}${probability ? ` (${probability})` : ''} | cote ${pick.odds ?? '—'}`,
    )
  }

  lines.push('', `Cote totale : ${combo.totalOdds ?? '—'}`)
  if (special) {
    lines.push(
      '',
      'ℹ️ Les marchés Touches / Tirs cadrés / Dégagements de but sont exclusifs à 1xBet — non disponibles sur Betclic.',
    )
  }
  return [lines.join('\n'), footer(combo)].join('\n')
}

export function buildComboShareText(combo, { ref = null, origin = SHARE_BASE_URL, locked = false } = {}) {
  if (!combo) return ''
  const url = comboShareUrl(combo, { ref, origin })
  const lines = [header(combo)]

  if (locked) {
    lines.push(`${combo.picks?.length || 0} sélections · cote ${combo.totalOdds || '—'}`)
  } else {
    for (const pick of combo.picks || []) {
      lines.push(
        `• ${matchDisplay(pick)} : ${shortSelection({ market: pick.market || pick.marketLabel || '', selection: pick.selection || '', home: pick.home || '', away: pick.away || '' }) || '—'}${probabilityLabel(pick) ? ` (${probabilityLabel(pick)})` : ''} @ ${pick.odds || '—'}`,
      )
    }
    lines.push('', `Cote totale : ${combo.totalOdds || '—'}`)
  }

  lines.push('', `👉 ${url}`, '', BET_WARNING)
  return lines.join('\n')
}

/** Copie robuste (clipboard moderne puis textarea). */
export async function copyText(text) {
  const value = String(text || '')
  if (!value) return false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    /* repli ci-dessous */
  }
  if (typeof document === 'undefined') return false
  try {
    const area = document.createElement('textarea')
    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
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

/**
 * Résumé partageable d'un Combiné Sécurisé 50.
 * Le ticket 1xBet est tronqué aux 15 premiers matchs pour garder des URLs
 * WhatsApp/Telegram raisonnables ; la cote totale reste toujours exacte.
 */
export function buildSafe50ShareText(
  combo,
  { maxMatches = 15, origin = SHARE_BASE_URL } = {},
) {
  const picks = Array.isArray(combo?.picks) ? combo.picks : []
  const shown = picks.slice(0, Math.max(1, Number(maxMatches) || 15))
  const remaining = Math.max(0, picks.length - shown.length)
  const base = String(origin || SHARE_BASE_URL).replace(/\/+$/, '')
  const appUrl = `${base}/dashboard/pronos`
  const ticket = formatTicketFor1xBet({ ...combo, id: null, picks: shown })
    .replace(/👉 [^\n]+/, `👉 ${appUrl}`)
    .replace(
      /Cote totale : ([^\n]+)/,
      (match, total) =>
        `${remaining > 0 ? `… et ${remaining} autres sélections\n\n` : ''}Cote totale : ${total}`,
    )
  const countLine = `${picks.length} match${picks.length > 1 ? 's' : ''} · cote totale cumulée : ${
    combo?.totalOdds ?? '—'
  }`
  return [countLine, '', ticket].join('\n')
}

/** Liens WhatsApp / Telegram prêts à ouvrir, avec résumé 1xBet tronqué. */
export function buildSafe50ShareLinks(
  combo,
  { maxMatches = 15, origin = SHARE_BASE_URL } = {},
) {
  const base = String(origin || SHARE_BASE_URL).replace(/\/+$/, '')
  const url = `${base}/dashboard/pronos`
  const text = buildSafe50ShareText(combo, { maxMatches, origin: base })
  return {
    text,
    url,
    whatsapp: whatsappShareUrl(text),
    telegram: telegramShareUrl(text, url),
  }
}

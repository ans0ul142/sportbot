/**
 * Archivage et vérification automatique des combinés.
 * Module pur : reçoit les scores finaux (ESPN / TheSportsDB) et évalue chaque
 * sélection sans réseau.
 */
import { canonicalTeamKey } from './footballTeams.js'
import { normalizeTeamName } from './predictions.js'

const finishedStatuses = new Set(['finished', 'post', 'ft', 'completed'])
/** Écritures différentes d'un même club selon les sources (OpenFootball / ESPN). */
const TEAM_ALIASES = [
  [/\bmunchen\b/g, 'munich'],
  [/\bkoln\b/g, 'cologne'],
]
function resultTeamKey(name) {
  const canonical = canonicalTeamKey(name)
  if (canonical) return canonical
  let key = normalizeTeamName(name)
  for (const [pattern, value] of TEAM_ALIASES) key = key.replace(pattern, value)
  const short = key.replace(/\b(\d+|sv|fsv)\b/g, ' ').replace(/\s+/g, ' ').trim()
  return short || key
}
const resultKey = (home, away) => `${resultTeamKey(home)}|${resultTeamKey(away)}`

const HOUR = 60 * 60 * 1000
/** Écart toléré entre l'horaire annoncé et l'horaire réel d'une même affiche. */
const SAME_FIXTURE_MS = 36 * HOUR

function kickoffTime(item) {
  for (const value of [item?.kickoffISO, item?.startTime, item?.date]) {
    const time = Date.parse(value || '')
    if (Number.isFinite(time)) return time
  }
  return null
}

const sourceOf = (id) => String(id || '').match(/^(espn|tsdb|of|fd)-/)?.[1] || null

/** Même affiche à une autre date (aller-retour, séries NBA/NHL) → pas le même match. */
function sameFixture(pick, result) {
  // Même source mais identifiant différent : forcément un autre match.
  const source = sourceOf(pick?.matchId)
  if (source && source === sourceOf(result?.id) && String(pick.matchId) !== String(result.id)) return false
  const expected = kickoffTime(pick)
  const actual = kickoffTime(result)
  return expected === null || actual === null || Math.abs(expected - actual) <= SAME_FIXTURE_MS
}

const asCandidates = (value) => (Array.isArray(value) ? value : value ? [value] : [])

/** Index des résultats finaux : par identifiant, puis par affiche (toutes dates). */
export function buildResultsMap(matches = []) {
  const map = {}
  for (const match of matches || []) {
    if (!match || match.status !== 'finished' || match.completed === false) continue
    if (asScore(match.score?.home ?? null) === null || asScore(match.score?.away ?? null) === null) continue
    const record = { ...match, halfScore: match.halfScore || match.htScore || match.halftime || null }
    const key = resultKey(match.home, match.away)
    map[key] = [...asCandidates(map[key]), record]
    if (match.id) map[match.id] = record
  }
  return map
}

function findResult(pick, results = {}) {
  if (pick?.matchId && results[pick.matchId]) return asCandidates(results[pick.matchId])[0]
  return (
    asCandidates(results[resultKey(pick?.home, pick?.away)]).find((item) =>
      sameFixture(pick, item),
    ) || null
  )
}

/** Match fictif de repli : jamais de résultat réel, donc jamais dans l'historique. */
export const isDemoPick = (pick) =>
  pick?.source === 'demo' || /(^|-)demo-/.test(String(pick?.matchId || ''))
export const isDemoCombo = (combo) => (combo?.picks || []).some(isDemoPick)

/**
 * Dates (AAAA-MM-JJ) à interroger pour les sélections jouées sans résultat.
 * On part de la date du match, pas de celle du combiné. ESPN classe les matchs
 * américains de la nuit à la veille : on ajoute donc le jour précédent.
 */
export function pendingResultDates(combos = [], { now = new Date(), maxAgeDays = 10, limit = 10 } = {}) {
  const days = new Set()
  for (const combo of combos || []) {
    for (const pick of combo?.picks || []) {
      if (isDemoPick(pick) || (pick.matchStatus === 'finished' && pick.score)) continue
      const kickoff = kickoffTime(pick)
      if (kickoff === null) continue
      const age = now.getTime() - kickoff
      if (age < 2 * HOUR || age > maxAgeDays * 24 * HOUR) continue
      days.add(new Date(kickoff).toISOString().slice(0, 10))
      if (new Date(kickoff).getUTCHours() < 12) {
        days.add(new Date(kickoff - 24 * HOUR).toISOString().slice(0, 10))
      }
    }
  }
  return [...days].sort().reverse().slice(0, limit)
}

/** Couples « date|sport » où TheSportsDB est la seule source du résultat attendu. */
export function sportsDbNeeds(combos = []) {
  const needs = new Set()
  for (const combo of combos || []) {
    for (const pick of combo?.picks || []) {
      if (sourceOf(pick.matchId) !== 'tsdb' || (pick.matchStatus === 'finished' && pick.score)) continue
      const kickoff = kickoffTime(pick)
      if (kickoff === null) continue
      needs.add(`${new Date(kickoff).toISOString().slice(0, 10)}|${pick.sport || comboSport(combo)}`)
    }
  }
  return needs
}

/** Combiné entièrement joué depuis 3 jours sans résultat exploitable. */
export function isUnverifiedCombo(combo, now = new Date()) {
  if (!combo || combo.status !== 'pending' || !combo.picks?.length) return false
  return combo.picks.every((pick) => {
    if (['won', 'lost'].includes(pick.evaluation?.status)) return true
    const kickoff = kickoffTime(pick)
    return kickoff !== null && now.getTime() - kickoff > 72 * HOUR
  })
}

const asScore = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function normalizeResult(result) {
  if (!result) return null
  const score = result.score || result
  const home = asScore(score.home ?? score.homeScore ?? score.home_goals)
  const away = asScore(score.away ?? score.awayScore ?? score.away_goals)
  const half = result.halfScore || result.halftime || result.half
  const halfHome = asScore(half?.home ?? half?.homeScore ?? result.halfHome)
  const halfAway = asScore(half?.away ?? half?.awayScore ?? result.halfAway)
  return {
    home,
    away,
    halfHome,
    halfAway,
    status: String(result.status || '').toLowerCase(),
    finished:
      finishedStatuses.has(String(result.status || '').toLowerCase()) ||
      (home !== null && away !== null && result.status !== 'live'),
    raw: result,
  }
}

/** Équipe citée dans le texte ; la plus longue l'emporte (« Paris FC » / « Paris »). */
function namedSide(text, home, away) {
  const lower = String(text || '').toLowerCase()
  const has = (name) => Boolean(name) && lower.includes(String(name).toLowerCase())
  const inHome = has(home)
  const inAway = has(away)
  if (inHome && inAway) {
    if (String(home).toLowerCase().includes(String(away).toLowerCase())) return 'home'
    if (String(away).toLowerCase().includes(String(home).toLowerCase())) return 'away'
    return null
  }
  return inHome ? 'home' : inAway ? 'away' : null
}

function selectionSide(selection, home, away) {
  const text = String(selection || '').toLowerCase().trim()
  if (/\b(nul|draw)\b/.test(text) && !/au moins|mi-temps/.test(text)) return 'draw'
  const named = namedSide(text, home, away)
  if (named) return named
  if (/^v1$|équipe 1|equipe 1|victoire domicile|domicile gagne|^1$/.test(text)) return 'home'
  if (/^v2$|équipe 2|equipe 2|victoire extérieur|victoire exterieur|extérieur gagne|exterieur gagne|^2$/.test(text)) return 'away'
  if (/^(x|n|nul|draw)$/.test(text)) return 'draw'
  return null
}

const SPORTS_WITH_SETS = new Set(['volleyball', 'tennis'])

function pickSport(pick) {
  const known = ['football', 'basketball', 'volleyball', 'tennis', 'hockey']
  if (known.includes(pick?.sport)) return pick.sport
  const fromId = String(pick?.matchId || '').match(/^(?:espn-)?(football|basketball|volleyball|tennis|hockey)-/)?.[1]
  if (fromId) return fromId
  const text = `${pick?.market || ''} ${pick?.selection || ''}`
  if (/\b(pts|points)\b/i.test(text)) return 'basketball'
  if (/\bjeux\b/i.test(text)) return 'tennis'
  return 'football'
}

/** Décompose les mi-temps à partir du score final et du score à la pause. */
function halfBreakdown(result) {
  if (result.halfHome === null || result.halfAway === null) return null
  return {
    firstHome: result.halfHome,
    firstAway: result.halfAway,
    secondHome: result.home - result.halfHome,
    secondAway: result.away - result.halfAway,
  }
}

/** Code de la nouvelle nomenclature 1xBet (1.1 … 4.3), avec repli sur les intitulés. */
function newStrategyCode(pick) {
  const explicit = String(pick?.code || '').trim()
  if (/^[1-4]\.[1-5]$/.test(explicit)) return explicit
  const text = `${pick?.market || ''} ${pick?.ruleLabel || ''} ${pick?.selection || ''}`.toLowerCase()
  if (/touches\s*->\s*1x2|touches\s*->\s*1x2/.test(text)) return '4.1'
  if (/tirs cadr[ée]s\s*->\s*1x2/.test(text)) return '4.2'
  if (/d[ée]gagements? de but\s*->\s*1x2/.test(text)) return '4.3'
  if (/touches\s*->\s*total/.test(text)) return '3.1'
  if (/fautes\s*->\s*total/.test(text)) return '3.2'
  if (/corners\s*->\s*total/.test(text)) return '3.3'
  if (/match nul dans au moins une mi-temps/.test(text)) return '2.3'
  if (/but dans chaque mi-temps/.test(text)) return '2.2'
  if (/1[èe]re mi-temps.*0[,.]5|total plus de \(0[,.]5\)/.test(text)) return '2.1'
  if (/2[èe]me mi-temps|2e mi-temps/.test(text) && /1[,.]5/.test(text)) return '1.5'
  if (/total moins de \(3[,.]5\)/.test(text)) return '1.4'
  if (/total plus de \(1[,.]5\)/.test(text)) return '1.3'
  if (/les deux équipes vont marquer/.test(text)) return '1.2'
  if (/total plus de \(2[,.]5\)/.test(text)) return '1.1'
  return null
}

/** Identifie la règle 1xBet d'un pick (champ `rule` ou libellé historique). */
function strategyRuleFor(pick) {
  const newCode = newStrategyCode(pick)
  if (newCode) return newCode
  const numeric = Number(pick?.rule)
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 13) return numeric
  const code = String(pick?.rule ?? '').trim().toUpperCase()
  if (/^9[ABC]$/.test(code)) return 9

  const marker = `${pick?.market || ''} ${pick?.ruleLabel || ''}`
  // Sans champ `rule`, on n'infère une règle que pour un pick explicitement
  // marqué Stratégie 1xBet : un « Moins de 2,5 buts » générique ne doit pas
  // être évalué comme la règle 3.
  if (!/stratégie|strategie|1xbet|\br\d+[a-z]?\b|touches|tirs cadr|dégagement|degage/i.test(marker)) {
    return null
  }

  const text = `${marker} ${pick?.selection || ''}`.toLowerCase()
  if (/touches|tirs cadr|dégagement|degage/.test(text)) return 9
  if (/score dans chaque|1re mt\s*[<>=]/.test(text)) return 12
  if (/2e mi-temps/.test(text) && /1,5/.test(text)) return 1
  if (/1re mi-temps/.test(text) && /0,5/.test(text)) return 2
  if (/2,5 buts/.test(text)) return 3
  if (/les 2 équipes marquent|btts/.test(text)) return 4
  if (/au moins une équipe.*1,5/.test(text)) return 13
  if (/1,5 buts?/.test(text) && /(tr|temps réglementaire)/.test(text)) return 5
  if (/-3,5 buts/.test(text)) return 6
  if (/but dans chaque mi-temps/.test(text)) return 7
  if (/nul au moins dans une mi-temps/.test(text)) return 8
  return null
}

/**
 * Évalue une sélection Stratégie 1xBet à partir du score final.
 * Les marchés statistiques (touches, tirs cadrés, dégagements) restent pending :
 * les résultats publics exploités ici ne fournissent pas ces statistiques.
 */
function evaluateStrategyRule(pick, result) {
  const rule = strategyRuleFor(pick)
  if (!rule) return null

  const home = result.home
  const away = result.away
  const total = home + away
  const half = halfBreakdown(result)
  const actual = `${home}-${away}`
  const pending = (reason) => ({ status: 'pending', actual, reason })

  if (typeof rule === 'string' && /^[1-4]\./.test(rule)) {
    if (rule.startsWith('3.') || rule.startsWith('4.')) {
      return pending('Statistiques post-match indisponibles.')
    }
    if (['1.5', '2.1', '2.2', '2.3'].includes(rule) && !half) {
      return pending('Score à la mi-temps indisponible.')
    }
    switch (rule) {
      case '1.1':
        return { status: total > 2.5 ? 'won' : 'lost', actual, expected: 'TR > 2,5 buts' }
      case '1.2':
        return { status: home > 0 && away > 0 ? 'won' : 'lost', actual, expected: 'BTTS' }
      case '1.3':
        return { status: total > 1.5 ? 'won' : 'lost', actual, expected: 'TR > 1,5 buts' }
      case '1.4':
        return { status: total < 3.5 ? 'won' : 'lost', actual, expected: 'TR < 3,5 buts' }
      case '1.5': {
        const second = half.secondHome + half.secondAway
        return { status: second > 1.5 ? 'won' : 'lost', actual, expected: '2e MT > 1,5 but' }
      }
      case '2.1': {
        const first = half.firstHome + half.firstAway
        return { status: first > 0.5 ? 'won' : 'lost', actual, expected: '1re MT > 0,5 but' }
      }
      case '2.2': {
        const first = half.firstHome + half.firstAway
        const second = half.secondHome + half.secondAway
        return {
          status: first > 0 && second > 0 ? 'won' : 'lost',
          actual,
          expected: 'but dans chaque mi-temps',
        }
      }
      case '2.3': {
        const firstDraw = half.firstHome === half.firstAway
        const secondDraw = half.secondHome === half.secondAway
        return {
          status: firstDraw || secondDraw ? 'won' : 'lost',
          actual,
          expected: 'nul dans au moins une mi-temps',
        }
      }
      default:
        return null
    }
  }

  if (rule === 9 || rule === 10 || rule === 11) {
    return pending('Statistiques post-match indisponibles.')
  }
  if ([1, 2, 7, 8, 12].includes(rule) && !half) {
    return pending('Score à la mi-temps indisponible.')
  }

  switch (rule) {
    case 1: {
      const second = half.secondHome + half.secondAway
      return { status: second > 1.5 ? 'won' : 'lost', actual, expected: '2e MT > 1,5 but' }
    }
    case 2: {
      const first = half.firstHome + half.firstAway
      return { status: first > 0.5 ? 'won' : 'lost', actual, expected: '1re MT > 0,5 but' }
    }
    case 3:
      return { status: total > 2.5 ? 'won' : 'lost', actual, expected: 'TR > 2,5 buts' }
    case 4:
      return { status: home > 0 && away > 0 ? 'won' : 'lost', actual, expected: 'BTTS' }
    case 5:
      return { status: total > 1.5 ? 'won' : 'lost', actual, expected: 'TR > 1,5 buts' }
    case 6:
      return { status: total < 3.5 ? 'won' : 'lost', actual, expected: 'TR < 3,5 buts' }
    case 7: {
      const first = half.firstHome + half.firstAway
      const second = half.secondHome + half.secondAway
      return {
        status: first > 0 && second > 0 ? 'won' : 'lost',
        actual,
        expected: 'but dans chaque mi-temps',
      }
    }
    case 8: {
      const firstDraw = half.firstHome === half.firstAway
      const secondDraw = half.secondHome === half.secondAway
      return {
        status: firstDraw || secondDraw ? 'won' : 'lost',
        actual,
        expected: 'nul dans au moins une mi-temps',
      }
    }
    case 12: {
      const lower = String(pick?.selection || '').toLowerCase()
      const relation = /1\s*=\s*2/.test(lower)
        ? '='
        : /1\s*>\s*2/.test(lower)
          ? '>'
          : /1\s*<\s*2/.test(lower)
            ? '<'
            : /1re mt\s*<\s*2e mt/.test(lower)
              ? '<'
              : /1re mt\s*>\s*2e mt/.test(lower)
                ? '>'
                : /1re mt\s*=\s*2e mt/.test(lower)
                  ? '='
                  : null
      if (!relation) return null
      const actualRelation =
        half.firstHome < half.firstAway
          ? '<'
          : half.firstHome > half.firstAway
            ? '>'
            : '='
      return {
        status: actualRelation === relation ? 'won' : 'lost',
        actual: `${half.firstHome}-${half.firstAway}`,
        expected: `1 ${relation} 2`,
      }
    }
    case 13:
      return {
        status: Math.max(home, away) > 1.5 ? 'won' : 'lost',
        actual,
        expected: 'une équipe > 1,5 but',
      }
    default:
      return null
  }
}

/** Évalue une sélection face à un score final. */
export function evaluateSelection(rawPick, rawResult) {
  // Pari masqué (version publique) : son contenu est inconnu, on ne juge pas.
  if (rawPick?.locked) return { status: 'pending', reason: 'Pari réservé aux abonnés.' }
  const result = normalizeResult(rawResult)
  if (!result || !result.finished || result.home === null || result.away === null) {
    return { status: 'pending', reason: 'Résultat non disponible ou match en cours.' }
  }

  // Le libellé court affiché (« +1.5 ») peut perdre l'équipe : on juge le complet.
  const pick = {
    ...rawPick,
    market: rawPick?.marketFull || rawPick?.market,
    selection: rawPick?.selectionFull || rawPick?.selection,
  }
  const sport = pickSport(pick)
  if (sport === 'football') {
    const strategyResult = evaluateStrategyRule(pick, result)
    if (strategyResult) return strategyResult
  }

  const home = result.home
  const away = result.away
  const total = home + away
  const selection = String(pick.selection || '')
  const market = `${pick.market || ''} ${pick.ruleLabel || ''}`
  const lower = selection.toLowerCase()
  const lowerMarket = market.toLowerCase()
  const side = selectionSide(selection, pick.home, pick.away)
  const halfAvailable = result.halfHome !== null && result.halfAway !== null
  const pending = (reason) => ({ status: 'pending', actual: `${home}-${away}`, reason })
  const verdict = (won, actual, expected) => ({ status: won ? 'won' : 'lost', actual, expected })

  if (/période|periode|1er set|tie-?break|quart-temps/.test(`${lowerMarket} ${lower}`)) {
    return pending('Score par période indisponible.')
  }
  if (sport !== 'football' && /mi-temps|1re mt|half/.test(`${lowerMarket} ${lower}`)) {
    return pending('Score à la mi-temps indisponible.')
  }

  // Score dans chaque mi-temps (Règle 12).
  if (/score dans chaque|mi-temps.*[<>=]/.test(`${market} ${lower}`)) {
    if (!halfAvailable) return { status: 'pending', reason: 'Score à la mi-temps indisponible.' }
    const relation = lower.includes('1 = 2')
      ? '='
      : lower.includes('1 > 2')
        ? '>'
        : lower.includes('1 < 2')
          ? '<'
          : null
    if (!relation) return { status: 'pending', reason: 'Issue mi-temps illisible.' }
    const actual =
      result.halfHome < result.halfAway
        ? '<'
        : result.halfHome > result.halfAway
          ? '>'
          : '='
    return {
      status: actual === relation ? 'won' : 'lost',
      actual: `${result.halfHome}-${result.halfAway}`,
      expected: `1 ${relation} 2`,
    }
  }

  // 1re mi-temps (V1 / X / V2).
  if (
    /1re mt|mi-temps|half/.test(market.toLowerCase()) &&
    !/score dans chaque/.test(market.toLowerCase())
  ) {
    if (!halfAvailable) return { status: 'pending', reason: 'Score à la mi-temps indisponible.' }
    const halfLine = lower.match(/(plus|moins) de\s*\(?(\d+(?:[.,]\d+)?)/)
    if (halfLine) {
      const halfTotal = result.halfHome + result.halfAway
      const line = Number(halfLine[2].replace(',', '.'))
      return verdict(
        halfLine[1] === 'plus' ? halfTotal > line : halfTotal < line,
        `${result.halfHome}-${result.halfAway}`,
        `1re MT ${halfLine[1] === 'plus' ? '>' : '<'} ${line}`,
      )
    }
    if (!side) return { status: 'pending', reason: 'Issue mi-temps illisible.' }
    const actual = result.halfHome > result.halfAway ? 'home' : result.halfHome < result.halfAway ? 'away' : 'draw'
    return { status: actual === side ? 'won' : 'lost', actual: `${result.halfHome}-${result.halfAway}`, expected: side }
  }

  // Les deux équipes marquent (aussi sous « Total buts » au hockey).
  const bttsText = /deux équipes|btts|au moins une équipe ne marque/.test(`${lowerMarket} ${lower}`)
  const hockeyYesNo = sport === 'hockey' && /total/.test(lowerMarket) && /^(oui|non)$/.test(lower.trim())
  if (bttsText || hockeyYesNo) {
    const wantsYes = /oui|marquent/.test(lower) && !/ne marque|\bnon\b/.test(lower)
    return verdict((home > 0 && away > 0) === wantsYes, `${home}-${away}`, wantsYes ? 'Oui' : 'Non')
  }

  // Score exact : « 2-1 », ou « Équipe 3-1 » (sets, score vu du côté du vainqueur).
  const exact = lower.match(/(\d+)\s*[-–]\s*(\d+)/)
  if (exact && (/score exact/.test(`${lowerMarket} ${lower}`) || SPORTS_WITH_SETS.has(sport))) {
    const [first, second] = [Number(exact[1]), Number(exact[2])]
    if (SPORTS_WITH_SETS.has(sport)) {
      if (side !== 'home' && side !== 'away') return pending('Équipe du score exact illisible.')
      const [own, other] = side === 'home' ? [home, away] : [away, home]
      return verdict(own === first && other === second, `${home}-${away}`, selection)
    }
    return verdict(home === first && away === second, `${home}-${away}`, selection)
  }

  // Écart de points : « Équipe par 10 à 14 pts » / « Écart de 1 à 5 pts ».
  const gap = lower.match(/(?:par|écart de|ecart de)\s+(\d+)\s*(?:à|a|-)\s*(\d+)/)
  if (gap) {
    const margin = side === 'home' ? home - away : side === 'away' ? away - home : Math.abs(home - away)
    if (/\bpar\b/.test(lower) && side !== 'home' && side !== 'away') return pending('Équipe de l’écart illisible.')
    return verdict(margin >= Number(gap[1]) && margin <= Number(gap[2]), String(margin), `${gap[1]} à ${gap[2]}`)
  }

  // Handicap : l'équipe et la ligne signée doivent être connues.
  if (/handicap/.test(lowerMarket)) {
    const line = [...lower.matchAll(/(?:^|[\s(])([+-]\d+(?:[.,]\d+)?)/g)].pop()?.[1]
    if (!line || (side !== 'home' && side !== 'away')) return pending('Équipe ou ligne du handicap non précisée.')
    if (SPORTS_WITH_SETS.has(sport) && (/jeux|points|pts/.test(`${lowerMarket} ${lower}`) || Math.abs(Number(line.replace(',', '.'))) > 3)) {
      return pending('Score en jeux ou points indisponible.')
    }
    const value = (side === 'home' ? home - away : away - home) + Number(line.replace(',', '.'))
    if (value === 0) return pending('Handicap remboursé (égalité sur la ligne).')
    return verdict(value > 0, `${home}-${away}`, `${selection}`)
  }

  // « Équipe plus de 108.5 pts », « Au moins une équipe +1,5 but ».
  const teamLine = lower.match(/(plus de|moins de|\+)\s*\(?(\d+(?:[.,]\d+)?)/)
  const oneTeam = /au moins une équipe|équipe.*marque|equipe.*marque/.test(lower)
  if (teamLine && (oneTeam || side === 'home' || side === 'away')) {
    if (SPORTS_WITH_SETS.has(sport)) return pending('Score en jeux ou points indisponible.')
    const line = Number(teamLine[2].replace(',', '.'))
    const score = side === 'home' ? home : side === 'away' ? away : Math.max(home, away)
    const isUnder = teamLine[1] === 'moins de'
    return verdict(isUnder ? score < line : score > line, String(score), `${isUnder ? '<' : '>'} ${line}`)
  }

  // Total buts / points / sets.
  if (/total|plus de|moins de|over\/under/.test(lowerMarket) || /^plus de|^moins de/.test(lower)) {
    const lineMatch = selection.match(/(\d+(?:[.,]\d+)?)/)
    const line = Number(lineMatch?.[1]?.replace(',', '.') ?? NaN)
    if (!Number.isFinite(line)) return pending('Ligne totale illisible.')
    // Volley / tennis : le score final public est en sets, pas en points ni en jeux.
    if (SPORTS_WITH_SETS.has(sport) && (/jeux|points|pts/.test(`${lowerMarket} ${lower}`) || line > 5.5)) {
      return pending('Score en jeux ou points indisponible.')
    }
    const isOver = /plus|over|\+/.test(lower)
    return verdict(isOver ? total > line : total < line, String(total), `${isOver ? '>' : '<'} ${line}`)
  }

  // Double chance : 1X / 12 / X2, « Arsenal ou nul », « Pas de match nul ».
  if (
    /double chance/.test(lowerMarket) ||
    /^(1x|12|x2)\b|\bou nul\b|pas de (match )?nul/.test(lower)
  ) {
    const named = namedSide(selection, pick.home, pick.away)
    let wanted = null
    if (/\b1x\b|domicile ou nul/.test(lower)) wanted = '1X'
    else if (/\bx2\b|(extérieur|exterieur) ou nul/.test(lower)) wanted = 'X2'
    else if (/pas de (match )?nul/.test(lower) || /^12\b/.test(lower)) wanted = '12'
    else if (/\bou nul\b/.test(lower) && named) wanted = named === 'home' ? '1X' : 'X2'
    if (!wanted) return pending('Double chance illisible.')
    const actual = home > away ? '1' : away > home ? '2' : 'X'
    return verdict(wanted.includes(actual), actual, wanted)
  }

  // 1N2 / vainqueur.
  if (/1x2|1n2|résultat|resultat|vainqueur|issue|victoire/.test(lowerMarket)) {
    const actual = home > away ? 'home' : away > home ? 'away' : 'draw'
    if (!side) return pending('Issue 1N2 illisible.')
    return verdict(actual === side, actual, side)
  }

  return pending('Marché non évaluable avec le score final.')
}

/** Sport à appliquer aux sélections (les tickets Stratégie sont du football). */
const comboSport = (combo) => (combo?.sport === 'strategie-1xbet' ? 'football' : combo?.sport)

/**
 * Évalue un combiné complet. Un résultat déjà validé est conservé quand la
 * source ne le fournit plus : l'historique n'avance que dans un sens.
 */
export function evaluateCombo(combo, results = {}) {
  const picks = (combo?.picks || []).map((pick) => {
    const stored =
      pick.matchStatus === 'finished' && pick.score
        ? { status: 'finished', score: pick.score, halfScore: pick.halfScore || null }
        : null
    const result = findResult(pick, results) || stored
    if (!result) {
      return {
        ...pick,
        evaluation: ['won', 'lost'].includes(pick.evaluation?.status)
          ? pick.evaluation
          : evaluateSelection(pick, null),
      }
    }
    const evaluation = evaluateSelection({ ...pick, sport: pick.sport || comboSport(combo) }, result)
    const final = normalizeResult(result)
    if (!final.finished || final.home === null || final.away === null) return { ...pick, evaluation }
    return {
      ...pick,
      matchStatus: 'finished',
      score: { home: final.home, away: final.away },
      halfScore: result.halfScore || pick.halfScore || null,
      evaluation,
    }
  })
  const anyLost = picks.some((pick) => pick.evaluation.status === 'lost')
  const anyPending = picks.some((pick) => pick.evaluation.status === 'pending')
  const status = anyLost ? 'lost' : anyPending ? 'pending' : 'won'
  return {
    ...combo,
    picks,
    status,
    settledAt:
      status === 'pending'
        ? null
        : (combo?.status === status && combo?.settledAt) || new Date().toISOString(),
  }
}

export function archiveCombos(combos, { date = new Date().toISOString().slice(0, 10) } = {}) {
  return (combos || []).map((combo) => ({
    historyId: `${date}|${combo.id}`,
    id: combo.id,
    date,
    sport: combo.sport,
    label: combo.label,
    styleKey: combo.styleKey,
    ruleId: combo.ruleId || null,
    ruleLabel: combo.ruleLabel || null,
    rule: combo.rule ?? null,
    ruleCode: combo.ruleCode || null,
    strategy: combo.strategy === true || combo.sport === 'strategie-1xbet',
    averageSuccessRate: combo.averageSuccessRate ?? combo.confidence ?? null,
    qualified: combo.qualified ?? null,
    stake: combo.stake ?? null,
    tagline: combo.tagline || '',
    totalOdds: combo.totalOdds,
    confidence: combo.confidence,
    picks: (combo.picks || []).map((pick) => ({
      matchId: pick.matchId,
      home: pick.home,
      away: pick.away,
      kickoff: pick.kickoff || pick.kickoffISO || pick.date || '',
      kickoffISO: pick.kickoffISO || pick.date || pick.kickoff || '',
      date: pick.date || pick.kickoffISO || pick.kickoff || '',
      startTime: pick.startTime || pick.kickoffISO || pick.kickoff || '',
      leagueId: pick.leagueId || null,
      leagueName: pick.leagueName || '',
      competition: pick.competition || pick.leagueName || '',
      market: pick.market,
      selection: pick.selection,
      marketFull: pick.marketFull || null,
      selectionFull: pick.selectionFull || null,
      odds: pick.odds,
      confidence: pick.confidence ?? null,
      successRate: pick.successRate ?? null,
      level: pick.level || null,
      rule: pick.rule ?? null,
      ruleId: pick.ruleId || null,
      ruleLabel: pick.ruleLabel || '',
      code: pick.code || null,
      category: pick.category ?? null,
      ruleName: pick.ruleName || null,
      marketLabel: pick.marketLabel || '',
      triggerInfo: pick.triggerInfo || null,
      aiScore: pick.aiScore ?? pick.ai_score ?? null,
      aiTier: pick.aiTier || pick.ai_tier || null,
      palier: pick.palier || null,
      highConfidence: Boolean(pick.highConfidence),
      variant: Boolean(pick.variant),
      baseOdds: pick.baseOdds ?? null,
      status: 'pending',
      evaluation: { status: 'pending' },
    })),
    status: 'pending',
    archivedAt: new Date().toISOString(),
  }))
}

/** Met à jour l'archive avec les résultats, conserve 30 jours / 500 combinés. */
export function updateHistory(history, results = {}, { now = new Date(), retentionDays = 30, maxCombos = 500 } = {}) {
  const existing = Array.isArray(history?.combos) ? history.combos : []
  const updated = existing.map((combo) => evaluateCombo(combo, results))
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000
  const kept = updated
    .filter((combo) => {
      const date = new Date(`${combo.date}T12:00:00Z`).getTime()
      return Number.isNaN(date) || date >= cutoff
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, maxCombos)
  return { generatedAt: now.toISOString(), combos: kept }
}

/**
 * Ajoute les nouveaux combinés sans doublon. Si la tâche est relancée le même
 * jour, un combiné dont aucun match n'a commencé est remplacé par sa nouvelle
 * version ; dès le premier coup d'envoi, il ne change plus.
 */
export function appendHistory(
  history,
  combos,
  { date = new Date().toISOString().slice(0, 10), now = new Date() } = {},
) {
  const existing = Array.isArray(history?.combos) ? history.combos : []
  const real = (combos || []).filter((combo) => !isDemoCombo(combo))
  const additions = new Map(archiveCombos(real, { date }).map((combo) => [combo.historyId, combo]))
  const notStarted = (combo) =>
    combo.status === 'pending' &&
    combo.picks?.length > 0 &&
    combo.picks.every((pick) => (kickoffTime(pick) ?? 0) > now.getTime())
  const kept = existing.filter((combo) => {
    if (!additions.has(combo.historyId)) return true
    if (notStarted(combo)) return false
    additions.delete(combo.historyId)
    return true
  })
  return { ...history, combos: [...additions.values(), ...kept] }
}

/** Normalise un marché pour les statistiques de réussite réelle. */
/**
 * Historique 100 % dynamique : fusionne archives + combinés du jour + tickets
 * personnels, puis évalue chaque sélection face aux matchs terminés.
 * Les tickets personnels modifiés et les leçons peuvent être persistés via
 * les callbacks optionnels (Histoire/Admin).
 */
export function buildLiveDynamicHistory({
  archivedCombos = [],
  todayCombos = [],
  userCombos = [],
  finishedMatches = [],
  persistUserCombo = null,
  recordLesson = null,
} = {}) {
  const archived = Array.isArray(archivedCombos) ? archivedCombos : []
  const today = Array.isArray(todayCombos) ? todayCombos : []
  const users = Array.isArray(userCombos) ? userCombos : []
  const finished = Array.isArray(finishedMatches)
    ? finishedMatches
    : finishedMatches?.matches || []
  const now = new Date()
  const todayDate = now.toISOString().slice(0, 10)

  /* ---- Fusion sans doublon : archives, jour, tickets personnels ---- */
  const byHistoryId = new Map()
  const archivedIds = new Set()
  const archivedList = []
  for (const combo of archived) {
    if (!combo || isDemoCombo(combo)) continue
    const date = combo.date || ''
    const key = combo.historyId || `${date}|${combo.id || combo.label || ''}`
    if (byHistoryId.has(key)) continue
    const normalized = { ...combo, historyId: key, source: combo.source || 'archive' }
    byHistoryId.set(key, normalized)
    archivedIds.add(key)
    archivedIds.add(`${date}|${combo.id || combo.label || ''}`)
    archivedList.push(normalized)
  }
  const todayList = []
  const todayIds = new Set()
  for (const combo of today) {
    if (!combo || isDemoCombo(combo)) continue
    const date = combo.date || todayDate
    const key = combo.historyId || `${date}|${combo.id || combo.label || ''}`
    const idKey = `${date}|${combo.id || combo.label || ''}`
    if (byHistoryId.has(key) || archivedIds.has(key) || archivedIds.has(idKey)) continue
    if (todayIds.has(idKey)) continue
    const normalized = {
      ...combo,
      historyId: key,
      date,
      source: 'today',
      generated: combo.generated !== false,
    }
    byHistoryId.set(key, normalized)
    todayList.push(normalized)
    todayIds.add(idKey)
  }
  const userList = []
  for (const combo of users) {
    if (!combo) continue
    const key = combo.historyId || `user-${combo.id || combo.label || ''}`
    if (byHistoryId.has(key)) continue
    const normalized = {
      ...combo,
      historyId: key,
      source: 'user',
      isUserCombo: combo.isUserCombo !== false,
    }
    byHistoryId.set(key, normalized)
    userList.push(normalized)
  }

  /* ---- Index des résultats finaux ---- */
  const resultsMap = buildResultsMap(finished)

  const ordered = [...userList, ...todayList, ...archivedList]
  const changedUserCombos = []
  const changedCombos = []
  const lessons = []

  const evaluated = ordered.map((combo) => {
    const previousStatus = combo.status
    const picks = (combo.picks || []).map((pick) => {
      const result = findResult(pick, resultsMap)
      if (!result) {
        return {
          ...pick,
          evaluation: pick.evaluation || { status: 'pending' },
        }
      }
      const evaluation = evaluateSelection(
        {
          ...pick,
          sport: pick.sport || comboSport(combo),
          home: pick.home || result.home,
          away: pick.away || result.away,
        },
        {
          status: 'finished',
          score: result.score,
          halfScore: result.halfScore || null,
        },
      )
      return {
        ...pick,
        // Données de match pour la carte structurée (score central, détail
        // mi-temps/périodes, pays et écussons) — sans écraser le statut de la
        // sélection.
        matchStatus: 'finished',
        score: result.score,
        halfScore: result.halfScore || null,
        country: pick.country || result.country || null,
        homeBadge: pick.homeBadge || result.homeBadge || result.homeLogo || null,
        awayBadge: pick.awayBadge || result.awayBadge || result.awayLogo || null,
        evaluation: {
          status: evaluation.status,
          actual: `${result.score.home}-${result.score.away}`,
          expected: evaluation.expected,
          reason: evaluation.reason,
        },
      }
    })
    const anyLost = picks.some((pick) => pick.evaluation?.status === 'lost')
    const allWon =
      picks.length > 0 && picks.every((pick) => pick.evaluation?.status === 'won')
    let status
    if (anyLost) status = 'lost'
    else if (allWon) status = 'won'
    else if (['won', 'lost'].includes(previousStatus)) status = previousStatus
    else status = 'pending'

    const next = {
      ...combo,
      picks,
      status,
      settledAt:
        status === 'pending'
          ? null
          : combo.settledAt || new Date().toISOString(),
    }
    const previousPicks = JSON.stringify((combo.picks || []).map((pick) => pick.evaluation || null))
    const nextPicks = JSON.stringify(picks.map((pick) => pick.evaluation || null))
    const changed = previousStatus !== status || previousPicks !== nextPicks
    if (changed) {
      changedCombos.push(next)
      if (combo.source === 'user' || combo.isUserCombo) changedUserCombos.push(next)
      if (
        ['won', 'lost'].includes(status) &&
        !['won', 'lost'].includes(previousStatus)
      ) {
        lessons.push({
          comboId: combo.id || combo.historyId,
          historyId: next.historyId,
          outcome: status,
          combo: next,
        })
      }
    }
    return next
  })

  for (const combo of changedUserCombos) {
    if (typeof persistUserCombo === 'function') {
      try {
        const pending = persistUserCombo(combo)
        pending?.catch?.(() => {})
      } catch {
        /* la persistance ne doit jamais bloquer l'affichage */
      }
    }
  }
  for (const lesson of lessons) {
    if (typeof recordLesson === 'function') {
      try {
        const pending = recordLesson(lesson)
        pending?.catch?.(() => {})
      } catch {
        /* idem */
      }
    }
  }

  return {
    combos: evaluated,
    generatedAt: now.toISOString(),
    summary: summarizeHistory(evaluated),
    changedCombos,
    changedUserCombos,
    lessons,
    counts: {
      archived: archivedList.length,
      today: todayList.length,
      user: userList.length,
      merged: evaluated.length,
      finished: finished.length,
    },
  }
}

export function marketTypeKey(market = '', selection = '') {
  const rawMarket = String(market || '').toLowerCase()
  const text = `${rawMarket} ${String(selection || '').toLowerCase()}`
  if (/^strat|stratégie|strategie/.test(rawMarket)) return 'Stratégie 1xBet'
  if (/btts|deux équipes|deux equipes|both teams|les deux marquent/.test(text)) {
    return 'Les deux équipes marquent'
  }
  if (/double chance|\b1x\b|\b12\b|\bx2\b|ou nul|pas de nul/.test(text)) return 'Double chance'
  if (/over\/under|plus de|moins de|total|buts|points|sets|jeux/.test(text)) {
    return 'Over/Under 2.5'
  }
  if (/1x2|1n2|résultat|resultat|vainqueur|issue|victoire|moneyline/.test(text)) return '1X2'
  return String(market || 'Autre').trim() || 'Autre'
}

/** Taux de réussite réel par type de marché (uniquement les picks évalués). */
export function marketWinRatesFromHistory(combos = []) {
  const stats = new Map()
  for (const combo of Array.isArray(combos) ? combos : []) {
    for (const pick of combo?.picks || []) {
      const outcome = pick?.evaluation?.status || pick?.status || combo?.status
      if (!['won', 'lost'].includes(outcome)) continue
      const key = marketTypeKey(pick.market, pick.selection)
      const current = stats.get(key) || { market: key, total: 0, won: 0, lost: 0, winRate: 0 }
      current.total += 1
      if (outcome === 'won') current.won += 1
      else current.lost += 1
      current.winRate = Math.round((current.won / current.total) * 1000) / 10
      stats.set(key, current)
    }
  }
  return Object.fromEntries(stats)
}

/**
 * Pondération légère des marchés pour la génération des combinés.
 * Un marché à 100 % de réussite réelle pèse 1,15 ; à 0 % il pèse 0,85.
 */
export function marketWeightsFromHistory(combos = []) {
  const rates = marketWinRatesFromHistory(combos)
  const weights = {}
  for (const [market, item] of Object.entries(rates)) {
    if (!item.total) continue
    const raw = 0.85 + (item.winRate / 100) * 0.3
    weights[market] = Math.round(Math.min(1.15, Math.max(0.85, raw)) * 100) / 100
  }
  return weights
}

export function summarizeHistory(combos = []) {
  const list = Array.isArray(combos) ? combos : []
  const won = list.filter((combo) => combo.status === 'won')
  const lost = list.filter((combo) => combo.status === 'lost')
  const pending = list.filter((combo) => combo.status === 'pending')
  const settled = won.length + lost.length
  const avgWinningOdds = won.length
    ? Math.round((won.reduce((acc, combo) => acc + Number(combo.totalOdds || 0), 0) / won.length) * 100) / 100
    : 0
  return {
    total: list.length,
    won: won.length,
    lost: lost.length,
    pending: pending.length,
    winRate: settled ? Math.round((won.length / settled) * 1000) / 10 : 0,
    avgWinningOdds,
  }
}

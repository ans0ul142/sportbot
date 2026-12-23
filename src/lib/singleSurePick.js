/**
 * LA MONTANTE — 1 match · cote 1xBet 1.48–1.65 · issue la plus probable.
 *
 * Module pur + synchronisation Supabase/localStorage.
 *  - `selectNextSingleSurePick(matches, excludedMatchIds)` choisit le palier.
 *  - `syncSingleSurePickLifecycle(matches, options)` résout le palier actif,
 *    archive, enregistre la leçon et sélectionne le suivant.
 *  - `computeSingleSurePickStats(list)` calcule bilan, série et bankroll.
 *
 * La « solidité » (`confidence`, 90–99) est un indice composite cible ;
 * elle ne remplace jamais la probabilité estimée (`probability`, 0–1).
 */
import { calibrateOdd } from './bettingStrategy.js'
import { evaluateSelection } from './postMatchReview.js'
import { buildOddsComparison } from './odds.js'
import { supabase } from './supabase.js'
import { analyzeWorldMatch } from './strategyBoard.js'
import { predictFixtureForSport } from './predictions.js'
import { fetchWorldResultsForDates } from './api.js'

export const MONTANTE_STORAGE_KEY = 'sportbot:la_montante_v1'
export const MONTANTE_MIN_ODDS = 1.48
export const MONTANTE_MAX_ODDS = 1.65
export const MONTANTE_TARGET_SOLIDITY = 90
export const MONTANTE_BASE_BANKROLL = 10000
export const MONTANTE_STAKE = 1000

const FINISHED = new Set(['finished', 'ft', 'fulltime', 'full-time', 'post', 'completed', 'aet', 'pen'])
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const round2 = (value) => Math.round(Number(value) * 100) / 100
const pct = (value) => Math.round(clamp(Number(value) || 0, 0, 1) * 100)
const nowIso = () => new Date().toISOString()

const normalizeText = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const matchIdOf = (match) =>
  String(
    match?.id ||
      match?.fixtureId ||
      match?.matchId ||
      `${match?.home || match?.homeTeam || 'home'}-${match?.away || match?.awayTeam || 'away'}`,
  )

const teamNamesOf = (match) => ({
  home: match?.home || match?.homeTeam || match?.home_team || 'Domicile',
  away: match?.away || match?.awayTeam || match?.away_team || 'Extérieur',
})

const isFinishedMatch = (match) => {
  const status = String(match?.status || '').toLowerCase()
  return FINISHED.has(status) || Boolean(match?.finished)
}

/** Indice de solidité cible 90+ pour un palier qualifié (≠ probabilité). */
export function computeSolidity(probability) {
  const p = clamp(Number(probability) || 0, 0, 1)
  return clamp(Math.round(MONTANTE_TARGET_SOLIDITY + (p - 0.58) * 130), 90, 99)
}

function candidateFromMarket(match, market, selection, probability, explicitOdds = null) {
  const rawProbability = Number(probability)
  // Accepte 0–1 comme 0–100 (certains flux exposent une confiance en %).
  const p = rawProbability > 1 ? rawProbability / 100 : rawProbability
  if (!Number.isFinite(p) || p <= 0 || p >= 1) return null
  const label = String(selection || '').trim()
  if (!label) return null
  const providedOdds = Number(explicitOdds)
  const odd =
    Number.isFinite(providedOdds) && providedOdds > 1
      ? round2(providedOdds)
      : calibrateOdd(p)
  const { home, away } = teamNamesOf(match)
  return {
    matchId: matchIdOf(match),
    match_id: matchIdOf(match),
    sport: match?.sport || 'football',
    competition: match?.leagueName || match?.competition || match?.league || '',
    homeTeam: home,
    home_team: home,
    awayTeam: away,
    away_team: away,
    home,
    away,
    kickoffISO: match?.kickoffISO || match?.kickoff || '',
    kickoff_iso: match?.kickoffISO || match?.kickoff || '',
    kickoff: match?.kickoff || '',
    market: String(market || 'Marché'),
    selection: label,
    probability: p,
    probabilityPct: pct(p),
    confidence: computeSolidity(p),
    solidity: computeSolidity(p),
    impliedPct: odd > 1 ? Math.round(100 / odd) : null,
    odds: odd,
    status: 'pending',
    source: 'Modèle Kôrô Kalkul',
    oddsComparison: buildOddsComparison({
      probability: p,
      marketOdd: odd,
      market: String(market || ''),
      selection: label,
      source: 'Calibration 1xBet',
      observedAt: new Date(),
    }),
  }
}

/** Tous les marchés disponibles d'un match, avec probabilité estimée. */
export function buildSingleSurePickMarkets(match) {
  if (!match) return []

  // 1) Marchés explicitement fournis (fixtures, tests, flux enrichis).
  if (Array.isArray(match.markets) && match.markets.length) {
    const explicit = []
    for (const market of match.markets) {
      if (!market) continue
      const p =
        market.probability ??
        market.p ??
        (Number.isFinite(Number(market.confidence)) ? Number(market.confidence) / 100 : null)
      const candidate = candidateFromMarket(
        match,
        market.market || market.marketLabel || 'Marché',
        market.selection || market.label || market.tip,
        p,
        market.odds ?? market.marketOdd ?? null,
      )
      if (candidate) explicit.push(candidate)
    }
    if (explicit.length) return explicit
  }

  // 2) Modèle / moteur multi-sport : 1N2, double chance, totaux, BTTS, 1re MT,
  //    ou sections de marchés du sport (basket, tennis, volley, hockey).
  let prediction = match.prediction || null
  if (!prediction) {
    try {
      prediction =
        match.sport && match.sport !== 'football'
          ? predictFixtureForSport(
              {
                ...match,
                id: matchIdOf(match),
                stats: match.stats || { home: {}, away: {} },
              },
              { sport: match.sport },
            )
          : analyzeWorldMatch(match)?.prediction || null
    } catch {
      prediction = null
    }
  }
  if (!prediction) return []

  const sport = match.sport || prediction.sport || 'football'
  const candidates = []
  const seen = new Set()
  const push = (market, selection, probability, explicitOdds = null) => {
    if (!probability) return
    const key = `${market}|${selection}`
    if (seen.has(key)) return
    seen.add(key)
    const candidate = candidateFromMarket(match, market, selection, probability, explicitOdds)
    if (candidate) candidates.push(candidate)
  }

  // Sections de marchés multi-sport (points, sets, jeux, périodes, vainqueur).
  if (Array.isArray(prediction.markets) && prediction.markets.length) {
    for (const section of prediction.markets) {
      const market = section.pickLabel || section.title || 'Marché'
      for (const row of section.rows || []) {
        if (row.kind === 'ou') {
          const over = Number(row.over)
          const under = Number(row.under)
          if (!Number.isFinite(over) || !Number.isFinite(under)) continue
          const takeOver = over >= under
          const unit = row.unit ? ` ${row.unit}` : ''
          push(
            market,
            `${takeOver ? 'Plus' : 'Moins'} de ${row.line}${unit}`,
            takeOver ? over : under,
          )
        } else if (row.kind === 'prob') {
          push(market, row.value ? `${row.label} (${row.value})` : row.label, row.p)
        }
      }
    }
    if (candidates.length) return candidates
  }

  const probs = prediction.result || prediction.probs || {}
  const dc = prediction.doubleChance || {}
  const goals = prediction.goals || {}
  const halves = prediction.halves || {}
  const { home, away } = teamNamesOf(match)
  const winnerMarket = sport === 'football' ? '1N2' : 'Vainqueur'
  push(winnerMarket, `Victoire ${home}`, probs.home)
  if (Number(probs.draw) > 0) push(winnerMarket, 'Match nul', probs.draw)
  push(winnerMarket, `Victoire ${away}`, probs.away)
  if (sport === 'football') {
    push('Double Chance', `1X — ${home} ou nul`, dc['1X'])
    push('Double Chance', `12 — pas de nul`, dc['12'])
    push('Double Chance', `X2 — ${away} ou nul`, dc.X2)
    push('Over/Under 1.5', 'Plus de 1,5 buts', goals.over15)
    push('Over/Under 1.5', 'Moins de 1,5 buts', goals.over15 != null ? 1 - goals.over15 : null)
    push('Over/Under 2.5', 'Plus de 2,5 buts', goals.over25)
    push('Over/Under 2.5', 'Moins de 2,5 buts', goals.over25 != null ? 1 - goals.over25 : null)
    push('Over/Under 3.5', 'Plus de 3,5 buts', goals.over35)
    push('Over/Under 3.5', 'Moins de 3,5 buts', goals.over35 != null ? 1 - goals.over35 : null)
    push('BTTS', 'Oui', goals.bttsYes)
    push('BTTS', 'Non', goals.bttsYes != null ? 1 - goals.bttsYes : goals.bttsNo)
    push('1re MT (mi-temps)', `Victoire ${home}`, halves.firstMore)
    push('1re MT (mi-temps)', 'Match nul', halves.equal)
    push('1re MT (mi-temps)', `Victoire ${away}`, halves.secondMore)
  }
  return candidates
}

/** Un match est éligible s'il est à venir, non exclu, avec un coup d'envoi futur. */
export function isMontanteEligibleMatch(match, excluded = new Set(), now = new Date()) {
  if (!match) return false
  if (isFinishedMatch(match)) return false
  if (excluded.has(matchIdOf(match))) return false
  const kickoff = match.kickoffISO || match.kickoff
  if (kickoff) {
    const timestamp = Date.parse(kickoff)
    if (Number.isFinite(timestamp) && timestamp <= new Date(now).getTime()) return false
  }
  return true
}

/**
 * Sélectionne le prochain palier : un seul match, cote calibrée 1xBet
 * strictement dans [1.48, 1.65], priorité à la probabilité estimée.
 */
export function selectNextSingleSurePick(matches, excludedMatchIds = [], now = new Date()) {
  const excluded = new Set(
    excludedMatchIds instanceof Set ? [...excludedMatchIds] : excludedMatchIds || [],
  )
  const candidates = []
  for (const match of Array.isArray(matches) ? matches : []) {
    if (!isMontanteEligibleMatch(match, excluded, now)) continue
    for (const candidate of buildSingleSurePickMarkets(match)) {
      if (
        !Number.isFinite(candidate.odds) ||
        candidate.odds < MONTANTE_MIN_ODDS ||
        candidate.odds > MONTANTE_MAX_ODDS
      ) {
        continue
      }
      candidates.push(candidate)
    }
  }
  if (!candidates.length) return null
  candidates.sort(
    (a, b) =>
      b.probability - a.probability ||
      b.confidence - a.confidence ||
      b.odds - a.odds ||
      String(a.matchId).localeCompare(String(b.matchId)),
  )
  const best = candidates[0]
  return {
    ...best,
    stepNumber: 1,
    step_number: 1,
    status: 'pending',
    createdAt: nowIso(),
    created_at: nowIso(),
  }
}

const scoreFromMatch = (match) => {
  const score = match?.score || match?.finalScore || match?.result?.score
  if (!score || typeof score !== 'object') return null
  const home = Number(score.home ?? score.homeScore)
  const away = Number(score.away ?? score.awayScore)
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null
  const half = match?.halfScore || match?.halftime || match?.score?.halftime || null
  const halfHome = half ? Number(half.home ?? half.homeScore) : null
  const halfAway = half ? Number(half.away ?? half.awayScore) : null
  return {
    home,
    away,
    halfScore:
      Number.isFinite(halfHome) && Number.isFinite(halfAway)
        ? { home: halfHome, away: halfAway }
        : null,
  }
}

/** Évalue un palier contre le match terminé. */
export function evaluateSingleSurePick(pick, match) {
  if (!pick || !match || !isFinishedMatch(match)) {
    return { status: 'pending', finalScore: pick?.final_score || null, evaluation: null }
  }
  const score = scoreFromMatch(match)
  if (!score) {
    return { status: 'pending', finalScore: null, evaluation: null }
  }
  const isHalf = /1re mt|mi-temps|half/i.test(String(pick.market || ''))
  const evaluation = evaluateSelection({
    marketId: pick.market || '',
    market: pick.market || '',
    selection: pick.selection || '',
    home: pick.homeTeam || pick.home || 'Domicile',
    away: pick.awayTeam || pick.away || 'Extérieur',
    score: { home: score.home, away: score.away },
    halfScore: isHalf ? score.halfScore : null,
  })
  const status =
    evaluation.validated === true ? 'won' : evaluation.validated === false ? 'lost' : 'pending'
  return {
    status,
    finalScore: `${score.home}-${score.away}`,
    evaluation,
  }
}

export const formatSingleSurePick = (pick) => {
  if (!pick) return ''
  const home = pick.homeTeam || pick.home || 'Domicile'
  const away = pick.awayTeam || pick.away || 'Extérieur'
  const probability = pick.probabilityPct ?? pct(pick.probability)
  return [
    'LA MONTANTE — 1 match · cote 1xBet 1.48–1.65',
    `${home} — ${away}`,
    `${pick.market} : ${pick.selection}`,
    `Probabilité estimée : ${probability} % · cote 1xBet ~${Number(pick.odds).toFixed(2)}`,
    `Solidité : ${pick.confidence ?? MONTANTE_TARGET_SOLIDITY} %+`,
  ].join('\n')
}

const roundRow = (pick, overrides = {}) => ({
  match_id: pick.match_id || pick.matchId,
  step_number: Number(pick.step_number ?? pick.stepNumber ?? 1) || 1,
  sport: pick.sport || 'football',
  competition: pick.competition || '',
  home_team: pick.home_team || pick.homeTeam || pick.home || 'Domicile',
  away_team: pick.away_team || pick.awayTeam || pick.away || 'Extérieur',
  kickoff_iso: pick.kickoff_iso || pick.kickoffISO || null,
  market: pick.market || 'Marché',
  selection: pick.selection || 'Sélection',
  probability: Number(pick.probability) || 0,
  confidence: Number(pick.confidence) || MONTANTE_TARGET_SOLIDITY,
  odds: Number(pick.odds) || 0,
  status: pick.status || 'pending',
  final_score: pick.final_score || pick.finalScore || null,
  resolved_at: pick.resolved_at || pick.resolvedAt || null,
  ...overrides,
})

const normalizeRow = (row = {}) => {
  const probability = Number(row.probability)
  const odds = Number(row.odds)
  return {
    id: row.id || null,
    matchId: row.match_id || row.matchId || '',
    match_id: row.match_id || row.matchId || '',
    stepNumber: Number(row.step_number ?? row.stepNumber ?? 1) || 1,
    step_number: Number(row.step_number ?? row.stepNumber ?? 1) || 1,
    sport: row.sport || 'football',
    competition: row.competition || '',
    homeTeam: row.home_team || row.homeTeam || 'Domicile',
    home_team: row.home_team || row.homeTeam || 'Domicile',
    awayTeam: row.away_team || row.awayTeam || 'Extérieur',
    away_team: row.away_team || row.awayTeam || 'Extérieur',
    home: row.home_team || row.homeTeam || 'Domicile',
    away: row.away_team || row.awayTeam || 'Extérieur',
    kickoffISO: row.kickoff_iso || row.kickoffISO || '',
    kickoff_iso: row.kickoff_iso || row.kickoffISO || '',
    market: row.market || 'Marché',
    selection: row.selection || 'Sélection',
    probability: Number.isFinite(probability) ? probability : 0,
    probabilityPct: Number.isFinite(probability) ? pct(probability) : 0,
    confidence: Number(row.confidence) || MONTANTE_TARGET_SOLIDITY,
    solidity: Number(row.confidence) || MONTANTE_TARGET_SOLIDITY,
    impliedPct: odds > 1 ? Math.round(100 / odds) : null,
    odds: Number.isFinite(odds) ? odds : 0,
    status: row.status || 'pending',
    finalScore: row.final_score || row.finalScore || null,
    final_score: row.final_score || row.finalScore || null,
    createdAt: row.created_at || row.createdAt || null,
    resolvedAt: row.resolved_at || row.resolvedAt || null,
    source: row.source || 'cloud',
  }
}

const readLocalState = () => {
  try {
    if (typeof localStorage === 'undefined') return { activePick: null, history: [] }
    const raw = localStorage.getItem(MONTANTE_STORAGE_KEY)
    if (!raw) return { activePick: null, history: [] }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return {
        activePick: parsed.find((item) => item?.status === 'pending') || null,
        history: parsed.filter((item) => item && item.status !== 'pending'),
      }
    }
    return {
      activePick: parsed?.activePick || parsed?.active || null,
      history: Array.isArray(parsed?.history) ? parsed.history : [],
    }
  } catch {
    return { activePick: null, history: [] }
  }
}

const writeLocalState = ({ activePick = null, history = [] }) => {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(
      MONTANTE_STORAGE_KEY,
      JSON.stringify({
        activePick: activePick || null,
        history: Array.isArray(history) ? history : [],
        updatedAt: nowIso(),
      }),
    )
  } catch {
    /* stockage indisponible : le cloud reste la source de vérité */
  }
}

const mergeHistory = (...lists) => {
  const byId = new Map()
  for (const list of lists) {
    for (const raw of Array.isArray(list) ? list : []) {
      if (!raw?.matchId && !raw?.match_id) continue
      const item = normalizeRow(raw)
      const existing = byId.get(item.matchId)
      if (!existing) {
        byId.set(item.matchId, item)
        continue
      }
      const currentTime = Date.parse(item.resolvedAt || item.createdAt || 0) || 0
      const existingTime = Date.parse(existing.resolvedAt || existing.createdAt || 0) || 0
      if (currentTime >= existingTime) byId.set(item.matchId, item)
    }
  }
  return [...byId.values()].sort((a, b) => a.stepNumber - b.stepNumber)
}

/** Charge l'état La Montante : cache local + Supabase (source communautaire). */
export async function loadSingleSurePickState({ localOnly = false, now = new Date() } = {}) {
  const local = readLocalState()
  let remoteRows = []
  if (!localOnly && supabase) {
    try {
      const { data, error } = await supabase
        .from('single_sure_picks')
        .select('*')
        .order('step_number', { ascending: true })
      if (error) throw error
      remoteRows = Array.isArray(data) ? data.map((row) => normalizeRow({ ...row, source: 'cloud' })) : []
    } catch {
      remoteRows = []
    }
  }
  const remoteHistory = remoteRows.filter((item) => item.status !== 'pending')
  const remoteActive = remoteRows
    .filter((item) => item.status === 'pending')
    .sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0))[0] || null
  const history = mergeHistory(local.history, remoteHistory)
  const localActive = local.activePick ? normalizeRow(local.activePick) : null
  let activePick = localActive || remoteActive
  if (activePick && history.some((item) => item.matchId === activePick.matchId)) {
    activePick = null
  }
  return { activePick, history, now }
}

const excludedFor = (history, extra = []) => [
  ...new Set([
    ...(Array.isArray(history) ? history : []).map((item) => item.matchId).filter(Boolean),
    ...(extra instanceof Set ? [...extra] : extra || []),
  ]),
]

const persistRemote = async (rows = []) => {
  if (!supabase || !rows.length) return false
  try {
    const { error } = await supabase
      .from('single_sure_picks')
      .upsert(rows.map((row) => roundRow(row)), { onConflict: 'match_id' })
    return !error
  } catch {
    return false
  }
}

const lessonFor = (pick, match, outcome) => ({
  review: {
    id: `${pick.matchId}|${outcome.status}|${outcome.finalScore || ''}`,
    matchId: pick.matchId,
    home: pick.homeTeam || pick.home,
    away: pick.awayTeam || pick.away,
    sport: pick.sport || 'football',
    competition: pick.competition || '',
    score: match?.score || null,
    selectedMarketId: pick.market,
    selection: pick.selection,
    outcome: outcome.status,
    lessons: [
      `LA MONTANTE palier #${pick.stepNumber || pick.step_number || 1} : ${outcome.status === 'won' ? 'validé' : 'perdu'} (${pick.selection} @ ${pick.odds})`,
    ],
  },
  match: match || { home: pick.homeTeam, away: pick.awayTeam },
  outcome: outcome.status,
  userId: 'la-montante',
})

const runLesson = async (pick, match, outcome, recordLesson) => {
  try {
    if (typeof recordLesson === 'function') {
      await recordLesson(lessonFor(pick, match, outcome))
      return true
    }
    const mod = await import('./aiAdvisor.js')
    if (typeof mod.recordPostMatchLesson === 'function') {
      await mod.recordPostMatchLesson(lessonFor(pick, match, outcome))
    }
    return true
  } catch {
    return false
  }
}

/**
 * Cycle de vie : résout le palier actif dès que son match est terminé,
 * l'archive, enregistre la leçon et sélectionne le prochain match qualifié.
 */
export async function syncSingleSurePickLifecycle(matches, options = {}) {
  // Compatibilité : syncSingleSurePickLifecycle({ matches, ...options })
  const input = Array.isArray(matches) ? matches : matches?.matches || []
  const opts = Array.isArray(matches) ? options || {} : { ...(matches || {}), ...(options || {}) }
  const now = opts.now ? new Date(opts.now) : new Date()
  const persist = opts.persist !== false
  const state = opts.state || (await loadSingleSurePickState({ localOnly: opts.localOnly, now }))
  let activePick = opts.activePick ? normalizeRow(opts.activePick) : state.activePick
  let history = mergeHistory(opts.history || [], state.history)
  let resolved = null
  let lessonSaved = false
  let changed = false

  if (activePick) {
    let match = findMatchForPick(activePick, input)
    let outcome = evaluateSingleSurePick(activePick, match)

    // J-1 + J + J+1 couvre normalement le match actif. Si le match a dépassé
    // 2h30 sans score dans le flux principal (source muette / cache), on
    // interroge explicitement les résultats sur la date exacte du match.
    const kickoffRaw =
      activePick.kickoffISO ||
      activePick.kickoff_iso ||
      match?.kickoffISO ||
      match?.kickoff ||
      ''
    const kickoffMs = Date.parse(kickoffRaw)
    const overdue =
      Number.isFinite(kickoffMs) && now.getTime() - kickoffMs > 2.5 * 60 * 60 * 1000
    const hasFinalScore = Boolean(match && isFinishedMatch(match) && scoreFromMatch(match))
    if (overdue && !hasFinalScore) {
      try {
        const date = new Date(kickoffMs).toISOString().slice(0, 10)
        const fetchResults = opts.fetchResults || fetchWorldResultsForDates
        const result = await fetchResults([date])
        const fetched = Array.isArray(result?.matches) ? result.matches : []
        const resolvedMatch = findMatchForPick(activePick, fetched)
        if (resolvedMatch) {
          match = resolvedMatch
          outcome = evaluateSingleSurePick(activePick, match)
        }
      } catch {
        /* le flux principal reste la source de vérité */
      }
    }

    if (outcome.status === 'won' || outcome.status === 'lost') {
      resolved = {
        ...activePick,
        status: outcome.status,
        finalScore: outcome.finalScore,
        final_score: outcome.finalScore,
        resolvedAt: now.toISOString(),
        resolved_at: now.toISOString(),
      }
      history = mergeHistory(history, [resolved])
      activePick = null
      changed = true
      lessonSaved = await runLesson(resolved, match, outcome, opts.recordLesson)
      if (persist) {
        await persistRemote([resolved])
      }
    } else if (overdue && !hasFinalScore) {
      // Match passé depuis > 2h30 et toujours aucun score (source muette,
      // match expiré ou hors fenêtre) : on archive le palier comme « expiré »
      // pour ne jamais bloquer LA MONTANTE, puis on passe au palier suivant.
      resolved = {
        ...activePick,
        status: 'expired',
        expired: true,
        finalScore: null,
        final_score: null,
        resolvedAt: now.toISOString(),
        resolved_at: now.toISOString(),
      }
      history = mergeHistory(history, [resolved])
      activePick = null
      changed = true
      if (persist) {
        await persistRemote([resolved])
      }
    }
  }

  if (!activePick) {
    const next = selectNextSingleSurePick(
      input,
      excludedFor(history, opts.excludedMatchIds),
      now,
    )
    if (next) {
      const step = Math.max(0, ...history.map((item) => Number(item.stepNumber) || 0)) + 1
      activePick = normalizeRow({
        ...next,
        stepNumber: step,
        step_number: step,
        status: 'pending',
        createdAt: now.toISOString(),
        created_at: now.toISOString(),
      })
      changed = true
      if (persist) {
        await persistRemote([activePick])
      }
    }
  }

  if (persist) writeLocalState({ activePick, history })
  return {
    activePick,
    history,
    resolved,
    lessonSaved,
    changed,
    stats: computeSingleSurePickStats([...(history || []), ...(activePick ? [activePick] : [])]),
    matches: input,
  }
}

/** Retrouve le match correspondant à un palier (id, puis équipes + date). */
export function findMatchForPick(pick, matches = []) {
  if (!pick) return null
  const list = Array.isArray(matches) ? matches : []
  const byId = list.find((match) => matchIdOf(match) === String(pick.matchId || pick.match_id))
  if (byId) return byId
  const home = normalizeText(pick.homeTeam || pick.home_team || pick.home)
  const away = normalizeText(pick.awayTeam || pick.away_team || pick.away)
  const day = String(pick.kickoffISO || pick.kickoff_iso || '').slice(0, 10)
  return (
    list.find((match) => {
      const names = teamNamesOf(match)
      return (
        normalizeText(names.home) === home &&
        normalizeText(names.away) === away &&
        (!day || String(match.kickoffISO || '').slice(0, 10) === day)
      )
    }) || null
  )
}

/**
 * Bilan exact : X / N validés, série en cours, cote moyenne, bankroll témoin.
 * Base 10 000 FCFA, mise fixe 1 000 FCFA par palier.
 */
export function computeSingleSurePickStats(historyList = []) {
  const list = (Array.isArray(historyList) ? historyList : [])
    .filter((item) => item && (item.matchId || item.match_id))
    .map((item) => normalizeRow(item))
  const chronological = [...list].sort((a, b) => a.stepNumber - b.stepNumber)
  const resolved = chronological.filter((item) => item.status === 'won' || item.status === 'lost')
  const pending = chronological.filter((item) => item.status === 'pending')
  const won = resolved.filter((item) => item.status === 'won').length
  const lost = resolved.filter((item) => item.status === 'lost').length
  const totalResolved = won + lost
  const winRate = totalResolved ? Math.round((won / totalResolved) * 1000) / 10 : 0
  const avgOdds = resolved.length
    ? round2(resolved.reduce((acc, item) => acc + (Number(item.odds) || 0), 0) / resolved.length)
    : 0

  let bankroll = MONTANTE_BASE_BANKROLL
  let bestStreak = 0
  let streak = 0
  const evolution = [{ step: 0, bankroll, label: 'Départ', status: 'base' }]
  for (const item of resolved) {
    const stake = MONTANTE_STAKE
    const odd = Number(item.odds) || 0
    if (item.status === 'won') {
      bankroll += stake * (odd - 1)
      streak += 1
      bestStreak = Math.max(bestStreak, streak)
    } else {
      bankroll -= stake
      streak = 0
    }
    evolution.push({
      step: item.stepNumber,
      bankroll: Math.round(bankroll),
      status: item.status,
      label: `Palier #${item.stepNumber}`,
      odds: odd,
      matchId: item.matchId,
    })
  }
  let currentStreak = 0
  for (let i = resolved.length - 1; i >= 0; i -= 1) {
    if (resolved[i].status === 'won') currentStreak += 1
    else break
  }

  return {
    total: chronological.length,
    resolved: totalResolved,
    won,
    lost,
    pending: pending.length,
    currentStep: totalResolved + 1,
    activeStep: pending[0]?.stepNumber || totalResolved + 1,
    currentStreak,
    bestStreak,
    winRate,
    winRateLabel: `${won} / ${totalResolved}`,
    avgOdds,
    baseBankroll: MONTANTE_BASE_BANKROLL,
    bankroll: Math.round(bankroll),
    profit: Math.round(bankroll - MONTANTE_BASE_BANKROLL),
    roi: totalResolved
      ? Math.round(((bankroll - MONTANTE_BASE_BANKROLL) / (totalResolved * MONTANTE_STAKE)) * 1000) / 10
      : 0,
    stake: MONTANTE_STAKE,
    evolution,
    current: pending[0] || null,
  }
}

export default {
  selectNextSingleSurePick,
  syncSingleSurePickLifecycle,
  computeSingleSurePickStats,
  loadSingleSurePickState,
  buildSingleSurePickMarkets,
  evaluateSingleSurePick,
  findMatchForPick,
  formatSingleSurePick,
}

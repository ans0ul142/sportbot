/**
 * Synchronisation multi-appareils des « Analyses récentes ».
 * - localStorage : cache visiteur + cache hors-ligne (sportbot:recent_analyses)
 * - Supabase : public.user_analyses (authentifié, RLS auth.uid() = user_id)
 */
import { supabase } from './supabase.js'

export const ANALYSES_STORAGE_KEY = 'sportbot:recent_analyses'
export const LEGACY_ANALYSES_KEY = 'sportbot:analyses'
const LOCAL_MAX = 50
const DEFAULT_LIMIT = 25

const nowIso = () => new Date().toISOString()
const today = () => new Date().toISOString().slice(0, 10)

const clone = (value) => {
  if (value === null || value === undefined) return value ?? null
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return null
  }
}

const dateKey = (value) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  return raw.length >= 10 ? raw.slice(0, 10) : raw
}

/** Clé stable d'un match : sport:home:away:date. */
export function analysisMatchKey(result = {}, form = null) {
  const sport = result?.sport || result?.meta?.sport || form?.sport || 'football'
  const home = result?.meta?.home || result?.home || form?.home || 'Domicile'
  const away = result?.meta?.away || result?.away || form?.away || 'Extérieur'
  const rawDate =
    result?.meta?.date ||
    result?.meta?.matchDate ||
    result?.meta?.kickoffISO ||
    result?.date ||
    result?.meta?.kickoff ||
    today()
  return `${sport}:${home}:${away}:${dateKey(rawDate) || today()}`
}

const statusOf = (result, matchStatus) =>
  String(
    matchStatus ||
      result?.meta?.matchStatus ||
      result?.meta?.status ||
      result?.matchStatus ||
      result?.status ||
      'pending',
  ).toLowerCase()

const scoreOf = (result, finalScore) => {
  if (finalScore) return String(finalScore)
  if (result?.meta?.finalScore) return String(result.meta.finalScore)
  if (result?.finalScore) return String(result.finalScore)
  const score = result?.meta?.score || result?.score
  if (score && Number.isFinite(Number(score.home)) && Number.isFinite(Number(score.away))) {
    return `${Number(score.home)}-${Number(score.away)}`
  }
  return null
}

const confidenceOf = (result) => {
  const raw = result?.confidence?.global ?? result?.confidence
  const value = Number(raw)
  return Number.isFinite(value) ? Math.round(value) : null
}

/** Construit une ligne normalisée (local ou cloud) prête à stocker. */
export function buildAnalysisRecord({
  userId = null,
  result = null,
  proReport = null,
  narrative = '',
  bettorProfile = '',
  form = null,
  matchKey = null,
  matchStatus = null,
  finalScore = null,
  existing = null,
  now = nowIso(),
} = {}) {
  if (!result?.meta?.home || !result?.meta?.away) {
    throw new Error('Analyse invalide : équipes manquantes.')
  }
  const key = matchKey || analysisMatchKey(result, form)
  const sport = result.sport || result.meta?.sport || form?.sport || 'football'
  const home = result.meta.home
  const away = result.meta.away
  const competition = result.meta?.competition || form?.competition || ''
  const status = statusOf(result, matchStatus)
  const score = scoreOf(result, finalScore)
  const payload = {
    result: clone(result),
    form: form ? clone(form) : existing?.result_payload?.form || null,
    proReport: proReport ? clone(proReport) : existing?.result_payload?.proReport || null,
    narrative: String(narrative ?? existing?.result_payload?.narrative ?? ''),
    bettorProfile: bettorProfile || existing?.result_payload?.bettorProfile || 'equilibre',
    matchStatus: status,
    finalScore: score,
    savedAt: now,
  }
  const record = {
    id: existing?.id || null,
    user_id: userId || null,
    match_key: key,
    sport,
    competition,
    home_team: home,
    away_team: away,
    confidence: confidenceOf(result),
    bettor_profile: bettorProfile || 'equilibre',
    result_payload: payload,
    match_status: status,
    final_score: score,
    created_at: existing?.created_at || now,
    updated_at: now,
    // Champs pratiques pour l'UI et la restauration.
    at: now,
    home,
    away,
    form: payload.form,
    result: payload.result,
    proReport: payload.proReport,
    narrative: payload.narrative,
    bettorProfile: payload.bettorProfile,
    homeP: Number(result.meta?.homeP ?? payload.result?.result?.home),
    source: existing?.source || 'local',
    synced: Boolean(existing?.synced),
  }
  return record
}

const hydrateRecord = (row = {}) => {
  const payload = row.result_payload && typeof row.result_payload === 'object'
    ? row.result_payload
    : {}
  const result = payload.result || row.result || null
  const home = row.home_team || row.home || result?.meta?.home || 'Domicile'
  const away = row.away_team || row.away || result?.meta?.away || 'Extérieur'
  const sport = row.sport || result?.sport || 'football'
  const matchKey =
    row.match_key ||
    (result ? analysisMatchKey(result, payload.form) : `${sport}:${home}:${away}:${today()}`)
  const updated = row.updated_at || row.at || payload.savedAt || nowIso()
  return {
    ...row,
    id: row.id || null,
    user_id: row.user_id || null,
    match_key: matchKey,
    sport,
    competition: row.competition || result?.meta?.competition || '',
    home_team: home,
    away_team: away,
    confidence: row.confidence ?? confidenceOf(result),
    bettor_profile: row.bettor_profile || payload.bettorProfile || 'equilibre',
    result_payload: {
      ...payload,
      result,
      narrative: payload.narrative ?? row.narrative ?? '',
      proReport: payload.proReport ?? row.proReport ?? null,
      bettorProfile: payload.bettorProfile ?? row.bettorProfile ?? 'equilibre',
    },
    match_status: row.match_status || payload.matchStatus || 'pending',
    final_score: row.final_score ?? payload.finalScore ?? null,
    created_at: row.created_at || updated,
    updated_at: updated,
    at: updated,
    home,
    away,
    form: payload.form || row.form || null,
    result,
    proReport: payload.proReport || row.proReport || null,
    narrative: payload.narrative ?? row.narrative ?? '',
    bettorProfile: payload.bettorProfile ?? row.bettorProfile ?? 'equilibre',
    homeP: row.homeP ?? Number(result?.result?.home ?? NaN),
    source: row.source || 'local',
  }
}

const readLegacyAnalyses = () => {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(LEGACY_ANALYSES_KEY)
    if (!raw) return []
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list
      .filter((item) => item?.home && item?.away)
      .map((item) => {
        const pseudoResult = {
          sport: item.sport || 'football',
          meta: { home: item.home, away: item.away, competition: item.competition || '' },
        }
        const at = item.at || nowIso()
        return hydrateRecord({
          user_id: null,
          match_key: analysisMatchKey(pseudoResult, item.form),
          sport: item.sport || 'football',
          competition: item.competition || '',
          home_team: item.home,
          away_team: item.away,
          confidence: item.confidence,
          bettor_profile: 'equilibre',
          result_payload: {
            result: null,
            form: item.form || null,
            proReport: null,
            narrative: '',
            bettorProfile: 'equilibre',
            savedAt: at,
          },
          match_status: 'pending',
          final_score: null,
          created_at: at,
          updated_at: at,
          legacy: true,
        })
      })
  } catch {
    return []
  }
}

export function readLocalAnalyses() {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(ANALYSES_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.map(hydrateRecord)
    }
    return readLegacyAnalyses().map(hydrateRecord)
  } catch {
    return []
  }
}

export function writeLocalAnalyses(list = []) {
  try {
    if (typeof localStorage === 'undefined') return
    const cleaned = (Array.isArray(list) ? list : [])
      .filter((item) => item && item.match_key)
      .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
      .slice(0, LOCAL_MAX)
    localStorage.setItem(ANALYSES_STORAGE_KEY, JSON.stringify(cleaned))
  } catch {
    /* quota / stockage indisponible : le cloud reste la source de vérité */
  }
}

const cloudRow = (record) => ({
  user_id: record.user_id,
  match_key: record.match_key,
  sport: record.sport || 'football',
  competition: record.competition || '',
  home_team: record.home_team,
  away_team: record.away_team,
  confidence: record.confidence,
  bettor_profile: record.bettor_profile || 'equilibre',
  result_payload: record.result_payload,
  match_status: record.match_status || 'pending',
  final_score: record.final_score || null,
  updated_at: record.updated_at || nowIso(),
})

const fromCloudRow = (row = {}) =>
  hydrateRecord({
    ...row,
    source: 'cloud',
    synced: true,
    at: row.updated_at || row.created_at || nowIso(),
  })

const sortAnalyses = (list = []) =>
  [...list].sort((a, b) =>
    String(b.updated_at || b.at || '').localeCompare(String(a.updated_at || a.at || '')),
  )

const upsertCloud = async (records = []) => {
  if (!supabase || !records.length) return { ok: false, skipped: true }
  try {
    const rows = records.map(cloudRow)
    const { error } = await supabase
      .from('user_analyses')
      .upsert(rows, { onConflict: 'user_id,match_key' })
    if (error) throw error
    return { ok: true }
  } catch (error) {
    return { ok: false, error }
  }
}

/**
 * Sauvegarde une analyse dans le cache local et, pour un utilisateur connecté,
 * dans public.user_analyses. Une panne cloud ne perd jamais le cache local.
 */
export async function saveUserAnalysis({
  userId = null,
  result = null,
  proReport = null,
  narrative = '',
  bettorProfile = '',
  form = null,
  matchKey = null,
  matchStatus = null,
  finalScore = null,
} = {}) {
  if (!result?.meta?.home || !result?.meta?.away) {
    throw new Error('Analyse invalide : équipes manquantes.')
  }
  const key = matchKey || analysisMatchKey(result, form)
  const local = readLocalAnalyses()
  const existing = local.find(
    (item) =>
      item.match_key === key &&
      (item.user_id || null) === (userId || null),
  )
  let record = buildAnalysisRecord({
    userId,
    result,
    proReport,
    narrative,
    bettorProfile,
    form,
    matchKey: key,
    matchStatus,
    finalScore,
    existing,
  })
  const others = local.filter(
    (item) =>
      !(
        item.match_key === key &&
        (item.user_id || null) === (userId || null)
      ),
  )
  writeLocalAnalyses([record, ...others])

  if (userId && supabase) {
    const saved = await upsertCloud([record])
    if (saved.ok) {
      record = { ...record, synced: true, source: 'local' }
      writeLocalAnalyses([
        record,
        ...others.filter(
          (item) =>
            !(item.match_key === key && (item.user_id || null) === (userId || null)),
        ),
      ])
    } else {
      record = {
        ...record,
        synced: false,
        syncError: saved.error?.message || 'Synchronisation cloud indisponible.',
      }
      writeLocalAnalyses([record, ...others])
    }
  }
  return record
}

/**
 * Charge les analyses d'un utilisateur depuis Supabase, fusionne avec le cache
 * local (déduplication match_key) et pousse les locales non synchronisées.
 * Sans utilisateur : repli localStorage pour les visiteurs.
 */
export async function fetchUserAnalyses(userId = null, { limit = DEFAULT_LIMIT } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || DEFAULT_LIMIT))
  const localAll = readLocalAnalyses()
  if (!userId) {
    return sortAnalyses(localAll.filter((item) => !item.user_id)).slice(0, safeLimit)
  }

  const localUser = localAll.filter(
    (item) => !item.user_id || item.user_id === userId,
  )
  let cloud = []
  let cloudError = null
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('user_analyses')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(safeLimit)
      if (error) throw error
      cloud = (data || []).map(fromCloudRow)
    } catch (error) {
      cloudError = error
    }
  }

  const byKey = new Map()
  for (const item of cloud) {
    if (!item.match_key) continue
    byKey.set(item.match_key, { ...item, source: 'cloud', synced: true })
  }

  const toPush = []
  for (const item of localUser) {
    if (!item.match_key) continue
    const cloudItem = byKey.get(item.match_key)
    const localTime = Date.parse(item.updated_at || item.at || 0) || 0
    const cloudTime = cloudItem
      ? Date.parse(cloudItem.updated_at || cloudItem.at || 0) || 0
      : 0
    const localWins =
      !cloudItem ||
      localTime > cloudTime ||
      (localTime === cloudTime && item.synced === false)
    if (localWins) {
      byKey.set(item.match_key, {
        ...item,
        user_id: userId,
        source: 'local',
        synced: cloudItem ? Boolean(item.synced) : false,
      })
      if (!cloudItem || localTime >= cloudTime || item.synced === false) {
        toPush.push({ ...item, user_id: userId })
      }
    } else if (cloudItem) {
      byKey.set(item.match_key, cloudItem)
    }
  }

  if (!cloudError && toPush.length) {
    const saved = await upsertCloud(toPush)
    if (saved.ok) {
      for (const pushed of toPush) {
        const current = byKey.get(pushed.match_key)
        if (current) byKey.set(pushed.match_key, { ...current, synced: true })
      }
    }
  }

  const merged = sortAnalyses([...byKey.values()]).slice(0, safeLimit)
  // Cache local : conserve les analyses des autres utilisateurs/visiteurs.
  const otherLocal = localAll.filter(
    (item) => item.user_id && item.user_id !== userId,
  )
  writeLocalAnalyses([
    ...merged.map((item) => ({ ...item, source: item.source || 'cloud' })),
    ...otherLocal,
  ])
  return merged
}

/**
 * Vide le cache local (y compris l'ancienne clé) et supprime les analyses
 * cloud de l'utilisateur connecté.
 */
export async function clearUserAnalyses(userId = null) {
  let clearedLocal = false
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(ANALYSES_STORAGE_KEY)
      localStorage.removeItem(LEGACY_ANALYSES_KEY)
      clearedLocal = true
    }
  } catch {
    clearedLocal = false
  }
  if (!userId || !supabase) return { ok: true, clearedLocal, clearedCloud: false }
  try {
    const { error } = await supabase
      .from('user_analyses')
      .delete()
      .eq('user_id', userId)
    if (error) throw error
    return { ok: true, clearedLocal, clearedCloud: true }
  } catch (error) {
    return {
      ok: false,
      clearedLocal,
      clearedCloud: false,
      error: error?.message || 'Suppression cloud impossible.',
    }
  }
}

export default {
  saveUserAnalysis,
  fetchUserAnalyses,
  clearUserAnalyses,
  readLocalAnalyses,
  writeLocalAnalyses,
  analysisMatchKey,
  buildAnalysisRecord,
}

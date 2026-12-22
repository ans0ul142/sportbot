/**
 * Proxy serverless Vercel — matchs mondiaux 5 sports.
 *
 * Sources 100 % gratuites, sans clé API :
 *   · ESPN Scoreboard (football agrégé, NBA/NCAA, ATP/WTA, NHL)
 *   · TheSportsDB (les 5 sports, dont volleyball et ligues nationales)
 *
 * Cache CDN court : 30 s, stale-while-revalidate 30 s. Les scores finaux
 * J-1/J sont fusionnés à chaque requête avant la réponse.
 *
 * Exemple : /api/world-fixtures?sport=football&status=upcoming
 */
import {
  applyWorldResultsAndExpiry,
  fetchWorldFixtures,
  fetchWorldResultsForDates,
  resultDatesFor,
  worldDates,
} from '../src/lib/api.js'

export default async function handler(req, res) {
  const sport = typeof req.query?.sport === 'string' ? req.query.sport : null
  const status = typeof req.query?.status === 'string' ? req.query.status : null
  const force = Boolean(req.query?.refresh)
  const limit = Number(req.query?.limit)
  const allowedSports = ['football', 'basketball', 'volleyball', 'tennis', 'hockey']
  const allowedStatuses = ['live', 'upcoming', 'finished']
  const requestedDays = Number(req.query?.days)
  const days = requestedDays === 3 ? 3 : 2
  // Par défaut : J-1 + J + J+1. `includeYesterday=0` permet de revenir à J/J+1.
  const includeYesterday = req.query?.includeYesterday !== '0'

  try {
    let world = await fetchWorldFixtures({
      force,
      dates: worldDates(new Date(), days, includeYesterday),
      includeYesterday,
    })
    // Repli de sécurité : si la fenêtre 3 jours ne renvoie rien (source
    // momentanément muette), on tente la fenêtre 2 jours déjà éprouvée.
    if (!world.matches?.length && days === 3) {
      try {
        const narrow = await fetchWorldFixtures({
          force,
          dates: worldDates(new Date(), 2, includeYesterday),
          includeYesterday,
        })
        if (narrow.matches?.length) world = { ...narrow, fallbackDays: 3 }
      } catch {
        /* conserve le résultat 3 jours */
      }
    }
    // Fusion systématique des résultats finaux de J-1 et J (ESPN/TheSportsDB)
    // avant tout filtrage : un match de la veille ne doit jamais être renvoyé
    // en upcoming/live sans score final.
    const now = Date.now()
    let results = []
    try {
      const response = await fetchWorldResultsForDates(resultDatesFor(new Date(now)))
      results = response?.matches || []
    } catch {
      results = []
    }
    const resolved = applyWorldResultsAndExpiry(world.matches || [], results, { now })
    if (resolved.matches.length) {
      world = {
        ...world,
        matches: resolved.matches,
        bySport: resolved.bySport,
        resultsMerged: resolved.merged,
        resolvedCount: resolved.resolved,
        expiredCount: resolved.expired,
      }
    }

    let matches = world.matches

    if (sport && allowedSports.includes(sport)) {
      matches = matches.filter((match) => match.sport === sport)
    }
    if (status && allowedStatuses.includes(status)) {
      matches = matches.filter((match) => match.status === status)
    }
    if (Number.isFinite(limit) && limit > 0) {
      matches = matches.slice(0, limit)
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30')
    res.setHeader('CDN-Cache-Control', 's-maxage=30, stale-while-revalidate=30')
    res.setHeader('Vercel-CDN-Cache-Control', 's-maxage=30, stale-while-revalidate=30')
    // Les détails techniques ESPN/TheSportsDB restent côté serveur : le client
    // ne reçoit qu'une indication courte et exploitable.
    const { error: _technicalError, ...safeWorld } = world
    res.status(200).json({
      ...safeWorld,
      matches,
      error: world.matches.length ? null : 'Données mondiales temporairement indisponibles.',
      filteredBy: { sport, status },
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store')
    res.status(502).json({
      matches: [],
      bySport: {},
      error: 'Données mondiales temporairement indisponibles.',
      generatedAt: new Date().toISOString(),
    })
  }
}

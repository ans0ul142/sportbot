import { useCallback, useEffect, useRef, useState } from 'react'
import { clockMinute, isMinorLeague, updateTrack } from '../lib/oddsDrops.js'
import { fetchFinalScore, fetchLiveMatches, fetchTotals, readOddsKey, saveOddsKey } from '../lib/inferSports.js'

const JOURNAL_KEY = 'sportbot:cotes-anormales'
const JOURNAL_MAX = 500
const PERIOD_KEY = 90e3 // la source gratuite se met à jour toutes les 90 s
const PERIOD_TRIAL = 180e3
const TRIAL_MATCHES = 3
const RESULT_DELAY = 45 * 6e4

const readJournal = () => {
  try {
    const list = JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** Matchs à suivre : encore assez de temps ; petits championnats d'abord. */
const pickMatches = (matches, limit) =>
  matches
    .filter((entry) => {
      const minute = clockMinute(entry.clock)
      return entry.book_count > 0 && minute !== null && minute < 85
    })
    .sort((a, b) => Number(isMinorLeague(b.league)) - Number(isMinorLeague(a.league)) || b.book_count - a.book_count)
    .slice(0, limit)

/** Surveillance tant que la page est ouverte ; journal gardé sur l'appareil. */
export function useOddsWatch({ onAlert } = {}) {
  const [key, setKey] = useState(readOddsKey)
  const [running, setRunning] = useState(true)
  const [state, setState] = useState({ matches: [], alerts: [], checkedAt: null, error: '', busy: false })
  const [journal, setJournal] = useState(readJournal)
  const tracks = useRef(new Map())
  const journalRef = useRef(journal)
  const notify = useRef(onAlert)
  notify.current = onAlert

  const store = useCallback((update) => {
    const next = update(journalRef.current).slice(0, JOURNAL_MAX)
    journalRef.current = next
    setJournal(next)
    try {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(next))
    } catch {
      /* stockage plein : le journal reste visible jusqu'à la fermeture */
    }
  }, [])

  const settle = useCallback(async () => {
    const now = Date.now()
    const waiting = journalRef.current.filter((item) => !item.result && now - item.at > RESULT_DELAY).slice(0, 5)
    for (const item of waiting) {
      const score = await fetchFinalScore(item.eventId, key)
      if (score) store((list) => list.map((row) => (row.id === item.id ? { ...row, result: score } : row)))
    }
  }, [key, store])

  useEffect(() => {
    if (!running) return undefined
    let alive = true
    let timer = null
    const scan = async () => {
      let wait = key ? PERIOD_KEY : PERIOD_TRIAL
      setState((current) => ({ ...current, busy: true }))
      try {
        const live = await fetchLiveMatches(key)
        const watched = pickMatches(live, key ? 100 : TRIAL_MATCHES)
        const totals = await fetchTotals(watched.map((entry) => entry.event_id), key)
        if (!alive) return
        const now = Date.now()
        const next = new Map()
        const alerts = []
        for (const entry of watched) {
          const previous = tracks.current.get(entry.event_id)
          const { track, alert } = updateTrack(previous, { entry, quotes: totals[entry.event_id], now })
          next.set(entry.event_id, track)
          if (!alert) continue
          alerts.push(alert)
          const known = journalRef.current.some((item) => item.id === alert.id)
          if (alert.status === 'confirmed' && !known) {
            store((list) => [alert, ...list])
            notify.current?.(alert)
          }
        }
        tracks.current = next
        setState({ matches: watched, liveCount: live.length, alerts, checkedAt: now, error: '', busy: false })
        await settle()
      } catch (error) {
        if (!alive) return
        if (error.status === 401 || error.status === 403) wait = null
        else wait = Math.max(wait, (error.retryAfter || 0) * 1000)
        setState((current) => ({ ...current, error: error.message || 'Contrôle impossible.', busy: false }))
      }
      if (alive && wait) timer = setTimeout(scan, Math.min(wait, 6 * 36e5))
    }
    scan()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [key, running, settle, store])

  return {
    ...state,
    journal,
    running,
    hasKey: Boolean(key),
    trialMatches: TRIAL_MATCHES,
    setRunning,
    changeKey: (value) => {
      tracks.current = new Map()
      setKey(saveOddsKey(value))
    },
    setTyped: (id, typed) => store((list) => list.map((item) => (item.id === id ? { ...item, typed } : item))),
    removeAlert: (id) => store((list) => list.filter((item) => item.id !== id)),
  }
}

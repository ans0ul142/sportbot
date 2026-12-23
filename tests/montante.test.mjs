import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { readFile } from 'node:fs/promises'

import {
  MONTANTE_STORAGE_KEY,
  buildSingleSurePickMarkets,
  computeSingleSurePickStats,
  evaluateSingleSurePick,
  loadSingleSurePickState,
  selectNextSingleSurePick,
  syncSingleSurePickLifecycle,
} from '../src/lib/singleSurePick.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = new Date('2026-12-21T12:00:00.000Z')
const FUTURE = '2026-12-22T20:00:00.000Z'

const makeLocalStorage = () => {
  const store = new Map()
  return {
    store,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  }
}

const marketMatch = (id, overrides = {}) => ({
  id,
  sport: 'football',
  home: `Home ${id}`,
  away: `Away ${id}`,
  leagueName: 'Premier League',
  kickoffISO: FUTURE,
  status: 'upcoming',
  markets: [
    { market: '1X2', selection: `Victoire Home ${id}`, probability: 0.62, odds: 1.54 },
    { market: 'White', selection: 'Match nul', probability: 0.22, odds: 3.3 },
  ],
  ...overrides,
})

test('sélection LA MONTANTE : un seul match, cote 1.48–1.65, priorité à la probabilité', () => {
  const matches = [
    marketMatch('m1', {
      markets: [
        { market: '1X2', selection: 'Victoire Home m1', probability: 0.62, odds: 1.54 },
        { market: '1X2', selection: 'Match nul', probability: 0.22, odds: 3.4 },
      ],
    }),
    marketMatch('m2', {
      markets: [
        { market: '1X2', selection: 'Victoire Home m2', probability: 0.64, odds: 1.49 },
        { market: '1X2', selection: 'Match nul', probability: 0.2, odds: 3.8 },
      ],
    }),
    marketMatch('m3', {
      // cote hors plage : ne doit jamais être retenue
      markets: [{ market: '1X2', selection: 'Victoire Home m3', probability: 0.8, odds: 1.4 }],
    }),
    marketMatch('m4', {
      // cote > 1.65 : exclue
      markets: [{ market: '1X2', selection: 'Victoire Home m4', probability: 0.7, odds: 1.7 }],
    }),
    marketMatch('finished', { status: 'finished', score: { home: 1, away: 0 } }),
    marketMatch('past', { kickoffISO: '2026-12-20T20:00:00.000Z' }),
    marketMatch('excluded', { kickoffISO: FUTURE }),
  ]
  const pick = selectNextSingleSurePick(matches, ['excluded'], NOW)
  assert.ok(pick)
  assert.equal(pick.matchId, 'm2', 'la plus forte probabilité dans la plage doit gagner')
  assert.ok(pick.odds >= 1.48 && pick.odds <= 1.65)
  assert.equal(pick.probability, 0.64)
  assert.equal(pick.probabilityPct, 64)
  assert.ok(pick.confidence >= 90, 'indice de solidité cible 90+')
  assert.ok(pick.confidence <= 99)
  assert.equal(pick.stepNumber, 1)
  assert.equal(pick.selection, 'Victoire Home m2')
})

test('multi-sport : sélection transversale des 5 disciplines, badge de sport', () => {
  const sports = ['football', 'basketball', 'tennis', 'volleyball', 'hockey']
  const probs = { football: 0.62, basketball: 0.66, tennis: 0.61, volleyball: 0.65, hockey: 0.6 }
  const odds = { football: 1.54, basketball: 1.52, tennis: 1.58, volleyball: 1.5, hockey: 1.6 }
  const matches = sports.map((sport) => ({
    id: `${sport}-fx`,
    sport,
    home: `${sport} Home`,
    away: `${sport} Away`,
    leagueName: `${sport} League`,
    kickoffISO: FUTURE,
    status: 'upcoming',
    markets: [
      {
        market: sport === 'football' ? '1N2' : 'Vainqueur',
        selection: `Victoire ${sport} Home`,
        probability: probs[sport],
        odds: odds[sport],
      },
    ],
  }))
  const pick = selectNextSingleSurePick(matches, [], NOW)
  assert.ok(pick)
  assert.equal(pick.sport, 'basketball', 'la plus forte probabilité toutes disciplines confondues')
  assert.equal(pick.matchId, 'basketball-fx')
  assert.equal(pick.selection, 'Victoire basketball Home')
  assert.ok(pick.odds >= 1.48 && pick.odds <= 1.65)

  // Chaque discipline peut être retenue quand elle est seule.
  for (const sport of sports) {
    const only = matches.filter((match) => match.sport === sport)
    const single = selectNextSingleSurePick(only, [], NOW)
    assert.ok(single, `${sport} : aucun candidat multi-sport`)
    assert.equal(single.sport, sport)
    assert.equal(single.matchId, `${sport}-fx`)
  }

  const card = fs.readFileSync(new URL('../src/components/LaMontanteCard.jsx', import.meta.url), 'utf8')
  assert.match(card, /data-montante-sport/)
  assert.match(card, /sportById/)
  assert.match(card, /activeSport/)
})

test('multi-sport : marchés de la prévision réelle, rien sans prévision', () => {
  const match = {
    id: 'nba', sport: 'basketball', home: 'Boston', away: 'Miami', leagueName: 'NBA', kickoffISO: FUTURE, status: 'upcoming',
  }
  assert.deepEqual(buildSingleSurePickMarkets(match), [])
  const markets = buildSingleSurePickMarkets({
    ...match,
    prediction: {
      markets: [
        { pickLabel: 'Vainqueur', rows: [{ kind: 'prob', label: 'Boston gagne', value: '1', p: 0.63 }] },
        { pickLabel: 'Total points', rows: [{ kind: 'ou', line: 221.5, over: 0.4, under: 0.6, unit: 'pts' }] },
      ],
    },
  })
  assert.deepEqual(markets.map((m) => m.selection), ['Boston gagne (1)', 'Moins de 221.5 pts'])
  assert.ok(markets.every((m) => m.sport === 'basketball'))
})

test('sélection : aucun candidat qualifié = null (pas de repli)', () => {
  const matches = [
    marketMatch('low', {
      markets: [{ market: '1X2', selection: 'Victoire Home low', probability: 0.8, odds: 1.35 }],
    }),
    marketMatch('high', {
      markets: [{ market: '1X2', selection: 'Victoire Home high', probability: 0.55, odds: 1.8 }],
    }),
    marketMatch('done', { status: 'finished' }),
  ]
  assert.equal(selectNextSingleSurePick(matches, [], NOW), null)
})

test('marchés évalués : 1N2, Double Chance, Over/Under, BTTS et 1re MT', () => {
  const match = marketMatch('model', {
    markets: undefined,
    prediction: {
      result: { home: 0.62, draw: 0.22, away: 0.16 },
      doubleChance: { '1X': 0.84, '12': 0.78, X2: 0.38 },
      goals: { over15: 0.78, over25: 0.55, over35: 0.3, bttsYes: 0.52 },
      halves: { firstMore: 0.4, equal: 0.35, secondMore: 0.25 },
    },
  })
  const markets = buildSingleSurePickMarkets(match)
  const text = markets.map((item) => `${item.market}|${item.selection}`).join('\n')
  assert.match(text, /1N2\|Victoire Home model/)
  assert.match(text, /Double Chance\|1X/)
  assert.match(text, /Over\/Under 1\.5\|Plus de 1,5 buts/)
  assert.match(text, /BTTS\|Oui/)
  assert.match(text, /1re MT/)
  assert.ok(markets.every((item) => item.probability > 0 && item.probability < 1))
  const pick = selectNextSingleSurePick([match], [], NOW)
  assert.ok(pick)
  assert.ok(pick.odds >= 1.48 && pick.odds <= 1.65)
  assert.equal(pick.matchId, 'model')
})

test('évaluation : gagné/perdu avec score final, mi-temps gérée', () => {
  const pick = {
    matchId: 'm1',
    market: '1X2',
    selection: 'Victoire Home',
    homeTeam: 'Home',
    awayTeam: 'Away',
  }
  assert.equal(evaluateSingleSurePick(pick, { status: 'finished', score: { home: 2, away: 1 } }).status, 'won')
  assert.equal(evaluateSingleSurePick(pick, { status: 'finished', score: { home: 0, away: 1 } }).status, 'lost')
  assert.equal(evaluateSingleSurePick(pick, { status: 'finished', score: { home: 2, away: 1 } }).finalScore, '2-1')
  assert.equal(evaluateSingleSurePick(pick, { status: 'finished' }).status, 'pending')
  assert.equal(evaluateSingleSurePick(pick, { status: 'upcoming' }).status, 'pending')
})

test('cycle de vie : palier terminé → gagné, leçon, archive, nouveau palier #2', async () => {
  const activePick = selectNextSingleSurePick(
    [marketMatch('m1', { markets: [{ market: '1X2', selection: 'Victoire Home m1', probability: 0.62, odds: 1.54 }] })],
    [],
    NOW,
  )
  const nextPick = selectNextSingleSurePick(
    [marketMatch('m2', { markets: [{ market: '1X2', selection: 'Victoire Home m2', probability: 0.64, odds: 1.49 }] })],
    [],
    NOW,
  )
  const lessons = []
  const { localStorage } = makeLocalStorage()
  globalThis.localStorage = localStorage
  try {
    const state = await syncSingleSurePickLifecycle(
      [
        { ...marketMatch('m1'), status: 'finished', score: { home: 2, away: 0 } },
        marketMatch('m2'),
      ],
      {
        activePick,
        history: [],
        recordLesson: async (lesson) => lessons.push(lesson),
        persist: true,
        now: NOW,
      },
    )
    assert.equal(state.resolved?.status, 'won')
    assert.equal(state.resolved?.finalScore, '2-0')
    assert.equal(state.history.length, 1)
    assert.equal(state.history[0].stepNumber, 1)
    assert.equal(state.activePick?.matchId, 'm2')
    assert.equal(state.activePick?.stepNumber, 2)
    assert.equal(lessons.length, 1)
    assert.equal(lessons[0].outcome, 'won')
    assert.equal(state.stats.won, 1)
    assert.equal(state.stats.winRateLabel, '1 / 1')
    assert.ok(localStorage.getItem(MONTANTE_STORAGE_KEY))
    const local = await loadSingleSurePickState()
    assert.equal(local.activePick?.matchId, 'm2')
    assert.equal(local.history.length, 1)
  } finally {
    delete globalThis.localStorage
  }
  assert.ok(nextPick)
})

test('cycle de vie : palier perdu, série remise à zéro, prochain palier sélectionné', async () => {
  const activePick = {
    matchId: 'm1',
    stepNumber: 1,
    market: '1X2',
    selection: 'Victoire Home',
    homeTeam: 'Home',
    awayTeam: 'Away',
    home: 'Home',
    away: 'Away',
    odds: 1.55,
    probability: 0.62,
    confidence: 92,
    status: 'pending',
  }
  const lessons = []
  const state = await syncSingleSurePickLifecycle(
    [
      { ...marketMatch('m1'), status: 'finished', score: { home: 0, away: 2 } },
      marketMatch('m2', { markets: [{ market: '1X2', selection: 'Victoire Home m2', probability: 0.64, odds: 1.49 }] }),
    ],
    {
      activePick,
      history: [{ ...activePick, matchId: 'm0', stepNumber: 0, status: 'won', finalScore: '1-0', resolvedAt: '2026-12-20T22:00:00Z' }],
      recordLesson: async (lesson) => lessons.push(lesson),
      persist: false,
      now: NOW,
    },
  )
  assert.equal(state.resolved?.status, 'lost')
  assert.equal(state.history.length, 2)
  assert.equal(state.activePick?.matchId, 'm2')
  assert.equal(state.activePick?.stepNumber, 2)
  assert.equal(lessons[0].outcome, 'lost')
  assert.equal(state.stats.currentStreak, 0)
})

test('J-1 / source muette : plus de 2h30 sans score => fetchWorldResultsForDates sur la date exacte', async () => {
  const activePick = {
    matchId: 'm1',
    stepNumber: 1,
    sport: 'football',
    market: '1X2',
    selection: 'Victoire Home',
    homeTeam: 'Home',
    awayTeam: 'Away',
    home: 'Home',
    away: 'Away',
    kickoffISO: '2026-12-21T08:00:00.000Z',
    odds: 1.55,
    probability: 0.62,
    confidence: 92,
    status: 'pending',
  }
  const calls = []
  const fetchResults = async (dates) => {
    calls.push(dates)
    return {
      matches: [
        {
          id: 'm1',
          sport: 'football',
          home: 'Home',
          away: 'Away',
          kickoffISO: '2026-12-21T08:00:00.000Z',
          status: 'finished',
          score: { home: 2, away: 1 },
          halfScore: { home: 1, away: 0 },
        },
      ],
    }
  }
  const state = await syncSingleSurePickLifecycle(
    [
      {
        id: 'm2',
        sport: 'football',
        home: 'Home 2',
        away: 'Away 2',
        leagueName: 'League',
        kickoffISO: '2026-12-22T20:00:00.000Z',
        status: 'upcoming',
        markets: [
          { market: '1X2', selection: 'Victoire Home 2', probability: 0.64, odds: 1.49 },
        ],
      },
    ],
    {
      activePick,
      history: [],
      now: new Date('2026-12-21T12:00:00.000Z'),
      fetchResults,
      recordLesson: async () => {},
      persist: false,
    },
  )
  assert.deepEqual(calls, [['2026-12-21']])
  assert.equal(state.resolved?.status, 'won')
  assert.equal(state.resolved?.finalScore, '2-1')
  assert.equal(state.history.length, 1)
  assert.equal(state.activePick?.matchId, 'm2')
  assert.equal(state.activePick?.stepNumber, 2)
})

test('statistiques : X / N, série, cote moyenne et bankroll témoin', () => {
  const history = [
    { matchId: 'a', stepNumber: 1, status: 'won', odds: 1.6, probability: 0.62, confidence: 94 },
    { matchId: 'b', stepNumber: 2, status: 'lost', odds: 1.5, probability: 0.6, confidence: 92 },
    { matchId: 'c', stepNumber: 3, status: 'pending', odds: 1.55, probability: 0.61, confidence: 93 },
  ]
  const stats = computeSingleSurePickStats(history)
  assert.equal(stats.won, 1)
  assert.equal(stats.lost, 1)
  assert.equal(stats.pending, 1)
  assert.equal(stats.resolved, 2)
  assert.equal(stats.winRate, 50)
  assert.equal(stats.winRateLabel, '1 / 2')
  assert.equal(stats.currentStep, 3)
  assert.equal(stats.avgOdds, 1.55)
  assert.equal(stats.bankroll, 9600)
  assert.equal(stats.profit, -400)
  assert.ok(stats.evolution.length >= 3)
  assert.equal(stats.evolution[0].bankroll, 10000)

  const streak = computeSingleSurePickStats([
    { matchId: 'a', stepNumber: 1, status: 'lost', odds: 1.5 },
    { matchId: 'b', stepNumber: 2, status: 'won', odds: 1.6 },
    { matchId: 'c', stepNumber: 3, status: 'won', odds: 1.55 },
  ])
  assert.equal(streak.currentStreak, 2)
  assert.equal(streak.bestStreak, 2)
})

test('SQL : table single_sure_picks, contrainte, index, RLS publique et grants', async () => {
  const sql = await read('supabase/migrations/20261221180000_user_analyses_sync.sql')
  for (const column of [
    'id uuid primary key default gen_random_uuid()',
    'match_id text unique not null',
    'step_number integer default 1',
    'sport text',
    'competition text',
    'home_team text',
    'away_team text',
    'kickoff_iso timestamptz',
    'market text',
    'selection text',
    'probability numeric',
    'confidence integer',
    'odds numeric(6, 2)',
    "status text default 'pending'",
    'final_score text',
    'created_at timestamptz default now()',
    'resolved_at timestamptz',
  ]) {
    assert.ok(sql.includes(column), `colonne manquante : ${column}`)
  }
  assert.match(sql, /single_sure_picks_select_public[\s\S]*for select[\s\S]*using \(true\)/i)
  assert.match(sql, /single_sure_picks_insert_public[\s\S]*for insert[\s\S]*with check \(true\)/i)
  assert.match(sql, /single_sure_picks_update_public[\s\S]*for update[\s\S]*using \(true\)/i)
  assert.match(sql, /grant select, insert, update on table public\.single_sure_picks to anon, authenticated/i)
})

test('UI : carte LA MONTANTE, Dashboard et History branchés (historique en bas, onglet suivi)', async () => {
  const card = await read('src/components/LaMontanteCard.jsx')
  assert.match(card, /Palier #/)
  assert.match(card, /1 Match · Cote 1\.48–1\.65/)
  assert.match(card, /Renouvellement auto dès la fin du match/)
  assert.doesNotMatch(card, /Solidité/) // indice toujours ≥ 90 : trompeur
  assert.match(card, /Copier le pari/)
  assert.match(card, /\+ Panier/)
  assert.match(card, /Voir tout l’historique/)
  assert.match(card, /Évolution de la bankroll Dôni Dôni/)
  assert.match(card, /<svg/)
  assert.match(card, /TicketMatchRow/)
  assert.match(card, /data-montante-sport/)

  const dashboard = await read('src/pages/Dashboard.jsx')
  assert.match(dashboard, /LaMontanteCard/)
  assert.match(dashboard, /syncSingleSurePickLifecycle/)
  assert.match(dashboard, /useWorldMatches/)
  assert.match(dashboard, /lastUpdatedAt/)
  assert.match(dashboard, /<LaMontanteCard/)
  assert.match(dashboard, /data-la-montante|state=\{montante\}/)

  const history = await read('src/pages/History.jsx')
  assert.match(history, /Suivi Dôni Dôni/)
  assert.match(history, /LaMontanteCard/)
  assert.match(history, /historyOnly/)
  assert.match(history, /loadSingleSurePickState/)
  assert.match(history, /syncSingleSurePickLifecycle/)
})

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Brain,
  Calculator,
  ChevronDown,
  Check,
  CircleDot,
  Clock,
  Cloud,
  Copy,
  Flag,
  Goal,
  History,
  Info,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Wand2,
  Wifi,
  X,
  Zap,
} from 'lucide-react'
import {
  confidenceLevel,
  predictMatch,
  probabilityLevel,
} from '../lib/prediction'
import { predictSport } from '../lib/sportAnalysis'
import { Badge, Button, ConfidenceRing } from '../components/ui'
import SportSelector from '../components/SportSelector'
import SportBackdrop from '../components/SportBackdrop'
import { useBasket } from '../lib/basket'
import { useAuth } from '../lib/auth'
import {
  analysisMatchKey,
  clearUserAnalyses,
  fetchUserAnalyses,
  saveUserAnalysis,
} from '../lib/analysisStorage'
import {
  CONTINENT_ALL,
  buildCascadeOptions,
  resolveContinent,
} from '../lib/matchCascade'
import { formatKickoffInUserTimezone } from '../lib/timezone'
import { sportById, sportName } from '../data/sports'
import { fetchTeamStats } from '../lib/api'
import { calibrateOdd } from '../lib/bettingStrategy'
import { copyText } from '../lib/share'
import { buildOddsComparison } from '../lib/odds'
import OddsComparisonNote from '../components/OddsComparisonNote'
import { loadPrevisions } from '../lib/previsions'
import {
  estimateMatchStats,
  estimateSportMatchStats,
  findTeamProfile,
  profileToFormStats,
} from '../lib/teamStats'
import { HUB_TABS } from '../config/navigation'
import {
  analyzeMatchWithSupabaseAI,
  buildLocalProAnalysisFallback,
  recordPostMatchLessonWithAI,
} from '../lib/aiAdvisor'
import ProAiAnalysisReport from '../components/ProAiAnalysisReport'
import PostMatchReview from '../components/PostMatchReview'
import { buildPostMatchReview, saveAiLessons } from '../lib/postMatchReview'
import { buildProfileRecommendations } from '../lib/profileRecommendations'
import { useWorldMatches } from '../hooks/useWorldMatches'
import PageLoader from '../components/PageLoader'

const Live = lazy(() => import('./Live'))
const MultiAnalyse = lazy(() => import('./MultiAnalyse'))

/* ------------------------------------------------------------------ outils */

const pct = (p) => `${(p * 100).toFixed(1).replace('.', ',')} %`
const num = (v, digits = 2) => Number(v).toFixed(digits).replace('.', ',')
const line = (l) => (l > 0 ? `+${l}` : `${l}`)

const EXAMPLE = {
  competition: 'Premier League',
  home: 'Arsenal',
  away: 'Brentford',
  referee: 'moyenne',
  intensity: 'normal',
  absences: { home: 'aucune', away: 'un' },
  stats: {
    home: {
      goalsFor: 2.1,
      goalsAgainst: 0.9,
      xg: 1.95,
      xga: 0.85,
      foulsCommitted: 10.8,
      foulsWon: 12.4,
      shots: 15.8,
      corners: 6.4,
    },
    away: {
      goalsFor: 1.25,
      goalsAgainst: 1.55,
      xg: 1.15,
      xga: 1.6,
      foulsCommitted: 12.6,
      foulsWon: 10.9,
      shots: 11.2,
      corners: 4.3,
    },
  },
}

const STAT_ROWS = [
  { key: 'goalsFor', label: 'Buts marqués / match', placeholder: 'ex. 1.8' },
  { key: 'goalsAgainst', label: 'Buts encaissés / match', placeholder: 'ex. 1.1' },
  { key: 'xg', label: 'xG récents', placeholder: 'ex. 1.6' },
  { key: 'xga', label: 'xGA récents', placeholder: 'ex. 1.2' },
  { key: 'foulsCommitted', label: 'Fautes commises / match', placeholder: 'ex. 12' },
  { key: 'foulsWon', label: 'Fautes subies / match', placeholder: 'ex. 11' },
  { key: 'shots', label: 'Tirs / match', placeholder: 'ex. 13' },
  { key: 'corners', label: 'Corners / match', placeholder: 'ex. 5.5' },
]

const REFEREES = [
  { id: 'faible', label: 'Faible' },
  { id: 'moyenne', label: 'Moyenne' },
  { id: 'elevee', label: 'Élevée' },
]

const INTENSITIES = [
  { id: 'normal', label: 'Normal' },
  { id: 'derby', label: 'Derby' },
  { id: 'decisif', label: 'Décisif' },
]

const ABSENCE_OPTIONS = [
  { id: 'aucune', label: 'Aucune' },
  { id: 'un', label: '1 titulaire' },
  { id: 'plusieurs', label: 'Plusieurs' },
]

/**
 * Formulaire et modèle par discipline.
 * `stats` pilote les champs affichés, `example` le bouton « chargé un match
 * exemple », `contact` l'affichage arbitre/intensité (sports de contact).
 */
const SPORT_FORMS = {
  football: {
    model: 'Poisson bivarié + pondérations contextuelles (buts, fautes, tirs, corners, cartons)',
    competition: 'Premier League',
    contact: true,
    stats: STAT_ROWS,
    example: EXAMPLE,
  },
  basketball: {
    model: 'Modèle de score normal : points, marge, quart-temps et mi-temps',
    competition: 'NBA',
    contact: false,
    stats: [
      { key: 'pointsFor', label: 'Points marqués / match', placeholder: 'ex. 114' },
      { key: 'pointsAgainst', label: 'Points encaissés / match', placeholder: 'ex. 108' },
      { key: 'pace', label: 'Possessions / match', placeholder: 'ex. 100' },
      { key: 'rebounds', label: 'Rebonds / match', placeholder: 'ex. 44' },
      { key: 'assists', label: 'Passes décisives / match', placeholder: 'ex. 26' },
    ],
    example: {
      competition: 'NBA',
      home: 'Boston Celtics',
      away: 'New York Knicks',
      referee: 'moyenne',
      intensity: 'normal',
      absences: { home: 'aucune', away: 'un' },
      stats: {
        home: { pointsFor: 116.4, pointsAgainst: 109.8, pace: 101.2, rebounds: 45.1, assists: 26.3 },
        away: { pointsFor: 111.6, pointsAgainst: 112.9, pace: 99.4, rebounds: 43.8, assists: 24.6 },
      },
    },
  },
  volleyball: {
    model: 'Chaîne de Markov sur les sets (meilleur des 5) + total de points',
    competition: 'SuperLega',
    contact: false,
    stats: [
      { key: 'pointsFor', label: 'Points marqués / set', placeholder: 'ex. 22.5' },
      { key: 'pointsAgainst', label: 'Points concédés / set', placeholder: 'ex. 21' },
      { key: 'aces', label: 'Aces / set', placeholder: 'ex. 1.4' },
      { key: 'blocks', label: 'Blocs / set', placeholder: 'ex. 2.3' },
      { key: 'reception', label: 'Réception positive (%)', placeholder: 'ex. 55' },
    ],
    example: {
      competition: 'SuperLega',
      home: 'Itas Trentino',
      away: 'Sir Safety Perugia',
      referee: 'moyenne',
      intensity: 'normal',
      absences: { home: 'aucune', away: 'aucune' },
      stats: {
        home: { pointsFor: 22.6, pointsAgainst: 21.1, aces: 1.3, blocks: 2.4, reception: 56 },
        away: { pointsFor: 22.9, pointsAgainst: 21.5, aces: 1.5, blocks: 2.2, reception: 54 },
      },
    },
  },
  tennis: {
    model: 'Probabilités de set et de jeu à partir du service / retour, total de jeux et tie-break',
    competition: 'ATP Masters 1000',
    contact: false,
    stats: [
      { key: 'servePointsWon', label: 'Points gagnés au service (%)', placeholder: 'ex. 68' },
      { key: 'returnPointsWon', label: 'Points gagnés au retour (%)', placeholder: 'ex. 36' },
      { key: 'firstServe', label: '1re balle (%)', placeholder: 'ex. 63' },
      { key: 'doubleFaults', label: 'Doubles fautes / match', placeholder: 'ex. 3' },
    ],
    example: {
      competition: 'ATP Masters 1000',
      home: 'Jannik Sinner',
      away: 'Carlos Alcaraz',
      referee: 'moyenne',
      intensity: 'normal',
      absences: { home: 'aucune', away: 'aucune' },
      stats: {
        home: { servePointsWon: 72, returnPointsWon: 32, firstServe: 65, doubleFaults: 2 },
        away: { servePointsWon: 69, returnPointsWon: 34, firstServe: 62, doubleFaults: 3 },
      },
    },
  },
  hockey: {
    model: 'Poisson sur les buts + découpage par périodes et gestion de la prolongation',
    competition: 'NHL',
    contact: true,
    stats: [
      { key: 'goalsFor', label: 'Buts marqués / match', placeholder: 'ex. 3.2' },
      { key: 'goalsAgainst', label: 'Buts encaissés / match', placeholder: 'ex. 2.8' },
      { key: 'shots', label: 'Tirs / match', placeholder: 'ex. 31' },
      { key: 'powerPlay', label: 'Power-play (%)', placeholder: 'ex. 21' },
      { key: 'savePct', label: 'Arrêts du gardien (%)', placeholder: 'ex. 90.5' },
    ],
    example: {
      competition: 'NHL',
      home: 'Boston Bruins',
      away: 'Toronto Maple Leafs',
      referee: 'moyenne',
      intensity: 'normal',
      absences: { home: 'aucune', away: 'aucune' },
      stats: {
        home: { goalsFor: 3.3, goalsAgainst: 2.7, shots: 31.4, powerPlay: 22.5, savePct: 91.2 },
        away: { goalsFor: 3.1, goalsAgainst: 3.2, shots: 29.8, powerPlay: 19.4, savePct: 89.6 },
      },
    },
  },
}

const defaultForm = (sportId) => {
  const config = SPORT_FORMS[sportId] || SPORT_FORMS.football
  const stats = {}
  for (const row of config.stats) stats[row.key] = ''
  return {
    sport: SPORT_FORMS[sportId] ? sportId : 'football',
    competition: config.competition,
    competitionCustom: '',
    home: '',
    away: '',
    referee: 'moyenne',
    intensity: 'normal',
    absences: { home: 'aucune', away: 'aucune' },
    stats: { home: { ...stats }, away: { ...stats } },
  }
}

/** Statistiques réelles ou estimées pour un match mondial. */
function statsForWorldMatch(match, sportId = 'football', teamStatsIndex = {}) {
  if (match?.prediction?.inputStats?.home) {
    return {
      stats: match.prediction.inputStats,
      source: 'previsions',
      profiles: match.teamStats || null,
    }
  }

  if (match?.teamStats?.home) {
    return {
      stats: {
        home: profileToFormStats(match.teamStats.home),
        away: profileToFormStats(match.teamStats.away),
      },
      source: 'teamStats',
      profiles: match.teamStats,
    }
  }

  const indexedHome = findTeamProfile(teamStatsIndex, match?.home)
  const indexedAway = findTeamProfile(teamStatsIndex, match?.away)
  if (indexedHome && indexedAway) {
    return {
      stats: {
        home: profileToFormStats(indexedHome),
        away: profileToFormStats(indexedAway),
      },
      source: 'previsions.teamStats',
      profiles: { home: indexedHome, away: indexedAway },
    }
  }

  if ((match?.sport || sportId) !== 'football') {
    return {
      stats: estimateSportMatchStats({
        home: match?.home,
        away: match?.away,
        sport: match?.sport || sportId,
      }),
      source: 'estimate',
      profiles: null,
    }
  }

  const estimated = estimateMatchStats({
    home: match?.home,
    away: match?.away,
    competition: match?.leagueName || match?.competition || '',
    sport: match?.sport || sportId,
  })
  return { ...estimated, source: 'estimate' }
}

/* --------------------------------------------------------- presse-papier */

/** Résumé texte de l'analyse, destiné au partage (WhatsApp, Telegram…). */
function summaryToText(result, narrative) {
  if (result.sport && result.sport !== 'football') return sportSummaryToText(result, narrative)
  const { meta, result: r, goals, expected, halves, fouls, shots, corners, cards } = result
  const lines = [
    `KÔRÔ KALKUL — ${meta.home} vs ${meta.away} (${meta.competition})`,
    '',
    `Score projeté : ${num(expected.homeGoals)} – ${num(expected.awayGoals)} (${num(expected.totalGoals)} buts)`,
    `1N2 : ${pct(r.home)} / ${pct(r.draw)} / ${pct(r.away)}`,
    `Double chance : 1X ${pct(result.doubleChance['1X'])} · 12 ${pct(result.doubleChance['12'])} · X2 ${pct(result.doubleChance.X2)}`,
    `Buts : +2,5 ${pct(goals.over25)} · BTTS ${pct(goals.bttsYes)}`,
    `2e mi-temps plus prolifique : ${pct(halves.secondMore)}`,
    `Fautes ${num(fouls.total, 1)} · Tirs ${num(shots.total, 1)} · Corners ${num(corners.total, 1)} · Cartons ${num(cards.total, 1)}`,
    `Confiance globale : ${result.confidence.global}/100`,
  ]
  if (narrative) lines.push('', narrative)
  lines.push('', 'Outil statistique — pas une garantie de résultat. 18+')
  return lines.join('\n')
}

/** Résumé texte multi-sport (points, sets, jeux, périodes). */
function sportSummaryToText(result, narrative) {
  const { meta, result: r, expected, sections } = result
  const lines = [
    `KÔRÔ KALKUL — ${sportName(result.sport)} — ${meta.home} vs ${meta.away} (${meta.competition})`,
    '',
    `Projection : ${num(expected.home, 1)} – ${num(expected.away, 1)} (${num(expected.total, 1)} ${expected.unit})`,
    `Vainqueur : ${meta.home} ${pct(r.home)} · ${meta.away} ${pct(r.away)}`,
    '',
    ...sections.flatMap((section) => [
      `— ${section.title}`,
      ...section.rows.map((row) =>
        row.kind === 'ou'
          ? `   ${row.label} ${line(row.line)} : + ${pct(row.over)} / - ${pct(row.under)}`
          : `   ${row.label}${row.value ? ` (${row.value})` : ''} : ${pct(row.p)}`,
      ),
    ]),
    '',
    `Confiance globale : ${result.confidence.global}/100`,
  ]
  if (narrative) lines.push('', narrative)
  lines.push('', 'Outil statistique — pas une garantie de résultat. 18+')
  return lines.join('\n')
}

/* ------------------------------------------------------- historique local */

/** Trois sélections les plus lisibles, issues de familles différentes. */
function buildTopPicks(result) {
  if (Array.isArray(result.topPicks) && result.topPicks.length) return result.topPicks
  const c = result.confidence
  const candidates = [
    { market: '1X2', selection: `Victoire ${result.meta.home}`, p: result.result.home, conf: c.result },
    { market: '1X2', selection: 'Match nul', p: result.result.draw, conf: c.result },
    { market: '1X2', selection: `Victoire ${result.meta.away}`, p: result.result.away, conf: c.result },
    { market: 'Double chance', selection: '1X — domicile ou nul', p: result.doubleChance['1X'], conf: c.result },
    { market: 'Double chance', selection: '12 — pas de nul', p: result.doubleChance['12'], conf: c.result },
    { market: 'Double chance', selection: 'X2 — extérieur ou nul', p: result.doubleChance.X2, conf: c.result },
    { market: 'Buts', selection: 'Plus de 2,5 buts', p: result.goals.over25, conf: c.goals },
    { market: 'Buts', selection: 'Moins de 2,5 buts', p: 1 - result.goals.over25, conf: c.goals },
    { market: 'BTTS', selection: 'Les deux équipes marquent', p: result.goals.bttsYes, conf: c.goals },
    { market: 'BTTS', selection: 'Au moins une équipe ne marque pas', p: result.goals.bttsNo, conf: c.goals },
    { market: 'Fautes', selection: `Plus de ${result.fouls.lines[1].line} fautes`, p: result.fouls.lines[1].over, conf: c.fouls },
    { market: 'Tirs', selection: `Plus de ${result.shots.lines[1].line} tirs`, p: result.shots.lines[1].over, conf: c.shots },
    { market: 'Corners', selection: `Plus de ${result.corners.lines[1].line} corners`, p: result.corners.lines[1].over, conf: c.corners },
    { market: 'Cartons', selection: `Moins de ${result.cards.lines[1].line} cartons`, p: result.cards.lines[1].under, conf: c.cards },
  ]

  const picked = []
  const usedMarkets = new Set()
  for (const candidate of [...candidates].sort((a, b) => b.p - a.p)) {
    if (candidate.conf < 50) continue
    if (usedMarkets.has(candidate.market)) continue
    picked.push(candidate)
    usedMarkets.add(candidate.market)
    if (picked.length === 3) break
  }
  return picked
}

/* =================================================================== page */

function HubTabs({ active, onSelect }) {
  return (
    <div className="-mx-1 overflow-x-auto pb-1">
      <div className="flex min-w-max gap-1.5 px-1">
        {HUB_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onSelect(tab.id)}
            className={`rounded-full border px-3.5 py-2 font-mono text-[0.56rem] uppercase tracking-[0.08em] transition ${
              active === tab.id
                ? 'border-accent-red/40 bg-accent-red/10 text-white'
                : 'border-white/10 bg-white/[0.02] text-gray-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export const BETTOR_PROFILES = [
  { id: 'Prudent', label: 'Prudent', guidance: 'Priorité à la préservation du capital : marchés à forte probabilité, mise réduite, aucun pari à cote élevée sans justification.' },
  { id: 'Équilibré', label: 'Équilibré', guidance: 'Équilibre entre probabilité et valeur : 1 à 2 sélections cohérentes, risque maîtrisé, pas de surcharge.' },
  { id: 'Agressif', label: 'Agressif', guidance: 'Recherche de valeur à cote plus élevée, tolérance au risque supérieure, scénarios alternatifs explicités.' },
  { id: 'Spécialiste Buteurs', label: 'Spécialiste Buteurs', guidance: 'Concentre l’analyse sur les buts et les profils offensifs : buteurs, équipes qui marquent, xG, forme offensive.' },
  { id: 'Spécialiste Buts (+2,5 / BTTS)', label: 'Spécialiste Buts (+2,5 / BTTS)', guidance: 'Concentre l’analyse sur les totaux de buts (+2,5) et les deux équipes marquent (BTTS), avec scénarios de rythme.' },
  { id: 'Combinés', label: 'Combinés', guidance: 'Pense en tickets combinés : corrélations à éviter, marchés complémentaires, gestion du risque global et cote cumulée.' },
  { id: 'Paris Simples', label: 'Paris Simples', guidance: 'Recommande une seule sélection claire par match, sans combinaison, avec raisonnement factuel et risque explicite.' },
]

const BETTOR_PROFILE_OPTIONS = BETTOR_PROFILES.map(({ id, label }) => ({ id, label }))

export default function Analyse() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const initialSport = SPORT_FORMS[location.state?.sport] ? location.state.sport : 'football'
  const [activeTab, setActiveTab] = useState(() => {
    const fromQuery = new URLSearchParams(location.search).get('tab')
    if (HUB_TABS.some((tab) => tab.id === fromQuery)) return fromQuery
    if (HUB_TABS.some((tab) => tab.id === location.state?.tab)) return location.state.tab
    return 'match'
  })
  const [form, setForm] = useState(() => defaultForm(initialSport))
  const [result, setResult] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [narrative, setNarrative] = useState('')
  const [llmState, setLlmState] = useState({ status: 'idle', message: '' })
  const [llm, setLlm] = useState({ provider: 'openai', key: '' })
  const [showLlm, setShowLlm] = useState(false)
  const [bettorProfile, setBettorProfile] = useState('Équilibré')
  const [proAi, setProAi] = useState({ loading: false, error: '', report: null })
  const [copied, setCopied] = useState(false)
  const [seeded, setSeeded] = useState(null)
  const [history, setHistory] = useState([])
  const activeAnalysisKeyRef = useRef('')
  const {
    matches: worldRemote,
    loading: worldLoading,
  } = useWorldMatches({ days: 3, includeYesterday: true })
  const [worldInjected, setWorldInjected] = useState([])
  const [worldSelection, setWorldSelection] = useState('')
  const [continent, setContinent] = useState(CONTINENT_ALL)
  const [freeEntry, setFreeEntry] = useState({ home: false, away: false })
  const [teamStatsIndex, setTeamStatsIndex] = useState({})
  const selectedMatchRef = useRef('')
  const pendingMatchRef = useRef(null)
  const reviewRecordedRef = useRef('')
  const lastAutoMatchedRef = useRef('')
  const [reviewState, setReviewState] = useState({ saving: false, saved: false })
  /** Analyses récentes : cloud si connecté, localStorage pour les visiteurs. */
  useEffect(() => {
    let alive = true
    fetchUserAnalyses(user?.id, { limit: 25 })
      .then((list) => {
        if (alive) setHistory(Array.isArray(list) ? list : [])
      })
      .catch(() => {
        if (alive) setHistory([])
      })
    return () => {
      alive = false
    }
  }, [user?.id])

  const { add: addToBasket } = useBasket()
  const worldMatches = useMemo(() => {
    const remote = worldRemote || []
    const extras = [...worldInjected]
    const pending = pendingMatchRef.current
    if (
      pending &&
      !extras.some(
        (match) =>
          match.id === pending.id ||
          (match.home === pending.home && match.away === pending.away),
      )
    ) {
      extras.unshift(pending)
    }
    const extraIds = new Set(extras.map((match) => match.id))
    const extraPairs = new Set(extras.map((match) => `${match.home}|${match.away}`))
    return [
      ...extras,
      ...remote.filter(
        (match) => !extraIds.has(match.id) && !extraPairs.has(`${match.home}|${match.away}`),
      ),
    ]
  }, [worldRemote, worldInjected])
  /** Match terminé correspondant à l'analyse courante (chargé ou rejoué depuis l'historique). */
  const finishedMatch = useMemo(() => {
    if (!result) return null
    const home = result.meta?.home || ''
    const away = result.meta?.away || ''
    const normalize = (value) =>
      String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
    const targetId = selectedMatchRef.current
    return (
      (worldMatches || []).find((match) => {
        if (!match || match.status !== 'finished' || !match.score) return false
        const sameTeams =
          normalize(match.home) === normalize(home) && normalize(match.away) === normalize(away)
        if (targetId && match.id === targetId) return sameTeams
        return sameTeams
      }) || null
    )
  }, [result, worldMatches])

  const postMatchReview = useMemo(
    () =>
      buildPostMatchReview({
        prediction: result,
        match: finishedMatch,
        report: proAi.report,
      }),
    [result, finishedMatch, proAi.report],
  )

  /** Marchés calibrés 1xBet + recommandation immédiate selon le profil actif. */
  const profileMarkets = useMemo(() => {
    if (!result) return []
    return buildTopPicks(result).map((pick, index) => ({
      id: `profile-market-${index}`,
      market: pick.market || 'Marché',
      label: pick.selection || 'Sélection',
      selection: pick.selection || 'Sélection',
      odds: calibrateOdd(Number(pick.p) || 0.5),
      probability: Math.round((Number(pick.p) || 0) * 100),
      confidence: Math.round((Number(pick.p) || 0) * 100),
    }))
  }, [result])

  const profileRecommendation = useMemo(
    () =>
      buildProfileRecommendations({
        prediction: result,
        profile: bettorProfile,
        markets: profileMarkets,
      }),
    [result, bettorProfile, profileMarkets],
  )

  /** Enregistre automatiquement le bilan dans localStorage et via l'Edge Function. */
  useEffect(() => {
    if (!postMatchReview?.id) return
    const signature = `${postMatchReview.id}|${postMatchReview.selectedMarketId || ''}|${postMatchReview.selection || ''}`
    if (reviewRecordedRef.current === signature) return
    reviewRecordedRef.current = signature
    saveAiLessons(postMatchReview)
    if (finishedMatch?.score) {
      persistAnalysis({
        result,
        proReport: proAi.report,
        narrative,
        bettorProfile,
        form,
        matchKey: activeAnalysisKeyRef.current || undefined,
        matchStatus: 'finished',
        finalScore: `${finishedMatch.score.home}-${finishedMatch.score.away}`,
      })
    }
    setReviewState({ saving: true, saved: false })
    let alive = true
    recordPostMatchLessonWithAI({ review: postMatchReview, match: finishedMatch })
      .then(() => {
        if (alive) setReviewState({ saving: false, saved: true })
      })
      .catch(() => {
        if (alive) setReviewState({ saving: false, saved: true })
      })
    return () => {
      alive = false
    }
  }, [postMatchReview, finishedMatch])

  const sportId = form.sport
  const config = SPORT_FORMS[sportId] || SPORT_FORMS.football
  const sport = sportById(sportId)

  useEffect(() => {
    const fromQuery = new URLSearchParams(location.search).get('tab')
    const next = HUB_TABS.some((tab) => tab.id === fromQuery)
      ? fromQuery
      : HUB_TABS.some((tab) => tab.id === location.state?.tab)
        ? location.state.tab
        : 'match'
    setActiveTab(next)
  }, [location.search, location.state])

  const switchTab = (tab) => {
    setActiveTab(tab)
    const params = new URLSearchParams(location.search)
    if (tab === 'match') params.delete('tab')
    else params.set('tab', tab)
    const query = params.toString()
    navigate(`/dashboard/analyse${query ? `?${query}` : ''}`, {
      replace: true,
      state: location.state,
    })
  }

  // Matchs mondiaux : chargés et mis en cache par useWorldMatches.
  // Profils d'équipes enregistrés par le script nocturne.
  useEffect(() => {
    let alive = true
    loadPrevisions().then((previsions) => {
      if (alive && previsions?.teamStats) setTeamStatsIndex(previsions.teamStats)
    })
    return () => {
      alive = false
    }
  }, [])

  // Pré-remplissage depuis Live/Matchs : match complet (state) ou paramètres
  // d'URL ?sport=…&home=…&away=…&league=….
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const fromQuery =
      params.get('home') && params.get('away')
        ? {
            id: `url-${params.get('sport') || 'football'}-${params.get('home')}-${params.get('away')}`,
            sport: params.get('sport') || 'football',
            home: params.get('home'),
            away: params.get('away'),
            leagueName: params.get('league') || '',
            status: params.get('status') || 'upcoming',
            kickoff: '',
          }
        : null

    const incoming = location.state?.match || fromQuery
    if (incoming?.home && incoming?.away) {
      const normalized = {
        ...incoming,
        id:
          incoming.id ||
          `injected-${incoming.sport || 'football'}-${incoming.home}-${incoming.away}`,
      }
      pendingMatchRef.current = normalized
      setWorldInjected((prev) => {
        const alreadyThere = prev.some(
          (match) =>
            match.id === normalized.id ||
            (match.home === normalized.home && match.away === normalized.away),
        )
        return alreadyThere ? prev : [normalized, ...prev]
      })
      pickWorldMatch(normalized)
      return
    }

    const seed = location.state
    if (!seed?.home || !seed?.away) return

    const targetSport = SPORT_FORMS[seed.sport] ? seed.sport : form.sport
    const base = defaultForm(targetSport)
    const competition = seed.competition || base.competition
    const stats = seed.stats
      ? {
          home: { ...base.stats.home, ...seed.stats.home },
          away: { ...base.stats.away, ...seed.stats.away },
        }
      : base.stats

    const next = { ...base, home: seed.home, away: seed.away, competition, stats }
    setContinent(CONTINENT_ALL)
    setFreeEntry({ home: false, away: false })
    lastAutoMatchedRef.current = ''
    setForm(next)
    setSeeded({
      home: seed.home,
      away: seed.away,
      sport: targetSport,
      withStats: Boolean(seed.stats),
    })

    if (seed.stats) {
      applyPrediction(runPrediction(next), next)
    } else {
      setResult(null)
      setDirty(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, location.search])

  /** Cascade Continent → Compétition → Domicile ↔ Extérieur. */
  const cascade = useMemo(
    () =>
      buildCascadeOptions(
        worldMatches,
        sportId,
        continent,
        form.competition,
        form.home,
        form.away,
      ),
    [worldMatches, sportId, continent, form.competition, form.home, form.away],
  )

  /** Sélection directe d'un match mondial : live d'abord, filtrée par continent. */
  const worldOptions = useMemo(() => {
    const matches = worldMatches.filter(
      (match) =>
        match.sport === sportId &&
        (continent === CONTINENT_ALL || resolveContinent(match) === continent),
    )
    return [...matches]
      .sort((a, b) => {
        if (a.id === worldSelection) return -1
        if (b.id === worldSelection) return 1
        const liveDiff = Number(b.status === 'live') - Number(a.status === 'live')
        if (liveDiff) return liveDiff
        return String(a.kickoffISO || '').localeCompare(String(b.kickoffISO || ''))
      })
      .slice(0, 60)
  }, [worldMatches, sportId, worldSelection, continent])

  const pickWorldMatch = (match) => {
    if (!match?.home || !match?.away) return
    const targetSport = SPORT_FORMS[match.sport] ? match.sport : sportId
    const base = defaultForm(targetSport)
    const resolved = statsForWorldMatch(match, targetSport, teamStatsIndex)
    const next = {
      ...base,
      home: match.home,
      away: match.away,
      competition: match.leagueName || match.competition || base.competition,
      stats: resolved.stats,
    }
    selectedMatchRef.current = match.id || `${match.home}-${match.away}`
    lastAutoMatchedRef.current = match.id || `${match.home}-${match.away}`
    setFreeEntry({ home: false, away: false })
    setForm(next)
    setSeeded({
      home: match.home,
      away: match.away,
      sport: targetSport,
      withStats: true,
    })
    setWorldSelection(match.id || '')
    setNarrative('')
    setLlmState({ status: 'idle', message: '' })
    setDirty(false)
    applyPrediction(runPrediction(next), next)
    window.scrollTo({ top: 0, behavior: 'smooth' })

    // Enrichissement serveur (cache 6 h) : les stats réelles remplacent
    // l'estimation différenciée dès qu'elles arrivent. Le proxy est football.
    if (targetSport !== 'football') return
    fetchTeamStats({
      home: match.home,
      away: match.away,
      league: match.leagueName || '',
      sport: targetSport,
    }).then((data) => {
      if (!data?.formStats) return
      if (selectedMatchRef.current !== (match.id || `${match.home}-${match.away}`)) return
      const enriched = {
        ...next,
        stats: {
          home: { ...next.stats.home, ...data.formStats.home },
          away: { ...next.stats.away, ...data.formStats.away },
        },
      }
      setForm(enriched)
      const prediction = runPrediction(enriched)
      setResult(prediction)
      setNarrative(narrativeFor(prediction))
      setDirty(false)
    }).catch(() => {
      /* l'estimation locale reste affichée */
    })
  }

  /** Lance le moteur correspondant à la discipline du formulaire. */
  /** Changement de continent : la compétition et les équipes se recalent. */
  const changeContinent = (nextContinent) => {
    const next = buildCascadeOptions(worldMatches, sportId, nextContinent, '', '', '')
    const nextCompetition = next.competitions.includes(form.competition)
      ? form.competition
      : next.competitions[0] || 'Autre'
    setContinent(nextContinent)
    setWorldSelection('')
    setFreeEntry({ home: false, away: false })
    setSeeded(null)
    lastAutoMatchedRef.current = ''
    setResult(null)
    setNarrative('')
    setDirty(true)
    setForm((current) => ({
      ...current,
      competition: nextCompetition,
      competitionCustom: '',
      home: '',
      away: '',
    }))
  }

  /** Changement de compétition : les listes Domicile/Extérieur suivent. */
  const changeCompetition = (value) => {
    setFreeEntry({ home: false, away: false })
    setSeeded(null)
    lastAutoMatchedRef.current = ''
    setResult(null)
    setNarrative('')
    setDirty(true)
    setForm((current) => ({
      ...current,
      competition: value,
      competitionCustom: '',
      home: '',
      away: '',
    }))
  }

  /** Choix Domicile → Extérieur priorisé sur les adversaires programmés. */
  const handleHomeSelect = (value) => {
    if (value === '__free__') {
      setFreeEntry((current) => ({ ...current, home: true }))
      if (form.home && cascade.homeOptionValues.includes(form.home)) {
        setField({ home: '' })
      }
      return
    }
    setFreeEntry((current) => ({ ...current, home: false }))
    const nextCascade = buildCascadeOptions(
      worldMatches,
      sportId,
      continent,
      form.competition,
      value,
      form.away,
    )
    const nextAway =
      form.away && nextCascade.awayOptionValues.includes(form.away) ? form.away : ''
    setField({ home: value, away: nextAway })
  }

  /** Choix Extérieur → Domicile priorisé sur les équipes qui reçoivent. */
  const handleAwaySelect = (value) => {
    if (value === '__free__') {
      setFreeEntry((current) => ({ ...current, away: true }))
      if (form.away && cascade.awayOptionValues.includes(form.away)) {
        setField({ away: '' })
      }
      return
    }
    setFreeEntry((current) => ({ ...current, away: false }))
    const nextCascade = buildCascadeOptions(
      worldMatches,
      sportId,
      continent,
      form.competition,
      form.home,
      value,
    )
    const nextHome =
      form.home && nextCascade.homeOptionValues.includes(form.home) ? form.home : ''
    setField({ away: value, home: nextHome })
  }

  /** Dès que le couple (Domicile, Extérieur) correspond à un match réel,
   *  on déclenche le même préremplissage complet qu'un clic sur « Monde ». */
  useEffect(() => {
    const match = cascade.matchedFixture
    if (!match) {
      lastAutoMatchedRef.current = ''
      return
    }
    const key = String(match.id || `${match.home}-${match.away}`)
    if (lastAutoMatchedRef.current === key) return
    lastAutoMatchedRef.current = key
    // Un résultat déjà affiché (historique/rejeu) n'est pas écrasé silencieusement.
    if (!dirty && result) return
    pickWorldMatch(match)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cascade.matchedFixture, dirty, result])

  const runPrediction = (inputForm) => {
    const competition =
      inputForm.competition === 'Autre'
        ? inputForm.competitionCustom || 'Autre'
        : inputForm.competition
    if (inputForm.sport === 'football') {
      return {
        ...predictMatch({
          teams: { home: inputForm.home, away: inputForm.away, competition },
          stats: inputForm.stats,
          referee: inputForm.referee,
          intensity: inputForm.intensity,
          absences: inputForm.absences,
        }),
        sport: 'football',
      }
    }

    return predictSport({
      sport: inputForm.sport,
      teams: { home: inputForm.home, away: inputForm.away, competition },
      stats: inputForm.stats,
      intensity: inputForm.intensity,
      referee: inputForm.referee,
      absences: inputForm.absences,
    })
  }

  /** Commentaire local : chaque moteur a sa lecture. */
  const narrativeFor = (prediction) =>
    prediction.sport === 'football' ? localNarrative(prediction) : localNarrativeSport(prediction)

  /** Applique un résultat et l'enregistre dans l'historique. */
  /** Met à jour la liste locale des analyses récentes sans doublon. */
  const upsertAnalysisInState = (record) => {
    if (!record?.match_key) return
    setHistory((current) => {
      const next = [
        record,
        ...(current || []).filter((item) => item.match_key !== record.match_key),
      ]
        .sort((a, b) =>
          String(b.updated_at || b.at || '').localeCompare(String(a.updated_at || a.at || '')),
        )
        .slice(0, 25)
      return next
    })
  }

  /** Sauvegarde locale + cloud (si connecté) ; jamais bloquant pour l'UI. */
  const persistAnalysis = async ({
    result: targetResult,
    proReport = null,
    narrative: text = '',
    bettorProfile: profile = '',
    form: targetForm = null,
    matchKey = null,
    matchStatus = null,
    finalScore = null,
  } = {}) => {
    if (!targetResult) return null
    try {
      const record = await saveUserAnalysis({
        userId: user?.id,
        result: targetResult,
        proReport: proReport ?? null,
        narrative: text || '',
        bettorProfile: profile || bettorProfile,
        form: targetForm,
        matchKey: matchKey || activeAnalysisKeyRef.current || null,
        matchStatus,
        finalScore,
      })
      if (record) {
        activeAnalysisKeyRef.current = record.match_key || activeAnalysisKeyRef.current
        upsertAnalysisInState(record)
      }
      return record
    } catch {
      return null
    }
  }

  const applyPrediction = (prediction, inputForm) => {
    setResult(prediction)
    const text = narrativeFor(prediction)
    setNarrative(text)
    setDirty(false)
    setLlmState({ status: 'idle', message: '' })
    setProAi({ loading: false, error: '', report: null })
    const matchKey = analysisMatchKey(prediction, inputForm)
    activeAnalysisKeyRef.current = matchKey
    const finished = (worldMatches || []).find(
      (match) =>
        match?.status === 'finished' &&
        match.home === prediction.meta.home &&
        match.away === prediction.meta.away,
    )
    persistAnalysis({
      result: prediction,
      proReport: null,
      narrative: text,
      bettorProfile,
      form: inputForm,
      matchKey,
      matchStatus: finished ? 'finished' : 'pending',
      finalScore:
        finished?.score && Number.isFinite(Number(finished.score.home))
          ? `${finished.score.home}-${finished.score.away}`
          : null,
    })
  }

  const clearHistory = async () => {
    activeAnalysisKeyRef.current = ''
    setHistory([])
    await clearUserAnalyses(user?.id)
  }

  const reuse = (entry) => {
    if (!entry) return
    const payload = entry.result_payload || {}
    const storedProfile =
      payload.bettorProfile || entry.bettorProfile || entry.bettor_profile || 'Équilibré'
    const matchedProfile =
      BETTOR_PROFILES.find(
        (item) =>
          item.id === storedProfile ||
          item.label === storedProfile ||
          item.id.toLowerCase() === String(storedProfile).toLowerCase() ||
          (String(storedProfile).toLowerCase() === 'equilibre' && item.id === 'Équilibré'),
      ) || BETTOR_PROFILES[1]
    setBettorProfile(matchedProfile.id)
    selectedMatchRef.current = ''
    lastAutoMatchedRef.current = ''
    setContinent(CONTINENT_ALL)
    setFreeEntry({ home: false, away: false })
    setSeeded(null)
    setLlmState({ status: 'idle', message: '' })
    setProAi({ loading: false, error: '', report: null })

    const restoredResult = payload.result || entry.result || null
    if (restoredResult?.meta?.home && restoredResult?.meta?.away) {
      // Restauration immédiate : aucun recalcul nécessaire (PC / Android / iPhone).
      const sport = restoredResult.sport || entry.sport || 'football'
      const restoredForm =
        payload.form ||
        entry.form || {
          ...defaultForm(sport),
          home: restoredResult.meta.home,
          away: restoredResult.meta.away,
          competition: restoredResult.meta.competition || entry.competition || '',
        }
      setForm(restoredForm)
      setResult(restoredResult)
      setNarrative(
        payload.narrative || entry.narrative || narrativeFor(restoredResult),
      )
      setProAi({
        loading: false,
        error: '',
        report: payload.proReport || entry.proReport || null,
      })
      setDirty(false)
      activeAnalysisKeyRef.current =
        entry.match_key || analysisMatchKey(restoredResult, restoredForm)
      return
    }

    // Anciens tickets locaux sans result_payload : recalcul à partir du formulaire.
    const restored = {
      ...JSON.parse(JSON.stringify(entry.form || {})),
      sport: entry.sport || entry.form?.sport || 'football',
    }
    setForm(restored)
    const prediction = runPrediction(restored)
    setResult(prediction)
    setNarrative(entry.narrative || narrativeFor(prediction))
    setProAi({ loading: false, error: '', report: entry.proReport || null })
    setDirty(false)
    activeAnalysisKeyRef.current =
      entry.match_key || analysisMatchKey(prediction, restored)
  }

  // Ouverture d'une analyse depuis l'onglet « Mes Analyses » de l'historique.
  useEffect(() => {
    const incoming = location.state?.analysis
    if (incoming) reuse(incoming)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  const homeSelectValue =
    freeEntry.home || (form.home && !cascade.homeOptionValues.includes(form.home))
      ? '__free__'
      : form.home && cascade.homeOptionValues.includes(form.home)
        ? form.home
        : ''
  const awaySelectValue =
    freeEntry.away || (form.away && !cascade.awayOptionValues.includes(form.away))
      ? '__free__'
      : form.away && cascade.awayOptionValues.includes(form.away)
        ? form.away
        : ''
  const showHomeFree = homeSelectValue === '__free__'
  const showAwayFree = awaySelectValue === '__free__'

  const canSubmit = form.home.trim().length > 1 && form.away.trim().length > 1

  const setField = (patch) => {
    setForm((f) => ({ ...f, ...patch }))
    setDirty(true)
  }

  const setStat = (side, key, value) => {
    setForm((f) => ({ ...f, stats: { ...f.stats, [side]: { ...f.stats[side], [key]: value } } }))
    setDirty(true)
  }

  const setAbsence = (side, value) => {
    setForm((f) => ({ ...f, absences: { ...f.absences, [side]: value } }))
    setDirty(true)
  }

  /** Change de discipline : formulaire, exemple et marchés suivent. */
  const changeSport = (id) => {
    selectedMatchRef.current = ''
    lastAutoMatchedRef.current = ''
    setContinent(CONTINENT_ALL)
    setFreeEntry({ home: false, away: false })
    setForm(defaultForm(id))
    setWorldSelection('')
    setResult(null)
    setNarrative('')
    setDirty(false)
    setSeeded(null)
    setLlmState({ status: 'idle', message: '' })
  }

  const loadExample = () => {
    const next = { ...JSON.parse(JSON.stringify(config.example)), sport: sportId }
    lastAutoMatchedRef.current = ''
    setFreeEntry({ home: false, away: false })
    setForm(next)
    applyPrediction(runPrediction(next), next)
  }

  const compute = () => {
    if (!canSubmit) return
    applyPrediction(runPrediction(form), form)
  }

  const reset = () => {
    lastAutoMatchedRef.current = ''
    setFreeEntry({ home: false, away: false })
    setForm(defaultForm(sportId))
    setResult(null)
    setNarrative('')
    setDirty(false)
    setLlmState({ status: 'idle', message: '' })
  }

  const copySummary = async () => {
    if (!result) return
    const ok = await copyText(summaryToText(result, narrative))
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    }
  }

  const generateNarrative = async () => {
    if (!result) return
    setLlmState({ status: 'loading', message: '' })
    try {
      const text = await callLLM(llm, result)
      setNarrative(text)
      setLlmState({ status: 'ok', message: 'Analyse rédigée par le modèle.' })
    } catch (error) {
      setNarrative(narrativeFor(result))
      setLlmState({
        status: 'error',
        message: `${error.message} — commentaire local affiché.`,
      })
    }
  }

  const changeBettorProfile = (nextProfile) => {
    setBettorProfile(nextProfile)
    // Le rapport précédent ne doit pas continuer à afficher un autre profil.
    setProAi({ loading: false, error: '', report: null })
  }

  const runProAi = async () => {
    if (!result || proAi.loading) return
    setProAi({ loading: true, error: '', report: null })
    const competition = result.meta?.competition || ''
    const profile = BETTOR_PROFILES.find((item) => item.id === bettorProfile) || BETTOR_PROFILES[1]
    const matchForPro = {
      id: `analyse-${result.meta?.home || 'home'}-${result.meta?.away || 'away'}`,
      home: result.meta?.home || 'Domicile',
      away: result.meta?.away || 'Extérieur',
      sport: result.sport || 'football',
      leagueName: competition,
      competition,
      date: new Date().toISOString(),
      stats: result.meta || {},
    }
    const predictionContext = {
      sport: result.sport || 'football',
      meta: {
        home: result.meta?.home || 'Domicile',
        away: result.meta?.away || 'Extérieur',
        competition,
      },
      result: result.result,
      expected: result.expected,
      goals: result.goals,
      doubleChance: result.doubleChance,
      topPicks: profileMarkets,
      factors: (result.factors || []).slice(0, 6),
      limits: (result.limits || []).slice(0, 4),
    }
    const proContext = {
      competition,
      tournament: /world cup|coupe du monde|\bcan\b|afcon|\beuro\b|champions league|ligue des champions|\bcopa\b/i.test(
        competition,
      ),
      sport: result.sport || 'football',
      home: result.meta?.home || 'Domicile',
      away: result.meta?.away || 'Extérieur',
      profile: profile.id,
      probabilities: result.result,
      expected: result.expected,
      goals: result.goals,
      topPicks: profileMarkets,
      factors: predictionContext.factors,
      limits: predictionContext.limits,
      prediction: predictionContext,
    }
    try {
      const markets = profileMarkets.length
        ? profileMarkets
        : buildTopPicks(result).map((pick, index) => ({
            id: `pro-market-${index}`,
            market: pick.market || 'Marché',
            label: pick.selection || 'Sélection',
            selection: pick.selection || 'Sélection',
            odds: calibrateOdd(Number(pick.p) || 0.5),
            probability: Math.round((Number(pick.p) || 0) * 100),
          }))
      const data = await analyzeMatchWithSupabaseAI({
        match: matchForPro,
        markets,
        profile: profile.id,
        bettorProfile: profile.id,
        context: proContext,
        strategy: {
          name: `Analyse Pro IA · ${profile.id}`,
          rules: profile.guidance,
        },
      })
      const report = data?.analysis_data || data?.report || data || null
      if (!report) throw new Error('Réponse IA vide.')
      const reportWithProfile = {
        ...report,
        profile: profile.id,
        fallback: Boolean(report.fallback || data?.fallback),
      }
      setProAi({
        loading: false,
        error: '',
        report: reportWithProfile,
      })
      persistAnalysis({
        result,
        proReport: reportWithProfile,
        narrative,
        bettorProfile: profile.id,
        form,
        matchKey: activeAnalysisKeyRef.current || analysisMatchKey(result, form),
        matchStatus: finishedMatch ? 'finished' : 'pending',
        finalScore:
          finishedMatch?.score && Number.isFinite(Number(finishedMatch.score.home))
            ? `${finishedMatch.score.home}-${finishedMatch.score.away}`
            : null,
      })
    } catch (error) {
      // Double sécurité : même si l'Edge Function et le fetch direct échouent,
      // le rapport local riche remplace toute erreur technique.
      const local = buildLocalProAnalysisFallback({
        match: matchForPro,
        markets: profileMarkets,
        strategy: { name: `Analyse Pro IA · ${profile.id}`, rules: profile.guidance },
        profile: profile.id,
        bettorProfile: profile.id,
        context: proContext,
      })
      const localReport = { ...local, profile: profile.id, fallback: true }
      setProAi({
        loading: false,
        error: '',
        report: localReport,
      })
      persistAnalysis({
        result,
        proReport: localReport,
        narrative,
        bettorProfile: profile.id,
        form,
        matchKey: activeAnalysisKeyRef.current || analysisMatchKey(result, form),
        matchStatus: finishedMatch ? 'finished' : 'pending',
        finalScore:
          finishedMatch?.score && Number.isFinite(Number(finishedMatch.score.home))
            ? `${finishedMatch.score.home}-${finishedMatch.score.away}`
            : null,
      })
    }
  }

  if (activeTab !== 'match') {
    return (
      <div className="mx-auto max-w-6xl">
        <HubTabs active={activeTab} onSelect={switchTab} />
        <div className="mt-4">
          <Suspense fallback={<PageLoader compact />}>
            {activeTab === 'pro' && <MultiAnalyse />}
            {activeTab === 'live' && <Live embedded />}
          </Suspense>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl">
      <HubTabs active={activeTab} onSelect={switchTab} />
      <SportBackdrop sport={sportId} />
      {/* En-tête */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-accent-red" />
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent-red">
              Analyse de match
            </span>
          </div>
          <h1 className="mt-2 font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">
            Moteur de probabilités
          </h1>
          <p className="mt-1 max-w-xl text-[0.8rem] leading-relaxed text-gray-500">
            {config.model}. Renseignez les statistiques disponibles : les champs vides utilisent
            des moyennes de référence.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {result && (
            <button
              onClick={copySummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gray-300 transition hover:bg-white/5"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-accent-green" /> Copié
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copier le résumé
                </>
              )}
            </button>
          )}
          <button
            onClick={loadExample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-3 py-2 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-accent-red transition hover:bg-accent-red/10"
          >
            <Wand2 className="h-3.5 w-3.5" /> Charger un match exemple
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[400px_1fr]">
        {/* ------------------------------------------------------- formulaire */}
        <div className="space-y-4">
          {seeded && (
            <div className="flex items-start gap-2 rounded-xl border border-accent-green/25 bg-accent-green/[0.06] p-3">
              <Wifi className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-green" />
              <p className="flex-1 text-[0.7rem] leading-relaxed text-gray-300">
                Match importé du calendrier réel :{' '}
                <strong className="text-white">
                  {seeded.home} – {seeded.away}
                </strong>
                .{' '}
                {seeded.withStats
                  ? 'Les moyennes disponibles ont été préremplies — complétez les champs manquants si vous les avez.'
                  : 'Complétez les statistiques si vous les avez, puis lancez le calcul.'}
              </p>
              <button
                onClick={() => setSeeded(null)}
                aria-label="Masquer ce message"
                className="text-gray-500 transition hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <Card className="p-4">
            <FormSection icon={Trophy} title="Discipline" hint={sport?.name}>
              <SportSelector value={sportId} onChange={changeSport} compact />
            </FormSection>
          </Card>

          <Card className="p-4">
            <FormSection icon={Target} title="Profil de parieur" hint="Analyse IA Pro">
              <Select
                options={BETTOR_PROFILE_OPTIONS}
                value={bettorProfile}
                onChange={changeBettorProfile}
              />
              <p className="mt-1.5 text-[0.62rem] leading-relaxed text-gray-500">
                Le profil oriente la lecture du match : risque, marchés privilégiés et scénarios.
              </p>
            </FormSection>
          </Card>

          <Card className="p-4">
            <FormSection
              icon={Trophy}
              title="Monde"
              hint={worldLoading ? 'chargement…' : `${worldOptions.length} matchs`}
            >
              <label className="block">
                <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
                  Continent / Zone
                </span>
                <select
                  value={continent}
                  onChange={(event) => changeContinent(event.target.value)}
                  aria-label="Continent ou zone"
                  className="field !py-2 !text-[0.78rem]"
                >
                  {cascade.continents.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </select>
              </label>

              <label className="mt-3 block">
                <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
                  Matchs du continent
                </span>
                <select
                  value={worldSelection}
                  onChange={(event) =>
                    pickWorldMatch(worldOptions.find((match) => match.id === event.target.value))
                  }
                  disabled={worldLoading || worldOptions.length === 0}
                  aria-label="Matchs du continent sélectionné"
                  className="field !py-2 !text-[0.78rem]"
                >
                  <option value="">
                    {worldLoading
                      ? 'Chargement des matchs…'
                      : worldOptions.length
                        ? 'Choisir un match mondial…'
                        : 'Aucun match sur cette zone'}
                  </option>
                  {worldOptions.map((match) => (
                    <option key={match.id} value={match.id}>
                      {match.status === 'live' ? '🔴 LIVE · ' : ''}
                      {match.home} – {match.away} · {match.leagueName} ·{' '}
                      {formatKickoffInUserTimezone(match.kickoffISO || match.kickoff)} ·{' '}
                      {resolveContinent(match)}
                      {match.country ? ` · ${match.country}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-1.5 text-[0.62rem] leading-relaxed text-gray-500">
                ESPN + TheSportsDB · zone {continent === CONTINENT_ALL ? 'monde' : continent} ·
                heure locale de l’abonné.
              </p>
            </FormSection>
          </Card>

          <Card className="p-4">
            <FormSection icon={Flag} title="Le match" hint="Cascade zone → compétition → équipes">
              <label className="block">
                <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
                  Compétition
                </span>
                <select
                  value={form.competition}
                  onChange={(e) => changeCompetition(e.target.value)}
                  aria-label="Compétition"
                  className="field !py-2 !text-[0.8rem]"
                >
                  {form.competition &&
                    form.competition !== 'Autre' &&
                    !cascade.competitions.includes(form.competition) && (
                      <option value={form.competition}>{form.competition}</option>
                    )}
                  {cascade.competitions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value="Autre">Autre (saisie libre)</option>
                </select>
                {form.competition === 'Autre' && (
                  <input
                    value={form.competitionCustom || ''}
                    onChange={(e) => setField({ competitionCustom: e.target.value })}
                    placeholder="Nom de la compétition"
                    className="field mt-2 !py-2 !text-[0.8rem]"
                  />
                )}
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
                    Domicile
                  </span>
                  <select
                    value={homeSelectValue}
                    onChange={(e) => handleHomeSelect(e.target.value)}
                    aria-label="Domicile"
                    className="field !py-2 !text-[0.78rem]"
                  >
                    <option value="">Choisir Domicile…</option>
                    {cascade.homeGroups.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="__free__">Saisie libre…</option>
                  </select>
                  {showHomeFree && (
                    <input
                      value={form.home}
                      onChange={(e) => setField({ home: e.target.value })}
                      placeholder={config.example.home}
                      aria-label="Domicile en saisie libre"
                      className="field mt-2 !py-2 !text-[0.8rem]"
                    />
                  )}
                </label>
                <label className="block">
                  <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
                    Extérieur
                  </span>
                  <select
                    value={awaySelectValue}
                    onChange={(e) => handleAwaySelect(e.target.value)}
                    aria-label="Extérieur"
                    className="field !py-2 !text-[0.78rem]"
                  >
                    <option value="">Choisir Extérieur…</option>
                    {cascade.awayGroups.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="__free__">Saisie libre…</option>
                  </select>
                  {showAwayFree && (
                    <input
                      value={form.away}
                      onChange={(e) => setField({ away: e.target.value })}
                      placeholder={config.example.away}
                      aria-label="Extérieur en saisie libre"
                      className="field mt-2 !py-2 !text-[0.8rem]"
                    />
                  )}
                </label>
              </div>
              {cascade.matchedFixture && (
                <p className="mt-2 font-mono text-[0.52rem] uppercase tracking-wide text-accent-green">
                  Match programmé trouvé · préremplissage automatique en cours
                </p>
              )}
            </FormSection>
          </Card>

          <Card className="p-4">
            <FormSection
              icon={Activity}
              title="Statistiques moyennes"
              hint="facultatif — par match"
            >
              <div className="grid grid-cols-[1fr_62px_62px] items-center gap-x-2 gap-y-1.5">
                <span />
                <span className="text-center font-mono text-[0.5rem] uppercase tracking-[0.08em] text-gray-600">
                  Dom.
                </span>
                <span className="text-center font-mono text-[0.5rem] uppercase tracking-[0.08em] text-gray-600">
                  Ext.
                </span>

                {config.stats.map((row) => (
                  <StatRow
                    key={row.key}
                    row={row}
                    home={form.stats.home[row.key]}
                    away={form.stats.away[row.key]}
                    onHome={(v) => setStat('home', row.key, v)}
                    onAway={(v) => setStat('away', row.key, v)}
                  />
                ))}
              </div>
            </FormSection>
          </Card>

          <Card className="p-4">
            <FormSection icon={ShieldAlert} title="Contexte">
              {config.contact && (
                <>
                  <Segmented
                    label="Sévérité de l'arbitre"
                    options={REFEREES}
                    value={form.referee}
                    onChange={(v) => setField({ referee: v })}
                  />
                  <Segmented
                    label="Intensité / enjeu"
                    options={INTENSITIES}
                    value={form.intensity}
                    onChange={(v) => setField({ intensity: v })}
                  />
                </>
              )}
              <div className="space-y-2">
                <span className="block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
                  Absences clés
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="mb-1 block text-[0.6rem] text-gray-600">Domicile</span>
                    <Select
                      options={ABSENCE_OPTIONS}
                      value={form.absences.home}
                      onChange={(v) => setAbsence('home', v)}
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[0.6rem] text-gray-600">Extérieur</span>
                    <Select
                      options={ABSENCE_OPTIONS}
                      value={form.absences.away}
                      onChange={(v) => setAbsence('away', v)}
                    />
                  </div>
                </div>
              </div>
            </FormSection>
          </Card>

          {/* LLM optionnel */}
          <Card className="p-4">
            <button
              onClick={() => setShowLlm((s) => !s)}
              className="flex w-full items-center justify-between"
            >
              <span className="flex items-center gap-2">
                <Brain className="h-3.5 w-3.5 text-accent-red" />
                <span className="font-archivo text-[0.82rem] font-bold text-white">
                  Commentaire IA (optionnel)
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 text-gray-500 transition-transform ${showLlm ? 'rotate-180' : ''}`}
              />
            </button>

            {showLlm && (
              <div className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <Select
                    options={[
                      { id: 'openai', label: 'OpenAI' },
                      { id: 'gemini', label: 'Gemini' },
                    ]}
                    value={llm.provider}
                    onChange={(v) => setLlm((l) => ({ ...l, provider: v }))}
                  />
                </div>
                <input
                  type="password"
                  value={llm.key}
                  onChange={(e) => setLlm((l) => ({ ...l, key: e.target.value }))}
                  placeholder="Clé API (stockée nulle part)"
                  className="field !py-2 !text-[0.75rem]"
                  autoComplete="off"
                />
                <button
                  onClick={generateNarrative}
                  disabled={!result || !llm.key || llmState.status === 'loading'}
                  className="w-full rounded-lg border border-white/10 py-2 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-gray-300 transition hover:bg-white/5 disabled:opacity-35"
                >
                  {llmState.status === 'loading' ? 'Génération…' : 'Générer le commentaire'}
                </button>
                <p className="text-[0.62rem] leading-relaxed text-gray-600">
                  Sans clé, un commentaire local est généré à partir des facteurs calculés. La clé
                  reste en mémoire de l'onglet et n'est jamais enregistrée.
                </p>
                {llmState.message && (
                  <p
                    className={`text-[0.62rem] leading-relaxed ${
                      llmState.status === 'error' ? 'text-accent-gold' : 'text-accent-green'
                    }`}
                  >
                    {llmState.message}
                  </p>
                )}
              </div>
            )}
          </Card>

          <div className="flex gap-2">
            <button
              onClick={compute}
              disabled={!canSubmit}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent-red to-accent-red-deep py-3 font-archivo text-[0.85rem] font-bold text-dark-bg shadow-[0_10px_30px_-14px_rgba(232,181,59,0.75)] transition active:scale-[0.99] disabled:opacity-35"
            >
              <Zap className="h-4 w-4" /> Calculer les probabilités
            </button>
            <button
              onClick={reset}
              aria-label="Réinitialiser le formulaire"
              className="rounded-xl border border-white/10 px-3 text-gray-400 transition hover:text-white"
              title="Réinitialiser"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          {dirty && result && (
            <p className="text-center font-mono text-[0.55rem] uppercase tracking-[0.1em] text-accent-gold">
              Paramètres modifiés — relancez le calcul
            </p>
          )}

          {history.length > 0 && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-accent-red" />
                  <span className="font-archivo text-[0.8rem] font-bold text-white">
                    Analyses récentes
                  </span>
                  {user && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-accent-green/30 bg-accent-green/[0.06] px-2 py-0.5 font-mono text-[0.44rem] uppercase tracking-wide text-accent-green"
                      title="Synchronisé sur PC, Android et iPhone"
                    >
                      <Cloud className="h-2.5 w-2.5" /> Cloud synchronisé
                    </span>
                  )}
                </div>
                <button
                  onClick={clearHistory}
                  className="text-gray-600 transition hover:text-accent-red"
                  aria-label="Effacer l'historique des analyses"
                  title="Effacer les analyses récentes (local et cloud)"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {history.map((h) => {
                  const home = h.home || h.home_team || 'Domicile'
                  const away = h.away || h.away_team || 'Extérieur'
                  const at = h.at || h.updated_at
                  const finalScore =
                    h.final_score || h.result_payload?.finalScore || h.result_payload?.matchScore || ''
                  return (
                    <button
                      key={h.match_key || h.id || `${home}-${away}`}
                      onClick={() => reuse(h)}
                      className="flex w-full items-center gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 text-left transition hover:border-accent-red/30"
                    >
                      <span className="min-w-0 flex-1 truncate text-[0.7rem] text-gray-300">
                        <span aria-hidden="true" className="mr-1">
                          {sportById(h.sport || 'football')?.emoji || '🏆'}
                        </span>
                        {home} – {away}
                      </span>
                      {finalScore && (
                        <span
                          className="flex-shrink-0 rounded-full border border-accent-gold/30 bg-accent-gold/[0.06] px-1.5 py-0.5 font-mono text-[0.48rem] font-bold text-accent-gold"
                          title="Score final"
                        >
                          {finalScore}
                        </span>
                      )}
                      <span className="flex-shrink-0 font-mono text-[0.56rem] text-gray-600">
                        {at
                          ? new Date(at).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </span>
                      <span className="flex-shrink-0 font-mono text-[0.6rem] font-bold text-accent-green">
                        {h.confidence}
                      </span>
                    </button>
                  )
                })}
              </div>
            </Card>
          )}
        </div>

        {/* ---------------------------------------------------------- résultats */}
        <div className="min-w-0">
          {!result ? (
            <Card className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-red/10">
                <Target className="h-6 w-6 text-accent-red" />
              </div>
              <h2 className="mt-4 font-archivo text-lg font-bold text-white">
                Aucune analyse pour l'instant
              </h2>
              <p className="mt-2 max-w-sm text-[0.78rem] leading-relaxed text-gray-500">
                Renseignez les deux équipes puis lancez le calcul — ou chargez le match exemple pour
                voir les marchés {sport?.name.toLowerCase()}.
              </p>
              <button
                onClick={loadExample}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 font-mono text-[0.6rem] uppercase tracking-[0.1em] text-gray-300 hover:bg-white/5"
              >
                <Wand2 className="h-3.5 w-3.5" /> Charger un match exemple
              </button>
            </Card>
          ) : (
            <div className="space-y-4">
              {finishedMatch && (
                <div
                  className="rounded-xl border border-accent-gold/30 bg-accent-gold/[0.06] px-4 py-3"
                  data-match-finished="true"
                >
                  <div className="font-archivo text-[0.86rem] font-bold text-accent-gold">
                    Match terminé · Score final : {finishedMatch.score?.home} -{' '}
                    {finishedMatch.score?.away}
                  </div>
                  {finishedMatch.halfScore && (
                    <div className="mt-1 font-mono text-[0.54rem] uppercase tracking-wide text-gray-400">
                      Mi-temps : {finishedMatch.halfScore.home} - {finishedMatch.halfScore.away}
                    </div>
                  )}
                </div>
              )}
              {postMatchReview?.finished && !proAi.report && (
                <PostMatchReview
                  review={postMatchReview}
                  saving={reviewState.saving}
                  saved={reviewState.saved}
                />
              )}
              {profileRecommendation?.recommended && (
                <Card className="border-accent-red/20 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-red">
                        Recommandation immédiate · profil {bettorProfile}
                      </div>
                      <p className="mt-1 text-[0.68rem] leading-relaxed text-gray-500">
                        {profileRecommendation.advice}
                      </p>
                    </div>
                    <Badge color="muted">Risque : {profileRecommendation.riskLevel}</Badge>
                  </div>

                  {(() => {
                    const main = profileRecommendation.recommended
                    return (
                      <div className="mt-3 rounded-xl border border-accent-red/30 bg-accent-red/[0.06] p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-full border border-accent-green/40 bg-accent-green/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-green">
                            {main.probabilityPct} %
                          </span>
                          <span className="font-archivo text-[0.9rem] font-black text-white">
                            {main.selection}
                          </span>
                          <span className="font-mono text-[0.52rem] uppercase tracking-wide text-gray-400">
                            {main.market}
                          </span>
                          <span className="font-mono text-[0.54rem] text-gray-500">
                            cote 1xBet ~{Number(main.odds).toFixed(2)} · implicite ~
                            {Number(main.odds) > 1 ? Math.round(100 / Number(main.odds)) : '—'} %
                          </span>
                          <Badge color="muted">Risque {main.riskLevel}</Badge>
                        </div>
                        <p className="mt-2 text-[0.7rem] leading-relaxed text-gray-300">
                          {profileRecommendation.reasoning}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            result &&
                            addToBasket({
                              matchId: `analyse-${result.meta?.home || 'home'}-${result.meta?.away || 'away'}`,
                              market: main.market,
                              selection: main.selection,
                              odds: main.odds,
                              home: result.meta?.home || 'Domicile',
                              away: result.meta?.away || 'Extérieur',
                              kickoff: '—',
                            })
                          }
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-accent-green/30 bg-accent-green/[0.06] px-3 py-1.5 font-mono text-[0.54rem] uppercase tracking-wide text-accent-green transition hover:bg-accent-green/10"
                        >
                          + Panier
                        </button>
                      </div>
                    )
                  })()}

                  {profileRecommendation.selections.length > 1 && (
                    <div className="mt-3">
                      <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-gray-500">
                        Sélections filtrées pour {bettorProfile}
                      </div>
                      <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                        {profileRecommendation.selections.map((selection) => (
                          <button
                            key={`${selection.market}-${selection.selection}`}
                            type="button"
                            onClick={() =>
                              result &&
                              addToBasket({
                                matchId: `analyse-${result.meta?.home || 'home'}-${result.meta?.away || 'away'}`,
                                market: selection.market,
                                selection: selection.selection,
                                odds: selection.odds,
                                home: result.meta?.home || 'Domicile',
                                away: result.meta?.away || 'Extérieur',
                                kickoff: '—',
                              })
                            }
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                              selection.recommended
                                ? 'border-accent-gold/35 bg-accent-gold/[0.06]'
                                : 'border-white/8 bg-white/[0.02] hover:border-accent-red/30'
                            }`}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[0.7rem] font-semibold text-white">
                                {selection.selection}
                              </span>
                              <span className="block truncate font-mono text-[0.48rem] uppercase tracking-wide text-gray-500">
                                {selection.market} · cote 1xBet ~{Number(selection.odds).toFixed(2)} · risque {selection.riskLevel}
                              </span>
                            </span>
                            <span className="flex-shrink-0 font-mono text-[0.72rem] font-bold text-accent-green">
                              {selection.probabilityPct} %
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              )}
              <div aria-live="polite">
                {result.sport === 'football' ? (
                  <Summary result={result} />
                ) : (
                  <SportSummary result={result} />
                )}
              </div>
              <TopPicks
                result={result}
                onAdd={(pick) =>
                  addToBasket({
                    matchId: `analyse-${result.meta.home}-${result.meta.away}`,
                    market: pick.market,
                    selection: pick.selection,
                    odds: calibrateOdd(pick.p),
                    home: result.meta.home,
                    away: result.meta.away,
                    kickoff: '—',
                  })
                }
              />
              <ResultNarrative text={narrative} />
              {result.sport === 'football' ? (
                <>
                  <MarketResult result={result} />
                  <MarketGoals result={result} />
                  <MarketHalves result={result} />
                  <MarketFouls result={result} />
                  <MarketShots result={result} />
                  <MarketCorners result={result} />
                  <MarketCards result={result} />
                  <TopScores result={result} />
                </>
              ) : (
                result.sections.map((section) => (
                  <SportSection key={section.key} section={section} />
                ))
              )}
              <Factors result={result} />
              <Card className="border-accent-gold/20 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-accent-gold">
                      Analyse IA Pro · multi-sport &amp; tournois
                    </div>
                    <h2 className="mt-1 font-archivo text-[0.9rem] font-bold text-white">
                      Rapport IA Pro — profil {bettorProfile}
                    </h2>
                    <p className="mt-0.5 max-w-xl text-[0.68rem] leading-relaxed text-gray-500">
                      Forces/faiblesses, scénarios, value bets, pièges et données manquantes. Posture
                      critique, aucune garantie de gain.
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={runProAi}
                    disabled={proAi.loading}
                    className="!px-4 !py-2 !text-[0.62rem]"
                  >
                    {proAi.loading ? 'Analyse en cours…' : 'Lancer l’analyse IA Pro'}
                  </Button>
                </div>
                <div className="mt-3">
                  <ProAiAnalysisReport
                    report={proAi.report}
                    prediction={result}
                    bettorProfile={bettorProfile}
                    loading={proAi.loading}
                    error={proAi.error}
                    review={postMatchReview}
                    reviewSaving={reviewState.saving}
                    reviewSaved={reviewState.saved}
                    onAdd={(bet) => {
                      if (!bet || !result) return
                      addToBasket({
                        matchId: `analyse-${result.meta?.home || 'home'}-${result.meta?.away || 'away'}`,
                        market: bet.market || 'Value bet IA',
                        selection: bet.selection || bet.label || 'Sélection',
                        odds: Number(bet.odds) || 1.5,
                        home: result.meta?.home || 'Domicile',
                        away: result.meta?.away || 'Extérieur',
                        kickoff: '—',
                      })
                    }}
                  />
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------- formulaire */

function Card({ children, className = '' }) {
  return <div className={`card ${className}`}>{children}</div>
}

function FormSection({ icon: Icon, title, hint, children }) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 text-accent-red" />
          <span className="font-archivo text-[0.82rem] font-bold text-white">{title}</span>
        </div>
        {hint && (
          <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
            {hint}
          </span>
        )}
      </div>
      <div className="space-y-2.5">{children}</div>
    </div>
  )
}

function StatRow({ row, home, away, onHome, onAway }) {
  return (
    <>
      <span className="text-[0.68rem] text-gray-400">{row.label}</span>
      <input
        type="number"
        step="0.1"
        min="0"
        value={home}
        onChange={(e) => onHome(e.target.value)}
        placeholder="—"
        aria-label={`${row.label} — équipe à domicile`}
        className="field !rounded-md !px-1.5 !py-1 text-center !text-[0.72rem]"
      />
      <input
        type="number"
        step="0.1"
        min="0"
        value={away}
        onChange={(e) => onAway(e.target.value)}
        placeholder="—"
        aria-label={`${row.label} — équipe à l'extérieur`}
        className="field !rounded-md !px-1.5 !py-1 text-center !text-[0.72rem]"
      />
    </>
  )
}

function Segmented({ label, options, value, onChange }) {
  return (
    <div>
      <span className="mb-1 block font-mono text-[0.55rem] uppercase tracking-[0.12em] text-gray-500">
        {label}
      </span>
      <div className="flex gap-1 rounded-lg border border-white/8 bg-white/[0.02] p-1">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            className={`flex-1 rounded-md py-1.5 text-[0.68rem] font-medium transition ${
              value === o.id ? 'bg-accent-red text-dark-bg' : 'text-gray-400 hover:text-white'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Select({ options, value, onChange }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field !py-1.5 !text-[0.72rem]"
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

/* -------------------------------------------------------------- résultats */

function Summary({ result }) {
  const { meta, result: r, confidence } = result
  const level = confidenceLevel(confidence.global)
  const favorite = r.home > r.away ? meta.home : r.away > r.home ? meta.away : 'Match nul'

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] p-4">
        <div>
          <div className="font-mono text-[0.52rem] uppercase tracking-[0.14em] text-gray-500">
            {meta.competition}
          </div>
          <div className="mt-1 flex items-center gap-2 font-archivo text-lg font-black text-white">
            {meta.home}
            <span className="font-mono text-[0.7rem] font-normal text-gray-600">vs</span>
            {meta.away}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge color={favorite === 'Match nul' ? 'muted' : 'red'}>{favorite}</Badge>
            <Badge color="muted">{meta.dataScore < 0.5 ? 'Données partielles' : 'Données complètes'}</Badge>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
              Score projeté
            </div>
            <div className="font-archivo text-2xl font-black text-white">
              {num(result.expected.homeGoals, 2)}
              <span className="mx-1 text-gray-600">–</span>
              {num(result.expected.awayGoals, 2)}
            </div>
            <div className="font-mono text-[0.52rem] text-gray-600">
              {num(result.expected.totalGoals, 2)} buts attendus
            </div>
          </div>
          <div className="relative flex items-center justify-center">
            <ConfidenceRing value={confidence.global} size={58} color={level.color} />
            <span className="absolute font-mono text-[0.62rem] font-bold text-white">
              {confidence.global}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-white/[0.06]">
        <Mini label="λ domicile" value={num(meta.lambdaH, 2)} />
        <Mini label="λ extérieur" value={num(meta.lambdaA, 2)} />
        <Mini label="Confiance globale" value={level.label} color={level.color} />
      </div>
    </Card>
  )
}

const SECTION_ICONS = {
  trophy: Trophy,
  activity: Activity,
  clock: Clock,
  target: Target,
  layers: Layers,
}

/** Bandeau de synthèse pour les sports hors football (points, sets, jeux, buts). */
function SportSummary({ result }) {
  const { meta, result: r, expected } = result
  const level = confidenceLevel(result.confidence.global)
  const sport = sportById(result.sport)
  const favourite = r.home >= r.away ? meta.home : meta.away
  const secondary = expected.secondary

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] p-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-[0.52rem] uppercase tracking-[0.14em] text-gray-500">
            <span className="text-[0.7rem]" aria-hidden="true">
              {sport?.emoji}
            </span>
            {meta.competition} · {sport?.name}
          </div>
          <div className="mt-1 flex items-center gap-2 font-archivo text-lg font-black text-white">
            {meta.home}
            <span className="font-mono text-[0.7rem] font-normal text-gray-600">vs</span>
            {meta.away}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge color="red">{favourite}</Badge>
            <Badge color="muted">
              {meta.dataScore < 0.5 ? 'Données partielles' : 'Données complètes'}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-500">
              Projection
            </div>
            <div className="font-archivo text-2xl font-black text-white">
              {num(expected.home, 1)}
              <span className="mx-1 text-gray-600">–</span>
              {num(expected.away, 1)}
            </div>
            <div className="max-w-[220px] font-mono text-[0.52rem] leading-snug text-gray-600">
              {expected.label.toLowerCase()} · {num(expected.total, 1)} {expected.unit}
              {secondary
                ? ` · ${secondary.label.toLowerCase()} ${num(secondary.value, 1)} ${secondary.unit}`
                : ''}
            </div>
          </div>
          <div className="relative flex items-center justify-center">
            <ConfidenceRing value={result.confidence.global} size={58} color={level.color} />
            <span className="absolute font-mono text-[0.62rem] font-bold text-white">
              {result.confidence.global}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-white/[0.06]">
        <Mini
          label={`${meta.home} gagne`}
          value={pct(r.home)}
          color={r.home >= r.away ? '#2ECC71' : undefined}
        />
        <Mini label={`${meta.away} gagne`} value={pct(r.away)} />
        <Mini label="Confiance globale" value={level.label} color={level.color} />
      </div>
    </Card>
  )
}

/** Une famille de marchés propre au sport (points, sets, jeux, périodes…). */
function SportSection({ section }) {
  const Icon = SECTION_ICONS[section.icon] || Activity

  return (
    <Section
      icon={Icon}
      title={section.title}
      confidence={section.confidence}
      subtitle={section.subtitle}
    >
      <div className="space-y-1.5">
        {section.rows.map((row, i) =>
          row.kind === 'ou' ? (
            <div key={`${row.label}-${row.line}-${i}`}>
              <div className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
                {row.label}
              </div>
              <OverUnderRow line={row.line} over={row.over} under={row.under} />
            </div>
          ) : (
            <ProbRow key={`${row.label}-${i}`} label={row.label} value={row.value} probability={row.p} />
          ),
        )}
      </div>
    </Section>
  )
}

/** Trois sélections les plus lisibles, avec ajout au panier. */
function TopPicks({ result, onAdd }) {
  const picks = buildTopPicks(result)
  if (!picks.length) return null

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-accent-red" />
          <span className="font-archivo text-[0.86rem] font-bold text-white">
            Sélections les plus lisibles
          </span>
        </div>
        <span className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
          cote 1xBet (marge 5,5 %)
        </span>
      </div>
      <div className="divide-y divide-white/[0.05]">
        {picks.map((pick, i) => {
          const level = probabilityLevel(pick.p)
          return (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5">
              <span
                className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                style={{ background: level.color }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-accent-green/40 bg-accent-green/15 px-2 py-0.5 font-mono text-[0.62rem] font-bold text-accent-green">
                    {pct(pick.p)} %
                  </span>
                  <span className="truncate text-[0.76rem] font-medium text-white">
                    {pick.selection}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-600">
                  {pick.market} · cote 1xBet ~{calibrateOdd(pick.p).toFixed(2)}
                </div>
                <div className="font-mono text-[0.46rem] text-gray-600">
                  {(() => {
                    const comparison = buildOddsComparison({
                      probability: pick.p,
                      marketOdd: calibrateOdd(pick.p),
                      market: pick.market,
                      selection: pick.selection,
                    })
                    return (
                      <OddsComparisonNote
                        comparison={comparison}
                        className="text-[0.46rem]"
                      />
                    )
                  })()}
                </div>
              </div>
              <button
                onClick={() => onAdd(pick)}
                className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border border-white/10 text-gray-400 transition hover:border-accent-red/40 hover:text-white"
                title="Ajouter au panier"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function Mini({ label, value, color }) {
  return (
    <div className="px-4 py-2.5 text-center">
      <div className="font-mono text-[0.5rem] uppercase tracking-[0.1em] text-gray-500">
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[0.85rem] font-bold" style={{ color: color || '#fff' }}>
        {value}
      </div>
    </div>
  )
}

function ResultNarrative({ text }) {
  if (!text) return null
  return (
    <Card className="border-accent-red/15 bg-accent-red/[0.03] p-4">
      <div className="flex items-center gap-2 font-mono text-[0.52rem] uppercase tracking-[0.16em] text-accent-red">
        <Sparkles className="h-3 w-3" /> Lecture du match
      </div>
      <p className="mt-2 text-[0.8rem] leading-relaxed text-gray-300">{text}</p>
    </Card>
  )
}

/** Carte de marché générique avec badge de confiance. */
function Section({ icon: Icon, title, confidence, children, subtitle }) {
  const level = confidenceLevel(confidence)
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Icon className="h-3.5 w-3.5 text-accent-red" />
          <span className="font-archivo text-[0.86rem] font-bold text-white">{title}</span>
          {subtitle && (
            <span className="font-mono text-[0.52rem] uppercase tracking-[0.1em] text-gray-600">
              {subtitle}
            </span>
          )}
        </div>
        <span
          className="rounded-full border px-2 py-0.5 font-mono text-[0.52rem] uppercase tracking-[0.08em]"
          style={{ color: level.color, borderColor: `${level.color}44`, background: `${level.color}12` }}
        >
          conf. {confidence}
        </span>
      </div>
      <div className="p-4">{children}</div>
    </Card>
  )
}

/** Ligne « libellé · probabilité · barre · badge ». */
function ProbRow({ label, value, probability, accent }) {
  const level = probabilityLevel(probability)
  return (
    <div className="flex items-center gap-2.5 py-1">
      <span className="w-[132px] flex-shrink-0 truncate text-[0.72rem] text-gray-400">{label}</span>
      <span className="w-[52px] flex-shrink-0 text-right font-mono text-[0.66rem] text-gray-500">
        {value}
      </span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${probability * 100}%`, background: accent || level.color }}
        />
      </div>
      <span className="w-[46px] flex-shrink-0 text-right font-mono text-[0.66rem] font-bold text-white">
        {pct(probability)}
      </span>
    </div>
  )
}

/** Ligne Over/Under d'un palier. */
function OverUnderRow({ label, line: l, over, under }) {
  const best = over >= under ? over : under
  const level = probabilityLevel(best)
  return (
    <div className="flex items-center gap-2.5 py-1">
      <span className="w-[92px] flex-shrink-0 font-mono text-[0.68rem] text-gray-400">
        {line(l)}
      </span>
      <div className="flex flex-1 items-center gap-1.5">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full"
            style={{ width: `${over * 100}%`, background: level.color }}
          />
        </div>
        <span className="w-[82px] text-right font-mono text-[0.64rem] text-gray-400">
          O {pct(over)}
        </span>
        <span className="w-[82px] text-right font-mono text-[0.64rem] text-gray-500">
          U {pct(under)}
        </span>
      </div>
    </div>
  )
}

function MarketResult({ result }) {
  const { result: r, doubleChance: dc, meta } = result
  return (
    <Section icon={Layers} title="Résultat & double chance" confidence={result.confidence.result}>
      <div className="mb-3 flex h-2 overflow-hidden rounded-full">
        <div style={{ width: `${r.home * 100}%`, background: '#2ECC71' }} />
        <div style={{ width: `${r.draw * 100}%`, background: '#F2B01E' }} />
        <div style={{ width: `${r.away * 100}%`, background: '#E53935' }} />
      </div>

      <div className="space-y-0.5">
        <ProbRow label={`Victoire ${meta.home}`} value="1" probability={r.home} accent="#2ECC71" />
        <ProbRow label="Match nul" value="N" probability={r.draw} accent="#F2B01E" />
        <ProbRow label={`Victoire ${meta.away}`} value="2" probability={r.away} accent="#E53935" />
      </div>

      <div className="my-3 border-t border-white/[0.06] pt-2.5">
        <div className="mb-1 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-600">
          Double chance
        </div>
        <div className="space-y-0.5">
          <ProbRow label="Domicile ou nul" value="1X" probability={dc['1X']} />
          <ProbRow label="Pas de match nul" value="12" probability={dc['12']} />
          <ProbRow label="Extérieur ou nul" value="X2" probability={dc.X2} />
        </div>
      </div>
    </Section>
  )
}

function MarketGoals({ result }) {
  const { goals, expected, meta } = result
  return (
    <Section
      icon={Goal}
      title="Buts & BTTS"
      confidence={result.confidence.goals}
      subtitle={`${num(expected.totalGoals, 2)} buts projetés`}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Tile label={meta.home} value={num(expected.homeGoals, 2)} suffix="buts" />
        <Tile label={meta.away} value={num(expected.awayGoals, 2)} suffix="buts" />
        <Tile label="Total" value={num(expected.totalGoals, 2)} suffix="buts" accent />
      </div>
      <ProbRow label="Over 1,5 buts" value="+1,5" probability={goals.over15} />
      <ProbRow label="Under 1,5 buts" value="-1,5" probability={1 - goals.over15} />
      <ProbRow label="Over 2,5 buts" value="+2,5" probability={goals.over25} />
      <ProbRow label="Under 2,5 buts" value="-2,5" probability={1 - goals.over25} />
      <ProbRow label="Over 3,5 buts" value="+3,5" probability={goals.over35} />
      <ProbRow label="BTTS — les deux marquent" value="Oui" probability={goals.bttsYes} />
      <ProbRow label="BTTS — au moins une ne marque pas" value="Non" probability={goals.bttsNo} />
    </Section>
  )
}

function MarketHalves({ result }) {
  const h = result.halves
  return (
    <Section
      icon={Activity}
      title="Mi-temps avec le plus de buts"
      confidence={result.confidence.halves}
    >
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Tile label="1re mi-temps" value={num(h.lambdaFirst, 2)} suffix="buts" />
        <Tile label="2e mi-temps" value={num(h.lambdaSecond, 2)} suffix="buts" />
      </div>
      <ProbRow label="Plus de buts en 1re MT" value={pct(h.firstMore)} probability={h.firstMore} />
      <ProbRow label="Plus de buts en 2e MT" value={pct(h.secondMore)} probability={h.secondMore} />
      <ProbRow label="Autant de buts dans les 2" value={pct(h.equal)} probability={h.equal} />
      <p className="mt-2 text-[0.64rem] leading-relaxed text-gray-600">
        Répartition estimée : {Math.round(result.meta.firstHalfShare * 100)} % des buts avant la
        pause. Les matchs à enjeu réduisent légèrement cette part.
      </p>
    </Section>
  )
}

function MarketFouls({ result }) {
  const f = result.fouls
  return (
    <Section
      icon={ShieldAlert}
      title="Fautes"
      confidence={result.confidence.fouls}
      subtitle={`${num(f.total, 1)} fautes projetées`}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Tile label={result.meta.home} value={num(f.home, 1)} suffix="fautes" />
        <Tile label={result.meta.away} value={num(f.away, 1)} suffix="fautes" />
        <Tile label="Total" value={num(f.total, 1)} suffix="fautes" accent />
      </div>
      {f.lines.map((l) => (
        <OverUnderRow key={l.line} label="Fautes" line={l.line} over={l.over} under={l.under} />
      ))}
      <p className="mt-2 text-[0.64rem] leading-relaxed text-gray-600">
        Modèle binomial négatif (sur-dispersion 1,28) : l'écart-type réel des fautes est élevé, la
        confiance est donc mécaniquement plus basse que sur les buts.
      </p>
    </Section>
  )
}

function MarketShots({ result }) {
  const s = result.shots
  return (
    <Section
      icon={Target}
      title="Tirs & tirs cadrés"
      confidence={result.confidence.shots}
      subtitle={`${num(s.total, 1)} tirs projetés`}
    >
      <div className="mb-3 grid grid-cols-4 gap-2">
        <Tile label="Tirs dom." value={num(s.home, 1)} />
        <Tile label="Tirs ext." value={num(s.away, 1)} />
        <Tile label="Cadrés dom." value={num(s.onTargetHome, 1)} />
        <Tile label="Cadrés ext." value={num(s.onTargetAway, 1)} />
      </div>

      <div className="mb-1 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-600">
        Total tirs
      </div>
      {s.lines.map((l) => (
        <OverUnderRow key={`s${l.line}`} label="Tirs" line={l.line} over={l.over} under={l.under} />
      ))}

      <div className="mb-1 mt-3 font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-600">
        Total tirs cadrés ({num(s.onTargetTotal, 1)})
      </div>
      {s.onTargetLines.map((l) => (
        <OverUnderRow
          key={`sot${l.line}`}
          label="Cadrés"
          line={l.line}
          over={l.over}
          under={l.under}
        />
      ))}
    </Section>
  )
}

function MarketCorners({ result }) {
  const c = result.corners
  return (
    <Section
      icon={CircleDot}
      title="Corners"
      confidence={result.confidence.corners}
      subtitle={`${num(c.total, 1)} corners projetés`}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Tile label={result.meta.home} value={num(c.home, 1)} />
        <Tile label={result.meta.away} value={num(c.away, 1)} />
        <Tile label="Total" value={num(c.total, 1)} accent />
      </div>
      {c.lines.map((l) => (
        <OverUnderRow key={l.line} label="Corners" line={l.line} over={l.over} under={l.under} />
      ))}
    </Section>
  )
}

function MarketCards({ result }) {
  const c = result.cards
  return (
    <Section
      icon={Flag}
      title="Cartons"
      confidence={result.confidence.cards}
      subtitle={`${num(c.total, 1)} cartons projetés`}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Tile label={result.meta.home} value={num(c.home, 1)} suffix="jaunes" />
        <Tile label={result.meta.away} value={num(c.away, 1)} suffix="jaunes" />
        <Tile label="Rouge" value={pct(c.redProb)} accent />
      </div>
      {c.lines.map((l) => (
        <OverUnderRow key={l.line} label="Cartons" line={l.line} over={l.over} under={l.under} />
      ))}
      <p className="mt-2 text-[0.64rem] leading-relaxed text-gray-600">
        Cartons jaunes estimés à partir des fautes projetées, de la sévérité de l'arbitre et de
        l'intensité. Le rouge est une probabilité indépendante, non incluse dans le total.
      </p>
    </Section>
  )
}

function TopScores({ result }) {
  return (
    <Section icon={Goal} title="Scores exacts les plus probables" confidence={result.confidence.result}>
      <div className="flex flex-wrap gap-2">
        {result.topScores.map((s) => (
          <div
            key={`${s.home}-${s.away}`}
            className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-1.5"
          >
            <span className="font-mono text-[0.8rem] font-bold text-white">
              {s.home}–{s.away}
            </span>
            <span className="font-mono text-[0.6rem] text-gray-500">{pct(s.p)}</span>
          </div>
        ))}
      </div>
    </Section>
  )
}

function Factors({ result }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-white/[0.06] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Info className="h-3.5 w-3.5 text-accent-gold" />
          <span className="font-archivo text-[0.86rem] font-bold text-white">
            Facteurs clés & limites de fiabilité
          </span>
        </div>
      </div>
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <div>
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-600">
            Ce qui pèse sur le calcul
          </div>
          <ul className="mt-2 space-y-2">
            {result.factors.map((f, i) => (
              <li key={i} className="flex items-start gap-2 text-[0.72rem] leading-relaxed">
                <span
                  className="mt-1 h-1.5 w-1.5 flex-shrink-0 rounded-full"
                  style={{
                    background:
                      f.type === 'plus' ? '#2ECC71' : f.type === 'minus' ? '#E53935' : '#F2B01E',
                  }}
                />
                <span className="text-gray-400">{f.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="font-mono text-[0.5rem] uppercase tracking-[0.12em] text-gray-600">
            Limites du modèle
          </div>
          <ul className="mt-2 space-y-2">
            {result.limits.map((l, i) => (
              <li key={i} className="flex items-start gap-2 text-[0.72rem] leading-relaxed">
                <span className="mt-1 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-gray-600" />
                <span className="text-gray-500">{l}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  )
}

function Tile({ label, value, suffix, accent }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-2 text-center">
      <div className="truncate font-mono text-[0.48rem] uppercase tracking-[0.08em] text-gray-500">
        {label}
      </div>
      <div
        className={`mt-0.5 font-archivo text-[0.95rem] font-black leading-tight ${
          accent ? 'text-accent-red' : 'text-white'
        }`}
      >
        {value}
      </div>
      {suffix && <div className="font-mono text-[0.45rem] text-gray-600">{suffix}</div>}
    </div>
  )
}

/* --------------------------------------------------------- commentaire local */

function localNarrative(result) {
  const { meta, result: r, goals, expected } = result
  const favorite = r.home > r.away ? meta.home : r.away > r.home ? meta.away : null
  const parts = []

  parts.push(
    `${meta.home} – ${meta.away} : le modèle projette ${num(expected.homeGoals, 2)} but(s) pour ${meta.home} et ${num(expected.awayGoals, 2)} pour ${meta.away}, soit ${num(expected.totalGoals, 2)} au total.`,
  )

  if (favorite) {
    const p = favorite === meta.home ? r.home : r.away
    parts.push(
      `${favorite} est favori à ${pct(p)}, avec un nul à ${pct(r.draw)}. La double chance la plus sûre reste ${pct(Math.max(result.doubleChance['1X'], result.doubleChance.X2))}.`,
    )
  } else {
    parts.push(`Match trop équilibré pour dégager un favori net (nul à ${pct(r.draw)}).`)
  }

  if (goals.over25 > 0.55) {
    parts.push(
      `Le scénario de buts est crédible : Over 2,5 à ${pct(goals.over25)} et BTTS à ${pct(goals.bttsYes)}.`,
    )
  } else if (goals.over25 < 0.45) {
    parts.push(
      `Le scénario est plutôt fermé : Under 2,5 à ${pct(1 - goals.over25)}, BTTS Non à ${pct(goals.bttsNo)}.`,
    )
  } else {
    parts.push(`Total de buts indécis : Over 2,5 à ${pct(goals.over25)} seulement.`)
  }

  parts.push(
    `Sur les marchés de volume, ${num(result.fouls.total, 1)} fautes, ${num(result.shots.total, 1)} tirs et ${num(result.corners.total, 1)} corners sont attendus — des marchés plus volatils que le résultat.`,
  )

  parts.push(
    `Indice de confiance global : ${result.confidence.global}/100 (${confidenceLevel(result.confidence.global).label.toLowerCase()}), avec ${Math.round(meta.dataScore * 100)} % des statistiques renseignées.`,
  )

  return parts.join(' ')
}

/** Commentaire local pour les sports hors football. */
function localNarrativeSport(result) {
  const { meta, expected, topPicks } = result
  const homeP = result.result.home
  const awayP = result.result.away
  const favourite = homeP >= awayP ? meta.home : meta.away
  const favouriteP = Math.max(homeP, awayP)
  const secondary = expected.secondary
  const parts = []

  parts.push(
    `${meta.home} – ${meta.away} : le modèle projette ${num(expected.home, 1)} ${expected.unit} pour ${meta.home} et ${num(expected.away, 1)} pour ${meta.away}${
      secondary ? `, avec ${num(secondary.value, 1)} ${secondary.unit} (${secondary.label.toLowerCase()})` : ''
    }.`,
  )

  parts.push(`${favourite} est favori à ${pct(favouriteP)} sur ce format de match.`)

  if (topPicks.length) {
    const best = topPicks[0]
    parts.push(
      `La sélection la plus lisible : ${best.selection} (${pct(best.p)}, confiance ${best.conf}).`,
    )
  }

  parts.push(
    `Indice de confiance global : ${result.confidence.global}/100 (${confidenceLevel(
      result.confidence.global,
    ).label.toLowerCase()}), avec ${Math.round(meta.dataScore * 100)} % des statistiques renseignées.`,
  )

  return parts.join(' ')
}

/* ---------------------------------------------------------------- appel LLM */

async function callLLM({ provider, key }, result) {
  if (!key) throw new Error('Clé API absente')

  const isFootball = !result.sport || result.sport === 'football'

  const resume = isFootball
    ? {
        match: `${result.meta.home} vs ${result.meta.away}`,
        competition: result.meta.competition,
        butsAttendus: result.expected.totalGoals.toFixed(2),
        resultat: {
          domicile: (result.result.home * 100).toFixed(1),
          nul: (result.result.draw * 100).toFixed(1),
          exterieur: (result.result.away * 100).toFixed(1),
        },
        over25: (result.goals.over25 * 100).toFixed(1),
        btts: (result.goals.bttsYes * 100).toFixed(1),
        fautes: result.fouls.total.toFixed(1),
        tirs: result.shots.total.toFixed(1),
        corners: result.corners.total.toFixed(1),
        cartons: result.cards.total.toFixed(1),
      }
    : {
        sport: sportName(result.sport),
        match: `${result.meta.home} vs ${result.meta.away}`,
        competition: result.meta.competition,
        projection: {
          domicile: Number(result.expected.home.toFixed(1)),
          exterieur: Number(result.expected.away.toFixed(1)),
          total: Number(result.expected.total.toFixed(1)),
          unite: result.expected.unit,
        },
        resultat: {
          domicile: Number((result.result.home * 100).toFixed(1)),
          exterieur: Number((result.result.away * 100).toFixed(1)),
        },
        marches: result.sections.map((section) => ({
          famille: section.title,
          lignes: section.rows.map((row) => ({
            libelle: row.label,
            probabilite: Number(
              ((row.kind === 'ou' ? Math.max(row.over, row.under) : row.p) * 100).toFixed(1),
            ),
          })),
        })),
        confiance: result.confidence.global,
      }

  const prompt =
    `Tu es analyste statistique ${isFootball ? 'football' : sportName(result.sport)}. Rédige en ` +
    'français 3 phrases maximum, ton sobre et professionnel, à partir de ces probabilités ' +
    'calculées. Ne promets aucun gain. Données : ' +
    JSON.stringify(resume)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)

  try {
    if (provider === 'gemini') {
      const url =
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=' +
        encodeURIComponent(key)
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      })
      if (!res.ok) throw new Error(`Gemini ${res.status}`)
      const data = await res.json()
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
      if (!text) throw new Error('Réponse vide')
      return text.trim()
    }

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4,
        max_tokens: 220,
      }),
    })
    if (!res.ok) throw new Error(`OpenAI ${res.status}`)
    const data = await res.json()
    const text = data?.choices?.[0]?.message?.content
    if (!text) throw new Error('Réponse vide')
    return text.trim()
  } finally {
    clearTimeout(timer)
  }
}

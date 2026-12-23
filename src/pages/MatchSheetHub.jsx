import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import { useWorldMatches } from '../hooks/useWorldMatches'
import { loadFootballIndex, loadLeagueMatches } from '../lib/footballSheets'
import { resolveFixture, resolveTeam, teamKey, teamLabel } from '../lib/footballTeams'
import { buildMatchSheet } from '../lib/matchSheet'
import MatchSheet from '../components/MatchSheet'
import TeamCrest from '../components/TeamCrest'
import { Button, EmptyState } from '../components/ui'

const PAGE = 24
const today = () => new Date().toISOString().slice(0, 10)

const dayTitle = (day) => {
  if (day === today()) return 'Aujourd’hui'
  if (day === new Date(Date.now() + 864e5).toISOString().slice(0, 10)) return 'Demain'
  return new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}

const clock = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : null

/** Onglet « Fiche de match » : choisir un match, puis lire sa fiche. */
export default function MatchSheetHub() {
  const location = useLocation()
  const navigate = useNavigate()
  const [data, setData] = useState({ index: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    loadFootballIndex()
      .then((index) => alive && setData({ index, error: null }))
      .catch((error) => alive && setData({ index: null, error: error.message }))
    return () => {
      alive = false
    }
  }, [attempt])

  const params = new URLSearchParams(location.search)
  const home = params.get('home')
  const away = params.get('away')

  if (data.error) {
    return (
      <EmptyState
        title="Statistiques indisponibles"
        description={data.error}
        action={<Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>Réessayer</Button>}
      />
    )
  }
  if (!data.index) return <Loading />

  const open = (fixture) => {
    const query = new URLSearchParams({
      tab: 'fiche', home: fixture.home, away: fixture.away, league: fixture.league, date: fixture.date,
    })
    navigate(`/dashboard/analyse?${query}`)
    window.scrollTo(0, 0)
  }

  return home && away ? (
    <SheetView
      key={`${home}|${away}`}
      index={data.index}
      home={home}
      away={away}
      date={params.get('date') || ''}
      onBack={() => navigate('/dashboard/analyse?tab=fiche')}
      onExpert={() => {
        params.set('tab', 'match')
        navigate(`/dashboard/analyse?${params}`)
      }}
    />
  ) : (
    <Picker index={data.index} onOpen={open} />
  )
}

function Loading() {
  return (
    <div className="space-y-3" role="status" aria-label="Chargement">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-20 animate-pulse rounded-xl bg-white/[0.04]" />
      ))}
    </div>
  )
}

/* ------------------------------------------------------------ choix du match */

function Picker({ index, onOpen }) {
  const { matches: world } = useWorldMatches()
  const [query, setQuery] = useState('')
  const [league, setLeague] = useState('all')
  const [limit, setLimit] = useState(PAGE)

  // Calendrier + matchs du jour (indispensable pour la Turquie, la Belgique…).
  const fixtures = useMemo(() => {
    const now = Date.now()
    const list = index.fixtures.filter((f) =>
      f.kickoff ? Date.parse(f.kickoff) > now - 2 * 36e5 : f.date >= today(),
    )
    const seen = new Set(list.map((f) => `${f.home}|${f.away}`))
    for (const match of world || []) {
      if ((match.sport || 'football') !== 'football' || match.status === 'finished' || !match.kickoffISO) continue
      const found = resolveFixture(match.home, match.away, index.leagues)
      if (!found || seen.has(`${found.home}|${found.away}`)) continue
      seen.add(`${found.home}|${found.away}`)
      list.push({ ...found, date: match.kickoffISO.slice(0, 10), kickoff: match.kickoffISO })
    }
    return list.sort((a, b) => (a.kickoff || `${a.date}T99`).localeCompare(b.kickoff || `${b.date}T99`))
  }, [index, world])

  const leagues = index.leagues.filter((item) => fixtures.some((f) => f.league === item.id))
  const nameOf = Object.fromEntries(index.leagues.map((item) => [item.id, item.name]))
  const needle = teamKey(query)
  const visible = fixtures.filter(
    (f) =>
      (league === 'all' || f.league === league) &&
      (!query.trim() || [f.home, f.away].some((team) => `${teamKey(teamLabel(team))} ${teamKey(team)}`.includes(needle))),
  )
  const days = []
  for (const fixture of visible.slice(0, limit)) {
    if (days.at(-1)?.date !== fixture.date) days.push({ date: fixture.date, list: [] })
    days.at(-1).list.push(fixture)
  }
  const reset = () => setLimit(PAGE)

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-archivo text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Choisis ton match
      </h1>
      <p className="mt-1.5 text-sm text-gray-400">
        Tu touches un match, la fiche est prête. Rien à remplir.
      </p>

      <label className="mt-5 flex items-center gap-2.5 rounded-xl border border-white/10 bg-dark-card px-3.5 focus-within:border-accent-gold/60">
        <Search className="h-4 w-4 text-gray-500" aria-hidden="true" />
        <span className="sr-only">Chercher une équipe</span>
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            reset()
          }}
          placeholder="Chercher une équipe, ex. Marseille"
          className="w-full bg-transparent py-3 text-base text-white outline-none placeholder:text-gray-500"
        />
      </label>

      <div className="-mx-1 mt-3 overflow-x-auto pb-1">
        <div className="flex min-w-max gap-1.5 px-1">
          {[{ id: 'all', name: 'Tous' }, ...leagues].map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={league === item.id}
              onClick={() => {
                setLeague(item.id)
                reset()
              }}
              className={`min-h-10 rounded-full border px-3.5 text-[0.78rem] font-medium transition ${
                league === item.id
                  ? 'border-accent-gold bg-accent-gold text-dark-bg'
                  : 'border-white/10 text-gray-300 hover:border-white/25'
              }`}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      {days.length === 0 && (
        <div className="mt-6">
          <EmptyState
            title={query ? 'Aucun match trouvé' : 'Aucun match à venir'}
            description={
              query
                ? `Pas de match prévu pour « ${query} » dans les championnats couverts. Vérifie l’orthographe ou choisis « Tous ».`
                : 'Le calendrier se met à jour chaque nuit. Repasse demain.'
            }
          />
        </div>
      )}

      {days.map(({ date, list }) => (
        <section key={date} className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-gray-300 first-letter:uppercase">{dayTitle(date)}</h2>
          <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-dark-card">
            {list.map((fixture) => (
              <li key={`${fixture.home}-${fixture.away}`}>
                <button
                  type="button"
                  onClick={() => onOpen(fixture)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-white/[0.04] focus-visible:bg-white/[0.06]"
                >
                  <span className="w-11 flex-shrink-0 text-[0.8rem] tabular-nums text-gray-400">
                    {clock(fixture.kickoff) || '—'}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1.5">
                    {[fixture.home, fixture.away].map((team) => (
                      <span key={team} className="flex items-center gap-2">
                        <TeamCrest name={teamLabel(team)} size={20} />
                        <span className="truncate text-[0.92rem] font-semibold text-white">{teamLabel(team)}</span>
                      </span>
                    ))}
                  </span>
                  <span className="hidden text-[0.75rem] text-gray-500 sm:block">{nameOf[fixture.league]}</span>
                  <span className="flex items-center gap-0.5 text-[0.8rem] font-semibold text-accent-gold">
                    Analyser <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {visible.length > limit && (
        <Button variant="ghost" className="mt-5 w-full" onClick={() => setLimit((n) => n + PAGE)}>
          Voir plus de matchs
        </Button>
      )}

      <p className="mt-8 text-[0.78rem] leading-relaxed text-gray-500">
        {index.leagues.length} championnats couverts : {index.leagues.map((item) => `${item.name} (${item.country})`).join(', ')}.
      </p>
    </div>
  )
}

/* --------------------------------------------------------------- une fiche */

function SheetView({ index, home, away, date, onBack, onExpert }) {
  const { matches: world } = useWorldMatches()
  const [state, setState] = useState({ loading: true, matches: null, error: null })
  const target = useMemo(() => resolveFixture(home, away, index.leagues), [home, away, index])

  useEffect(() => {
    if (!target) return undefined
    let alive = true
    loadLeagueMatches(target.league)
      .then((matches) => alive && setState({ loading: false, matches, error: null }))
      .catch((error) => alive && setState({ loading: false, matches: null, error: error.message }))
    return () => {
      alive = false
    }
  }, [target])

  const planned = target && index.fixtures.find((f) => f.home === target.home && f.away === target.away)
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : planned?.date || today()
  const sheet = useMemo(
    () => (state.matches && target ? buildMatchSheet({ matches: state.matches, ...target, date: day }) : null),
    [state.matches, target, day],
  )
  const live = target && (world || []).find(
    (match) =>
      (match.sport || 'football') === 'football' &&
      match.kickoffISO?.slice(0, 10) === day &&
      resolveTeam(match.home, [target.home]) && resolveTeam(match.away, [target.away]),
  )
  const league = index.leagues.find((item) => item.id === target?.league)

  return (
    <div className="mx-auto max-w-5xl">
      <button
        type="button"
        onClick={onBack}
        className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-gray-300 transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Tous les matchs
      </button>

      {!target ? (
        <EmptyState
          title="Pas encore de fiche pour ce match"
          description={`Nous n’avons pas assez de vraies statistiques sur ${home} – ${away}. Plutôt que d’inventer des chiffres, on préfère te le dire.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={onBack}>Voir les matchs couverts</Button>
              <Button variant="ghost" onClick={onExpert}>Saisir les chiffres moi-même</Button>
            </div>
          }
        />
      ) : state.error ? (
        <EmptyState title="Fiche indisponible" description={state.error} action={<Button onClick={onBack}>Retour aux matchs</Button>} />
      ) : !sheet ? (
        <Loading />
      ) : !sheet.ready ? (
        <EmptyState
          title="Trop tôt pour une fiche sérieuse"
          description={`${sheet.home} a joué ${sheet.games.home} match(s) cette saison et ${sheet.away} ${sheet.games.away}. Il en faut au moins 3 chacun.`}
          action={<Button onClick={onBack}>Retour aux matchs</Button>}
        />
      ) : (
        <MatchSheet
          sheet={sheet}
          league={league}
          day={day}
          kickoff={planned?.kickoff || live?.kickoffISO || null}
          live={live}
          check={index.modelCheck}
          onExpert={onExpert}
        />
      )}
    </div>
  )
}

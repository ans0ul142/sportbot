import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Minus, Plus, X } from 'lucide-react'
import { BETTOR_PROFILES, DEFAULT_PROFILE, leaguesForSport, participantsFor } from '../config/preferences'
import { sportById } from '../data/sports'
import { loadFootballIndex } from '../lib/footballSheets'
import { teamLabel } from '../lib/footballTeams'

/** Préférences modifiables sur place ; chaque changement est enregistré aussitôt. */
export default function PreferencesEditor({ value, onChange }) {
  const sportId = value.sport || 'football'
  const sport = sportById(sportId)
  const noun = sport?.participants === 'joueurs' ? 'joueur' : 'club'
  const [club, setClub] = useState(value.club || '')
  const [teams, setTeams] = useState([])
  const [saved, setSaved] = useState(false)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => setClub(value.club || ''), [value.club])
  useEffect(() => {
    if (sportId !== 'football') return undefined
    let alive = true
    loadFootballIndex()
      .then((index) => alive && setTeams(index.leagues.flatMap((league) => league.teams.map(teamLabel))))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [sportId])

  const suggestions = useMemo(
    () => [...new Set(teams.length ? teams : participantsFor(sportId))].sort((a, b) => a.localeCompare(b, 'fr')),
    [sportId, teams],
  )

  const save = (patch) => {
    onChange(patch)
    setSaved(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setSaved(false), 2000)
  }
  const saveClub = (next) => {
    const name = next.trim()
    if (name !== (value.club || '')) save({ club: name || null })
  }

  const options = leaguesForSport(sportId)
  const followed = options.filter((league) => value.leagues?.includes(league.id)).map((league) => league.id)
  const toggleLeague = (id) => {
    // Les choix faits pour un autre sport sont conservés.
    const others = (value.leagues || []).filter((item) => item !== id)
    save({ leagues: followed.includes(id) ? others : [...others, id] })
  }
  const passion = Math.min(10, Math.max(1, Number(value.passion) || 7))
  const profile = value.profile || DEFAULT_PROFILE

  return (
    <section className="card mt-4 p-5" aria-labelledby="preferences-titre">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h2 id="preferences-titre" className="font-archivo text-base font-bold text-white">
          Mes préférences
        </h2>
        <span role="status" className="text-[0.8rem] font-medium text-accent-green">
          {saved && (
            <span className="inline-flex items-center gap-1">
              <Check className="h-4 w-4" aria-hidden="true" /> Enregistré
            </span>
          )}
        </span>
      </div>
      <p className="mt-1 text-[0.8rem] text-gray-400">
        Elles servent à composer ton combiné personnalisé.
      </p>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="pref-club" className="text-[0.85rem] font-medium text-gray-200">
            Mon {noun} préféré
          </label>
          <div className="relative mt-2">
            <input
              id="pref-club"
              list="pref-club-liste"
              value={club}
              autoComplete="off"
              placeholder={`Tape le nom du ${noun}`}
              onChange={(event) => {
                setClub(event.target.value)
                if (suggestions.includes(event.target.value)) saveClub(event.target.value)
              }}
              onBlur={() => saveClub(club)}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              className="field !pr-11 !text-base"
            />
            {club && (
              <button
                type="button"
                aria-label={`Effacer mon ${noun} préféré`}
                onClick={() => {
                  setClub('')
                  saveClub('')
                }}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-gray-400 transition hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <datalist id="pref-club-liste">
            {suggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <div>
          <span id="pref-passion" className="text-[0.85rem] font-medium text-gray-200">
            Ma passion {sport?.name.toLowerCase()}
          </span>
          <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby="pref-passion">
            <Step label="Moins" disabled={passion <= 1} onClick={() => save({ passion: passion - 1 })}>
              <Minus className="h-4 w-4" />
            </Step>
            <span className="min-w-16 text-center font-archivo text-xl font-extrabold tabular-nums text-white">
              {passion}/10
            </span>
            <Step label="Plus" disabled={passion >= 10} onClick={() => save({ passion: passion + 1 })}>
              <Plus className="h-4 w-4" />
            </Step>
          </div>
        </div>
      </div>

      <fieldset className="mt-6">
        <legend className="text-[0.85rem] font-medium text-gray-200">Mon profil de parieur</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {BETTOR_PROFILES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={profile === item.id}
              onClick={() => profile !== item.id && save({ profile: item.id })}
              className={`rounded-xl border px-3.5 py-3 text-left transition ${
                profile === item.id
                  ? 'border-accent-gold bg-accent-gold/10'
                  : 'border-white/10 hover:border-white/25'
              }`}
            >
              <span className="block text-[0.9rem] font-semibold text-white">{item.label}</span>
              <span className="mt-0.5 block text-[0.76rem] leading-snug text-gray-400">{item.desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-[0.85rem] font-medium text-gray-200">Mes compétitions suivies</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          <Chip active={followed.length === 0} onClick={() => save({ leagues: (value.leagues || []).filter((id) => !followed.includes(id)) })}>
            Toutes
          </Chip>
          {options.map((league) => (
            <Chip key={league.id} active={followed.includes(league.id)} onClick={() => toggleLeague(league.id)}>
              {league.name}
            </Chip>
          ))}
        </div>
      </fieldset>
    </section>
  )
}

function Step({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-11 w-11 items-center justify-center rounded-full border border-white/12 text-white transition hover:border-white/30 disabled:opacity-35"
      {...props}
    >
      {children}
    </button>
  )
}

function Chip({ active, children, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-10 rounded-full border px-3.5 text-[0.82rem] font-medium transition ${
        active ? 'border-accent-gold bg-accent-gold text-dark-bg' : 'border-white/12 text-gray-300 hover:border-white/30'
      }`}
    >
      {children}
    </button>
  )
}

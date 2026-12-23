import { useRef, useState } from 'react'
import { Check, HelpCircle, Pause, Play, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { useOddsWatch } from '../hooks/useOddsWatch'
import { BOOK_NAMES, alertChecks, alertVerdict, clockMinute, journalStats, settleOver } from '../lib/oddsDrops'
import { checkOddsKey } from '../lib/inferSports'
import { parseOdds } from '../lib/strategyOdds'
import { frNumber } from '../lib/format'

const hour = (time) => new Date(time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const day = (time) => new Date(time).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const lineText = (line) => String(line).replace('.', ',')
const percent = (value) => `${value > 0 ? '+' : ''}${frNumber(Math.round(value * 1000) / 10)} %`

/** Deux bips courts ; le contexte audio s'ouvre au clic sur « Son ». */
function beep(context) {
  if (!context) return
  for (const start of [0, 0.3]) {
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.frequency.value = 880
    volume.gain.value = 0.15
    tone.connect(volume).connect(context.destination)
    tone.start(context.currentTime + start)
    tone.stop(context.currentTime + start + 0.18)
  }
}

/** Page réservée au propriétaire : méthode séparée des analyses de l'application. */
export default function CotesAnormales() {
  const audio = useRef(null)
  const [sound, setSound] = useState(false)
  const watch = useOddsWatch({ onAlert: () => sound && beep(audio.current) })
  const pending = watch.alerts.filter((alert) => alert.status !== 'confirmed')
  const activeIds = new Set(watch.alerts.filter((alert) => alert.status === 'confirmed').map((alert) => alert.id))
  const active = watch.journal.filter((item) => activeIds.has(item.id))
  const past = watch.journal.filter((item) => !activeIds.has(item.id))

  const toggleSound = () => {
    if (!sound) {
      audio.current ||= new AudioContext()
      audio.current.resume()
      beep(audio.current)
    }
    setSound(!sound)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-archivo text-2xl font-black tracking-tight text-white sm:text-3xl">Cotes anormales</h1>
      <p className="mt-2 max-w-xl text-[0.9rem] leading-relaxed text-gray-300">
        Repère les « plus de X buts » dont la cote baisse alors que le score ne bouge pas. Ce n’est pas la
        preuve d’un match truqué.
      </p>

      <section className="card mt-5 p-4" aria-label="Surveillance">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="status" className="min-w-0">
            <div className="text-[0.95rem] font-semibold text-white">
              {!watch.running
                ? 'Surveillance en pause'
                : watch.checkedAt
                  ? `${watch.matches.length} match${watch.matches.length > 1 ? 's' : ''} surveillé${watch.matches.length > 1 ? 's' : ''}`
                  : 'Premier contrôle en cours…'}
            </div>
            <div className="mt-0.5 text-[0.8rem] text-gray-400">
              {watch.checkedAt ? `Dernier contrôle à ${hour(watch.checkedAt)}. ` : ''}
              Garde cette page ouverte.
            </div>
          </div>
          <div className="flex gap-2">
            <Action onClick={toggleSound} pressed={sound} icon={sound ? Volume2 : VolumeX}>
              Son
            </Action>
            <Action onClick={() => watch.setRunning(!watch.running)} icon={watch.running ? Pause : Play}>
              {watch.running ? 'Pause' : 'Reprendre'}
            </Action>
          </div>
        </div>
        {watch.error && <p className="mt-3 text-[0.85rem] font-medium text-accent-gold">{watch.error}</p>}
        <KeyForm hasKey={watch.hasKey} trialMatches={watch.trialMatches} onSave={watch.changeKey} />
      </section>

      <section className="mt-6" aria-labelledby="alertes">
        <h2 id="alertes" className="font-archivo text-lg font-bold text-white">
          Alertes en cours
        </h2>
        {active.length + pending.length === 0 ? (
          <p className="mt-2 text-[0.88rem] text-gray-400">
            Aucune pour le moment. Les vraies alertes sont rares : c’est normal d’attendre longtemps.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {active.map((item) => (
              <AlertCard key={item.id} item={item} onTyped={(typed) => watch.setTyped(item.id, typed)} />
            ))}
            {pending.map((item) => (
              <div key={item.id} className="rounded-xl border border-white/10 p-4">
                <div className="text-[0.92rem] font-semibold text-white">
                  {item.home} — {item.away}
                </div>
                <p className="mt-1 text-[0.85rem] text-gray-300">
                  Plus de {lineText(item.line)} : {frNumber(item.from)} → {frNumber(item.to)}.{' '}
                  {item.status === 'pending'
                    ? 'À confirmer au prochain contrôle : ne joue pas encore.'
                    : `Annulée. ${item.reason}`}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <WatchedMatches matches={watch.matches} />
      <Journal items={past} all={watch.journal} onTyped={watch.setTyped} onRemove={watch.removeAlert} />

      <section className="mt-8 border-t border-white/10 pt-5 text-[0.85rem] leading-relaxed text-gray-400">
        <h2 className="font-semibold text-gray-200">Avant de jouer</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Prends exactement la même ligne sur 1xBet, au moins à la cote minimum.</li>
          <li>Mise petit, 1 à 3 % de ton budget, et jamais en combiné.</li>
          <li>Les cotes ont jusqu’à 90 secondes de retard, et la confirmation en ajoute autant.</li>
          <li>Attends 50 à 100 alertes terminées avant de croire au bilan.</li>
        </ul>
      </section>
    </div>
  )
}

function Action({ icon: Icon, pressed, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3.5 text-[0.85rem] font-semibold transition ${
        pressed ? 'border-accent-gold/50 bg-accent-gold/10 text-accent-gold' : 'border-white/12 text-gray-200 hover:border-white/30'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" /> {children}
    </button>
  )
}

function KeyForm({ hasKey, trialMatches, onSave }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  if (hasKey) {
    return (
      <p className="mt-3 flex flex-wrap items-center gap-x-3 text-[0.8rem] text-gray-400">
        Clé enregistrée sur cet appareil seulement.
        <button type="button" onClick={() => onSave('')} className="min-h-9 font-semibold text-gray-200 underline underline-offset-4">
          Retirer la clé
        </button>
      </p>
    )
  }
  return (
    <form
      className="mt-4 border-t border-white/10 pt-4"
      onSubmit={(event) => {
        event.preventDefault()
        const checked = checkOddsKey(value)
        setError(checked.error)
        setValue('')
        if (checked.key) onSave(checked.key)
      }}
    >
      <p className="text-[0.85rem] leading-relaxed text-gray-300">
        <strong className="text-white">Mode essai :</strong> {trialMatches} matchs, environ 2 heures par jour.
        Pour tout surveiller, crée une clé gratuite sur{' '}
        <a href="https://infersports.dev/signup" target="_blank" rel="noreferrer" className="font-semibold text-accent-gold underline underline-offset-4">
          infersports.dev
        </a>{' '}
        et colle-la ici.
      </p>
      <label htmlFor="cle-cotes" className="mt-3 block text-[0.8rem] text-gray-400">
        Clé (commence par isk_)
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id="cle-cotes"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="field !text-base"
        />
        <button type="submit" className="min-h-11 shrink-0 rounded-lg bg-accent-gold px-4 text-[0.88rem] font-bold text-dark-bg">
          Enregistrer
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[0.85rem] font-medium text-accent-gold">
          {error}
        </p>
      )}
    </form>
  )
}

function AlertCard({ item, onTyped, onRemove }) {
  const [text, setText] = useState(item.typed ? String(item.typed).replace('.', ',') : '')
  const verdict = alertVerdict(item, parseOdds(text))
  const total = item.result ? item.result.home + item.result.away : null
  const profit = total === null ? null : settleOver(item.line, total, item.typed || item.to)
  return (
    <article className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[0.98rem] font-semibold text-white">
            {item.home} — {item.away}
          </h3>
          <p className="mt-0.5 text-[0.8rem] text-gray-400">
            {item.league} · {day(item.at)} à {hour(item.at)} · {item.minute}e minute, {item.score?.home ?? '?'}-{item.score?.away ?? '?'}
          </p>
        </div>
        {profit !== null && (
          <span className={`shrink-0 text-[0.88rem] font-bold ${profit > 0 ? 'text-accent-green' : 'text-gray-300'}`}>
            {profit > 0 ? 'Gagné' : profit === 0 ? 'Remboursé' : 'Perdu'} {item.result.home}-{item.result.away}
          </span>
        )}
      </div>

      <p className="mt-3 text-[0.92rem] text-gray-200">
        <strong className="text-white">Plus de {lineText(item.line)} buts</strong> chez {BOOK_NAMES[item.book] || item.book} :{' '}
        <span className="tabular-nums">
          {frNumber(item.from)} → {frNumber(item.to)}
        </span>
      </p>

      <ul className="mt-3 space-y-1.5">
        {alertChecks(item).map((check) => (
          <li key={check.label} className="flex items-start gap-2 text-[0.85rem] text-gray-300">
            {check.ok === null ? (
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-label="À vérifier" />
            ) : check.ok ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-green" aria-label="Oui" />
            ) : (
              <X className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold" aria-label="Non" />
            )}
            {check.label}
          </li>
        ))}
      </ul>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <div className="text-[0.78rem] text-gray-400">Cote minimum</div>
          <div className="font-archivo text-2xl font-extrabold tabular-nums text-accent-gold">{frNumber(item.minOdds)}</div>
        </div>
        <label className="flex flex-col text-[0.78rem] text-gray-400">
          Ta cote 1xBet
          <input
            value={text}
            inputMode="decimal"
            placeholder="ex. 2,05"
            onChange={(event) => {
              setText(event.target.value)
              onTyped(parseOdds(event.target.value))
            }}
            className="field mt-1 !w-28 !py-2 !text-base"
          />
        </label>
      </div>
      {verdict && !item.result && (
        <p role="status" className={`mt-3 text-[0.9rem] font-semibold ${verdict.play ? 'text-accent-green' : 'text-accent-gold'}`}>
          {verdict.text}
        </p>
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-[0.8rem] text-gray-400 hover:text-white">
          <Trash2 className="h-4 w-4" aria-hidden="true" /> Supprimer
        </button>
      )}
    </article>
  )
}

function WatchedMatches({ matches }) {
  if (!matches.length) return null
  return (
    <details className="mt-6 rounded-xl border border-white/10 px-4">
      <summary className="min-h-12 cursor-pointer py-3 text-[0.9rem] font-semibold text-gray-200">Voir les matchs surveillés</summary>
      <ul className="divide-y divide-white/10 pb-2">
        {matches.map((entry) => (
          <li key={entry.event_id} className="flex items-baseline justify-between gap-3 py-2.5 text-[0.86rem]">
            <span className="min-w-0 text-gray-200">
              {entry.home_team} — {entry.away_team} <span className="text-gray-500">· {entry.league}</span>
            </span>
            <span className="shrink-0 tabular-nums text-gray-400">
              {clockMinute(entry.clock)}’ · {entry.score?.home ?? '?'}-{entry.score?.away ?? '?'}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function Journal({ items, all, onTyped, onRemove }) {
  const stats = journalStats(all)
  return (
    <section className="mt-8" aria-labelledby="bilan">
      <h2 id="bilan" className="font-archivo text-lg font-bold text-white">
        Bilan
      </h2>
      {stats.total === 0 ? (
        <p className="mt-2 text-[0.88rem] text-gray-400">
          Chaque alerte confirmée est gardée ici, sur cet appareil, avec le résultat du match.
        </p>
      ) : (
        <p className="mt-2 text-[0.92rem] leading-relaxed text-gray-300">
          {stats.done === 0
            ? `${stats.total} alerte${stats.total > 1 ? 's' : ''}, aucun match terminé pour l’instant.`
            : `${stats.won} gagnée${stats.won > 1 ? 's' : ''} sur ${stats.done} terminée${stats.done > 1 ? 's' : ''}. Rendement à la cote après la baisse : ${percent(stats.yield)}.`}
          {stats.typed > 0 && ` À tes cotes 1xBet (${stats.typed}) : ${percent(stats.typedYield)}.`}
          {stats.done > 0 && stats.done < 50 && ' Trop peu pour conclure.'}
        </p>
      )}
      {items.length > 0 && (
        <div className="mt-4 space-y-3">
          {items.slice(0, 30).map((item) => (
            <AlertCard key={item.id} item={item} onTyped={(typed) => onTyped(item.id, typed)} onRemove={() => onRemove(item.id)} />
          ))}
        </div>
      )}
    </section>
  )
}

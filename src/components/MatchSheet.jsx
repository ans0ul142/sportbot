import { useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import TeamCrest from './TeamCrest'
import { roundedPercents } from '../lib/matchSheet'

const pct = (p) => `${Math.round(p * 100)} %`
const num = (value, digits = 1) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const shortDate = (day) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' })
const rank = (n) => (n === 1 ? '1er' : `${n}e`)

function Panel({ title, note, children }) {
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-dark-card p-4 sm:p-5">
      <h2 className="font-archivo text-base font-bold text-white">{title}</h2>
      {note && <p className="mt-0.5 text-[0.8rem] text-gray-400">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Bar({ value, tone = 'bg-accent-green' }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
      <span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.round(value * 100)}%` }} />
    </span>
  )
}

function Line({ label, value }) {
  return (
    <li>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[0.88rem]">
        <span className="text-gray-200">{label}</span>
        <span className="font-semibold tabular-nums text-white">{pct(value)}</span>
      </div>
      <Bar value={value} />
    </li>
  )
}

/** Fiche de match : du plus utile (verdict) au plus détaillé (contexte). */
export default function MatchSheet({ sheet, league, day, kickoff, live, check, onExpert }) {
  const { home, away, chances, verdict, context } = sheet
  const [homePct, drawPct, awayPct] = roundedPercents([chances.home, chances.draw, chances.away])
  const final = sheet.finalScore || (live?.status === 'finished' ? live.score : null)
  const date = new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const hour = kickoff && new Date(kickoff).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

  return (
    <article>
      {/* ------------------------------------------------ affiche et verdict */}
      <header className="rounded-2xl border border-white/[0.08] bg-dark-card p-4 sm:p-6">
        <p className="text-center text-[0.82rem] text-gray-400">
          {league?.name} · <span className="inline-block first-letter:uppercase">{date}</span>
          {hour && ` · ${hour}`}
        </p>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <Team name={home} place={context.table.home} side="Domicile" />
          <div className="text-center font-archivo font-extrabold text-white">
            {final ? (
              <>
                <span className="text-2xl tabular-nums">{final.home} - {final.away}</span>
                <span className="mt-0.5 block text-[0.72rem] font-medium text-gray-400">Terminé</span>
              </>
            ) : live?.status === 'live' && live.score ? (
              <>
                <span className="text-2xl tabular-nums">{live.score.home} - {live.score.away}</span>
                <span className="mt-0.5 block text-[0.72rem] font-medium text-accent-green">En direct</span>
              </>
            ) : (
              <span className="text-lg text-gray-500">–</span>
            )}
          </div>
          <Team name={away} place={context.table.away} side="Extérieur" />
        </div>

        <div className="mt-6 border-t border-white/[0.08] pt-5">
          <h1 className="font-archivo text-xl font-extrabold leading-tight text-accent-gold sm:text-2xl">
            {verdict.title}
          </h1>
          <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-off-white">{verdict.text}</p>
          {final && (
            <p className="mt-2 text-[0.82rem] text-gray-400">
              Cette lecture utilise uniquement les données d’avant le match.
            </p>
          )}
        </div>

        <div className="mt-5">
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[[home, homePct], ['Match nul', drawPct], [away, awayPct]].map(([label, value], i) => (
              <div key={i} className="flex flex-col-reverse">
                <dt className="mt-0.5 truncate text-[0.8rem] text-gray-300">{label}</dt>
                <dd className="font-archivo text-2xl font-extrabold tabular-nums text-white sm:text-3xl">{value} %</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            <span className="bg-accent-gold" style={{ width: `${homePct}%` }} />
            <span className="bg-gray-500" style={{ width: `${drawPct}%` }} />
            <span className="bg-accent-green" style={{ width: `${awayPct}%` }} />
          </div>
        </div>
        <ShareButton sheet={sheet} percents={[homePct, drawPct, awayPct]} />
      </header>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {sheet.reasons.length > 0 && (
            <Panel title="Pourquoi cet avis">
              <ul className="space-y-2.5 text-[0.9rem] leading-relaxed text-gray-200">
                {sheet.reasons.map((reason) => (
                  <li key={reason} className="flex gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-gold" aria-hidden="true" />
                    {reason}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Scenarios scenarios={sheet.scenarios} />
          <Goals sheet={sheet} />
        </div>
        <div className="min-w-0 space-y-4">
          <Volumes sheet={sheet} />
          <Form home={home} away={away} form={context.form} />
          <Compare home={home} away={away} table={context.table} />
          <HeadToHead list={context.headToHead} />
          <Limits sheet={sheet} check={check} onExpert={onExpert} />
        </div>
      </div>
    </article>
  )
}

function Team({ name, place, side }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <TeamCrest name={name} size={48} />
      <span className="mt-2 font-archivo text-[0.98rem] font-bold leading-tight text-white">{name}</span>
      <span className="mt-0.5 text-[0.78rem] text-gray-400">
        {side}
        {place && ` · ${rank(place.rank)}`}
      </span>
    </div>
  )
}

function ShareButton({ sheet, percents }) {
  const [copied, setCopied] = useState(false)
  const share = async () => {
    const text = `${sheet.home} – ${sheet.away}\n${sheet.verdict.title}\n${sheet.home} ${percents[0]} % · Nul ${percents[1]} % · ${sheet.away} ${percents[2]} %`
    try {
      if (navigator.share) await navigator.share({ title: 'Kôrô Kalkul', text, url: window.location.href })
      else {
        await navigator.clipboard.writeText(`${text}\n${window.location.href}`)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      /* partage annulé */
    }
  }
  return (
    <button
      type="button"
      onClick={share}
      className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/12 px-3.5 text-[0.85rem] font-medium text-gray-200 transition hover:border-white/30"
    >
      {copied ? <Check className="h-4 w-4 text-accent-green" /> : <Share2 className="h-4 w-4" />}
      {copied ? 'Fiche copiée' : 'Partager la fiche'}
    </button>
  )
}

function Scenarios({ scenarios }) {
  const [all, setAll] = useState(false)
  return (
    <Panel title="Comment ça peut se passer" note="Les déroulés les plus probables, avec leurs scores.">
      <ol className="space-y-4">
        {scenarios.slice(0, all ? undefined : 3).map((scenario) => (
          <li key={scenario.key}>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[0.95rem] font-semibold text-white">{scenario.title}</h3>
              <span className="font-semibold tabular-nums text-white">{pct(scenario.p)}</span>
            </div>
            <p className="mt-0.5 text-[0.85rem] text-gray-400">{scenario.text}</p>
            <p className="mt-1.5 flex flex-wrap gap-1.5">
              {scenario.scores.filter((score) => score.p >= 0.01).map((score) => (
                <span key={`${score.home}-${score.away}`} className="rounded-md bg-white/[0.06] px-2 py-1 text-[0.82rem] tabular-nums text-gray-200">
                  <strong className="text-white">{score.home}-{score.away}</strong> · {pct(score.p)}
                </span>
              ))}
            </p>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => setAll((value) => !value)}
        className="mt-3 min-h-10 text-[0.85rem] font-semibold text-accent-gold"
      >
        {all ? 'Montrer moins' : 'Voir tous les scénarios'}
      </button>
    </Panel>
  )
}

function Goals({ sheet }) {
  const { goals, goalMarkets: g, halves } = sheet
  return (
    <Panel
      title="Les buts"
      note={`Environ ${num(goals.home + goals.away)} buts attendus : ${num(goals.home)} pour ${sheet.home}, ${num(goals.away)} pour ${sheet.away}. Moyenne du championnat : ${num(sheet.averageGoals)}.`}
    >
      <ul className="space-y-3.5">
        <Line label="Au moins 2 buts (+1,5)" value={g.over15} />
        <Line label="Au moins 3 buts (+2,5)" value={g.over25} />
        <Line label="Au moins 4 buts (+3,5)" value={g.over35} />
        <Line label="Les deux équipes marquent" value={g.bttsYes} />
        <Line label="Plus de buts en 2e mi-temps qu’en 1re" value={halves.secondMore} />
      </ul>
    </Panel>
  )
}

function Volumes({ sheet }) {
  const available = sheet.volumes.filter((item) => item.available)
  const [active, setActive] = useState(available[0]?.key)
  const item = available.find((entry) => entry.key === active)
  if (!item) return null
  const gap = item.total / item.average - 1
  const unit = item.label.toLowerCase()
  return (
    <Panel title="Corners, fautes, cartons et tirs" note="Calculé sur les vrais matchs de la saison.">
      <div className="-mx-1 overflow-x-auto pb-1">
        <div className="flex min-w-max gap-1.5 px-1">
          {available.map((entry) => (
            <button
              key={entry.key}
              type="button"
              aria-pressed={entry.key === active}
              onClick={() => setActive(entry.key)}
              className={`min-h-10 rounded-full border px-3 text-[0.8rem] font-medium transition ${
                entry.key === active ? 'border-accent-gold text-accent-gold' : 'border-white/10 text-gray-300 hover:border-white/25'
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-4 font-archivo text-2xl font-extrabold tabular-nums text-white">
        {num(item.total)} <span className="text-base font-semibold text-gray-300">{unit} {item.key === 'fouls' ? 'attendues' : 'attendus'}</span>
      </p>
      <p className="mt-1 text-[0.85rem] text-gray-400">
        {sheet.home} {num(item.home)} · {sheet.away} {num(item.away)}.{' '}
        {Math.abs(gap) < 0.05
          ? `Comme la moyenne du championnat (${num(item.average)}).`
          : `${gap > 0 ? 'Plus' : 'Moins'} que la moyenne du championnat (${num(item.average)}).`}
      </p>
      <ul className="mt-4 space-y-3.5">
        {item.lines.map((line) => (
          <Line key={line.line} label={`Plus de ${num(line.line)} ${unit}`} value={line.over} />
        ))}
      </ul>
    </Panel>
  )
}

const OUTCOME = {
  V: { label: 'Victoire', style: 'bg-accent-green text-dark-bg' },
  N: { label: 'Nul', style: 'bg-gray-500 text-white' },
  D: { label: 'Défaite', style: 'bg-[#d6574a] text-white' },
}

function Form({ home, away, form }) {
  return (
    <Panel title="Forme récente" note="5 derniers matchs de championnat, le plus récent en premier.">
      <div className="grid gap-5 sm:grid-cols-2">
        {[[home, form.home], [away, form.away]].map(([name, list]) => (
          <div key={name} className="min-w-0">
            <h3 className="text-[0.9rem] font-semibold text-white">{name}</h3>
            <ul className="mt-2 space-y-1.5">
              {list.map((match) => (
                <li key={match.date} className="flex items-center gap-2 text-[0.82rem]">
                  <span
                    className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-[0.68rem] font-bold ${OUTCOME[match.outcome].style}`}
                    title={OUTCOME[match.outcome].label}
                  >
                    {match.outcome}
                  </span>
                  <span className="w-8 flex-shrink-0 font-semibold tabular-nums text-white">{match.score}</span>
                  <span className="truncate text-gray-400">
                    {match.atHome ? 'reçoit' : 'chez'} {match.opponent}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Panel>
  )
}

function Compare({ home, away, table }) {
  if (!table.home || !table.away) return null
  const rows = [
    ['Place', rank(table.home.rank), rank(table.away.rank)],
    ['Points', table.home.points, table.away.points],
    ['Matchs joués', table.home.played, table.away.played],
    ['Buts marqués', table.home.gf, table.away.gf],
    ['Buts encaissés', table.home.ga, table.away.ga],
  ]
  return (
    <Panel title="Au classement" note="Calculé sur les résultats, hors pénalités de points.">
      <table className="w-full text-[0.88rem]">
        <thead>
          <tr className="text-left text-gray-300">
            <th className="pb-2 font-medium"><span className="sr-only">Statistique</span></th>
            <th className="pb-2 text-right font-semibold">{home}</th>
            <th className="pb-2 pl-3 text-right font-semibold">{away}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b]) => (
            <tr key={label} className="border-t border-white/[0.06]">
              <th scope="row" className="py-2 text-left font-normal text-gray-400">{label}</th>
              <td className="py-2 text-right font-semibold tabular-nums text-white">{a}</td>
              <td className="py-2 pl-3 text-right font-semibold tabular-nums text-white">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

function HeadToHead({ list }) {
  return (
    <Panel title="Face-à-face" note="En championnat, sur les 3 dernières saisons.">
      {list.length === 0 ? (
        <p className="text-[0.88rem] text-gray-400">Ces deux équipes ne se sont pas affrontées sur cette période.</p>
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {list.map((match) => (
            <li key={match.date} className="flex items-center gap-3 py-2 text-[0.85rem]">
              <span className="w-[4.6rem] flex-shrink-0 text-[0.78rem] text-gray-500">{shortDate(match.date)}</span>
              <span className={`min-w-0 flex-1 truncate text-right ${match.hg > match.ag ? 'font-semibold text-white' : 'text-gray-300'}`}>{match.home}</span>
              <span className="font-semibold tabular-nums text-white">{match.hg}-{match.ag}</span>
              <span className={`min-w-0 flex-1 truncate ${match.ag > match.hg ? 'font-semibold text-white' : 'text-gray-300'}`}>{match.away}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Limits({ sheet, check, onExpert }) {
  const { data } = sheet
  const missing = sheet.volumes.filter((item) => !item.available).map((item) => item.label.toLowerCase())
  return (
    <Panel title="Ce qu’on ne sait pas">
      <ul className="list-disc space-y-1.5 pl-4 text-[0.88rem] leading-relaxed text-gray-300 marker:text-gray-600">
        <li>Les blessés, les suspendus et les compositions : à vérifier avant le match.</li>
        <li>L’arbitre, la météo et la fatigue des matchs de coupe.</li>
        {missing.length > 0 && <li>Pas assez de données pour : {missing.join(', ')}.</li>}
        {!data.xg && <li>La qualité des occasions (xG) n’est pas disponible ici.</li>}
      </ul>
      <p className="mt-4 border-t border-white/[0.08] pt-4 text-[0.85rem] leading-relaxed text-gray-400">
        Base <strong className="text-gray-200">{data.level}</strong> : {data.seasonMatches} matchs de championnat cette
        saison{data.lastDate && `, jusqu’au ${shortDate(data.lastDate)}`}.
        {check?.rate && check.total >= 200 && (
          <> Testé sur {check.total.toLocaleString('fr-FR')} matchs déjà joués, l’issue la plus probable était la bonne dans <strong className="text-gray-200">{check.rate} %</strong> des cas. Donc souvent faux aussi : ne mise jamais ce que tu ne peux pas perdre.</>
        )}
      </p>
      <button type="button" onClick={onExpert} className="mt-2 min-h-10 text-[0.85rem] font-semibold text-accent-gold">
        Faire mon propre calcul (mode expert)
      </button>
    </Panel>
  )
}

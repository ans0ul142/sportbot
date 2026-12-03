import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock } from 'lucide-react'
import { articles } from '../data/articles'
import { sportById } from '../data/sports'
import { SectionHead } from '../components/ui'
import SportSelector from '../components/SportSelector'
import { formatDateFR } from '../lib/format'

const CATEGORIES = ['Tous', ...Array.from(new Set(articles.map((a) => a.category)))]

/** Étiquette de sport d'un article ('multi' = transversal). */
const labelFor = (sport) =>
  sport === 'multi' ? { emoji: '🌐', name: 'Multi-sport' } : sportById(sport)

export default function Blog() {
  const [sport, setSport] = useState('all')
  const [cat, setCat] = useState('Tous')

  const list = useMemo(() => {
    const bySport =
      sport === 'all'
        ? articles
        : articles.filter((a) => a.sport === sport || a.sport === 'multi')
    return cat === 'Tous' ? bySport : bySport.filter((a) => a.category === cat)
  }, [sport, cat])

  const [featured, ...rest] = list

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <SectionHead
        label="Le blog"
        title="Comprendre le pari, pas seulement le pronostic"
        description="Méthode, gestion de bankroll, lecture des cotes : les articles qui font la différence sur le long terme — football, basketball, volleyball, tennis et hockey."
      />

      {/* Filtre par sport */}
      <div className="mt-7">
        <SportSelector value={sport} onChange={setSport} includeAll />
      </div>

      {/* Filtres par catégorie */}
      <div className="mt-3 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`rounded-md border px-3 py-1.5 font-mono text-[0.58rem] uppercase tracking-wide transition ${
              cat === c
                ? 'border-accent-red/50 bg-accent-red/10 text-white'
                : 'border-white/8 text-gray-400 hover:text-white'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {featured && (
        <Link
          to={`/blog/${featured.slug}`}
          className="group mt-7 block overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-transparent p-6 transition hover:border-accent-red/30 sm:p-8"
        >
          <div className="flex flex-wrap items-center gap-3 font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
            <span className="text-accent-red">{featured.category}</span>
            <span className="text-gray-700">·</span>
            <span>
              {labelFor(featured.sport)?.emoji} {labelFor(featured.sport)?.name}
            </span>
            <span className="text-gray-700">·</span>
            <span>{formatDateFR(featured.date)}</span>
            <span className="flex items-center gap-1">
              <Clock className="h-2.5 w-2.5" /> {featured.readTime} min
            </span>
          </div>
          <h2 className="mt-3 max-w-2xl font-archivo text-xl font-black leading-tight text-white transition group-hover:text-accent-red sm:text-2xl">
            {featured.title}
          </h2>
          <p className="mt-2 max-w-2xl text-[0.8rem] leading-relaxed text-gray-400">
            {featured.excerpt}
          </p>
          <span className="mt-4 inline-flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.14em] text-accent-red">
            Lire l'article <ArrowRight className="h-3 w-3" />
          </span>
        </Link>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rest.map((a) => {
          const label = labelFor(a.sport)
          return (
            <Link
              key={a.slug}
              to={`/blog/${a.slug}`}
              className="card group flex flex-col p-5 transition hover:-translate-y-1 hover:border-accent-red/25"
            >
              <div className="flex items-center justify-between font-mono text-[0.52rem] uppercase tracking-[0.14em]">
                <span className="text-accent-red">{a.category}</span>
                <span className="text-gray-500">
                  {label?.emoji} {label?.name}
                </span>
              </div>
              <h3 className="mt-2 font-archivo text-[1.02rem] font-bold leading-snug text-white transition group-hover:text-accent-red">
                {a.title}
              </h3>
              <p className="mt-2 flex-1 text-[0.74rem] leading-relaxed text-gray-500">{a.excerpt}</p>
              <div className="mt-4 flex items-center justify-between font-mono text-[0.54rem] uppercase tracking-wide text-gray-600">
                <span>{formatDateFR(a.date)}</span>
                <span>{a.readTime} min</span>
              </div>
            </Link>
          )
        })}
      </div>

      {list.length === 0 && (
        <p className="mt-10 text-center text-sm text-gray-500">
          Aucun article pour ce sport et cette catégorie.
        </p>
      )}
    </div>
  )
}

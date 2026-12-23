import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Clock } from 'lucide-react'
import { articleBySlug, articles } from '../data/articles'
import { sportById } from '../data/sports'
import { Button } from '../components/ui'
import { formatDateFR } from '../lib/format'

export default function BlogArticle() {
  const { slug } = useParams()
  const article = articleBySlug(slug)

  if (!article) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-24 text-center">
        <h1 className="font-archivo text-2xl font-black text-white">Article introuvable</h1>
        <Button to="/blog" className="mt-6">
          Retour au blog
        </Button>
      </div>
    )
  }

  const related = articles
    .filter((a) => a.slug !== article.slug)
    .sort((a, b) => {
      const sameA = a.sport === article.sport ? 0 : 1
      const sameB = b.sport === article.sport ? 0 : 1
      return sameA - sameB
    })
    .slice(0, 3)

  const sport =
    article.sport === 'multi'
      ? { emoji: '🌐', name: 'Multi-sport' }
      : sportById(article.sport)

  return (
    <article className="mx-auto max-w-2xl px-5 py-12">
      <Link
        to="/blog"
        className="inline-flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.14em] text-gray-500 hover:text-white"
      >
        <ArrowLeft className="h-3 w-3" /> Blog
      </Link>

      <div className="mt-5 flex flex-wrap items-center gap-3 font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
        <span className="text-accent-red">{article.category}</span>
        <span className="text-gray-700">·</span>
        <span>
          {sport?.emoji} {sport?.name}
        </span>
        <span className="text-gray-700">·</span>
        <span>{formatDateFR(article.date)}</span>
        <span className="flex items-center gap-1">
          <Clock className="h-2.5 w-2.5" /> {article.readTime} min
        </span>
      </div>

      <h1 className="mt-3 font-archivo text-3xl font-black leading-tight tracking-tight text-white">
        {article.title}
      </h1>
      <p className="mt-3 text-[0.9rem] leading-relaxed text-gray-400">{article.excerpt}</p>

      <div className="mt-8 space-y-8">
        {article.sections.map((s, i) => (
          <section key={i}>
            <h2 className="font-archivo text-lg font-bold text-white">{s.heading}</h2>
            <div className="mt-2.5 space-y-3">
              {s.paragraphs.map((p, j) => (
                <p key={j} className="text-[0.86rem] leading-[1.75] text-gray-400">
                  {p}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-10 rounded-2xl border border-accent-red/20 bg-accent-red/[0.05] p-5">
        <h3 className="font-archivo text-base font-bold text-white">
          Les combinés du jour sont déjà prêts.
        </h3>
        <p className="mt-1 text-[0.78rem] text-gray-400">
          13 coupons par sport + 2 stratégies football (67 au total) analysés chaque nuit, publiés à 02:00 UTC dans ton
          tableau de bord.
        </p>
        <Button to="/" className="mt-4 !py-2.5 !text-[0.78rem]">
          Découvrir Kôrô Kalkul
        </Button>
      </div>

      <div className="mt-12">
        <h2 className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-gray-600">
          À lire aussi
        </h2>
        <div className="mt-3 space-y-2">
          {related.map((a) => (
            <Link
              key={a.slug}
              to={`/blog/${a.slug}`}
              className="block rounded-xl border border-white/8 bg-white/[0.02] p-3.5 transition hover:border-accent-red/25"
            >
              <div className="text-[0.82rem] font-semibold text-white">{a.title}</div>
              <div className="mt-0.5 font-mono text-[0.54rem] uppercase tracking-wide text-gray-600">
                {a.category} · {a.readTime} min
              </div>
            </Link>
          ))}
        </div>
      </div>
    </article>
  )
}

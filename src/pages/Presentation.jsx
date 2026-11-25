import { useState } from 'react'
import { ChevronDown, Smartphone } from 'lucide-react'
import site from '../config/site'
import { Badge, Button, SectionHead } from '../components/ui'
import { comboStyles } from '../data/combos'

const FEATURES = [
  {
    n: '01',
    icon: '🤖',
    title: 'Analyse statistique',
    text: "Chaque match est passé au crible : forme récente, xG, confrontations, absences, calendrier. Aucun match n'est ignoré.",
  },
  {
    n: '02',
    icon: '🎯',
    title: 'Value betting',
    text: "L'IA compare ses estimations aux cotes réelles du marché et ne retient que les paris où l'opportunité est réelle.",
  },
  {
    n: '03',
    icon: '⚡',
    title: 'Publication automatique',
    text: 'Les 13 combinés du jour sont publiés à 02:00 UTC dans ton tableau de bord, prêts à être joués.',
  },
  {
    n: '04',
    icon: '📡',
    title: 'Analyse LIVE',
    text: "Pendant les matchs, l'analyse continue : possession, tirs, pression, opportunités recalculées en temps réel.",
  },
]

const FAQ = [
  {
    q: "L'IA garantit-elle des gains ?",
    a: "Non. Aucun système de paris sportifs ne peut garantir des gains. Nous maximisons les probabilités via l'analyse statistique et le value betting, mais le risque zéro n'existe pas.",
  },
  {
    q: 'Combien de combinés par jour ?',
    a: '10 combinés classiques (ULTRA SAFE, SAFE, EQUILIBRE, AGRESSIF, DAILY COMBO, MyCombi 1-5) + 3 premium IA. Mise à jour à 02:00 UTC.',
  },
  {
    q: 'Quelles ligues sont couvertes ?',
    a: 'Plus de 30 compétitions : Premier League, La Liga, Bundesliga, Ligue 1, Serie A, Champions League, MLS et les principales ligues africaines.',
  },
  {
    q: 'Comment payer ?',
    a: 'Mobile Money (Wave, Orange Money, MTN Money, Moov Money). Le paiement est confirmé rapidement, sans engagement.',
  },
  {
    q: 'Que se passe-t-il si aucun coupon n’est disponible ?',
    a: "L'IA ne force aucune sélection. Si les conditions ne sont pas réunies, aucun coupon n'est publié ce jour-là.",
  },
]

export default function Presentation() {
  const [open, setOpen] = useState(0)

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden px-5 pb-16 pt-14 sm:pt-20">
        <div className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[620px] -translate-x-1/2 pb-glow opacity-70" />
        <div className="relative mx-auto max-w-3xl text-center">
          <div className="section-label mb-4 justify-center">
            <span className="h-px w-6 bg-accent-red/60" />
            IA · Football · Value betting
          </div>
          <h1 className="font-archivo text-[2.4rem] font-black leading-[1.03] tracking-tight text-white sm:text-6xl">
            {site.claim}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[0.92rem] font-light leading-relaxed text-off-white">
            {site.description}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button to="/">Accéder à Pronobot</Button>
            <Button href="#comment" variant="ghost">
              Comment ça marche
            </Button>
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {site.heroBadges.map((b) => (
              <span
                key={b}
                className="flex items-center gap-2 font-mono text-[0.62rem] tracking-wide text-gray-500"
              >
                <span className="h-1 w-1 rounded-full bg-accent-red" /> {b}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Statistiques */}
      <section className="border-y border-accent-red/15 bg-dark-card px-5 py-8">
        <div className="mx-auto flex max-w-4xl flex-wrap justify-center">
          {site.stats.map((s) => (
            <div
              key={s.label}
              className="min-w-[150px] flex-1 border-r border-white/[0.06] px-6 py-3 text-center last:border-r-0"
            >
              <div className="font-display text-4xl leading-none text-accent-red sm:text-5xl">
                {s.value}
              </div>
              <div className="mt-1.5 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-gray-500">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Fonctionnalités */}
      <section id="comment" className="mx-auto max-w-6xl px-5 py-20">
        <SectionHead
          label="Notre approche"
          title="Des pronostics prêts à jouer, en quelques secondes."
          description="Pronobot analyse tous les matchs du jour : performances récentes, confrontations passées, forme des joueurs, contexte global."
        />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.n} className="card group relative overflow-hidden p-6">
              <div className="pointer-events-none absolute -right-2 -top-4 font-display text-6xl text-accent-red/10">
                {f.n}
              </div>
              <div className="text-2xl">{f.icon}</div>
              <h3 className="mt-3 font-archivo text-[0.98rem] font-bold text-white">{f.title}</h3>
              <p className="mt-2 text-[0.78rem] leading-relaxed text-gray-500">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Types de combinés */}
      <section className="bg-dark-card px-5 py-20">
        <div className="mx-auto max-w-6xl">
          <SectionHead
            label="Les coupons"
            title="13 combinés, du plus sûr au plus fou"
            description="Chaque profil de parieur trouve sa formule, du pari unique sécurisé au coupon de la chance."
          />
          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(comboStyles).map(([key, s]) => (
              <div
                key={key}
                className="rounded-xl border border-white/8 bg-dark-bg p-5 transition hover:-translate-y-1 hover:border-accent-red/25"
              >
                <div
                  className="font-archivo text-sm font-extrabold uppercase tracking-wide"
                  style={{ color: s.accent }}
                >
                  {s.label}
                </div>
                <p className="mt-2 text-[0.74rem] leading-relaxed text-gray-500">{s.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tarifs */}
      <section className="mx-auto max-w-4xl px-5 py-20">
        <SectionHead
          label="Tarif"
          title="Un abonnement, tous les combinés"
          description="Paiement Mobile Money. Sans engagement, résiliable à tout moment."
          center
        />
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {site.plans.map((p) => (
            <div
              key={p.id}
              className={`rounded-2xl border p-6 ${
                p.highlight
                  ? 'border-accent-red/40 bg-accent-red/[0.05]'
                  : 'border-white/8 bg-white/[0.02]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-archivo text-base font-bold text-white">{p.name}</span>
                {p.badge && <Badge color="red">{p.badge}</Badge>}
              </div>
              <div className="mt-3 flex items-end gap-1">
                <span className="font-archivo text-3xl font-black text-white">
                  {new Intl.NumberFormat('fr-FR').format(p.price)}
                </span>
                <span className="mb-1 font-mono text-[0.62rem] text-gray-500">
                  {p.currency} / {p.period}
                </span>
              </div>
              <ul className="mt-4 space-y-1.5">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-[0.76rem] text-gray-400">
                    <span className="text-accent-green">✓</span> {f}
                  </li>
                ))}
              </ul>
              <Button to="/abonnement" className="mt-5 w-full !py-2.5 !text-[0.8rem]">
                Choisir
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 pb-20">
        <SectionHead label="FAQ" title="Questions fréquentes" center />
        <div className="mt-8">
          {FAQ.map((item, i) => (
            <div key={item.q} className="border-b border-white/[0.07]">
              <button
                onClick={() => setOpen(open === i ? -1 : i)}
                className="flex w-full items-center justify-between gap-4 py-4 text-left"
              >
                <span className="text-[0.88rem] font-medium text-white">{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 flex-shrink-0 text-accent-red transition-transform ${
                    open === i ? 'rotate-180' : ''
                  }`}
                />
              </button>
              <div
                className={`overflow-hidden text-[0.8rem] leading-relaxed text-gray-400 transition-all ${
                  open === i ? 'max-h-40 pb-4 opacity-100' : 'max-h-0 opacity-0'
                }`}
              >
                {item.a}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-accent-red/10 bg-dark-card px-5 py-16 text-center">
        <div className="mx-auto max-w-2xl">
          <div className="font-mono text-[0.62rem] uppercase tracking-[0.2em] text-accent-red">
            Rejoindre maintenant
          </div>
          <h2 className="mt-4 font-archivo text-4xl font-black leading-tight text-white sm:text-5xl">
            Pariez avec méthode.
          </h2>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button to="/">Commencer</Button>
            <Button to="/install" variant="ghost">
              <Smartphone className="h-4 w-4" /> Installer l'app
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}

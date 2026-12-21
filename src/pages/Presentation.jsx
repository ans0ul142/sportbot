import { useState } from 'react'
import { ChevronDown, Smartphone } from 'lucide-react'
import site from '../config/site'
import { Badge, Button, SectionHead } from '../components/ui'
import { comboStyles } from '../data/combos'
import { SPORTS } from '../data/sports'
import { leagues } from '../data/leagues'

const commissionFor = (planId) => {
  const plan = site.plans.find((item) => item.id === planId)
  const amount = Math.round((plan?.price || 0) * (site.affiliateRate ?? 0.25))
  return `${new Intl.NumberFormat('fr-FR').format(amount)} FCFA`
}

const FEATURES = [
  {
    n: '01',
    icon: '🤖',
    title: 'Analyse tous sports',
    text: 'Football, basketball, volleyball, tennis et hockey sur glace : chaque match est passé au crible (forme, xG, pace, service, power-play, absences).',
  },
  {
    n: '02',
    icon: '🎯',
    title: 'Value betting',
    text: "L'IA compare ses estimations aux cotes réelles du marché — 1X2, handicap, total, sets, jeux, périodes — et ne retient que les paris où l'opportunité est réelle.",
  },
  {
    n: '03',
    icon: '⚡',
    title: 'Publication automatique',
    text: 'Jusqu’à 3 formats courts haute précision par sport (SAFE DUO, ÉQUILIBRE TRIO, VALUE PICK), publiés uniquement si les matchs réels du jour sont assez qualifiés — zéro remplissage forcé.',
  },
  {
    n: '04',
    icon: '📡',
    title: 'Analyse LIVE',
    text: "Pendant les matchs de football, l'analyse continue : possession, tirs, pression, opportunités recalculées en temps réel.",
  },
]

const FAQ = [
  {
    q: "L'IA garantit-elle des gains ?",
    a: "Non. Aucun système de paris sportifs ne peut garantir des gains. Nous maximisons les probabilités via l'analyse statistique et le value betting, mais le risque zéro n'existe pas.",
  },
  {
    q: 'Quels sports sont couverts ?',
    a: "Cinq disciplines : football, basketball, volleyball, tennis et hockey sur glace. Chacune a ses propres marchés statistiques (buts, points, sets, jeux, périodes) et ses propres combinés.",
  },
  {
    q: 'Combien de combinés par jour ?',
    a: 'Jusqu’à 3 formats courts haute précision par sport : SAFE DUO (2 sélections max, ≥ 74 %), ÉQUILIBRE TRIO (3 max, ≥ 66 %) et VALUE PICK (2 max, ≥ 60 % avec écart de valeur positif). Aucun remplissage statique : un format n’est publié que si assez de matchs réels sont qualifiés.',
  },
  {
    q: 'Quelles compétitions sont couvertes ?',
    a: `${leagues.length} compétitions : Premier League, La Liga, Bundesliga, Ligue 1, Serie A, Champions League, CAN, NBA, EuroLigue, Betclic Élite, Ligue A, SuperLega, ATP/WTA, NHL, KHL, SHL, Ligue Magnus…`,
  },
  {
    q: 'Comment payer ?',
    a: 'Mobile Money : Wave, Orange Money, MTN Money et Moov Money. Le paiement est confirmé rapidement, sans engagement.',
  },
  {
    q: 'Comment fonctionne le programme partenaire ?',
    a: `Tu touches 25 % du montant net sur chaque filleul abonné, pendant 12 mois — soit ${commissionFor('weekly')} / semaine et ${commissionFor('monthly')} / mois, avec un tableau de bord dédié et des retraits via Wave, Orange Money, MTN Money ou Moov Money sous 48 h. Les conditions complètes sont détaillées dans la page Partenaires.`,
  },
  {
    q: 'Que se passe-t-il si aucun coupon n’est disponible ?',
    a: "L'IA ne force aucune sélection. Si les conditions ne sont pas réunies pour un sport, aucun coupon n'est publié pour ce sport ce jour-là.",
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
            IA · 5 sports · Value betting
          </div>
          <h1 className="font-archivo text-[2.4rem] font-black leading-[1.03] tracking-tight text-white sm:text-6xl">
            {site.claim}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[0.92rem] font-light leading-relaxed text-off-white">
            {site.description}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button to="/">Accéder à {site.fullName}</Button>
            <Button to="/historique" variant="ghost">
              Historique & Résultats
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

      {/* Les 5 sports */}
      <section id="sports" className="mx-auto max-w-6xl px-5 py-20">
        <SectionHead
          label="Les disciplines"
          title="Cinq sports, un seul moteur d'analyse."
          description="Chaque sport a ses marchés statistiques propres : les combinés sont construits avec les cotes du marché correspondant, pas avec une formule générique."
        />
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SPORTS.map((sport) => (
            <div
              key={sport.id}
              className="card group relative overflow-hidden p-5 transition hover:-translate-y-1 hover:border-accent-red/25"
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-xl"
                  style={{ background: `${sport.accent}1f` }}
                  aria-hidden="true"
                >
                  {sport.emoji}
                </span>
                <div>
                  <div className="font-archivo text-[0.98rem] font-bold text-white">{sport.name}</div>
                  <div className="font-mono text-[0.52rem] uppercase tracking-[0.12em] text-gray-500">
                    {sport.markets.length} marchés · {sport.participants}
                  </div>
                </div>
              </div>
              <ul className="mt-4 space-y-1">
                {sport.markets.slice(0, 4).map((market) => (
                  <li key={market.key} className="flex items-center gap-2 text-[0.7rem] text-gray-400">
                    <span className="h-1 w-1 rounded-full" style={{ background: sport.accent }} />
                    {market.label}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-1">
                {sport.highlights.slice(0, 2).map((h) => (
                  <span
                    key={h}
                    className="rounded border border-white/8 px-1.5 py-0.5 font-mono text-[0.5rem] uppercase tracking-[0.08em] text-gray-500"
                  >
                    {h}
                  </span>
                ))}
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
          description="Sportbot analyse tous les matchs du jour, quel que soit le sport : performances récentes, confrontations passées, forme des joueurs, contexte global."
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
            title="3 formats courts haute précision par sport"
            description="SAFE DUO, ÉQUILIBRE TRIO et VALUE PICK : moins de coupons, plus de sélectivité, uniquement sur des matchs réels qualifiés."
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
          <p className="mt-6 text-center font-mono text-[0.58rem] uppercase tracking-[0.14em] text-gray-600">
            3 formats max × 5 sports = jusqu’à 15 coupons qualifiés, zéro remplissage forcé
          </p>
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

        {/* Moyens de paiement */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          <span className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-600">
            Paiement
          </span>
          {site.paymentMethods.map((m) => (
            <span
              key={m.id}
              className="flex items-center gap-1.5 rounded-md border border-white/8 bg-white/[0.02] px-2.5 py-1 font-mono text-[0.55rem] text-gray-400"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
              {m.name}
            </span>
          ))}
        </div>
      </section>

      {/* Programme partenaires */}
      <section id="partenaires" className="bg-dark-card px-5 py-16">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-accent-gold/25 bg-accent-gold/[0.04] p-6">
            <div>
              <div className="flex items-center gap-2">
                <Badge color="gold">Programme partenaires</Badge>
              </div>
              <h2 className="mt-3 font-archivo text-xl font-black text-white sm:text-2xl">
                Recommande {site.fullName}, touche une commission.
              </h2>
              <p className="mt-2 max-w-xl text-[0.78rem] leading-relaxed text-gray-400">
                Commission sur chaque filleul abonné pendant 12 mois, tableau de bord dédié et
                retraits via Wave, Orange Money, MTN Money ou Moov Money sous 48 heures.
              </p>
            </div>
            <Button to="/partenaires" variant="ghost">
              Mon espace partenaire
            </Button>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 py-20">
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
                  open === i ? 'max-h-56 pb-4 opacity-100' : 'max-h-0 opacity-0'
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
            <Button to="/historique" variant="ghost">
              Historique & Résultats
            </Button>
            <Button to="/install" variant="ghost">
              <Smartphone className="h-4 w-4" /> Installer l'app
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}

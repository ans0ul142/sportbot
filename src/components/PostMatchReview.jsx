import { AlertTriangle, CheckCircle2, ClipboardList } from 'lucide-react'

/** Bilan comparatif Prédiction vs Réalité, avec points forts validés en vert. */
export default function PostMatchReview({
  review,
  saving = false,
  saved = false,
  compact = false,
}) {
  if (!review?.finished) return null
  const strengths = review.strengths || []
  const gaps = review.gaps || []
  const neutral = (review.items || []).filter((item) => item.validated === null)
  const evaluated = (review.items || []).filter((item) => item.validated !== null)
  const validatedCount = evaluated.filter((item) => item.validated === true).length

  return (
    <div
      className={`rounded-xl border border-[#1e2433] bg-[#131620] ${
        compact ? 'p-3' : 'p-4'
      }`}
      data-post-match-review="true"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-mono text-[0.5rem] uppercase tracking-[0.14em] text-accent-gold">
            <ClipboardList className="h-3 w-3" /> Bilan comparatif Prédiction vs Réalité
          </div>
          <p className="mt-1 text-[0.72rem] leading-relaxed text-slate-400">
            {review.home} – {review.away} · score final {review.score?.home} - {review.score?.away}
            {review.halfTimeText ? ` · ${review.halfTimeText}` : ''}
          </p>
        </div>
        <span className="font-mono text-[0.46rem] uppercase tracking-wide text-gray-500">
          {saving ? 'Enregistrement…' : saved ? 'Leçon enregistrée ✓' : 'Retour d’expérience'}
        </span>
      </div>

      {evaluated.length > 0 && (
        <div
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
          data-market-breakdown="true"
        >
          <span className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-gray-500">
            Bilan détaillé par marché
          </span>
          <span className="font-mono text-[0.6rem] font-bold text-accent-green">
            {validatedCount} / {evaluated.length} marchés validés
          </span>
        </div>
      )}

      {strengths.length > 0 && (
        <div className="mt-3">
          <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-accent-green">
            Points forts validés
          </div>
          <div className="mt-1.5 space-y-1.5">
            {strengths.map((item) => (
              <div
                key={item.key}
                data-review-strength="true"
                className="flex items-start gap-2 rounded-lg border border-accent-green/40 bg-accent-green/15 px-2.5 py-2 text-[0.7rem] leading-relaxed text-accent-green"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span>{item.detail}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {gaps.length > 0 && (
        <div className="mt-3">
          <div className="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-accent-red">
            Écarts constatés
          </div>
          <div className="mt-1.5 space-y-1.5">
            {gaps.map((item) => (
              <div
                key={item.key}
                className="flex items-start gap-2 rounded-lg border border-accent-red/30 bg-accent-red/[0.06] px-2.5 py-2 text-[0.7rem] leading-relaxed text-slate-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
                <span>{item.detail}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {neutral.length > 0 && (
        <div className="mt-3 space-y-1">
          {neutral.map((item) => (
            <p key={item.key} className="text-[0.66rem] leading-relaxed text-gray-500">
              {item.detail}
            </p>
          ))}
        </div>
      )}

      {!strengths.length && !gaps.length && (
        <p className="mt-2 text-[0.68rem] text-gray-500">
          Aucun marché évaluable automatiquement pour ce score.
        </p>
      )}

      <p className="mt-3 text-[0.56rem] leading-relaxed text-gray-600">
        18+ · Bilan statistique sans garantie de gain. Les leçons alimentent la calibration des
        prochaines analyses et des combinés.
      </p>
    </div>
  )
}

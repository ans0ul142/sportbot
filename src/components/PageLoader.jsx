/** Écran de chargement léger pour les routes et onglets lazy-loadés. */
export default function PageLoader({ compact = false, label = 'Chargement…' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        compact
          ? 'flex min-h-[180px] items-center justify-center rounded-xl border border-white/8 bg-[#111418]'
          : 'flex min-h-dvh items-center justify-center bg-[#111418]'
      }
    >
      <div className="flex items-center gap-2.5">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent-red/30 border-t-accent-red" />
        <span className="font-mono text-[0.58rem] uppercase tracking-[0.16em] text-gray-500">
          {label}
        </span>
      </div>
    </div>
  )
}

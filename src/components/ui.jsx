import { Link } from 'react-router-dom'
import site from '../config/site'

/** Symbole Kôrô Kalkul : anneau or + deux chevrons montants (or puis vert). */
export function LogoMark({ size = 28, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="76 74 362 362"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="93" y="314" width="76" height="104" rx="20" fill="#e8b53b" />
      <rect x="199" y="246" width="76" height="172" rx="20" fill="#e8b53b" />
      <rect x="305" y="210" width="76" height="208" rx="20" fill="#2bb673" />
      <path d="M287 160 L343 114 L399 160" fill="none" stroke="#2bb673" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Logo KÔRÔ / KALKUL — nom modifiable via src/config/site.js */
export function Logo({ size = 'md', to = '/', className = '' }) {
  const sizes = {
    sm: { mark: 22, top: 'text-base', bottom: 'text-[0.42rem]' },
    md: { mark: 30, top: 'text-xl', bottom: 'text-[0.5rem]' },
    lg: { mark: 36, top: 'text-2xl', bottom: 'text-[0.58rem]' },
    xl: { mark: 56, top: 'text-4xl', bottom: 'text-[0.85rem]' },
  }
  const s = sizes[size] || sizes.md
  const inner = (
    <span
      className={`inline-flex items-center gap-2 leading-none select-none ${className}`}
      aria-label={site.fullName}
    >
      <LogoMark size={s.mark} />
      <span className="flex flex-col font-archivo font-extrabold" aria-hidden="true">
        <span className={`text-off-white tracking-tight ${s.top}`}>{site.brandPrefix}</span>
        <span className={`mt-0.5 text-accent-red tracking-[0.42em] ${s.bottom}`}>{site.brandSuffix}</span>
      </span>
    </span>
  )
  return to ? <Link to={to}>{inner}</Link> : inner
}

export function Badge({ children, color = 'red', className = '' }) {
  const map = {
    red: 'bg-accent-red/12 text-accent-red border-accent-red/25',
    green: 'bg-accent-green/12 text-accent-green border-accent-green/25',
    gold: 'bg-accent-gold/12 text-accent-gold border-accent-gold/25',
    muted: 'bg-white/5 text-gray-400 border-white/10',
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[0.62rem] font-bold uppercase tracking-[0.14em] ${map[color]} ${className}`}
    >
      {children}
    </span>
  )
}

export function LiveDot({ className = '' }) {
  return (
    <span className={`relative flex h-1.5 w-1.5 ${className}`}>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-red-hi opacity-70" />
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent-red-hi" />
    </span>
  )
}

export function Card({ children, className = '', hover = false }) {
  return (
    <div
      className={`card ${hover ? 'hover:-translate-y-1 hover:border-accent-red/25' : ''} ${className}`}
    >
      {children}
    </div>
  )
}

export function Button({ children, to, href, variant = 'primary', className = '', ...props }) {
  const cls = variant === 'primary' ? 'btn-primary' : 'btn-ghost'
  if (to)
    return (
      <Link to={to} className={`${cls} ${className}`} {...props}>
        {children}
      </Link>
    )
  if (href)
    return (
      <a href={href} className={`${cls} ${className}`} {...props}>
        {children}
      </a>
    )
  return (
    <button className={`${cls} ${className}`} {...props}>
      {children}
    </button>
  )
}

/** Titre de section : label mono + titre display. */
export function SectionHead({ label, title, description, center = false, className = '' }) {
  return (
    <div className={`${center ? 'text-center' : ''} ${className}`}>
      {label && (
        <div className={`section-label mb-3.5 ${center ? 'justify-center' : ''}`}>
          <span className="h-px w-6 bg-accent-red/60" />
          {label}
        </div>
      )}
      <h2 className="section-title text-balance">{title}</h2>
      {description && (
        <p
          className={`mt-4 max-w-lg text-sm font-light leading-relaxed text-off-white ${
            center ? 'mx-auto' : ''
          }`}
        >
          {description}
        </p>
      )}
    </div>
  )
}

/** Jauge de confiance circulaire. */
export function ConfidenceRing({ value, size = 44, stroke = 4, color = '#4fd597' }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const offset = c - (value / 100) * c
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="#ffffff14" strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeDasharray={c}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: 'stroke-dashoffset .6s ease' }}
      />
    </svg>
  )
}

export function Progress({ value, className = '', color = '#2bb673' }) {
  return (
    <div className={`h-1 w-full overflow-hidden rounded-full bg-white/8 ${className}`}>
      <div
        className="h-full rounded-full transition-all duration-500"
        style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }}
      />
    </div>
  )
}

export function EmptyState({ title, description, icon: Icon, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/8 bg-dark-card/50 px-6 py-14 text-center">
      {Icon && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-red/10">
          <Icon className="h-6 w-6 text-accent-red" />
        </div>
      )}
      <h3 className="font-archivo text-lg font-bold text-white">{title}</h3>
      {description && <p className="mt-2 max-w-sm text-sm text-gray-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

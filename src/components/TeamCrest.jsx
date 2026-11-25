const PALETTE = [
  '#E53935', '#2ECC71', '#F2B01E', '#7C8CF8', '#38BDF8',
  '#F472B6', '#A78BFA', '#FB923C', '#34D399', '#60A5FA',
]

function hash(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0
  return Math.abs(h)
}

/**
 * Écusson de repli généré à partir du nom de l'équipe.
 * Pour utiliser de vraies images : passez `src` (logo du club).
 */
export function TeamCrest({ name = '?', size = 20, src }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  const color = PALETTE[hash(name) % PALETTE.length]

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        className="rounded-full object-contain"
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <span
      className="inline-flex flex-shrink-0 items-center justify-center rounded-full font-mono font-bold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `${color}22`,
        color,
        border: `1px solid ${color}55`,
      }}
      title={name}
    >
      {initials}
    </span>
  )
}

export default TeamCrest

import { useId } from 'react'

/**
 * ============================================================================
 *  ARRIÈRE-PLAN SPORTIF — SVG pur, très discret
 * ============================================================================
 *  · Multi-sport (aucun sport précis) : composition géométrique (rond central,
 *    arcs, filet, lignes de fond) évoquant les 5 disciplines.
 *  · Sport précis : tracé emblématique du terrain correspondant.
 *
 *  Contraintes :
 *    · aucune image, uniquement des primitives SVG ;
 *    · `pointer-events-none` + `aria-hidden` : jamais interactif ni lu ;
 *    · opacité globale 0.03–0.06, dégradé radial vert pelouse (#16a34a) ;
 *    · position fixe derrière le contenu (utiliser dans un parent `isolate`).
 * ============================================================================
 */

const PITCH = '#16a34a'
const PITCH_SOFT = '#22c55e'

export const SPORT_BACKDROP_IDS = ['football', 'basketball', 'volleyball', 'tennis', 'hockey']

/* --------------------------------------------------------------- primitives */

function Net({ x, y, width, height, columns = 8, rows = 4 }) {
  const verticals = Array.from({ length: columns + 1 }, (_, index) => x + (width / columns) * index)
  const horizontals = Array.from({ length: rows + 1 }, (_, index) => y + (height / rows) * index)

  return (
    <g>
      {verticals.map((position) => (
        <line key={`v-${position}`} x1={position} y1={y} x2={position} y2={y + height} />
      ))}
      {horizontals.map((position) => (
        <line key={`h-${position}`} x1={x} y1={position} x2={x + width} y2={position} />
      ))}
    </g>
  )
}

/* ------------------------------------------------------------------- motifs */

/** Composition « 5 sports » : terrain, arcs, filet, lignes de fond. */
function MultiMotif() {
  return (
    <g>
      <rect x="100" y="110" width="1240" height="680" rx="56" />
      <line x1="720" y1="110" x2="720" y2="790" />
      <circle cx="720" cy="450" r="150" />
      <circle cx="720" cy="450" r="5" />

      {/* Arcs de terrain / raquette / zone d'attaque */}
      <path d="M 100 300 A 250 250 0 0 1 350 110" />
      <path d="M 1340 600 A 250 250 0 0 1 1090 790" />
      <path d="M 100 620 A 300 300 0 0 0 420 790" />
      <path d="M 1340 280 A 300 300 0 0 0 1020 110" />

      {/* Grand cercle d'engagement (hockey) */}
      <circle cx="390" cy="450" r="86" strokeOpacity="0.03" />
      <circle cx="1050" cy="450" r="86" strokeOpacity="0.03" />

      {/* Filet (volley / tennis) */}
      <Net x="930" y="300" width="220" height="300" columns={7} rows={5} />
      <line x1="930" y1="300" x2="930" y2="600" strokeWidth="3" />
      <line x1="1150" y1="300" x2="1150" y2="600" strokeWidth="3" />

      {/* Lignes de fond et couloirs */}
      <line x1="100" y1="260" x2="420" y2="260" strokeOpacity="0.04" />
      <line x1="100" y1="640" x2="420" y2="640" strokeOpacity="0.04" />
      <line x1="1020" y1="260" x2="1340" y2="260" strokeOpacity="0.04" />
      <line x1="1020" y1="640" x2="1340" y2="640" strokeOpacity="0.04" />

      {/* Raquette de basket (schéma) */}
      <rect x="520" y="330" width="120" height="240" rx="8" strokeOpacity="0.04" />
      <path d="M 640 330 A 60 60 0 0 1 640 570" strokeOpacity="0.04" />
    </g>
  )
}

function FootballMotif() {
  return (
    <g>
      <rect x="120" y="160" width="1200" height="580" rx="10" />
      <line x1="720" y1="160" x2="720" y2="740" />
      <circle cx="720" cy="450" r="110" />
      <circle cx="720" cy="450" r="5" />

      {/* Surfaces de réparation */}
      <rect x="120" y="300" width="190" height="300" />
      <rect x="1130" y="300" width="190" height="300" />
      {/* Surfaces de but */}
      <rect x="120" y="375" width="80" height="150" />
      <rect x="1240" y="375" width="80" height="150" />
      {/* Points de penalty */}
      <circle cx="245" cy="450" r="5" />
      <circle cx="1195" cy="450" r="5" />
      {/* Arcs de penalty */}
      <path d="M 310 340 A 120 120 0 0 1 310 560" />
      <path d="M 1130 340 A 120 120 0 0 0 1130 560" />
      {/* Arcs de corner */}
      <path d="M 120 190 A 30 30 0 0 1 150 160" strokeOpacity="0.04" />
      <path d="M 1320 190 A 30 30 0 0 0 1290 160" strokeOpacity="0.04" />
    </g>
  )
}

function BasketballMotif() {
  return (
    <g>
      <rect x="120" y="180" width="1200" height="540" rx="10" />
      <line x1="720" y1="180" x2="720" y2="720" />
      <circle cx="720" cy="450" r="70" />

      {/* Raquettes (paint) */}
      <rect x="120" y="320" width="190" height="260" />
      <rect x="1130" y="320" width="190" height="260" />
      <circle cx="310" cy="450" r="60" />
      <circle cx="1130" cy="450" r="60" />

      {/* Cercles de lancer franc et paniers */}
      <circle cx="165" cy="450" r="7" />
      <circle cx="1275" cy="450" r="7" />
      <line x1="150" y1="400" x2="150" y2="500" strokeWidth="3" />
      <line x1="1290" y1="400" x2="1290" y2="500" strokeWidth="3" />

      {/* Lignes à 3 points */}
      <path d="M 170 190 A 260 260 0 0 1 170 710" />
      <path d="M 1270 190 A 260 260 0 0 0 1270 710" />
      {/* Zone restrictive */}
      <path d="M 170 390 A 60 60 0 0 0 170 510" strokeOpacity="0.04" />
      <path d="M 1270 390 A 60 60 0 0 1 1270 510" strokeOpacity="0.04" />
    </g>
  )
}

function VolleyballMotif() {
  return (
    <g>
      <rect x="120" y="180" width="1200" height="540" rx="10" />
      {/* Ligne centrale / filet */}
      <line x1="720" y1="140" x2="720" y2="760" strokeWidth="3" />
      <Net x="706" y="170" width="28" height="560" columns={2} rows={12} />
      {/* Zones d'attaque (3 m) */}
      <line x1="540" y1="180" x2="540" y2="720" />
      <line x1="900" y1="180" x2="900" y2="720" />
      {/* Lignes de service */}
      <line x1="120" y1="240" x2="540" y2="240" strokeOpacity="0.04" />
      <line x1="900" y1="660" x2="1320" y2="660" strokeOpacity="0.04" />
      {/* Zones arrière */}
      <line x1="120" y1="300" x2="540" y2="300" strokeOpacity="0.03" />
      <line x1="900" y1="600" x2="1320" y2="600" strokeOpacity="0.03" />
    </g>
  )
}

function TennisMotif() {
  return (
    <g>
      {/* Court extérieur (double) */}
      <rect x="140" y="200" width="1160" height="500" rx="6" />
      {/* Couloirs et simple */}
      <line x1="140" y1="250" x2="1300" y2="250" />
      <line x1="140" y1="650" x2="1300" y2="650" />
      <line x1="140" y1="200" x2="1300" y2="200" strokeOpacity="0.04" />
      <line x1="140" y1="700" x2="1300" y2="700" strokeOpacity="0.04" />
      {/* Filet */}
      <line x1="720" y1="180" x2="720" y2="720" strokeWidth="3" />
      <Net x="706" y="200" width="28" height="500" columns={2} rows={12} />
      {/* Lignes de service */}
      <line x1="140" y1="355" x2="1300" y2="355" />
      <line x1="140" y1="545" x2="1300" y2="545" />
      {/* Ligne de service centrale */}
      <line x1="720" y1="250" x2="720" y2="355" />
      <line x1="720" y1="545" x2="720" y2="650" />
      {/* Poteaux du filet */}
      <circle cx="720" cy="200" r="4" />
      <circle cx="720" cy="700" r="4" />
    </g>
  )
}

function HockeyMotif() {
  return (
    <g>
      {/* Patinoire */}
      <rect x="100" y="170" width="1240" height="560" rx="150" />
      {/* Ligne centrale (rouge) et lignes bleues */}
      <line x1="720" y1="170" x2="720" y2="730" strokeWidth="3" />
      <line x1="500" y1="170" x2="500" y2="730" />
      <line x1="940" y1="170" x2="940" y2="730" />
      {/* Cercle d'engagement central */}
      <circle cx="720" cy="450" r="90" />
      <circle cx="720" cy="450" r="5" />
      {/* Cercles d'engagement */}
      <circle cx="350" cy="300" r="55" />
      <circle cx="350" cy="600" r="55" />
      <circle cx="1090" cy="300" r="55" />
      <circle cx="1090" cy="600" r="55" />
      <circle cx="350" cy="300" r="4" />
      <circle cx="350" cy="600" r="4" />
      <circle cx="1090" cy="300" r="4" />
      <circle cx="1090" cy="600" r="4" />
      {/* Enclaves de but */}
      <path d="M 170 390 A 60 60 0 0 0 170 510" />
      <path d="M 1270 390 A 60 60 0 0 1 1270 510" />
      <line x1="170" y1="390" x2="170" y2="510" strokeOpacity="0.04" />
      <line x1="1270" y1="390" x2="1270" y2="510" strokeOpacity="0.04" />
      {/* Lignes de but */}
      <line x1="210" y1="390" x2="210" y2="510" strokeOpacity="0.04" />
      <line x1="1230" y1="390" x2="1230" y2="510" strokeOpacity="0.04" />
    </g>
  )
}

const MOTIFS = {
  football: FootballMotif,
  basketball: BasketballMotif,
  volleyball: VolleyballMotif,
  tennis: TennisMotif,
  hockey: HockeyMotif,
}

/* ------------------------------------------------------------------ composant */

/**
 * @param {object} props
 * @param {string|null} [props.sport] — 'football' | 'basketball' | 'volleyball'
 *   | 'tennis' | 'hockey'. `null`/inconnu → composition multi-sport.
 */
export default function SportBackdrop({ sport = null, className = '' }) {
  const identifier = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const glowId = `sport-backdrop-glow-${identifier}`
  const hazeId = `sport-backdrop-haze-${identifier}`

  const normalizedSport = SPORT_BACKDROP_IDS.includes(sport) ? sport : null
  const Motif = normalizedSport ? MOTIFS[normalizedSport] : MultiMotif

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 -z-10 select-none overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        role="presentation"
        focusable="false"
      >
        <defs>
          {/* Halo radial vert pelouse, très doux */}
          <radialGradient id={glowId} cx="50%" cy="38%" r="78%">
            <stop offset="0%" stopColor={PITCH} stopOpacity="0.06" />
            <stop offset="45%" stopColor={PITCH} stopOpacity="0.035" />
            <stop offset="100%" stopColor={PITCH} stopOpacity="0" />
          </radialGradient>

          {/* Voile sombre en haut/bas pour préserver le contraste */}
          <linearGradient id={hazeId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#07070c" stopOpacity="0.25" />
            <stop offset="45%" stopColor="#07070c" stopOpacity="0" />
            <stop offset="100%" stopColor="#07070c" stopOpacity="0.55" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill={`url(#${glowId})`} />

        <g fill="none" stroke={PITCH} strokeLinecap="round" strokeLinejoin="round">
          <g opacity="0.05" strokeWidth="2">
            <Motif />
          </g>
          {/* Accent complémentaire, encore plus discret */}
          <g opacity="0.03" stroke={PITCH_SOFT} strokeWidth="1.5">
            <circle cx="720" cy="450" r="330" />
            <circle cx="720" cy="450" r="470" strokeDasharray="2 14" />
          </g>
        </g>

        <rect width="1440" height="900" fill={`url(#${hazeId})`} />
      </svg>
    </div>
  )
}

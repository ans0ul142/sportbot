/**
 * Libellés courts et lisibles pour les cartes / tickets.
 * Nettoie les commentaires descriptifs (« — domicile ou nul », « (1) »…)
 * et normalise les marchés (1X2 : V1, Double chance : 1X, Total : Plus de (1.5),
 * BTTS : Oui, 1re MT : V1, Handicap : -4.5).
 */

const stripAccents = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const cleanDashes = (value) =>
  String(value || '')
    .replace(/\s+[—–]\s+.*$/, '')
    .replace(/\s+-\s+(?=(domicile|exterieur|extérieur|victoire|nul|pas de|match|equipe|équipe|buts?|points?|jeux|sets?)\b).*$/i, '')
    .trim()

/** Nom court et stable du marché. */
export function shortMarketName(market = '') {
  const raw = String(market || '').trim()
  const n = stripAccents(raw)
  if (!raw) return 'Marché'
  // Règles « Marché -> pari » de la Stratégie : le marché passe avant le pari,
  // sinon « Tirs cadrés -> 1X2 » se lirait comme la victoire de l'équipe.
  if (/^(touches|fautes|corners)\s*->/.test(n)) return raw.split('->')[0].trim()
  if (/^tirs cadres\s*->/.test(n)) return 'Tirs cadrés'
  if (/^degagements? de but\s*->/.test(n)) return 'Dégagements'
  if (/but dans chaque mi-temps/.test(n)) return 'But dans chaque MT'
  if (/match nul dans au moins une mi-temps/.test(n)) return 'Nul dans une MT'
  if (/^2(e|eme|nde?)\s+mi-temps/.test(n)) return '2e MT'
  if (/^1(re|ere)\s+mi-temps\s*->/.test(n)) return '1re MT'
  if (/score dans chaque|mi-temps.*[<>=]/.test(n)) return 'Score mi-temps'
  if (/1re|premiere|mi-temps|half/.test(n)) return '1re MT'
  if (/double chance/.test(n)) return 'Double chance'
  if (/btts|deux equipes|les deux equipes|les deux marquent/.test(n)) return 'BTTS'
  if (/handicap|spread|puck/.test(n)) return 'Handicap'
  if (/total|over\/under|plus de|moins de/.test(n)) return 'Total'
  if (/1n2|1x2|resultat|vainqueur|winner|moneyline|issue/.test(n)) return '1X2'
  if (/touches/.test(n)) return 'Touches'
  if (/tirs/.test(n)) return 'Tirs cadrés'
  if (/degagement|degage/.test(n)) return 'Dégagements'
  if (/fautes?/.test(n)) return 'Fautes'
  if (/corners?/.test(n)) return 'Corners'
  if (/cartons?/.test(n)) return 'Cartons'
  return raw
}

const same = (a, b) => stripAccents(a).replace(/[^a-z0-9]+/g, ' ').trim() === stripAccents(b).replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Sélection courte : V1 / X / V2, 1X / 12 / X2, Plus de (1.5), Oui/Non, etc.
 * `home`/`away` servent à convertir « Victoire Arsenal » en V1.
 */
export function shortSelection({ market = '', selection = '', home = '', away = '' } = {}) {
  let value = cleanDashes(selection)
  if (!value) return '—'
  const n = stripAccents(value)
  const m = stripAccents(`${market} ${value}`)
  const h = stripAccents(home)
  const a = stripAccents(away)

  // Double chance : 1X / 12 / X2
  if (/double chance/.test(m) || /\b(1x|12|x2)\b/.test(n)) {
    if (/\b1x\b/.test(n) || /domicile ou nul/.test(n)) return '1X'
    if (/\b12\b/.test(n) || /pas de nul/.test(n)) return '12'
    if (/\bx2\b/.test(n) || /exterieur ou nul/.test(n)) return 'X2'
  }

  // BTTS : Oui / Non
  if (/btts|deux equipes|les deux equipes|les deux marquent/.test(m)) {
    return /non|ne marque|no\b/.test(n) ? 'Non' : 'Oui'
  }

  // Total : Plus de (1.5) / Moins de (2.5)
  if (/total|over\/under|plus de|moins de/.test(m) && !/handicap|spread|puck/.test(m)) {
    const line = value.match(/(\d+(?:[.,]\d+)?)/)?.[1]?.replace(',', '.')
    if (line) return `${/moins|under|-/.test(n) && !/plus|over|\+/.test(n) ? 'Moins de' : 'Plus de'} (${line})`
  }

  // Handicap : conserver la ligne signée.
  if (/handicap|spread|puck/.test(m)) {
    const line = value.match(/([+-]?\d+(?:[.,]\d+)?)/)?.[1]?.replace(',', '.')
    if (line) return line
  }

  // 1X2 / 1re MT / Vainqueur : V1, X, V2
  if (/1n2|1x2|vainqueur|winner|moneyline|1re|mi-temps|half|victoire|\b(v1|v2|nul|draw)\b/.test(m) || /^[12x]$/.test(n)) {
    if (/^(v1|1)$/.test(n)) return 'V1'
    if (/^(v2|2)$/.test(n)) return 'V2'
    if (/^(x|n|nul|draw)$/.test(n)) return 'X'
    if (/\b1x\b/.test(n) && !/double chance/.test(m)) return '1X'
    if (/\b12\b/.test(n)) return '12'
    if (/\bx2\b/.test(n)) return 'X2'
    if (h && (n.includes(h) || n.includes(`victoire ${h}`)) && !/nul|draw/.test(n)) return 'V1'
    if (a && n.includes(a) && !/nul|draw/.test(n)) return 'V2'
    if (/nul|draw/.test(n)) return 'X'
    if (/domicile|home|equipe 1/.test(n)) return 'V1'
    if (/exterieur|away|equipe 2/.test(n)) return 'V2'
  }

  // Nettoyage générique : retire les parenthèses explicatives contenant des
  // lettres, puis les suffixes après tiret.
  value = value
    .replace(/\s*\([^)]*[A-Za-zÀ-ÿ][^)]*\)\s*/g, ' ')
    .replace(/\s+[—–]\s+.*$/, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return value || selection || '—'
}

/** Ligne complète prête à afficher : « Marché : Sélection courte ». */
export function shortMarketLine({ market = '', selection = '', home = '', away = '' } = {}) {
  return `${shortMarketName(market)} : ${shortSelection({ market, selection, home, away })}`
}

export { same as sameLabel }

/** Anciens noms de produits (archives, historique) → noms Kôrô Kalkul. */
const PRODUCT_RENAMES = {
  'SAFE DUO': 'Duo Kôrô',
  'ÉQUILIBRE TRIO': 'Trio Kôrô',
  'VALUE PICK': 'Pari Valeur',
  'LA MONTANTE': 'Dôni Dôni',
  "L'ESCALIER": 'Dôni Dôni',
  // combinés historiques encore présents dans les archives
  'ULTRA SAFE': 'PRUDENT',
  SAFE: 'SOLIDE',
  EQUILIBRE: 'ÉQUILIBRÉ',
  AGRESSIF: 'AUDACIEUX',
  'DAILY COMBO': 'COMBINÉ DU JOUR',
  'COMBINE IA': 'COMBINÉ IA',
  'COUPON FUN': 'COUPON PLAISIR',
}

/** Libellé d'un combiné tel qu'affiché : traduit les anciens noms, laisse les autres intacts. */
export function displayLabel(label) {
  if (label == null) return ''
  const text = String(label)
  return PRODUCT_RENAMES[text.trim().toUpperCase()] || text
}

/**
 * Noms d'équipes : la source statistique (football-data.co.uk) abrège les noms
 * (« Man City », « Ath Madrid »). Ici : nom affiché + autres écritures connues.
 */
const TEAMS = {
  // Angleterre
  'Man City': ['Manchester City'],
  'Man United': ['Manchester United'],
  "Nott'm Forest": ['Nottingham Forest'],
  Brighton: ['Brighton', 'Brighton & Hove Albion'],
  Wolves: ['Wolverhampton', 'Wolverhampton Wanderers'],
  QPR: ['QPR', 'Queens Park Rangers'],
  'West Brom': ['West Brom', 'West Bromwich Albion'],
  // Allemagne
  'Bayern Munich': ['Bayern Munich', 'Bayern München'],
  'Ein Frankfurt': ['Eintracht Francfort', 'Eintracht Frankfurt'],
  'FC Koln': ['Cologne', 'Köln', 'FC Cologne'],
  "M'gladbach": ['Mönchengladbach', 'Borussia Mönchengladbach'],
  Dortmund: ['Dortmund', 'Borussia Dortmund'],
  Hamburg: ['Hambourg', 'Hamburger SV', 'Hamburg SV'],
  Leverkusen: ['Leverkusen', 'Bayer Leverkusen'],
  // Italie
  Inter: ['Inter Milan', 'Internazionale', 'Internazionale Milano'],
  Milan: ['AC Milan'],
  Verona: ['Hellas Vérone', 'Hellas Verona'],
  // Espagne
  'Ath Bilbao': ['Athletic Bilbao', 'Athletic Club'],
  'Ath Madrid': ['Atlético Madrid', 'Atlético de Madrid', 'Club Atlético de Madrid'],
  Alaves: ['Alavés', 'Deportivo Alavés'],
  Barcelona: ['FC Barcelone', 'Barcelona'],
  Betis: ['Real Betis', 'Real Betis Balompié'],
  Celta: ['Celta Vigo', 'Celta de Vigo'],
  Espanol: ['Espanyol', 'RCD Espanyol de Barcelona'],
  'La Coruna': ['La Corogne', 'Deportivo La Coruña'],
  Malaga: ['Málaga'],
  Santander: ['Racing Santander', 'Real Racing Club de Santander'],
  Sociedad: ['Real Sociedad', 'Real Sociedad de Fútbol'],
  Vallecano: ['Rayo Vallecano', 'Rayo Vallecano de Madrid'],
  // France
  'Paris SG': ['Paris SG', 'Paris Saint-Germain', 'PSG'],
  Lyon: ['Lyon', 'Olympique Lyonnais'],
  Marseille: ['Marseille', 'Olympique de Marseille'],
  Brest: ['Brest', 'Stade Brestois', 'Stade Brestois 29'],
  Rennes: ['Rennes', 'Stade Rennais'],
  'St Etienne': ['Saint-Étienne', 'AS Saint-Étienne'],
  // Pays-Bas
  'Den Haag': ['ADO La Haye', 'ADO Den Haag'],
  'For Sittard': ['Fortuna Sittard'],
  Nijmegen: ['NEC Nimègue', 'NEC', 'NEC Nijmegen'],
  'AZ Alkmaar': ['AZ Alkmaar', 'AZ'],
  'PSV Eindhoven': ['PSV Eindhoven', 'PSV'],
  Zwolle: ['PEC Zwolle'],
  // Belgique
  'Club Brugge': ['Club Bruges', 'Club Brugge KV', 'Club Brugge'],
  'Cercle Brugge': ['Cercle Bruges', 'Cercle Brugge KSV'],
  'St. Gilloise': ['Union Saint-Gilloise', 'Union St.-Gilloise', 'Union SG'],
  'St Truiden': ['Saint-Trond', 'Sint-Truidense', 'Sint-Truiden'],
  'Oud-Heverlee Leuven': ['OH Louvain', 'OH Leuven', 'Oud-Heverlee Leuven'],
  Standard: ['Standard de Liège', 'Standard Liege'],
  Waregem: ['Zulte Waregem', 'SV Zulte Waregem'],
  'RAAL La Louviere': ['La Louvière', 'RAAL La Louvière'],
  Gent: ['La Gantoise', 'KAA Gent', 'Gent'],
  Antwerp: ['Antwerp', 'Royal Antwerp'],
  // Portugal
  'Academico Viseu': ['Académico Viseu', 'Académico de Viseu'],
  Benfica: ['Benfica', 'Sport Lisboa e Benfica', 'SL Benfica'],
  Estrela: ['Estrela Amadora', 'Estrela da Amadora', 'CF Estrela da Amadora'],
  Famalicao: ['Famalicão'],
  Guimaraes: ['Vitória Guimarães', 'Vitória de Guimaraes', 'Vitória SC'],
  Maritimo: ['Marítimo'],
  Nacional: ['Nacional', 'CD Nacional', 'C.D. Nacional'],
  'Sp Braga': ['Braga', 'Sporting Clube de Braga', 'SC Braga'],
  'Sp Lisbon': ['Sporting', 'Sporting CP', 'Sporting Clube de Portugal'],
  // Turquie
  Besiktas: ['Beşiktaş'],
  Buyuksehyr: ['Başakşehir', 'Istanbul Basaksehir', 'İstanbul Başakşehir'],
  Corum: ['Çorum FK', 'Corum FK'],
  Erzurumspor: ['Erzurumspor', 'Erzurum BB', 'Erzurumspor FK'],
  Fenerbahce: ['Fenerbahçe'],
  Genclerbirligi: ['Gençlerbirliği'],
  Goztep: ['Göztepe'],
  Kasimpasa: ['Kasımpaşa'],
  Rizespor: ['Rizespor', 'Çaykur Rizespor'],
  Amedspor: ['Amedspor', 'Amed SK', 'Amed SFK'],
  // Écosse
  Hearts: ['Hearts', 'Heart of Midlothian'],
  // Grèce
  AEK: ['AEK Athènes', 'AEK Athens'],
  Aris: ['Aris Salonique', 'Aris Thessaloniki', 'Aris'],
  Olympiakos: ['Olympiakos', 'Olympiacos'],
  PAOK: ['PAOK', 'PAOK Salonika', 'PAOK Thessaloniki'],
  'OFI Crete': ['OFI Crète', 'OFI Crete'],
}

/** Nom complet affiché aux lecteurs. */
export const teamLabel = (name) => TEAMS[name]?.[0] || name

const GENERIC =
  /\b(fc|afc|cf|ac|sc|as|ss|us|ssc|acf|cfc|bc|cd|ca|ud|gd|cs|rc|rcd|sv|fsv|vfb|vfl|tsg|sbv|aj|es|og[cn]|osc|sco|fk|sk|bk|kv|ksv|krc|kvc|royal|club|calcio|\d+)\b/g

export function teamKey(name) {
  const plain = String(name || '')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return plain.replace(GENERIC, ' ').replace(/\s+/g, ' ').trim() || plain
}

const CANONICAL = new Map(
  Object.entries(TEAMS).flatMap(([team, labels]) => [team, ...labels].map((label) => [teamKey(label), teamKey(team)])),
)
/** Clé unique d'un club malgré ses écritures (« Internazionale » = « Inter Milan »). */
export const canonicalTeamKey = (name) => CANONICAL.get(teamKey(name)) || null

/** Réserves, jeunes, féminines : ce ne sont pas les équipes de nos statistiques. */
const OTHER_SQUAD = /\b(u\s?\d{2}|ii|b|women|féminines?|femenino|ladies|youth|reserves?)\b/i

/** Retrouve l'équipe de la source statistique ; null si le doute subsiste. */
export function resolveTeam(name, teams = []) {
  // « Willem II » est un vrai nom de club, pas une réserve.
  if (!name || OTHER_SQUAD.test(String(name).replace(/willem ii/i, 'willem'))) return null
  const key = teamKey(name)
  const exact = teams.find((team) => [team, ...(TEAMS[team] || [])].some((label) => teamKey(label) === key))
  if (exact) return exact
  // « Leeds United » → « Leeds » : tous les mots du nom court doivent y être.
  const words = new Set(key.split(' '))
  const partial = teams
    .filter((team) => teamKey(team).split(' ').every((word) => words.has(word)))
    .sort((a, b) => teamKey(b).length - teamKey(a).length)
  if (!partial.length) return null
  return partial.length > 1 && teamKey(partial[0]).length === teamKey(partial[1]).length ? null : partial[0]
}

/** Championnat dont les deux équipes font partie. */
export function resolveFixture(home, away, leagues = []) {
  for (const league of leagues) {
    const h = resolveTeam(home, league.teams)
    const a = resolveTeam(away, league.teams)
    if (h && a && h !== a) return { league: league.id, home: h, away: a }
  }
  return null
}

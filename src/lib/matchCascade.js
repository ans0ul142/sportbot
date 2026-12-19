/**
 * Cascade de sélection de match pour l'Analyse :
 * Continent / Zone → Compétition → Domicile ↔ Extérieur → match réel.
 * Module pur, testable sans DOM ni réseau.
 */
import { leagueById, leaguesBySport } from '../data/leagues.js'

export const CONTINENT_ALL = 'Tous les continents'

export const CONTINENTS = [
  'Afrique',
  'Europe',
  'Amériques',
  'Asie',
  'Océanie',
  'International',
]

const normalize = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/* ------------------------------------------------------ classification zone */

const INTERNATIONAL_PATTERNS = [
  /world cup/,
  /coupe du monde/,
  /\bcan\b/,
  /\bafcon\b/,
  /\beuro\b/,
  /\beuropa\b/,
  /copa/,
  /nations league/,
  /champions league/,
  /champions hockey league/,
  /ligue des champions/,
  /ligue europa/,
  /conference league/,
  /caf champions/,
  /caf confederation/,
  /champions confederation/,
  /afc champions/,
  /libertadores/,
  /sudamericana/,
  /\batp\b/,
  /\bwta\b/,
  /davis cup/,
  /coupe davis/,
  /olympics|olympic/,
  /international/,
  /friendly|amical/,
  /grand chelem/,
  /roland garros/,
  /wimbledon/,
  /us open/,
  /australian open/,
  /united cup/,
  /atp finals|wta finals/,
  /euroligue|euroleague/,
  /\bcev\b/,
  /\bufa\b|\buefa\b|\bfifa\b|\bcaf\b|\bafc\b/,
  /world championship/,
]

const AFRICA_COUNTRIES = [
  'afrique du sud', 'south africa', 'algerie', 'algeria', 'angola', 'benin', 'botswana',
  'burkina faso', 'burundi', 'cameroun', 'cameroon', 'cap vert', 'cape verde',
  'centrafrique', 'central african republic', 'comores', 'comoros', 'congo',
  'rd congo', 'drc', 'dr congo', 'democratic republic of the congo', 'cote d ivoire',
  'cote divoire', 'ivory coast', 'djibouti', 'egypte', 'egypt', 'erythree', 'eritrea',
  'eswatini', 'swaziland', 'ethiopie', 'ethiopia', 'gabon', 'gambie', 'gambia', 'ghana',
  'guinee', 'guinea', 'guinee bissau', 'guinea bissau', 'guinee equatoriale',
  'equatorial guinea', 'kenya', 'lesotho', 'liberia', 'libye', 'libya', 'madagascar',
  'malawi', 'mali', 'maroc', 'morocco', 'maurice', 'mauritius', 'mauritanie', 'mauritania',
  'mozambique', 'namibie', 'namibia', 'niger', 'nigeria', 'ouganda', 'uganda', 'rwanda',
  'sao tome', 'senegal', 'seychelles', 'sierra leone', 'somalie', 'somalia', 'soudan',
  'sudan', 'soudan du sud', 'south sudan', 'tanzanie', 'tanzania', 'tchad', 'chad',
  'togo', 'tunisie', 'tunisia', 'zambie', 'zambia', 'zimbabwe', 'africa', 'afrique',
]

const EUROPE_COUNTRIES = [
  'france', 'belgique', 'belgium', 'suisse', 'switzerland', 'angleterre', 'england',
  'espagne', 'spain', 'italie', 'italy', 'allemagne', 'germany', 'portugal', 'pays bas',
  'netherlands', 'holland', 'ecosse', 'scotland', 'irlande', 'ireland', 'pays de galles',
  'wales', 'autriche', 'austria', 'grece', 'greece', 'turquie', 'turkey', 'russie', 'russia',
  'ukraine', 'pologne', 'poland', 'suede', 'sweden', 'norvege', 'norway', 'danemark',
  'denmark', 'finlande', 'finland', 'croatie', 'croatia', 'serbie', 'serbia', 'roumanie',
  'romania', 'bulgarie', 'bulgaria', 'hongrie', 'hungary', 'tchequie', 'czech republic',
  'czechia', 'slovaquie', 'slovakia', 'slovenie', 'slovenia', 'bosnie', 'bosnia',
  'albanie', 'albania', 'macedoine', 'north macedonia', 'montenegro', 'chypre', 'cyprus',
  'malte', 'malta', 'islande', 'iceland', 'luxembourg', 'lettonie', 'latvia', 'lituanie',
  'lithuania', 'estonie', 'estonia', 'moldavie', 'moldova', 'georgie', 'georgia',
  'armenie', 'armenia', 'azerbaidjan', 'azerbaijan', 'bielorussie', 'belarus', 'europe',
  'european union',
]

const AMERICAS_COUNTRIES = [
  'etats unis', 'etatsunis', 'united states', 'usa', 'u s a', 'canada', 'mexique', 'mexico',
  'bresil', 'brazil', 'argentine', 'argentina', 'chili', 'chile', 'colombie', 'colombia',
  'uruguay', 'paraguay', 'perou', 'peru', 'equateur', 'ecuador', 'bolivie', 'bolivia',
  'venezuela', 'panama', 'costa rica', 'honduras', 'guatemala', 'salvador', 'el salvador',
  'nicaragua', 'jamaique', 'jamaica', 'haiti', 'republique dominicaine',
  'dominican republic', 'cuba', 'trinite', 'trinidad', 'amerique du nord',
  'north america', 'amerique du sud', 'south america', 'ameriques', 'americas', 'latam',
]

const ASIA_COUNTRIES = [
  'japon', 'japan', 'coree du sud', 'south korea', 'korea republic', 'coree du nord',
  'north korea', 'chine', 'china', 'arabie saoudite', 'saudi arabia', 'emirats arabes unis',
  'united arab emirates', 'uae', 'qatar', 'koweit', 'kuwait', 'iran', 'irak', 'iraq',
  'syrie', 'syria', 'jordanie', 'jordan', 'liban', 'lebanon', 'israel', 'palestine',
  'bahrein', 'bahrain', 'oman', 'yemen', 'inde', 'india', 'indonesie', 'indonesia',
  'malaisie', 'malaysia', 'singapour', 'singapore', 'thailande', 'thailand', 'vietnam',
  'philippines', 'ouzbekistan', 'uzbekistan', 'tadjikistan', 'tajikistan',
  'turkmenistan', 'kirghizistan', 'kyrgyzstan', 'asie', 'asia', 'asie centrale',
]

const OCEANIA_COUNTRIES = [
  'australie', 'australia', 'nouvelle zelande', 'new zealand', 'fidji', 'fiji',
  'papouasie', 'papua new guinea', 'iles salomon', 'solomon islands', 'vanuatu',
  'samoa', 'tonga', 'nouvelle caledonie', 'new caledonia', 'tahiti', 'oceanie', 'oceania',
]

const COUNTRY_CONTINENT = new Map()
for (const country of AFRICA_COUNTRIES) COUNTRY_CONTINENT.set(normalize(country), 'Afrique')
for (const country of EUROPE_COUNTRIES) COUNTRY_CONTINENT.set(normalize(country), 'Europe')
for (const country of AMERICAS_COUNTRIES) COUNTRY_CONTINENT.set(normalize(country), 'Amériques')
for (const country of ASIA_COUNTRIES) COUNTRY_CONTINENT.set(normalize(country), 'Asie')
for (const country of OCEANIA_COUNTRIES) COUNTRY_CONTINENT.set(normalize(country), 'Océanie')

const DOMESTIC_LEAGUE_CONTINENTS = [
  // Afrique
  [/ligue 1 cote d ivoire|ligue 1 cameroun|ligue 1 algerie|ligue 1 tunisie|botola|egyptian premier|south african premier|nigeria premier|ligue 1 maroc/, 'Afrique'],
  // Amériques
  [/brasileirao|brasileir|liga profesional|liga mx|mls|major league soccer|nba|nhl|mlb|nfl|primera division argentine|chilean|colombian/, 'Amériques'],
  // Asie
  [/j1 league|j league|k league|saudi pro league|afc champions|chinese super|indian super|thai league|v league|ligue 1 qatar|uae pro league/, 'Asie'],
  // Océanie
  [/a league|a-league|new zealand football|national premier leagues|fiji|vanuatu/, 'Océanie'],
  // Europe (championnats nationaux)
  [/premier league|championship|la liga|serie a|bundesliga|ligue 1|ligue 2|eredivisie|primeira liga|super lig|pro league|scottish premiership|ekstraklasa|allsvenskan|eliteserien|superliga|ligue magnus|nationalliga|austrian bundesliga|swiss super league/, 'Europe'],
]

const LEAGUE_CODE_CONTINENTS = [
  [/\b(eng|gbr|sco|wal|irl)\b/, 'Europe'],
  [/\b(esp|ita|ger|fra|ned|por|bel|sui|aut|gre|tur|rus|ukr|pol|swe|nor|den|fin|cro|srb|rou|bul|hun|cze|svk|svn|bos|alb|mkd|mne|cyp|mlt|isl|lux|lva|ltu|est|mda|geo|arm|aze|blr)\b/, 'Europe'],
  [/\b(civ|cmr|alg|tun|mar|egy|rsa|nga|gha|sen|mli|bfa|gui|tog|ben|nig|ken|uga|tan|zam|zim|moz|ang|nam|bot|gab|cgo|cod|rwa|bur|eth|sdn|ssd|mri|mad|lib|sle|lbr|gam|gnb|eqg|cpv|com|dji|eri|som|les|esw|maw)\b/, 'Afrique'],
  [/\b(usa|can|mex|bra|arg|chi|col|uru|par|per|ecu|bol|ven|pan|crc|hon|slv|nic|jam|hai|dom|cub|tri)\b/, 'Amériques'],
  [/\b(jpn|kor|chn|ksa|uae|qat|kuw|irn|irq|syr|jor|lib|isr|ple|bhr|oma|yem|ind|idn|mas|sin|tha|vie|phi|uzb|tjk|tkm|kgz)\b/, 'Asie'],
  [/\b(aus|nzl|fij|png|sol|van|sam|tga|ncl|tah)\b/, 'Océanie'],
]

export function resolveCountryContinent(country) {
  const key = normalize(country)
  if (!key) return null
  if (/^(international|monde|world)$/.test(key)) return 'International'
  if (key === 'europe' || key === 'european union') return 'Europe'
  if (key === 'afrique' || key === 'africa') return 'Afrique'
  if (key === 'ameriques' || key === 'americas' || key === 'latam') return 'Amériques'
  if (key === 'asie' || key === 'asia') return 'Asie'
  if (key === 'oceanie' || key === 'oceania') return 'Océanie'
  if (COUNTRY_CONTINENT.has(key)) return COUNTRY_CONTINENT.get(key)
  // Tolérance : « Afrique du Sud », « Amérique du Nord », etc.
  for (const [name, continent] of COUNTRY_CONTINENT) {
    if (key.includes(name) || name.includes(key)) return continent
  }
  return null
}

function resolveLeagueCodeContinent(leagueId) {
  const code = normalize(leagueId)
  if (!code) return null
  // Les identifiants ESPN contiennent le code pays : espn-football-soccer-eng-1.
  for (const [pattern, continent] of LEAGUE_CODE_CONTINENTS) {
    if (pattern.test(code)) return continent
  }
  return null
}

/** International d'abord, puis pays, puis nom de ligue, puis code de ligue. */
export function resolveContinent(matchOrLeague) {
  if (!matchOrLeague) return 'International'
  const source =
    typeof matchOrLeague === 'string' ? { leagueName: matchOrLeague } : matchOrLeague
  const known = source.leagueId ? leagueById(source.leagueId) : null
  const leagueName = normalize(
    [
      source.leagueName,
      source.competition,
      source.league,
      source.name,
      source.title,
      known?.name,
    ]
      .filter(Boolean)
      .join(' '),
  )
  const leagueId = normalize(source.leagueId || source.league_id || known?.id || '')
  const combined = normalize(`${leagueName} ${leagueId}`)

  if (INTERNATIONAL_PATTERNS.some((pattern) => pattern.test(combined))) {
    return 'International'
  }

  const fromCountry =
    resolveCountryContinent(source.country) ||
    resolveCountryContinent(source.leagueCountry) ||
    resolveCountryContinent(known?.country)
  if (fromCountry) return fromCountry

  for (const [pattern, continent] of DOMESTIC_LEAGUE_CONTINENTS) {
    if (pattern.test(leagueName)) return continent
  }

  const fromCode = resolveLeagueCodeContinent(leagueId)
  if (fromCode) return fromCode

  return 'International'
}

/* -------------------------------------------------------- cascade de matchs */

const sameTeam = (a, b) => normalize(a) === normalize(b)

const uniqueTeams = (teams) => {
  const seen = new Set()
  const result = []
  for (const team of teams) {
    if (!team) continue
    const key = normalize(team)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(team)
  }
  return result
}

const option = (team, group) => ({
  value: team,
  id: team,
  label: team,
  team,
  group,
})

const buildGroupedOptions = (preferred, preferredLabel, other, otherLabel) => {
  const groups = []
  if (preferred.length) {
    groups.push({
      label: preferredLabel,
      options: preferred.map((team) => option(team, preferredLabel)),
    })
  }
  if (other.length) {
    groups.push({
      label: otherLabel,
      options: other.map((team) => option(team, otherLabel)),
    })
  }
  return {
    groups,
    options: groups.flatMap((group) => group.options),
  }
}

const matchCompetition = (match) =>
  match?.leagueName || match?.competition || match?.league || ''

const matchContinent = (match) => resolveContinent(match)

/**
 * Options de la cascade Continent → Compétition → Domicile ↔ Extérieur.
 */
export function buildCascadeOptions(
  matches = [],
  sport = 'football',
  continent = CONTINENT_ALL,
  competition = '',
  homeTeam = '',
  awayTeam = '',
) {
  const allMatches = Array.isArray(matches) ? matches : []
  const sportMatches = allMatches.filter(
    (match) => match && (!sport || !match.sport || match.sport === sport),
  )

  const availableContinents = new Set(sportMatches.map(matchContinent))
  const continents = [
    CONTINENT_ALL,
    ...CONTINENTS.filter((item) => availableContinents.has(item)),
  ]

  // Compétitions : matchs chargés + catalogue local src/data/leagues.js.
  const competitionContinents = new Map()
  for (const match of sportMatches) {
    const name = matchCompetition(match)
    if (name) competitionContinents.set(name, matchContinent(match))
  }
  for (const league of leaguesBySport(sport)) {
    if (!league?.name || competitionContinents.has(league.name)) continue
    competitionContinents.set(league.name, resolveContinent(league))
  }

  const selectedContinent = continent || CONTINENT_ALL
  const competitions = [...competitionContinents.entries()]
    .filter(([, zone]) => selectedContinent === CONTINENT_ALL || zone === selectedContinent)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b, 'fr'))

  const competitionName = String(competition || '')
  const allCompetitions =
    !competitionName || competitionName === 'Autre' || competitionName === CONTINENT_ALL
  const competitionMatches = sportMatches.filter((match) => {
    if (selectedContinent !== CONTINENT_ALL && matchContinent(match) !== selectedContinent) {
      return false
    }
    if (allCompetitions) return true
    return matchCompetition(match) === competitionName
  })

  const allTeams = uniqueTeams(
    competitionMatches.flatMap((match) => [match.home, match.away]),
  )
  const homeTeams = uniqueTeams(competitionMatches.map((match) => match.home))
  const awayTeams = uniqueTeams(competitionMatches.map((match) => match.away))

  const homeSelected = Boolean(homeTeam)
  const awaySelected = Boolean(awayTeam)

  /* ---- Domicile : priorité aux équipes qui reçoivent awayTeam ---- */
  let home
  if (awaySelected) {
    const preferredHome = uniqueTeams(
      competitionMatches
        .filter((match) => sameTeam(match.away, awayTeam))
        .map((match) => match.home),
    )
    const preferredKeys = new Set(preferredHome.map(normalize))
    const otherHome = allTeams.filter(
      (team) => !sameTeam(team, awayTeam) && !preferredKeys.has(normalize(team)),
    )
    home = buildGroupedOptions(
      preferredHome,
      `Matchs programmés face à ${awayTeam}`,
      otherHome,
      'Autres équipes de la compétition',
    )
  } else {
    const homeKeys = new Set(homeTeams.map(normalize))
    const otherHome = allTeams.filter((team) => !homeKeys.has(normalize(team)))
    home = buildGroupedOptions(
      homeTeams,
      'Équipes jouant à domicile',
      otherHome,
      'Toutes les équipes de la compétition',
    )
  }

  /* ---- Extérieur : priorité aux adversaires programmés contre homeTeam ---- */
  let away
  if (homeSelected) {
    const preferredAway = uniqueTeams(
      competitionMatches
        .filter((match) => sameTeam(match.home, homeTeam))
        .map((match) => match.away),
    )
    const preferredKeys = new Set(preferredAway.map(normalize))
    const otherAway = allTeams.filter(
      (team) => !sameTeam(team, homeTeam) && !preferredKeys.has(normalize(team)),
    )
    away = buildGroupedOptions(
      preferredAway,
      `Matchs programmés contre ${homeTeam}`,
      otherAway,
      'Autres équipes de la compétition',
    )
  } else {
    const awayKeys = new Set(awayTeams.map(normalize))
    const otherAway = allTeams.filter((team) => !awayKeys.has(normalize(team)))
    away = buildGroupedOptions(
      awayTeams,
      "Équipes jouant à l'extérieur",
      otherAway,
      'Toutes les équipes de la compétition',
    )
  }

  const matchedFixture =
    homeSelected && awaySelected
      ? competitionMatches.find(
          (match) => sameTeam(match.home, homeTeam) && sameTeam(match.away, awayTeam),
        ) || null
      : null

  return {
    continent: selectedContinent,
    continents,
    competitions,
    competitionMatches,
    homeOptions: home.options,
    homeGroups: home.groups,
    homeOptionValues: home.options.map((item) => item.value),
    homeTeams,
    awayOptions: away.options,
    awayGroups: away.groups,
    awayOptionValues: away.options.map((item) => item.value),
    awayTeams,
    matchedFixture,
  }
}

export default buildCascadeOptions

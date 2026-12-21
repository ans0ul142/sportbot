/**
 * Vérifie le modèle de données multi-sport : sports déclarés, marchés valides,
 * combinés cohérents (cote totale = produit des cotes) et références intactes.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { SPORTS, SPORT_IDS, DEFAULT_SPORT, sportById } from '../src/data/sports.js'
import { matches, matchById, matchesBySport, marketsBySport } from '../src/data/matches.js'
import { combos, combosBySport, comboById } from '../src/data/combos.js'
import { leagues, leagueById, leaguesBySport } from '../src/data/leagues.js'
import { articles } from '../src/data/articles.js'

const EXPECTED = ['football', 'basketball', 'volleyball', 'tennis', 'hockey']

test('les 5 sports sont déclarés avec leurs marchés', () => {
  assert.deepEqual(SPORT_IDS, EXPECTED)
  assert.equal(DEFAULT_SPORT, 'football')

  for (const sport of SPORTS) {
    assert.ok(sport.name && sport.emoji, `identité incomplète : ${sport.id}`)
    assert.ok(sport.markets.length >= 5, `${sport.id} : trop peu de marchés`)
    assert.ok(sport.markets.every((m) => m.key && m.label && m.kind))

    const kinds = new Set(sport.markets.map((m) => m.kind))
    for (const kind of ['winner', 'handicap', 'total', 'exact', 'period']) {
      assert.ok(kinds.has(kind), `${sport.id} : marché "${kind}" manquant`)
    }
  }
})

test('chaque compétition est rattachée à un sport connu', () => {
  for (const league of leagues) {
    assert.ok(sportById(league.sport), `${league.id} : sport inconnu (${league.sport})`)
    assert.ok(league.name && league.emoji)
  }
  for (const id of SPORT_IDS) {
    assert.ok(leaguesBySport(id).length >= 3, `${id} : moins de 3 compétitions`)
  }
})

test('les matchs respectent le contrat de données', () => {
  const ids = new Set()
  for (const match of matches) {
    assert.ok(!ids.has(match.id), `id de match dupliqué : ${match.id}`)
    ids.add(match.id)

    assert.ok(sportById(match.sport), `${match.id} : sport inconnu`)
    assert.ok(leagueById(match.leagueId), `${match.id} : compétition inconnue (${match.leagueId})`)
    assert.equal(leagueById(match.leagueId).sport, match.sport, `${match.id} : sport/compétition incohérents`)
    assert.ok(match.home && match.away)
    assert.ok(['upcoming', 'live', 'finished'].includes(match.status))

    if (match.sport === 'football') {
      assert.ok(match.odds?.home > 1, `${match.id} : cotes 1X2 manquantes`)
    }

    assert.ok(Array.isArray(match.markets) && match.markets.length >= 3, `${match.id} : marchés absents`)
    for (const market of match.markets) {
      assert.ok(market.market && market.selection, `${match.id} : marché incomplet`)
      assert.ok(market.odds > 1, `${match.id} : cote invalide (${market.odds})`)
      assert.ok(
        market.probability > 0 && market.probability < 1,
        `${match.id} : probabilité invalide (${market.probability})`,
      )
    }
  }

  for (const id of SPORT_IDS) {
    assert.ok(matchesBySport(id).length >= 5, `${id} : moins de 5 matchs`)
    assert.ok(marketsBySport(id).length >= 4, `${id} : moins de 4 marchés exploitables`)
  }
})

test('les combinés statiques legacy par sport restent cohérents (sans MyCombi)', () => {
  for (const id of SPORT_IDS) {
    const list = combosBySport(id)
    assert.equal(list.length, 8, `${id} : ${list.length} combinés legacy au lieu de 8`)
    const keys = list.map((c) => c.styleKey)
    assert.ok(keys.includes('ultra-safe') && keys.includes('safe'))
    assert.ok(!keys.includes('mycombi'), 'MyCombi doit avoir disparu')
  }
  assert.equal(combos.length, SPORT_IDS.length * 8)
  assert.equal(new Set(combos.map((c) => c.id)).size, combos.length, 'identifiants de combinés dupliqués')
})

test('chaque combiné est cohérent et jouable', () => {
  for (const combo of combos) {
    assert.ok(SPORT_IDS.includes(combo.sport), `${combo.id} : sport manquant`)
    assert.ok(combo.picks.length > 0, `${combo.id} : aucune sélection`)
    assert.ok(combo.picks.length <= 5, `${combo.id} : trop de sélections`)

    const usedMatches = new Set()
    for (const pick of combo.picks) {
      const match = matchById(pick.matchId)
      assert.ok(match, `${combo.id} : match introuvable (${pick.matchId})`)
      assert.equal(match.sport, combo.sport, `${combo.id} : sélection d'un autre sport`)
      assert.ok(!usedMatches.has(pick.matchId), `${combo.id} : deux paris sur le même match`)
      usedMatches.add(pick.matchId)

      assert.ok(pick.odds > 1, `${combo.id} : cote invalide`)
      assert.ok(pick.confidence >= 0 && pick.confidence <= 100, `${combo.id} : confiance invalide`)
      assert.ok(pick.market && pick.selection)
    }

    const product = Number(combo.picks.reduce((acc, p) => acc * p.odds, 1).toFixed(2))
    assert.equal(combo.totalOdds, product, `${combo.id} : cote totale incohérente`)

    const average = Math.round(
      combo.picks.reduce((acc, p) => acc + p.confidence, 0) / combo.picks.length,
    )
    assert.equal(combo.confidence, average, `${combo.id} : confiance incohérente`)

    assert.ok(combo.stake > 0)
    assert.ok(['won', 'pending'].includes(combo.status))
  }
})

test('les identifiants historiques du football restent accessibles', () => {
  for (const id of ['ultra-safe', 'safe', 'equilibre', 'agressif', 'daily-combo', 'coupon-fun', 'buts-match']) {
    const combo = comboById(id)
    assert.ok(combo, `combiné football introuvable : ${id}`)
    assert.equal(combo.sport, 'football')
  }
})

test('la génération des combinés est déterministe', () => {
  for (const id of ['basketball', 'volleyball', 'tennis', 'hockey']) {
    assert.deepEqual(combosBySport(id), combosBySport(id))
  }
})

test('le blog couvre les cinq sports', () => {
  assert.ok(articles.length >= 10)
  const slugs = new Set()
  for (const article of articles) {
    assert.ok(!slugs.has(article.slug), `slug dupliqué : ${article.slug}`)
    slugs.add(article.slug)
    assert.ok(article.sections.length > 0, `${article.slug} : contenu vide`)
    assert.ok(
      article.sport === 'multi' || SPORT_IDS.includes(article.sport),
      `${article.slug} : sport inconnu (${article.sport})`,
    )
  }
  for (const id of SPORT_IDS) {
    assert.ok(
      articles.some((a) => a.sport === id),
      `aucun article dédié au sport : ${id}`,
    )
  }
})

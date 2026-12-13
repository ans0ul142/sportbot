import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  BET_WARNING,
  formatTicketFor1xBet,
  formatTicketForBetclic,
} from '../src/lib/share.js'

const COMBO = {
  id: 'test-combo',
  label: 'COMBINÉ TEST',
  totalOdds: 4.2,
  picks: [
    {
      matchId: 'm1',
      home: 'Arsenal',
      away: 'Chelsea',
      market: '1X2',
      selection: 'Victoire Arsenal',
      odds: 1.8,
    },
    {
      matchId: 'm2',
      home: 'PSG',
      away: 'Lyon',
      market: 'Total buts 2.5',
      selection: 'Plus de 2,5 buts',
      odds: 1.9,
    },
    {
      matchId: 'm3',
      home: 'Real',
      away: 'Barca',
      market: 'Stratégie 1xBet · R9A',
      ruleLabel: 'Touches',
      selection: 'Victoire Real',
      odds: 1.7,
    },
  ],
}

test('ticket 1xBet : terminologie V1/V2, Oui/Non et marché spécial', () => {
  const ticket = formatTicketFor1xBet(COMBO)
  assert.match(ticket, /V1/)
  assert.match(ticket, /Plus de 2,5 buts/)
  assert.match(ticket, /Touches : V1/)
  assert.match(ticket, /18\+/)
  assert.ok(ticket.includes(BET_WARNING))
})

test('ticket Betclic : terminologie Équipe 1, +2,5 et mention 1xBet', () => {
  const ticket = formatTicketForBetclic(COMBO)
  assert.match(ticket, /Résultat du match : Équipe 1/)
  assert.match(ticket, /Nombre total de buts : \+2,5/)
  assert.match(ticket, /exclusif.*1xBet|1xBet/)
  assert.ok(ticket.includes(BET_WARNING))
})

test('ticket 1xBet : Score dans chaque mi-temps 1 < 2 / 1 = 2 / 1 > 2', () => {
  for (const choice of ['1 < 2', '1 = 2', '1 > 2']) {
    const ticket = formatTicketFor1xBet({
      ...COMBO,
      picks: [
        {
          matchId: 'm12',
          home: 'Arsenal',
          away: 'Chelsea',
          market: 'Stratégie 1xBet · R12',
          ruleLabel: 'Score dans chaque mi-temps',
          selection: `Score dans chaque mi-temps : ${choice}`,
          odds: 1.62,
        },
      ],
    })
    assert.ok(ticket.includes(`Score dans chaque mi-temps : ${choice}`))
  }
})

test('LegalDisclaimer full uniquement dans le pied de page et Legal.jsx', async () => {
  const component = await readFile(
    new URL('../src/components/LegalDisclaimer.jsx', import.meta.url),
    'utf8',
  )
  assert.match(component, /18\+/)
  assert.match(component, /limitation de responsabilité/)
  assert.match(component, /variant !== 'full'/)
  assert.doesNotMatch(component, /AlertTriangle/)

  const layout = await readFile(
    new URL('../src/components/AppLayout.jsx', import.meta.url),
    'utf8',
  )
  assert.match(layout, /\/mentions-legales/)
  assert.match(layout, /LegalDisclaimer variant="full"/)

  const legal = await readFile(new URL('../src/pages/Legal.jsx', import.meta.url), 'utf8')
  assert.match(legal, /LegalDisclaimer variant="full"/)

  for (const page of [
    'Dashboard.jsx',
    'ComboDetail.jsx',
    'Analyse.jsx',
    'Strategie.jsx',
    'Matches.jsx',
    'Live.jsx',
    'History.jsx',
  ]) {
    const source = await readFile(new URL(`../src/pages/${page}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /LegalDisclaimer/, `${page} ne doit pas afficher l’encart`)
  }
})

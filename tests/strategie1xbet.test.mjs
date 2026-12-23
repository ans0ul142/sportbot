import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  buildOddsComparison,
  formatOneXBetComparison,
} from '../src/lib/odds.js'

test('onglet Stratégie : aucune mention Betclic, uniquement 1xBet', async () => {
  const strategie = await readFile(new URL('../src/pages/Strategie.jsx', import.meta.url), 'utf8')
  const panel = await readFile(
    new URL('../src/components/BettingStrategyPanel.jsx', import.meta.url),
    'utf8',
  )

  assert.doesNotMatch(strategie, /Betclic|betclic/)
  assert.doesNotMatch(panel, /Betclic|betclic/)
  assert.match(strategie, /Copier le ticket/)
  assert.doesNotMatch(strategie, /Copier Betclic/)
  assert.match(strategie, /Sans ta cote 1xBet, le total utilise la cote minimum/)
  assert.match(strategie, /Ticket 1xBet personnalisé/)
})

test('format 1xBet sans Betclic', () => {
  const comparison = buildOddsComparison({
    probability: 0.64,
    marketOdd: 1.68,
    market: 'Touches',
    selection: 'Touches : V1',
  })
  const text = formatOneXBetComparison(comparison)
  assert.match(text, /1xBet ~/)
  assert.doesNotMatch(text, /Betclic/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('tickets et règles : un seul ouvert à la fois, fermés au départ', () => {
  const hook = readFileSync('src/hooks/useSingleOpen.js', 'utf8')
  assert.match(hook, /useState\(null\)/)
  assert.match(hook, /current === id \? null : id/)
  for (const page of ['History', 'Strategie']) {
    const source = readFileSync(`src/pages/${page}.jsx`, 'utf8')
    assert.match(source, /\[openTicket, toggleTicket\] = useSingleOpen\(\)/)
    assert.match(source, /<TicketToggle/)
  }
  assert.match(readFileSync('src/pages/Strategie.jsx', 'utf8'), /\[openRule, toggleRule\] = useSingleOpen\(\)/)
})

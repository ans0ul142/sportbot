import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const css = readFileSync('src/index.css', 'utf8')
const html = readFileSync('index.html', 'utf8')
const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'))

test('thème Nuit & Or : couleurs et polices Kôrô Kalkul', () => {
  for (const c of ['#111418', '#1c2128', '#e8b53b', '#2bb673']) assert.ok(css.toLowerCase().includes(c), c)
  assert.ok(css.includes('"Sora"'))
  for (const old of ['Bebas', '"Archivo"', 'JetBrains', 'Pronobot']) assert.ok(!css.includes(old), old)
  for (const old of ['Bebas', 'Archivo', 'JetBrains']) assert.ok(!html.includes(old), old)
})

test('manifest et page : nom Kôrô Kalkul', () => {
  assert.equal(manifest.short_name, 'Kôrô')
  assert.equal(manifest.theme_color, '#111418')
  assert.ok(manifest.name.startsWith('Kôrô Kalkul'))
  assert.ok(html.includes('<title>Kôrô Kalkul'))
  assert.ok(!/sportbot|67 combinés|cotes réelles/i.test(html + JSON.stringify(manifest)))
})

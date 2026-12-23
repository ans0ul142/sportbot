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

import site from '../src/config/site.js'

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(p) ? [p] : []
  })

test('config : nom Kôrô Kalkul, aucun taux ni volume inventé', () => {
  assert.equal(site.fullName, 'Kôrô Kalkul')
  assert.equal(site.brandPrefix, 'KÔRÔ')
  assert.equal(site.brandSuffix, 'KALKUL')
  const txt = JSON.stringify({ ...site, email: '', socials: [], shareUrl: '' })
  assert.ok(!/67 ?%|67 coupons|cotes réelles|Sportbot/i.test(txt), txt.match(/67 ?%|67 coupons|cotes réelles|Sportbot/i)?.[0])
})

test('aucun texte visible Sportbot / pronobot / promesse non vérifiée dans src/', () => {
  const bad = []
  for (const file of walk('src')) {
    if (file.endsWith('marketLabels.js')) continue // table de correspondance des anciens noms
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const visible = line
        .replace(/['"`]sportbot:[^'"`]*['"`]/gi, '') // clés localStorage conservées
        .replace(/console\.\w+\([^)]*/g, '') // journaux techniques
        .replace(/sportbot-(ai|nine)[\w.\-/]*/gi, '') // adresses du site actuel (à changer avec le domaine)
        .replace(/sportbot:[\w:-]+/gi, '')
        // comptes sociaux hérités, conservés jusqu'à la création des comptes Kôrô Kalkul
        .replace(/contact@sportbot\.ai|t\.me\/sportbotai|tiktok\.com\/@sportbot\.ai|people\/SportBot-ai/gi, '')
      if (/sportbot|pronobot|cotes réelles|\b67 ?%|67 coupons|67 combinés|\(67\)|L'IA qui prédit|ULTRA SAFE/i.test(visible)) bad.push(`${file}:${i + 1}: ${line.trim()}`)
    })
  }
  assert.deepEqual(bad, [])
})

import { displayLabel } from '../src/lib/marketLabels.js'
import { generateDailyCombos } from '../src/lib/dailyCombos.js'

test('noms des produits : anciens libellés traduits, autres inchangés', () => {
  assert.equal(displayLabel('SAFE DUO'), 'Duo Kôrô')
  assert.equal(displayLabel('ÉQUILIBRE TRIO'), 'Trio Kôrô')
  assert.equal(displayLabel('VALUE PICK'), 'Pari Valeur')
  assert.equal(displayLabel('LA MONTANTE'), "Dôni Dôni")
  assert.equal(displayLabel('Duo Kôrô'), 'Duo Kôrô')
  assert.equal(displayLabel('ULTRA SAFE'), 'PRUDENT')
  assert.equal(displayLabel('COUPON FUN'), 'COUPON PLAISIR')
  assert.equal(displayLabel('autre'), 'autre')
  assert.equal(displayLabel(undefined), '')
})

test('dailyCombos : nouveaux libellés, mêmes identifiants', async () => {
  const src = readFileSync('src/lib/dailyCombos.js', 'utf8')
  for (const l of ["label: 'Duo Kôrô'", "label: 'Trio Kôrô'", "label: 'Pari Valeur'"]) assert.ok(src.includes(l), l)
  for (const id of ['safe-duo', 'equilibre-trio', 'value-pick']) assert.ok(src.includes(id), id)
})

test('aucun ancien nom de produit affiché dans les pages', () => {
  const bad = []
  for (const file of walk('src')) {
    if (file.endsWith('marketLabels.js')) continue
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const t = line.trim()
      if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*') || t.startsWith('{/*')) return
      if (/SAFE DUO|ÉQUILIBRE TRIO|VALUE PICK|LA MONTANTE|ULTRA SAFE|COUPON FUN|DAILY COMBO/.test(line)) bad.push(`${file}:${i + 1}`)
    })
  }
  assert.deepEqual(bad, [])
})

test("inscription : 4 étapes, ni compteur, ni match, ni analyse inventés", () => {
  const funnel = readFileSync('src/pages/Funnel.jsx', 'utf8')
  assert.match(funnel, /TOTAL_STEPS = 4/)
  assert.doesNotMatch(funnel, /22330|parieurs actifs/)
  assert.doesNotMatch(funnel, /l'IA a validé/)
  assert.doesNotMatch(funnel, /status: 'won'/)
  assert.doesNotMatch(funnel, /148 variables|Prototype|data\/matches|data\/combos/)
})

test('icônes : chaque fichier déclaré existe, PNG aux bonnes dimensions', () => {
  const pngSize = (f) => {
    const b = readFileSync(f)
    assert.equal(b.toString('latin1', 1, 4), 'PNG', f)
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
  }
  for (const i of manifest.icons) {
    if (i.type === 'image/png') assert.equal(pngSize(`public${i.src}`), i.sizes)
    else assert.ok(readFileSync(`public${i.src}`, 'utf8').startsWith('<svg'))
  }
  const apple = html.match(/rel="apple-touch-icon"[^>]*href="([^"]+)"/)[1]
  assert.equal(pngSize(`public${apple}`), '180x180')
})

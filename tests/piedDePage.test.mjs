import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(path, 'utf8')

test('chaque lien du pied de page a sa route', () => {
  const app = read('src/App.jsx')
  const links = [...read('src/components/PublicLayout.jsx').matchAll(/to: '([^']+)', label/g)].map((match) => match[1])
  assert.ok(links.length >= 10)
  for (const link of links) assert.ok(app.includes(`path="${link}"`), link)
})

test('pages publiques : aucune promesse fausse ni texte à compléter', () => {
  const pages = ['config/site.js', 'pages/Legal.jsx', 'pages/Presentation.jsx', 'pages/Subscription.jsx', 'pages/Install.jsx', 'pages/Partner.jsx']
    .map((file) => read(`src/${file}`))
    .join('\n')
  for (const text of [/à compléter/, /résiliable/, /cinq disciplines/i, /5 sports/, /montant net/, /policies RLS/]) assert.doesNotMatch(pages, text)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

/** Un composant utilisé sans import fait planter toute la page à l'affichage. */
test('chaque composant <Majuscule> est importé ou défini dans son fichier', () => {
  const files = ['src/pages', 'src/components'].flatMap((dir) =>
    readdirSync(dir).filter((name) => name.endsWith('.jsx')).map((name) => `${dir}/${name}`),
  )
  const missing = []
  for (const file of [...files, 'src/App.jsx']) {
    const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const name of new Set([...source.matchAll(/<([A-Z]\w*)[\s/>]/g)].map((match) => match[1]))) {
      const known = new RegExp(
        `(import[^'"]*\\b${name}\\b)|((function|const|let|class)\\s+${name}\\b)|(:\\s*${name}\\b)|([{,]\\s*${name}\\s*[,}=])`,
      )
      if (!known.test(source)) missing.push(`${file} : <${name}>`)
    }
  }
  assert.deepEqual(missing, [])
})

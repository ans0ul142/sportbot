/**
 * Lanceur Vite.
 *
 * Pourquoi ce script ?
 *   Sur certaines machines Windows (antivirus, stratégie de contrôle,
 *   dossier TEMP verrouillé), esbuild échoue à supprimer ses fichiers
 *   temporaires : « remove ... Accès refusé ». On redirige donc TEMP/TMP
 *   vers un dossier local au projet, ce qui rend dev et build fiables.
 *
 * Usage :
 *   node scripts/vite-run.mjs dev
 *   node scripts/vite-run.mjs build
 *   node scripts/vite-run.mjs preview
 *   node scripts/vite-run.mjs build:single
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const mode = process.argv[2] || 'dev'

// Le build single-file inline tous les imports dynamiques : on désactive les
// manualChunks dans vite.config.js pour rester compatible avec Rollup.
if (mode === 'build:single') process.env.VITE_BUILD_SINGLE = '1'

const localTemp = resolve(process.cwd(), '.tmp')
mkdirSync(localTemp, { recursive: true })
process.env.TEMP = localTemp
process.env.TMP = localTemp

const vite = await import('vite')

if (mode === 'dev') {
  const server = await vite.createServer({ server: { port: 5173 } })
  await server.listen()
  server.printUrls()
} else if (mode === 'preview') {
  const server = await vite.preview({ preview: { port: 4173 } })
  server.printUrls()
} else if (mode === 'build:single') {
  const { viteSingleFile } = await import('vite-plugin-singlefile')
  // En file://, les fichiers de public/ ne sont pas copiés : on retire les
  // références au manifest et aux icônes pour éviter des 404 en console.
  const stripAssets = () => ({
    name: 'strip-external-assets',
    transformIndexHtml(html) {
      return html
        .replace(/<link rel="manifest"[^>]*>\s*/g, '')
        .replace(/<link rel="icon"[^>]*>\s*/g, '')
        .replace(/<link rel="apple-touch-icon"[^>]*>\s*/g, '')
    },
  })
  await vite.build({
    publicDir: false,
    plugins: [viteSingleFile({ removeViteModuleLoader: true }), stripAssets()],
    build: {
      outDir: 'dist-single',
      assetsInlineLimit: 100000000,
      cssCodeSplit: false,
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
} else {
  await vite.build()
}

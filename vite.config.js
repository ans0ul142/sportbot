import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Prototype Pronobot — configuration Vite minimale et modifiable.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    open: false,
    watch: {
      /**
       * Certains éditeurs (et outils d'écriture atomique) créent des fichiers
       * temporaires `.nom.1234.tmpdir/nom.tmp` puis les renomment. Chokidar
       * tentait de les surveiller et Vite plantait en `EBUSY` sur Windows.
       * On ignore donc les temporaires et les dossiers de build.
       */
      ignored: [
        '**/.git/**',
        '**/node_modules/**',
        '**/dist/**',
        '**/dist-single/**',
        '**/.tmp/**',
        '**/*.tmp',
        '**/.*.tmpdir/**',
      ],
    },
  },
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Prototype Pronobot — configuration Vite minimale et modifiable.
const singleFileBuild = process.env.VITE_BUILD_SINGLE === '1'

export default defineConfig({
  // GitHub Pages sert le site sous /<depot>/ : la CI passe VITE_BASE.
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  build: singleFileBuild
    ? undefined
    : {
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (!id.includes('node_modules')) return undefined
              if (id.includes('@supabase')) return 'vendor-supabase'
              if (id.includes('lucide-react')) return 'vendor-icons'
              if (
                id.includes('react-router') ||
                id.includes('node_modules/react/') ||
                id.includes('node_modules/react-dom/') ||
                id.includes('node_modules/scheduler/')
              ) {
                return 'vendor-react'
              }
              return undefined
            },
          },
        },
      },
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

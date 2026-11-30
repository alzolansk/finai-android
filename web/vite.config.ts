import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

// A versão dos recursos em cache anda junto com o esquema dos dados: uma versão nova do app
// assume o controle assim que carrega (skipWaiting/clientsClaim) e a página recarrega. Se uma
// aba antiga encontrar dados de um esquema mais novo, o Store avisa em vez de gravar por cima.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,woff2}'],
        // O OCR (WebAssembly + idioma) entra no cache só quando é usado pela primeira vez.
        globIgnores: ['ocr/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/ocr/'), handler: 'CacheFirst', options: { cacheName: 'finai-ocr', expiration: { maxEntries: 12 } } },
          { urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com', handler: 'StaleWhileRevalidate', options: { cacheName: 'finai-fontes' } },
        ],
      },
      manifest: {
        name: 'FinAI Web', short_name: 'FinAI', lang: 'pt-BR', description: 'Finanças pessoais, com os dados guardados neste navegador.',
        start_url: '/', display: 'standalone', background_color: '#F3F6F4', theme_color: '#0A7553',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      devOptions: {
        enabled: true // <-- Localhost dev mode madhye Service Worker aani PWA suru karnyasaathi
      },
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'JBSC Events Portal',
        short_name: 'JBSC Events',
        description: 'JBSC Event Registration & Management App',
        start_url: '/jbsc/',
        scope: '/jbsc/',
        theme_color: '#ea580c',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        // 2 MB च्या वरच्या मुख्य JS बंडलसाठी 5 MiB पर्यंत कॅश मर्यादा वाढवली
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // क्लिअर कॅश आणि सतत रिफ्रेश रोखण्यासाठी
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: false,
      }
    })
  ],
  base: '/jbsc/',
})
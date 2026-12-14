import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Firebase SDK 本身就約 500KB，service worker 會快取起來，第二次開啟不用重新下載
  build: { chunkSizeWarningLimit: 1000 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/icon.svg'],
      manifest: {
        name: 'HomeStock',
        short_name: 'HomeStock',
        description: '全家一起用的家裡物品管理：放在哪、何時過期、多久用一次、何時補貨',
        lang: 'zh-Hant-TW',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        // 深色主題；正式配色由 UI 設計決定後再改
        background_color: '#111318',
        theme_color: '#111318',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 快取 App 外殼（HTML、JS、CSS、圖示），沒網路也能打開
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Firebase 的資料由 Firestore 自己的離線快取（IndexedDB）處理，不經過 service worker
      },
      devOptions: { enabled: false },
    }),
  ],
});

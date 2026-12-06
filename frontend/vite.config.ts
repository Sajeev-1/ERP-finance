import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  // .env files are not loaded into process.env for this config file, so read them explicitly.
  const env = { ...loadEnv(mode, import.meta.dirname, 'VITE_'), ...process.env };
  const apiProxy = { '/api': { target: env.VITE_DEV_API_TARGET ?? 'http://localhost:3000', changeOrigin: true } };

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        // Updates are applied only when the user accepts the in-app prompt.
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'offline.html'],
        pwaAssets: { config: true, overrideManifestIcons: true },
        manifest: {
          name: 'Finance Company ERP',
          short_name: 'Finance ERP',
          description: 'Lending, customers, collections and accounting for finance companies',
          theme_color: '#4f46e5',
          background_color: '#f7f7fb',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          orientation: 'any',
          lang: 'en-LK',
        },
        workbox: {
          // Only the static app shell is precached. Financial data, tokens and
          // customer information are never written to Cache Storage.
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith('/api/'), handler: 'NetworkOnly' }],
          cleanupOutdatedCaches: true,
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    server: { port: 5173, proxy: apiProxy },
    preview: { port: 4173, proxy: apiProxy },
    // No production source maps: they would publish the application source alongside the bundle.
    build: { sourcemap: false, chunkSizeWarningLimit: 600 },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});

import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    // Relative asset paths plus <base href> in index.html: bs-control rewrites the base to
    // /<access code>/, so one build runs at / and under the panel access code.
    base: command === 'build' ? './' : '/',
    plugins: [vue(), tailwindcss()],
    define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.npm_package_version ?? '') },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      // ECharts (about 200 KB gz) lands in the admin dashboard chunk only. Resellers never load it.
      chunkSizeWarningLimit: 800,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://localhost:2082',
          changeOrigin: true,
        },
      },
    },
  }
})

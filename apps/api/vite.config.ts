import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig } from 'vite'

// Saat build, hasil build web ikut dikemas sebagai static assets Worker
export default defineConfig(({ command }) => ({
  plugins: [cloudflare()],
  build: {
    minify: true
  },
  publicDir: command === 'build' ? '../web/dist' : false,
}));

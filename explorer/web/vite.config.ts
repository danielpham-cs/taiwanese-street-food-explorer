import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Built into ../static, which explorer/server.py serves. `npm run dev` proxies the API to a server on :8000.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Source maps let the browser's console show real file and function names if an error ever reaches it.
  build: { outDir: '../static', emptyOutDir: true, sourcemap: true },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8000', '/photos': 'http://127.0.0.1:8000' },
  },
})

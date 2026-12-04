import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In "http" mode the dev server forwards /api to the course backend (npm start, port 3000).
// If the real routes have no /api prefix, add: rewrite: (p) => p.replace(/^\/api/, '')
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
  test: { environment: 'jsdom', globals: false },
});

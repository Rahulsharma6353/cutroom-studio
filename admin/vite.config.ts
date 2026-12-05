import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The admin site builds to one self-contained HTML file. The API server serves it at /admin;
// it can also be hosted on its own domain with VITE_API_URL pointing at the API server.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  resolve: { alias: { '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)) } },
  server: { port: 3100, proxy: { '/api': 'http://127.0.0.1:4000' } },
  build: { outDir: 'dist', emptyOutDir: true },
});

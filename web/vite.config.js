import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// No site montado, o navegador só aceita conexões com o próprio site e, se o usuário ligar, com o mapa do OpenStreetMap.
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'self' blob:; form-action 'none'; base-uri 'none'";

export default defineConfig({
  base: './',
  plugins: [react(), { name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] }],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.{js,ts}'] },
});

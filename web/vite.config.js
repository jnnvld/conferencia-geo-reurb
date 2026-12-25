import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// No site montado, o navegador só aceita conexões com o próprio site, com o servidor de contas e histórico e, se o usuário ligar, com o mapa do OpenStreetMap ou do Google.
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; font-src 'self' data: blob:; connect-src 'self' blob: data: https://rjownxukezyvfclfxdzs.supabase.co; worker-src 'self' blob:; frame-src https://www.google.com; object-src 'none'; form-action 'none'; base-uri 'none'";

// Gera o sw.js com a lista de arquivos desta versão. O nome dos caches muda quando o conteúdo muda.
const guardar = () => ({ name: 'sw', apply: 'build', writeBundle({ dir }) { // depois de gravar: antes disso a lista ainda traz pedaços vazios que o Vite descarta
  const marca = l => { const h = createHash('sha256'); l.forEach(x => h.update(x)); return h.digest('hex').slice(0, 12); };
  const site = fs.readdirSync(path.join(dir, 'assets')).sort().map(f => 'assets/' + f), pub = path.resolve('public');
  const apoio = fs.existsSync(pub) ? fs.readdirSync(pub, { recursive: true }).map(f => path.join(pub, String(f))).filter(f => fs.statSync(f).isFile()).sort() : [];
  const fonte = fs.readFileSync(path.resolve('scripts/sw.js'), 'utf8').replace('__SITE__', JSON.stringify(site)).replace('__V_SITE__', marca([...site, fs.readFileSync('index.html')])).replace('__V_APOIO__', marca(apoio.flatMap(f => [path.relative(pub, f), fs.readFileSync(f)])));
  fs.writeFileSync(path.join(dir, 'sw.js'), fonte);
} });

export default defineConfig({
  base: './',
  plugins: [react(), guardar(), { name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] }],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.{js,ts}'] },
});

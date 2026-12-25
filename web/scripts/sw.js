// Guarda no navegador os arquivos do próprio site. Documentos do usuário nunca passam por aqui: são lidos direto do computador.
const SITE = 'geo-reurb-site-__V_SITE__', APOIO = 'geo-reurb-apoio-__V_APOIO__', ARQS = __SITE__, RAIZ = new URL('./', self.location).href;
// sem skipWaiting: a versão nova só assume depois que as abas abertas fecham, para não trocar arquivos no meio de uma revisão
self.addEventListener('install', e => e.waitUntil(caches.open(SITE).then(c => c.addAll(['./', ...ARQS].map(u => new Request(u, { cache: u === './' ? 'reload' : 'default' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => /^geo-reurb-(site|apoio)-/.test(k) && k !== SITE && k !== APOIO).map(k => caches.delete(k)))).then(() => self.clients.claim())));

/** Página: primeiro a internet, para receber versões novas; sem resposta em 4 s, a cópia guardada. */
async function pagina(r) {
  const c = await caches.open(SITE), rede = fetch(r); rede.catch(() => {});
  try { const x = await Promise.race([rede, new Promise((_, nao) => setTimeout(nao, 4000))]); if (x.ok) return x; } catch { /* sem internet ou lenta */ }
  return (await c.match('./', { ignoreVary: true })) ?? rede;
}
async function guardado(r, nome) {
  const c = await caches.open(nome), g = await c.match(r, { ignoreVary: true }); if (g) return g;
  const x = await fetch(r); if (x.status === 200) await c.put(r, x.clone()).catch(() => {}); return x; // sem espaço: segue sem guardar
}
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(RAIZ)) return;
  const p = r.url.slice(RAIZ.length).split(/[?#]/)[0];
  if (r.mode === 'navigate' && (p === '' || p === 'index.html')) e.respondWith(pagina(r));
  else if (p.startsWith('assets/')) e.respondWith(guardado(r, SITE));
  else if (/^(bib\/|grades\/|(zonas|enderecos)\.json$)/.test(p)) e.respondWith(guardado(r, APOIO));
});

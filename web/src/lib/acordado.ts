/* Leitura longa com a pessoa em outra aba ou com a tela bloqueada. */
type Trava = { release: () => Promise<void> };
let ativas = 0, trava: Trava | null = null, solta: (() => void) | null = null;
const titulo = typeof document === 'undefined' ? '' : document.title;
/** Enquanto a página está à vista, o aparelho não apaga a tela nem dorme sozinho. O navegador solta a trava ao esconder a página: ela é pedida de novo na volta. */
async function pedirTela() {
  if (!ativas || trava || document.visibilityState !== 'visible') return;
  const w = (navigator as { wakeLock?: { request: (t: 'screen') => Promise<Trava & EventTarget> } }).wakeLock; if (!w) return;
  try { const t = await w.request('screen'); if (!ativas) { void t.release(); return; } trava = t; t.addEventListener('release', () => { if (trava === t) trava = null; }); } catch { /* bateria fraca ou recusa: a leitura segue sem a trava */ }
}
/** Mantém a leitura viva em segundo plano e mostra o andamento no título da aba. Chame "fim" ao terminar. */
export function acordar() {
  if (!ativas++) {
    void pedirTela(); document.addEventListener('visibilitychange', pedirTela);
    // aba com trava em uso não é congelada pela economia de energia do navegador
    void navigator.locks?.request('geo-reurb-leitura-' + crypto.randomUUID(), () => new Promise<void>(ok => { if (ativas) solta = ok; else ok(); })).catch(() => {});
  }
  return {
    anda: (p: number) => { document.title = Math.round(p * 100) + '% · ' + titulo; },
    fim: (deuCerto: boolean) => {
      if (--ativas) return; document.removeEventListener('visibilitychange', pedirTela); void trava?.release().catch(() => {}); trava = null; solta?.(); solta = null; document.title = titulo;
      if (document.visibilityState === 'hidden') { document.title = (deuCerto ? 'Leitura concluída · ' : 'Leitura interrompida · ') + titulo; document.addEventListener('visibilitychange', () => { if (!ativas) document.title = titulo; }, { once: true }); }
    },
  };
}

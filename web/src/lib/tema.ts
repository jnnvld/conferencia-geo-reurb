/* Modo claro ou noturno. Segue o aparelho até a pessoa escolher; só essa escolha fica guardada no navegador, nada dos documentos. */
export type Tema = 'claro' | 'escuro';
const CHAVE = 'geo-reurb-tema-escolhido', ANTIGA = 'geo-reurb-tema'; // a chave antiga gravava "claro" sozinha; dela só "escuro" foi escolha
const escuro = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);
function escolhido(): Tema | null { try { const v = localStorage.getItem(CHAVE); return v === 'claro' || v === 'escuro' ? v : localStorage.getItem(ANTIGA) === 'escuro' ? 'escuro' : null; } catch { return null; } }
export const temaInicial = (): Tema => escolhido() ?? (escuro()?.matches ? 'escuro' : 'claro');
export function usarTema(t: Tema) { document.documentElement.dataset.tema = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'escuro' ? '#12201a' : '#ffffff'); }
export function guardarTema(t: Tema) { try { localStorage.setItem(CHAVE, t); } catch { /* navegador sem armazenamento: vale só nesta visita */ } }
/** Avisa quando o aparelho muda de modo, enquanto não houver escolha da pessoa. */
export function seguirAparelho(f: (t: Tema) => void) { const m = escuro(), g = () => { if (!escolhido()) f(temaInicial()); }; m?.addEventListener('change', g); return () => m?.removeEventListener('change', g); }

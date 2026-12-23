/* Modo claro ou noturno. Só esta escolha fica guardada no navegador; nada dos documentos. */
export type Tema = 'claro' | 'escuro';
const CHAVE = 'geo-reurb-tema';
export function temaInicial(): Tema { try { return localStorage.getItem(CHAVE) === 'escuro' ? 'escuro' : 'claro'; } catch { return 'claro'; } }
export function usarTema(t: Tema) {
  document.documentElement.dataset.tema = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'escuro' ? '#12201a' : '#ffffff');
  try { localStorage.setItem(CHAVE, t); } catch { /* navegador sem armazenamento: vale só nesta visita */ }
}

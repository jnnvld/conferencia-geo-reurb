/* Localizar no documento: o Ctrl+F de certidões. Ignora acento, maiúscula, ponto de milhar e abreviação, e aceita pequeno erro de OCR nas palavras.
   Número nunca é "parecido": outra matrícula com um algarismo diferente é outro imóvel. Sem interface. */
import type { Palavra } from './duvidas';

/** Página lida: [a, b) é o trecho dela no texto completo; "p" é a imagem do OCR, ou -1 quando o PDF já tinha texto. */
export interface FolhaLida { f: number; n: number; total: number; a: number; b: number; p: number }
export const INDICADORES = { tudo: 'Tudo', rua: 'Rua', matricula: 'Matrícula', lote: 'Lote', quadra: 'Quadra', nome: 'Nome' } as const;
export type Indicador = keyof typeof INDICADORES;
/** "parecido": palavra com letra diferente. "outra": só a segunda leitura do OCR trouxe este número. */
export interface Ocorrencia { a: number; b: number; folha: number; modo: 'igual' | 'parecido' | 'outra'; antes: string; meio: string; depois: string }
export interface Busca { achados: Ocorrencia[]; /** O número existe, mas nunca junto do indicador pedido. */ semRotulo: boolean }

export interface Termo { t: string; a: number; b: number; num: boolean }
const CURTAS: Record<string, string> = { r: 'rua', av: 'avenida', trav: 'travessa', tv: 'travessa', al: 'alameda', pca: 'praca', rod: 'rodovia', est: 'estrada', jd: 'jardim', dr: 'doutor', dra: 'doutora', prof: 'professor', profa: 'professora', cel: 'coronel', sta: 'santa', sto: 'santo', qd: 'quadra', quadras: 'quadra', lt: 'lote', lotes: 'lote', mat: 'matricula', matr: 'matricula', matriculas: 'matricula', matriculado: 'matricula', matriculada: 'matricula' };
const VIAS = ['rua', 'avenida', 'travessa', 'alameda', 'praca', 'rodovia', 'estrada', 'ladeira', 'viela', 'beco', 'largo', 'caminho', 'via'], ROTULOS = new Set(['matricula', 'lote', 'quadra', 'casa', ...VIAS]), INTEIRAS = new Set([...ROTULOS, ...Object.values(CURTAS)]);
const MUDAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'n', 'nº', 'nª', 'numero']);
const simples = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Palavras e números com a posição no texto. "Palmei-\nras" é uma palavra só; "12.345" é 12345. */
export function termos(texto: string): Termo[] {
  const o: Termo[] = [];
  for (const m of texto.matchAll(/\d+(?:\.\d{3}(?!\d))*(?:-\d{3}(?!\d))?|\p{L}[\p{L}\p{M}\p{N}]*(?:-[ \t]*\n\s*\p{Ll}\p{L}*)?/gu)) { const num = /^\d/.test(m[0]), s = num ? m[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '') : simples(m[0].replace(/-\s+/, '')), t = num ? s : CURTAS[s] ?? s; if (!MUDAS.has(t)) o.push({ t, a: m.index, b: m.index + m[0].length, num }); }
  return o;
}
function distante(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return true; let l = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const n = [i]; let menor = i; for (let j = 1; j <= b.length; j++) { n[j] = Math.min(l[j] + 1, n[j - 1] + 1, l[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); menor = Math.min(menor, n[j]); } if (menor > max) return true; l = n; }
  return l[b.length] > max;
}
/** 0: igual (ou começo da palavra); 1: parecida; -1: outra coisa. */
function compara(q: Termo, w: Termo): number {
  if (q.t === w.t) return 0; if (q.num || w.num || q.t.length < 3 || INTEIRAS.has(q.t)) return -1; if (w.t.startsWith(q.t)) return 0;
  return q.t.length >= 5 && !distante(q.t, w.t, q.t.length >= 9 ? 2 : 1) ? 1 : -1;
}
/** O número está ligado a este rótulo? "Quadra 05, medindo 10": o 10 não é da quadra. "Lotes 12, 13": o 13 é do lote. */
function rotulado(T: Termo[], i: number, k: Indicador): boolean {
  let num = false, pal = false; const lim = k === 'rua' ? 2 : 5;
  for (let j = i - 1; j >= 0 && j >= i - lim; j--) { const w = T[j]; if (ROTULOS.has(w.t)) return (k === 'rua' ? VIAS.includes(w.t) : w.t === k) && !(num && pal); if (w.num) num = true; else pal = true; }
  return false;
}
const linha = (s: string) => s.replace(/\s+/g, ' ');
/** O trecho com o que vem antes e depois, sem passar para outra página. */
export function recortar(texto: string, folhas: FolhaLida[], a: number, b: number, modo: Ocorrencia['modo']): Ocorrencia {
  const f = Math.max(0, folhas.findIndex(q => b <= q.b)), z = folhas[f] ?? { a: 0, b: texto.length }; return { a, b, folha: f, modo, antes: linha(texto.slice(Math.max(z.a, a - 60), a)), meio: linha(texto.slice(a, b)), depois: linha(texto.slice(b, Math.min(z.b, b + 80))) };
}
export function achar(texto: string, T: Termo[], folhas: FolhaLida[], busca: string, k: Indicador = 'tudo', palavras: Palavra[] = []): Busca {
  let Q = termos(busca); if (!Q.length) return { achados: [], semRotulo: false };
  // quem digita "matrícula 12.345" já disse o indicador
  if (Q.length === 2 && Q[1].num && ['matricula', 'lote', 'quadra'].includes(Q[0].t) && (k === 'tudo' || k === Q[0].t)) { k = Q[0].t as Indicador; Q = Q.slice(1); }
  const por = (a: number, b: number, modo: Ocorrencia['modo']) => recortar(texto, folhas, a, b, modo);
  const l: (Ocorrencia & { rot: boolean })[] = [];
  for (let i = 0; i + Q.length <= T.length; i++) { let nota = 0; for (let j = 0; j < Q.length && nota >= 0; j++) { const c = compara(Q[j], T[i + j]); nota = c < 0 ? -1 : Math.max(nota, c); } if (nota < 0) continue; const rot = VIAS.includes(T[i].t) && k === 'rua' || rotulado(T, i, k); l.push({ ...por(T[i].a, T[i + Q.length - 1].b, nota ? 'parecido' : 'igual'), rot }); }
  if (Q.length === 1 && Q[0].num) for (const w of palavras) if (w.alt && termos(w.alt).some(q => q.num && q.t === Q[0].t) && !l.some(q => q.a < w.b && q.b > w.a)) { const i = T.findIndex(q => q.a >= w.a); l.push({ ...por(w.a, w.b, 'outra'), rot: i >= 0 && rotulado(T, i, k) }); }
  const pede = ['matricula', 'lote', 'quadra', 'rua'].includes(k), com = l.filter(q => q.rot), semRotulo = pede && !com.length && l.length > 0;
  return { achados: (pede && com.length ? com : l).map(({ rot: _, ...q }) => q).sort((x, y) => +(x.modo !== 'igual') - +(y.modo !== 'igual') || x.a - y.a), semRotulo };
}

/* Localizar no documento: o Ctrl+F de certidões. Ignora acento, maiúscula, ponto de milhar e abreviação, e aceita pequeno erro de OCR nas palavras.
   Número nunca é "parecido": outra matrícula com um algarismo diferente é outro imóvel. Sem interface. */
import type { Caixa, Palavra } from './duvidas';
import { comoNumero, letrasNoLugar, RE_SO_LETRAS, semConfusao } from './extenso';
import type { Outra } from './paginas';

/** Página lida: [a, b) é o trecho dela no texto completo; "p" é a imagem do OCR, ou -1 quando o PDF já tinha texto. */
export interface FolhaLida { f: number; n: number; total: number; a: number; b: number; p: number; /** O texto é de um OCR feito por outro programa e gravado no PDF, não texto digital. */ camada?: boolean }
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
  for (const m of texto.matchAll(/(?<![\p{L}\p{N}])(?=[0-9lIO]*[lIO])(?=[0-9lIO]*\d)[0-9lIO]+(?![\p{L}\p{N}])|\d+(?:\.\d{3}(?!\d))*(?:-\d{3}(?!\d))?|\p{L}[\p{L}\p{M}\p{N}]*(?:-[ \t]*\n\s*\p{Ll}\p{L}*)?/gu)) { const rot = ['lote', 'quadra', 'rua'].includes(o.at(-1)?.t ?? '') && RE_SO_LETRAS.test(m[0]), cru = rot ? comoNumero(m[0]) : semConfusao(letrasNoLugar(m[0])), num = /^\d/.test(cru), s = num ? cru.replace(/\D/g, '').replace(/^0+(?=\d)/, '') : simples(cru.replace(/-\s+/, '')), t = num ? s : CURTAS[s] ?? s, u = o.at(-1);
    // "Quadra N" e "Quadra E" são nomes de quadra; "Quadra nº 5" e "lotes e quadras" não
    if (!MUDAS.has(t) || (/^[A-Z]$/.test(m[0]) && (u?.t === 'quadra' || u?.t === 'lote') && texto.slice(u.b, m.index).trim().length < 2 && !/^[\s.º°]*\d/.test(texto.slice(m.index + 1, m.index + 8)))) o.push({ t, a: m.index, b: m.index + m[0].length, num }); }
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
  if (q.t.length >= 4 && q.t.replace(/rn/g, 'm') === w.t.replace(/rn/g, 'm')) return 1;
  return q.t.length >= 5 && !distante(q.t, w.t, q.t.length >= 9 ? 2 : 1) ? 1 : -1;
}
/** "hua do Sol", "A1emeda": a palavra rua saiu errada, mas o nome veio inteiro. Avenida nunca vale por alameda. */
const viaBorrada = (q: Termo, w: Termo) => VIAS.includes(q.t) && !w.num && !INTEIRAS.has(w.t) && w.t.length >= 3 && !distante(q.t, w.t, q.t.length >= 6 ? 2 : 1);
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
const toca = (a: Caixa, b: Caixa) => { const x = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), y = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return x > .3 * Math.min(a[2] - a[0], b[2] - b[0]) && y > .4 * Math.min(a[3] - a[1], b[3] - b[1]); };
const longe = (a: Caixa, b: Caixa) => Math.abs(a[1] - b[1]) * 4 + Math.abs(a[0] - b[0]);
const porPagina = (l: Outra[]) => { const m = new Map<number, Outra[]>(); l.forEach(w => { const q = m.get(w.p); if (q) q.push(w); else m.set(w.p, [w]); }); return m; };
export function achar(texto: string, T: Termo[], folhas: FolhaLida[], busca: string, k: Indicador = 'tudo', palavras: Palavra[] = [], outras: Outra[] = []): Busca {
  let Q = termos(busca.replace(/\b(quadra|qd\.?|lote|lt\.?)\s+([a-z])\s*$/i, (_, r, l) => r + ' ' + l.toUpperCase())); if (!Q.length) return { achados: [], semRotulo: false };
  // quem digita "matrícula 12.345" já disse o indicador
  if (Q.length === 2 && Q[1].num && ['matricula', 'lote', 'quadra'].includes(Q[0].t) && (k === 'tudo' || k === Q[0].t)) { k = Q[0].t as Indicador; Q = Q.slice(1); }
  const por = (a: number, b: number, modo: Ocorrencia['modo']) => recortar(texto, folhas, a, b, modo);
  const l: (Ocorrencia & { rot: boolean })[] = [];
  for (let i = 0; i + Q.length <= T.length; i++) { let nota = 0; for (let j = 0; j < Q.length && nota >= 0; j++) { let c = compara(Q[j], T[i + j]); if (c < 0 && !j && Q.length > 1 && viaBorrada(Q[0], T[i])) c = 1; nota = c < 0 ? -1 : Math.max(nota, c); } if (nota < 0) continue; const rot = VIAS.includes(T[i].t) && k === 'rua' || rotulado(T, i, k); l.push({ ...por(T[i].a, T[i + Q.length - 1].b, nota ? 'parecido' : 'igual'), rot }); }
  if (Q.length === 1 && Q[0].num) for (const w of palavras) if (w.alt && termos(w.alt).some(q => q.num && q.t === Q[0].t) && !l.some(q => q.a < w.b && q.b > w.a)) { const i = T.findIndex(q => q.a >= w.a); l.push({ ...por(w.a, w.b, 'outra'), rot: i >= 0 && rotulado(T, i, k) }); }
  // o que só outra leitura da página trouxe: entra como incerto, no ponto da página em que está
  if (outras.length) porPagina(outras).forEach((ws, p) => {
    let s = ''; const pos: [number, number, Outra][] = []; ws.forEach((w, i) => { if (i) s += ws[i - 1].linha === w.linha ? ' ' : '\n'; pos.push([s.length, s.length + w.t.length, w]); s += w.t; });
    const base = palavras.filter(w => w.p === p); if (!base.length) return;
    const dentro = achar(s, termos(s), [], busca, k); dentro.achados.forEach(o => { const cs = pos.filter(q => q[0] < o.b && q[1] > o.a).map(q => q[2].box), aqui = base.filter(w => cs.some(c => toca(c, w.box))), perto = aqui.length ? aqui : [base.reduce((m, w) => (longe(w.box, cs[0]) < longe(m.box, cs[0]) ? w : m))], a = Math.min(...perto.map(w => w.a)), b = Math.max(...perto.map(w => w.b)); if (b - a < 200 && !l.some(q => q.a < b && q.b > a)) l.push({ ...por(a, b, 'outra'), meio: o.meio, rot: !dentro.semRotulo }); });
  });
  const pede = ['matricula', 'lote', 'quadra', 'rua'].includes(k), com = l.filter(q => q.rot), semRotulo = pede && !com.length && l.length > 0;
  return { achados: (pede && com.length ? com : l).map(({ rot: _, ...q }) => q).sort((x, y) => +(x.modo !== 'igual') - +(y.modo !== 'igual') || x.a - y.a), semRotulo };
}

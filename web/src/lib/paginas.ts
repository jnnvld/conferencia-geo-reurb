/* Troca de uma página lida por outra leitura, inteira ou só um recorte. Contas sobre texto e posições, sem interface. */
import type { FolhaLida } from './achar';
import type { Caixa, Lida, Palavra } from './duvidas';

/** Palavra que só outra leitura da página trouxe; serve à busca, não entra no texto. */
export interface Outra { p: number; t: string; box: Caixa; linha: number }
export interface Leitura { text: string; ocrPages: number; conf: number; palavras: Palavra[]; imagens: Blob[]; soltas: string[]; folhas: FolhaLida[]; outras: Outra[] }

const meio = (b: Caixa) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], alto = (l: Lida[]) => l.reduce((s, w) => s + meio(w.box)[1], 0) / l.length;
/** Põe a leitura do recorte no lugar das palavras que estavam naquela área e mantém o resto da página. */
export function mesclar(velhas: Palavra[], texto: string, novas: Lida[], r: Caixa): { text: string; palavras: Palavra[] } {
  type W = Lida & { velha?: Palavra }; const linhas = new Map<number, W[]>(), dentro = (b: Caixa) => { const [x, y] = meio(b); return x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]; }; let n = 0;
  velhas.forEach((w, i) => { if (i && texto.slice(velhas[i - 1].b, w.a).includes('\n')) n++; if (!dentro(w.box)) linhas.set(n, [...(linhas.get(n) ?? []), { t: w.t, conf: w.conf, linha: n, box: w.box, velha: w }]); });
  const L = [...linhas.values()], N: W[][] = []; novas.forEach(w => { const u = N.at(-1); if (u && u[0].linha === w.linha) u.push(w); else N.push([w]); });
  if (N.length) { const topo = alto(N[0]), k = L.findIndex(l => alto(l) > topo); L.splice(k < 0 ? L.length : k, 0, ...N); }
  let text = ''; const palavras: Palavra[] = [], p = velhas[0]?.p ?? 0;
  L.forEach((l, i) => l.forEach((w, j) => { if (i || j) text += j ? ' ' : '\n'; const { a: _, b: __, ...resto } = w.velha ?? { a: 0, b: 0, t: w.t, p, box: w.box, conf: w.conf }; palavras.push({ ...resto, a: text.length, b: text.length + w.t.length }); text += w.t; }));
  return { text, palavras };
}
/** Põe a nova leitura no lugar da página "i" e leva as posições do que vem depois. */
export function trocar(d: Leitura, i: number, q: Leitura): Leitura {
  const z = d.folhas[i], dif = q.text.length - (z.b - z.a), nova = z.p < 0 && q.imagens.length > 0, p = z.p < 0 ? d.imagens.length : z.p, imagens = [...d.imagens]; if (q.imagens[0]) imagens[p] = q.imagens[0];
  const palavras = [...d.palavras.filter(w => w.b <= z.a), ...q.palavras.map(w => ({ ...w, a: w.a + z.a, b: w.b + z.a, p })), ...d.palavras.filter(w => w.a >= z.b).map(w => ({ ...w, a: w.a + dif, b: w.b + dif }))], conf = palavras.length ? palavras.reduce((s, w) => s + w.conf, 0) / palavras.length : 0;
  return { text: d.text.slice(0, z.a) + q.text + d.text.slice(z.b), ocrPages: d.ocrPages + (nova ? 1 : 0), conf, palavras, imagens, soltas: [...d.soltas, ...q.soltas], folhas: d.folhas.map((f, k) => (k < i ? f : k === i ? { ...f, b: z.a + q.text.length, p: nova ? p : f.p } : { ...f, a: f.a + dif, b: f.b + dif })), outras: [...d.outras.filter(w => w.p !== p), ...q.outras.map(w => ({ ...w, p }))] };
}

/* Ficha do imóvel em PDF: os dados confirmados e de onde cada um veio. Serve também para documento sem coordenadas. */
import { writePDF } from '../motor/pdf.js';
import { TOPO } from '../motor/marca.js';
import type { Folha } from '../motor/tipos';
import type { Doc } from './documento';
import { linhasConferidas, ORIGEM } from './imovel';
import { AZUL, GELO, SITE, VERDE } from './papel';
import { quebrar } from './relatorio';

export function fichaPdf(d: Doc, quando = new Date()): Uint8Array<ArrayBuffer> {
  const W = 210, H = 297, M = 15, U = W - 2 * M, PISO = 18, SUAVE = '526158', folhas: Folha[] = [], x = d.dados; let S!: Folha, y = 0;
  const texto = (px: number, py: number, s: string, h: number, color = '16231c', b = false, ha = 0) => { if (s) S.items.push({ t: 'text', layer: 'FOLHA', x: px, y: py, s, h, rot: 0, ha, va: 0, color, b }); }, caixa = (px: number, topo: number, w: number, h: number, fundo: string) => S.items.push({ t: 'poly', layer: 'FOLHA', fundo, pts: [[px, topo], [px + w, topo], [px + w, topo - h], [px, topo - h]] });
  const nova = () => { S = { w: W, h: H, items: [], ox: 0, oy: 0, m: 1 }; folhas.push(S); const lh = 14, a = H - 10; S.items.push({ t: 'img', layer: 'FOLHA', x: M, y: a - lh, lw: lh * TOPO.w / TOPO.h, lh }); texto(W - M, a - 6.4, 'Ficha do imóvel', 3, AZUL, true, 2); texto(W - M, a - 10.8, 'emitida em ' + quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), 2, SUAVE, false, 2); caixa(M, a - lh - 2, U, .9, AZUL); caixa(M, a - lh - 2, U * .28, .9, '1f8a67'); y = a - lh - 9; };
  const titulo = (t: string) => { if (y < PISO + 24) nova(); y -= 7; texto(M, y, t, 2.6, VERDE, true); y -= 3; }, paragrafo = (t: string, h: number, cor?: string) => quebrar(t, h, U).forEach(l => { if (y - h * 2 < PISO) nova(); y -= h * 2; texto(M, y, l, h, cor); });
  const C = [46, 92, U - 138], tabela = (l: [string, string, string][]) => {
    const cab = () => { caixa(M, y, U, 6.4, AZUL); let px = M; ['Campo', 'Informação', 'Origem'].forEach((t, i) => { texto(px + 2, y - 4.3, t, 1.9, 'ffffff', true); px += C[i]; }); y -= 6.4; }; cab();
    l.forEach((r, j) => { const q = r.map((t, i) => quebrar(t, 2, C[i] - 4, i === 1)), n = Math.max(...q.map(c => c.length)), alt = n * 4 + 2.6, vazio = r[2] === ORIGEM.ausente; if (y - alt < PISO) { nova(); cab(); } if (j % 2) caixa(M, y, U, alt, GELO); let px = M; q.forEach((c, i) => { c.forEach((t, k) => texto(px + 2, y - 4.3 - k * 4, t, 2, vazio && i ? 'b3261e' : i === 2 ? SUAVE : undefined, i === 1 && !vazio)); px += C[i]; }); y -= alt; S.items.push({ t: 'line', layer: 'FOLHA', x1: M, y1: y, x2: M + U, y2: y, color: 'cfd9d3', w: .15 }); });
  };
  const l = linhasConferidas(x), conf = l.filter(r => r[0].startsWith('Confrontante: ')).map((r): [string, string, string] => [r[0].slice(14), r[1], r[2]]);
  nova(); texto(M, y, 'Documento de origem', 1.7, SUAVE); y -= 1.5; paragrafo(d.arquivo, 2.2); titulo('Dados do imóvel'); tabela(l.filter(r => !r[0].startsWith('Confrontante: '))); if (conf.length) { titulo('Confrontantes'); tabela(conf); }
  if (x.literal?.trim()) { titulo('Confrontações como constam no documento'); paragrafo(x.literal.trim(), 2); }
  const c = x.conferido; y -= 5; paragrafo('Conferido por ' + (c?.quem || 'não informado') + (c ? ' em ' + new Date(c.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '') + '.', 1.9); paragrafo('Leitura automática revisada por quem confere. Esta ficha é documento de apoio e não substitui a certidão nem o original.', 1.9, SUAVE);
  folhas.forEach((g, i) => { S = g; texto(M, 10, SITE.nome + ' · ' + SITE.url, 1.7, SUAVE); texto(W - M, 10, 'Página ' + (i + 1) + ' de ' + folhas.length, 1.7, SUAVE, false, 2); });
  return writePDF(folhas, {}, 'Ficha do imóvel - ' + d.arquivo, TOPO);
}

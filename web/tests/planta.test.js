import { expect, test } from 'vitest';
import { Geo } from '../src/motor/geo.js';
import { Cad } from '../src/motor/cad.js';
import { Sample } from '../src/motor/amostra.js';
import { montarPlanta, FOLHAS } from '../src/motor/planta.js';
import { textWidth, writePDF } from '../src/motor/pdf.js';
import { parseXml } from '../src/motor/xml.js';

const crs = { datum: 'SIRGAS2000', zone: 24, south: true }, L = Sample.LOTE;
const opts = (v, folha, x) => { const k = Geo.verify(v, crs, 'plano', { dist: 0.01, az: null }); return { folha, title: 'LOTE EXEMPLO', grid: 'cross', area: k.area, perimeter: k.perimeter, rows: k.rows, mode: 'plano', origin: 'identificado no documento e confirmado pelo usuário', who: 'Teste', date: '23/12/2026', dados: { imovel: 'Lote 03' }, ...x }; };
const many = n => Array.from({ length: n }, (_, i) => ({ name: 'V' + i, e: 576050 + 400 * Math.cos(i / n * 6.2832), n: 8614700 + 300 * Math.sin(i / n * 6.2832), conf: 'Confrontante com nome comprido ' + i }));

for (const folha of Object.keys(FOLHAS)) test('Planta ' + folha + ': tudo dentro da folha', () => {
  for (const v of [L, many(12), many(150)]) {
    const p = montarPlanta(v, crs, opts(v, folha, { geoGrid: true }));
    p.sheets.forEach(s => {
      expect([s.w, s.h]).toEqual(FOLHAS[folha].slice(0, 2));
      s.items.forEach(i => {
        const pts = i.t === 'line' ? [[i.x1, i.y1], [i.x2, i.y2]] : i.t === 'poly' ? i.pts : [[i.x, i.y]];
        if (i.t === 'text' && !i.rot) { const w = textWidth(i.s, i.h), x = i.x - (i.ha === 1 ? w / 2 : i.ha === 2 ? w : 0); pts.push([x, i.y], [x + w, i.y]); }
        pts.forEach(q => { const x = (q[0] - s.ox) / s.m, y = (q[1] - s.oy) / s.m; expect(x >= -0.01 && x <= s.w + 0.01 && y >= -0.01 && y <= s.h + 0.01, JSON.stringify(i)).toBe(true); });
      });
    });
  }
});
test('Planta: vértices longos vão para outras folhas sem perder nenhum', () => {
  const v = many(150), p = montarPlanta(v, crs, opts(v, 'A3')); expect(p.sheets.length).toBeGreaterThan(1);
  const t = p.sheets.slice(1).flatMap(s => s.items).filter(i => i.layer === 'TABELA').map(i => i.s); v.forEach(q => expect(t).toContain(q.name));
});
test('Planta em DXF reproduz os vértices', () => { const p = montarPlanta(L, crs, opts(L, 'A4')), b = Cad.writeDXF(p, crs); expect(Cad.checkDXF(b, L)).toBeCloseTo(325.1625, 6); });
test('Planta: escala que não cabe explica o que fazer', () => { const v = many(12); expect(() => montarPlanta(v, crs, opts(v, 'A4', { scale: 500 }))).toThrow(/não cabe na folha A4. Use 1:/); });
test('PDF: índice aponta para os objetos', () => {
  const p = montarPlanta(L, crs, opts(L, 'A3')), s = String.fromCharCode(...writePDF(p.sheets, Cad.THEME, 'Teste (1)')), at = Number(/startxref\n(\d+)/.exec(s)[1]);
  expect(s.startsWith('xref', at)).toBe(true); [...s.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => expect(s.startsWith(i + 1 + ' 0 obj', Number(m[1]))).toBe(true)); expect(s).toContain('/MediaBox[0 0 1190.551 841.89]');
});
test('XML: CDATA, entidades e arquivo quebrado', () => { const r = parseXml('<?xml version="1.0"?><kml:kml a="x>y"><!-- c --><name><![CDATA[a<b]]> &amp; &#233;</name><v/></kml:kml>'); expect(r.name).toBe('kml'); expect(r.children[0].text).toBe('a<b & é'); expect(() => parseXml('<a><b></a>')).toThrow(); });

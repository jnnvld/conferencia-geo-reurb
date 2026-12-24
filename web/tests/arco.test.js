import { expect, test } from 'vitest';
import { Geo } from '../src/motor/geo.js';
import { Parser } from '../src/motor/parser.js';
import { Cad } from '../src/motor/cad.js';
import { Conf } from '../src/motor/conferencia.js';
import { montarPlanta } from '../src/motor/planta.js';
// Quadrado de 100 m com o lado leste em meia-lua: raio 100, corda 100, ângulo central de 60°.
const CRS = { datum: 'SIRGAS2000', zone: 24, south: true }, E0 = 576000, N0 = 8614000, R = 100, D = R * Math.PI / 3, SEG = R * R / 2 * (Math.PI / 3 - Math.sqrt(3) / 2);
const P = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([e, n], i) => ({ name: 'P' + (i + 1), e: E0 + e, n: N0 + n }));
const vert = esq => P.map((p, i) => ({ ...p, az: null, dist: i === 1 ? D : null, conf: '', arco: i === 1 ? { raio: R, esq } : null }));
const cena = v => { const k = Geo.verify(v, CRS, 'plano', { dist: 0.01, az: null }); return Cad.buildScene(v, CRS, { title: 'ARCO', area: k.area, perimeter: k.perimeter, mode: 'plano', rows: k.rows, origin: 'teste', grid: 'cross' }); };
const conf = t => { const r = Parser.parse(t); r.review = Conf.newReview(); return { r, v: r.polygons[0].vertices, k: Conf.evaluate(r.polygons[0], CRS, r, { mode: 'plano', tol: { dist: 0.01, az: null } }) }; };
const memorial = (curva, area = '') => 'SIRGAS 2000, fuso 24S. ' + area + 'Inicia-se no vértice P1, de coordenadas N ' + Geo.fmt(N0, 3) + 'm e E ' + Geo.fmt(E0, 3) + 'm; deste segue com azimute de 90°00\'00" e distância de 100,00 m até o vértice P2, de coordenadas N ' + Geo.fmt(N0, 3) + 'm e E ' + Geo.fmt(E0 + 100, 3) + 'm; deste segue ' + curva + ' até o vértice P3, de coordenadas N ' + Geo.fmt(N0 + 100, 3) + 'm e E ' + Geo.fmt(E0 + 100, 3) + 'm; deste segue com azimute de 270°00\'00" e distância de 100,00 m até o vértice P4, de coordenadas N ' + Geo.fmt(N0 + 100, 3) + 'm e E ' + Geo.fmt(E0, 3) + 'm; deste segue com azimute de 180°00\'00" e distância de 100,00 m até o vértice P1, ponto inicial da descrição.';

test('área e perímetro com o segmento circular', () => {
  const a = Geo.verify(vert(true), CRS, 'plano', { dist: 0.01, az: null }), b = Geo.verify(vert(false), CRS, 'plano', { dist: 0.01, az: null }), c = Geo.verify(vert(null), CRS, 'plano', { dist: 0.01, az: null });
  expect(a.area).toBeCloseTo(10000 + SEG, 6); expect(b.area).toBeCloseTo(10000 - SEG, 6); expect(c.area).toBeCloseTo(10000, 6); expect(a.perimeter).toBeCloseTo(300 + D, 6); expect(a.rows[1].status).toBe('ok');
});
test('o arco em segmentos converge para a área exata e fica na circunferência', () => {
  const d = Geo.densify(vert(true), 0.001); expect(Math.abs(Geo.signedArea(d))).toBeCloseTo(10000 + SEG, 0); const cx = E0 + 100 - R * Math.sqrt(3) / 2, cy = N0 + 50;
  d.filter(p => p.side === 1).forEach(p => expect(Math.hypot(p.e - cx, p.n - cy)).toBeCloseTo(R, 6)); expect(Math.max(...d.map(p => p.e))).toBeCloseTo(E0 + 100 + R * (1 - Math.sqrt(3) / 2), 2);
});
test('DXF com arco verdadeiro, relido igual', () => {
  const v = vert(true), b = Cad.writeDXF(cena(v), CRS); expect(Cad.checkDXF(b, v)).toBeCloseTo(10000 + SEG, 6); const s = Cad.readDXF(b.buffer).shapes.find(x => x.layer === 'PERIMETRO'); expect(s.vert[1][2]).toBeCloseTo(Math.tan(Math.PI / 12), 12); expect(s.pts.length).toBeGreaterThan(10);
  expect(() => Cad.checkDXF(b, vert(false))).toThrow(/não reproduziu/);
});
test('KML acompanha a curva', () => { const k = Cad.readKML(Cad.kmlFromVertices(vert(true), CRS, { title: 'x', area: 1, perimeter: 1, origin: '' })), pol = k.find(s => s.kind === 'path').pts.map(p => { const u = Geo.toUTM(p[1], p[0], CRS); return { e: u.e, n: u.n }; }); expect(Math.abs(Geo.signedArea(pol))).toBeCloseTo(10000 + SEG, 0); expect(k.filter(s => s.kind === 'point')).toHaveLength(4); });
test('planta cabe na folha e mostra raio e desenvolvimento', () => { const v = vert(true), k = Geo.verify(v, CRS, 'plano', { dist: 0.01, az: null }), f = montarPlanta(v, CRS, { folha: 'A3', title: 'ARCO', area: k.area, perimeter: k.perimeter, mode: 'plano', rows: k.rows, origin: '', grid: 'cross', dados: {}, who: '', date: '' }); const t = f.items.filter(i => i.t === 'text').map(i => i.s); expect(t).toContain('R=100,00 m'); expect(t).toContain('D=104,72 m'); expect(f.items.find(i => i.layer === 'PERIMETRO').bul[1]).toBeGreaterThan(0); });
test('redações de curva', () => {
  [['em curva à esquerda, com raio de 100,00 m e desenvolvimento de 104,72 m', true, 1], ['por uma curva à direita com desenvolvimento de 104,72 m e raio de 100,00 m', false, -1], ['em arco à esquerda, raio 100,00m, corda de 100,00 m', true, 1], ['com azimute de 0°00\'00" e distância de 100,00 m, em curva à esquerda com raio de 100,00 m', true, 1], ['em curva à direita de raio R=100,00 m e ângulo central de 60°00\'00"', false, -1]].forEach(([t, esq, s]) => {
    const x = conf(memorial(t)); expect(x.v, t).toHaveLength(4); expect(x.v[1].arco, t).toMatchObject({ raio: 100, esq }); expect(x.k.check.rows.map(r => r.status), t).toEqual(['ok', 'ok', 'ok', 'ok']); expect(x.k.check.area, t).toBeCloseTo(10000 + s * SEG, 1);
  });
});
test('sem o lado da curva: decide pela área declarada, ou pede', () => {
  const c = 'em curva com raio de 100,00 m e desenvolvimento de 104,72 m', a = conf(memorial(c, 'Área de ' + Geo.fmt(10000 + SEG, 2) + ' m². ')); expect(a.v[1].arco).toMatchObject({ esq: true, inferido: true }); expect(a.k.findings.some(f => /deduzido/.test(f.what))).toBe(true);
  const b = conf(memorial(c)); expect(b.v[1].arco.esq).toBeNull(); expect(b.k.check.area).toBeCloseTo(10000, 6); expect(b.k.findings.some(f => /não diz para que lado/.test(f.what))).toBe(true);
});
test('raio errado é apontado e raio impossível vira reta', () => { const c = r => conf(memorial('em curva à esquerda, com raio de ' + r + ' m e desenvolvimento de 104,72 m')); expect(c('150,00').k.check.rows[1].status).toBe('fail'); const x = c('40,00'); expect(x.k.findings.some(f => /maior que o diâmetro/.test(f.what))).toBe(true); });
test('cruzamento causado só pela curva é visto', () => { const v = vert(false); v[3].e = v[0].e = E0 + 95; v[1].arco.raio = 51; v[1].dist = 2 * 51 * Math.asin(50 / 51); expect(Geo.topology(v).cross.length).toBeGreaterThan(0); });
test('raio na descrição do terreno, sem curva, não vira arco', () => { const x = conf(memorial('com azimute de 0°00\'00" e distância de 100,00 m', 'Situado em um raio de 500 m da praça. ')); expect(x.v.every(p => !p.arco)).toBe(true); });

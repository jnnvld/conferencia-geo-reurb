import { expect, test } from 'vitest';
import { Geo } from '../src/motor/geo.js';
import { Parser } from '../src/motor/parser.js';
import { Conf } from '../src/motor/conferencia.js';
// Certidão fictícia: descrição primeiro, coordenadas só no fim, um lado em curva e outro irregular; "PO" é o P0 lido pelo OCR.
const V = [['P0', 600000, 8610000], ['P1', 600100, 8610100], ['P5', 600200, 8610150], ['P6', 600300, 8610000], ['P7', 600150, 8609900]].map(([name, e, n]) => ({ name, e, n }));
const lado = i => { const c = Geo.polar(V[i], V[i + 1]); return 'azimute plano ' + Geo.dms(c.az) + ' distancia de ' + Geo.fmt(c.dist, 2) + 'm'; };
const corda = Geo.polar(V[0], V[1]).dist, R = 500, L = 2 * R * Math.asin(corda / 2 / R);
const texto = `Partindo do PO situado no limite, segue pela rodovia: PO-P1 curva a esquerda raio ${R}.00m extensão ${Geo.fmt(L, 2)}m; P1-P5 ${lado(1)}. Dai segue com ${lado(2)} até o P6. Dai segue: P6-p7 ${lado(3)}. Dai segue em linha irregular numa extensão de 210,00m até o PO. Coordenadas UTM: ` + [...V, V[0]].map(p => `${p.name.replace('P0', 'PO')} E=${Geo.fmt(p.e, 4)}, N=${Geo.fmt(p.n, 4)}.`).join(' ');
test('lados descritos longe das coordenadas são ligados pelo nome', () => {
  const r = Parser.parse(texto), v = r.polygons[0].vertices; expect(r.polygons).toHaveLength(1); expect(v.map(x => x.name)).toEqual(V.map(x => x.name)); expect(v.map(x => x.dist != null)).toEqual([false, true, true, true, false]);
  r.review = Conf.newReview(); const k = Conf.evaluate(r.polygons[0], { datum: 'SIRGAS2000', zone: 24, south: true }, r, { mode: 'plano', tol: { dist: 0.01, az: null } }); expect(k.check.rows.map(x => x.status)).toEqual(['none', 'ok', 'ok', 'ok', 'none']);
  expect(r.notes.find(n => /curva de raio/.test(n))).toMatch(/P0–P1.*e confere com/); expect(r.notes.find(n => /irregular/.test(n))).toMatch(/P7–P0/);
});
test('nome repetido ou fora de ordem não é ligado', () => { const v = Parser.parse(texto.replace('P1-P5', 'P1-P7')).polygons[0].vertices; expect(v[1].dist).toBeNull(); });

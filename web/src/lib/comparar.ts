/* Compara dois documentos vértice a vértice, com início e sentido livres. */
import { Geo } from '../motor/geo.js';
import { Parser } from '../motor/parser.js';
import type { Avaliacao } from '../motor/tipos';
import { poligono, type Doc } from './documento';
const F = Geo.fmt;
export interface Comparacao { igual: boolean; texto: string; linhas: { a: string; b: string; d: number; ok: boolean }[] }
export function comparar(d: Doc, res: Avaliacao, texto: string): Comparacao {
  if (!res.check || !d.leitura) throw new Error('Resolva antes o sistema e as coordenadas do documento principal.');
  const r = Parser.parse(texto); if (!r.polygons.length) throw new Error('Nenhum perímetro reconhecido no segundo documento.');
  if (r.noCoords !== d.leitura.noCoords) throw new Error('Só um dos documentos traz coordenadas; não dá para comparar os vértices.');
  const p = poligono(d)!, A = p.vertices, crs = { datum: r.crs.datum || d.crs.datum, zone: r.crs.zone || d.crs.zone, south: r.crs.south }, T = res.check.tolDist;
  const outro = !(r.noCoords || Geo.isLocal(d.crs)) && Geo.isReady(crs) && Geo.isReady(d.crs) && (crs.datum !== d.crs.datum || crs.zone !== d.crs.zone || crs.south !== d.crs.south);
  const sets = r.polygons.map(q => { Geo.applyGeographic(q.vertices, crs); Geo.recomputeDerived(q.vertices); return { q, B: q.vertices.filter(x => x.e != null).map(x => ({ name: x.name, ...(outro ? Geo.reproject(x.e, x.n, crs, d.crs) : { e: x.e, n: x.n }) })) }; }).filter(s => s.B.length);
  if (!sets.length) throw new Error('Informe o sistema de referência antes de comparar.');
  const best = sets.map(s => { const m = Geo.match(A, s.B, T); return { ...s, m, soma: m.pairs.reduce((t, x) => t + Math.min(x.d, 1e4), 0) }; }).sort((x, y) => x.soma - y.soma)[0], { m, q, B } = best, notas: string[] = [];
  if (m.start) notas.push('O ponto inicial é diferente (' + B[m.start].name + ').'); if (m.reversed) notas.push('O sentido do caminhamento é inverso.');
  if (!r.crs.datum || !r.crs.zone) notas.push('O segundo documento não informa datum ou fuso; foi suposto o mesmo sistema do principal.');
  if (outro) notas.push('Coordenadas convertidas de ' + Geo.describe(crs) + ([crs.datum, d.crs.datum].some(x => Geo.transformKind(x) === 'parametros') ? ', por parâmetros, com precisão da ordem de metros.' : '.'));
  if (p.area && q.area && Math.abs(p.area - q.area) > Math.max(p.areaRes || 0, q.areaRes || 0) + 0.005) notas.push('Áreas declaradas diferentes: ' + F(p.area, 2) + ' m² e ' + F(q.area, 2) + ' m².');
  if (p.perimeter && q.perimeter && Math.abs(p.perimeter - q.perimeter) > 0.0051) notas.push('Perímetros declarados diferentes: ' + F(p.perimeter, 2) + ' m e ' + F(q.perimeter, 2) + ' m.');
  const linhas = A.map((a, i) => ({ a: a.name, b: B[m.pairs[i].j].name, d: m.pairs[i].d, ok: m.pairs[i].d <= T }));
  return { igual: m.equal, texto: (m.equal ? 'Mesmo polígono. ' : linhas.filter(x => x.ok).length + ' de ' + A.length + ' vértices coincidem (tolerância de ' + F(T, 3) + ' m); o segundo documento tem ' + B.length + '. ') + notas.join(' '), linhas };
}

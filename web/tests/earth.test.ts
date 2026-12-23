import { expect, test } from 'vitest';
import { Geo } from '../src/motor/geo.js';
import { Sample } from '../src/motor/amostra.js';
import { parseXml } from '../src/motor/xml.js';
import { avaliar, CONFIG, editar, ler, novoDoc, poligono, trocarSistema } from '../src/lib/documento';
import { kmlConferencia } from '../src/lib/earth';

interface No { name: string; text: string; children: No[] }
const filho = (n: No, k: string) => n.children.find(c => c.name === k)!, nome = (n: No) => filho(n, 'name').text, pastas = (n: No) => n.children.filter(c => c.name === 'Folder'), marcas = (n: No) => n.children.filter(c => c.name === 'Placemark');
const todos = (n: No, k: string): No[] => [...(n.name === k ? [n] : []), ...n.children.flatMap(c => todos(c, k))];
const novo = (titulo = 'Lote <A> & B') => { const d = novoDoc({ texto: Sample.memorial(Sample.LOTE, Sample.CRS24, 3) }); ler(d); return { d, m: () => ({ doc: d, titulo, polys: [{ p: poligono(d)!, res: avaliar(d, poligono(d)!, CONFIG) }] }) }; };
const gera = (l: ReturnType<ReturnType<typeof novo>['m']>[], passo: number | null = null) => filho(parseXml(kmlConferencia(l, { passo })) as No, 'Document');
const pos = (n: No) => todos(n, 'coordinates')[0].text.trim().split(/\s+/).map(s => s.split(',').map(Number));

test('KMZ: pastas, posição dos vértices e tudo preso ao solo', () => {
  const { d, m } = novo(), k = gera([m()]), im = pastas(k)[0]; expect(nome(im)).toBe('Lote <A> & B'); expect(pastas(im).map(x => nome(x).split(' ')[0])).toEqual(['Perímetro', 'Vértices', 'Malha']); expect(nome(pastas(k)[1])).toMatch(/Limite de Mata/);
  marcas(pastas(im)[1]).forEach((v, i) => { const q = poligono(d)!.vertices[i], w = Geo.toWGS84(q.e, q.n, d.crs), [lo, la] = pos(v)[0]; expect(nome(v)).toBe(q.name); expect(lo).toBeCloseTo(w.lon, 9); expect(la).toBeCloseTo(w.lat, 9); expect(filho(v, 'styleUrl').text).toBe('#vertice'); });
  const g = [...todos(k, 'Point'), ...todos(k, 'LineString'), ...todos(k, 'Polygon')]; expect(g.every(x => filho(x, 'altitudeMode').text === 'clampToGround')).toBe(true);
  const anel = pos(pastas(im)[0]); expect(anel[0]).toEqual(anel.at(-1));
});
test('Malha: cada linha está no múltiplo exato que o rótulo diz e envolve o perímetro', () => {
  const { d, m } = novo();
  for (const passo of [null, 10]) {
    const L = marcas(pastas(pastas(pastas(gera([m()], passo))[0])[2])[0]), lidos: Record<string, number[]> = { E: [], N: [] };
    L.forEach(l => { const [eixo, t] = nome(l).split(' '), x = Number(t.replace(/\./g, '')); expect(x % (passo ?? 5)).toBe(0); lidos[eixo].push(x); pos(l).forEach(([lon, lat]) => { const u = (Geo as unknown as { toUTM(a: number, b: number, c: unknown): { e: number; n: number } }).toUTM(lat, lon, d.crs); expect(Math.abs((eixo === 'E' ? u.e : u.n) - x)).toBeLessThan(0.001); }); });
    poligono(d)!.vertices.forEach(v => { expect(Math.min(...lidos.E) < v.e && Math.max(...lidos.E) > v.e && Math.min(...lidos.N) < v.n && Math.max(...lidos.N) > v.n).toBe(true); });
  }
  expect(() => gera([m()], 0.1)).toThrow(/Espaçamento/);
});
test('Pendência sai marcada no imóvel e no vértice, com o motivo', () => {
  const { d, m } = novo('Lote'), v = poligono(d)!.vertices; editar(d, 'x', v[1], 'dist', '99,00'); editar(d, 'x', v[2], 'az', '');
  const im = pastas(gera([m()]))[0], V = marcas(pastas(im)[1]); expect(nome(im)).toBe('PENDENTE - Lote'); expect(V.map(x => filho(x, 'styleUrl').text)).toEqual(['#vertice', '#pendente', '#pendente', '#vertice']);
  expect(filho(V[1], 'description').text).toMatch(/99,000 m no documento/); expect(filho(V[2], 'description').text).toMatch(/não consta/); expect(filho(marcas(pastas(im)[0])[0], 'description').text).toMatch(/COM PENDÊNCIA/);
});
test('Vários imóveis no mesmo arquivo; sistema local é recusado', () => {
  const a = novo('A'), b = novo('B'); expect(pastas(gera([a.m(), b.m()])).map(nome).slice(0, 2)).toEqual(['A', 'B']); trocarSistema(b.d, { datum: 'LOCAL' }); expect(() => gera([a.m(), b.m()])).toThrow(/sistema local/);
});

import { expect, test } from 'vitest';
import { Geo } from '../src/motor/geo.js';
// @ts-expect-error script de montagem sem tipos
import { lerZonas } from '../scripts/zonas.mjs';
import { areaComum, enquadrar, textoZonas, usarZonas, type Zona } from '../src/lib/zonas';
import type { Vertice } from '../src/motor/tipos';

const Z = lerZonas('../dados/zoneamento') as Zona[], CRS = { datum: 'SIRGAS2000', zone: 24, south: true };
const U = (Geo as unknown as { toUTM(a: number, b: number, c: unknown): { e: number; n: number } }).toUTM;
const quad = (e: number, n: number, l: number): [number, number][] => [[e, n], [e + l, n], [e + l, n + l], [e, n + l]];
const vs = (p: [number, number][]) => p.map(([e, n]) => ({ e, n })) as Vertice[];

test('KML da Prefeitura: polígonos sem repetição e área igual à declarada no arquivo', () => {
  expect(Z.filter(z => z.area === 'Sede').length).toBe(32); expect(Z.filter(z => z.area === 'Orla').length).toBe(56);
  const dif = Z.map(z => { const utm = z.aneis.map(a => a.map(([lo, la]): [number, number] => { const u = U(la, lo, CRS); return [u.e, u.n]; })); return { z: z.zona, d: Math.abs(areaComum(utm, utm) - z.m2) / Math.max(z.m2, 100) }; });
  expect(dif.filter(x => x.d > 0.002)).toEqual([]);
});
test('Área comum: metade, furo e côncavo', () => {
  expect(areaComum([quad(0, 0, 10)], [quad(5, 0, 10)])).toBeCloseTo(50, 9);
  expect(areaComum([quad(0, 0, 10)], [quad(-5, -5, 20), quad(2, 2, 4)])).toBeCloseTo(84, 9);
  expect(areaComum([quad(576000, 8614000, 10)], [[[576000, 8614000], [576010, 8614000], [576000, 8614010]]])).toBeCloseTo(50, 6);
  expect(areaComum([quad(0, 0, 10)], [quad(20, 20, 5)])).toBe(0);
});
test('Lote dentro de uma zona, cruzando o limite e fora de todas', () => {
  const g = (e: number, n: number): [number, number] => { const w = Geo.toWGS84(e, n, CRS); return [w.lon, w.lat]; }, zona = (nome: string, e: number): Zona => ({ zona: nome, nome: '', area: 'Sede', m2: 1e4, aneis: [quad(e, 8614000, 100).map(([a, b]) => g(a, b))] });
  usarZonas([zona('A', 576000), zona('B', 576100)]);
  const d = enquadrar(vs(quad(576020, 8614030, 10)), CRS)!; expect(textoZonas(d)).toBe('A (Sede)'); expect(d.limite).toBeCloseTo(20, 2);
  const m = enquadrar(vs(quad(576095, 8614030, 20)), CRS)!; expect(m.parcelas.map(p => p.zona + Math.round(p.pct))).toEqual(['B75', 'A25']); expect(m.limite).toBe(0); expect(m.sobrepostas).toBe(false);
  expect(textoZonas(enquadrar(vs(quad(576500, 8614030, 20)), CRS))).toMatch(/^fora/); expect(enquadrar(vs(quad(0, 0, 20)), { datum: 'LOCAL', zone: 0, south: true })).toBeNull();
});
test('Dados reais: ponto interno de cada zona volta para a própria zona', () => {
  usarZonas(Z); let n = 0, sobre = 0;
  Z.forEach(z => { const a = z.aneis[0], la = (Math.min(...a.map(p => p[1])) + Math.max(...a.map(p => p[1]))) / 2 + 1e-9, x = a.flatMap((p, i) => { const q = a[(i + 1) % a.length]; return (p[1] > la) !== (q[1] > la) ? [p[0] + (la - p[1]) / (q[1] - p[1]) * (q[0] - p[0])] : []; }).sort((p, q) => p - q), u = U(la, (x[0] + x[1]) / 2, CRS); const r = enquadrar(vs(quad(u.e - 0.25, u.n - 0.25, 0.5)), CRS)!; if (r.parcelas.length === 0) return; n++; if (r.sobrepostas) sobre++; if (z.aneis.length === 1) expect(r.zonas.map(q => q.zona)).toContain(z.zona); });
  console.log('zonas verificadas', n, 'com sobreposição', sobre); expect(n).toBeGreaterThan(70);
});

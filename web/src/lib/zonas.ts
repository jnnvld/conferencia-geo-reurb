/* Zoneamento (Lei 935/2023): em que zona o perímetro cai, por área, e a distância até o limite mais próximo. */
import { Geo } from '../motor/geo.js';
import type { Crs, Vertice } from '../motor/tipos';
import { temKml } from './documento';
type P = [number, number];
export interface Zona { zona: string; nome: string; area: 'Sede' | 'Orla'; m2: number; aneis: P[][] }
interface Pronta extends Zona { utm: P[][]; b: [number, number, number, number] }
export interface Parcela { zona: string; nome: string; area: string; m2: number; pct: number }
export interface Enquadramento { parcelas: Parcela[]; fora: number; sobrepostas: boolean; limite: number | null; zonas: Zona[] }
export const FONTE_ZONAS = 'Arquivos KMZ da Prefeitura, Lei 935/2023';
export const AVISO_ZONAS = 'Indicação aproximada, para verificar: a precisão dos polígonos e eventuais alterações da lei não foram informadas. Não substitui a consulta à Prefeitura.';
const REF: Crs = { datum: 'SIRGAS2000', zone: 24, south: true }, PERTO = 50;
const toUTM = (Geo as unknown as { toUTM(lat: number, lon: number, c: Crs): { e: number; n: number } }).toUTM;

let prontas: Pronta[] | null = null, pedido: Promise<boolean> | null = null;
const caixa = (r: P[][]): Pronta['b'] => { const b: Pronta['b'] = [Infinity, Infinity, -Infinity, -Infinity]; r.forEach(a => a.forEach(([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); })); return b; };
export function usarZonas(l: Zona[]) { prontas = l.map(z => { const utm = z.aneis.map(a => a.map(([lon, lat]): P => { const u = toUTM(lat, lon, REF); return [u.e, u.n]; })); return { ...z, utm, b: caixa(utm) }; }); }
/** Baixa as zonas hospedadas com o site, uma vez; nada do documento é enviado. */
export const carregarZonas = () => pedido ??= fetch('zonas.json').then(async r => { if (!r.ok) throw 0; usarZonas(await r.json()); return true; }).catch(() => { pedido = null; return false; });

type Lado = [number, number, number, number];
const lados = (r: P[][]): Lado[] => r.flatMap(a => a.map(([x, y], i): Lado => { const q = a[(i + 1) % a.length]; return [x, y, q[0], q[1]]; }));
/** Área comum a dois conjuntos de anéis (par-ímpar). Entre duas alturas sem vértice nem cruzamento a largura é linear: a do meio dá a área exata. */
export function areaComum(A: P[][], B: P[][]): number {
  const [ox, oy] = A[0][0], mv = (r: P[][]) => r.map(a => a.map(([x, y]): P => [x - ox, y - oy])), a = lados(mv(A)), cx = caixa(mv(A)), b = lados(mv(B)).filter(l => Math.max(l[1], l[3]) >= cx[1] && Math.min(l[1], l[3]) <= cx[3]);
  const ys = [...a, ...b].flatMap(l => [l[1], l[3]]);
  a.forEach(p => b.forEach(q => { const dx = p[2] - p[0], dy = p[3] - p[1], ex = q[2] - q[0], ey = q[3] - q[1], d = dx * ey - dy * ex; if (!d) return; const t = ((q[0] - p[0]) * ey - (q[1] - p[1]) * ex) / d, u = ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx) / d; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) ys.push(p[1] + t * dy); }));
  const Y = ys.filter(y => y >= cx[1] && y <= cx[3]).sort((p, q) => p - q), corta = (l: Lado[], y: number) => l.filter(s => (s[1] > y) !== (s[3] > y)).map(s => s[0] + (y - s[1]) / (s[3] - s[1]) * (s[2] - s[0])).sort((p, q) => p - q);
  let s = 0;
  for (let i = 1; i < Y.length; i++) { const h = Y[i] - Y[i - 1]; if (h < 1e-9) continue; const y = (Y[i] + Y[i - 1]) / 2, p = corta(a, y), q = corta(b, y); for (let j = 0; j + 1 < p.length; j += 2) for (let k = 0; k + 1 < q.length; k += 2) s += h * Math.max(0, Math.min(p[j + 1], q[k + 1]) - Math.max(p[j], q[k])); }
  return s;
}
function ate(x: number, y: number, l: Lado) { const dx = l[2] - l[0], dy = l[3] - l[1], t = Math.max(0, Math.min(1, ((x - l[0]) * dx + (y - l[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - l[0] - t * dx, y - l[1] - t * dy); }

/** null: sem posição no mapa ou zonas ainda não carregadas. */
export function enquadrar(v: Vertice[], crs: Crs): Enquadramento | null {
  if (!prontas || !temKml(crs) || v.length < 3 || v.some(p => !isFinite(p.e) || !isFinite(p.n) || p.e == null || p.n == null)) return null;
  let lote: P[]; try { lote = Geo.densify(v, 0.05).map(p => { const w = Geo.toWGS84(p.e, p.n, crs), u = toUTM(w.lat, w.lon, REF); return [u.e, u.n]; }); } catch { return null; }
  const total = areaComum([lote], [lote]), c = caixa([lote]); if (!(total > 0)) return null;
  const perto = prontas.filter(z => z.b[0] <= c[2] + PERTO && z.b[2] >= c[0] - PERTO && z.b[1] <= c[3] + PERTO && z.b[3] >= c[1] - PERTO), soma = new Map<string, Parcela>(), zonas: Zona[] = []; let tudo = 0, limite = Infinity;
  const L = lados([lote]);
  perto.forEach(z => {
    const m2 = areaComum([lote], z.utm); if (m2 > 0) { zonas.push(z); tudo += m2; const k = z.area + z.zona, x = soma.get(k) ?? { zona: z.zona, nome: z.nome, area: z.area, m2: 0, pct: 0 }; x.m2 += m2; x.pct = 100 * x.m2 / total; soma.set(k, x); }
    lados(z.utm).forEach(s => { if (Math.min(s[0], s[2]) > c[2] + PERTO || Math.max(s[0], s[2]) < c[0] - PERTO || Math.min(s[1], s[3]) > c[3] + PERTO || Math.max(s[1], s[3]) < c[1] - PERTO) return; L.forEach(l => { limite = Math.min(limite, ate(l[0], l[1], s), ate(s[0], s[1], l), ate(s[2], s[3], l)); }); });
  });
  const fora = Math.max(0, total - tudo);
  const parcelas = [...soma.values()].filter(x => x.m2 >= 0.01).sort((p, q) => q.m2 - p.m2);
  return { parcelas, fora: fora < 0.01 ? 0 : fora, sobrepostas: tudo > total + 0.01, limite: parcelas.length > 1 || (parcelas.length && fora >= 0.01) ? 0 : limite <= PERTO ? limite : null, zonas };
}
export function textoZonas(q: Enquadramento | null): string {
  if (!q) return 'não verificado'; const F = Geo.fmt;
  if (!q.parcelas.length) return 'fora das zonas da Sede e da Orla';
  return q.parcelas.map(p => p.zona + ' (' + p.area + ')' + (q.parcelas.length > 1 || q.fora ? ' ' + F(p.pct, 1) + '%' : '')).join('; ') + (q.fora ? '; sem zona ' + F(q.fora, 2) + ' m²' : '');
}

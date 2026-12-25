/* Endereço aproximado do perímetro: rua, localidade e CEP do cadastro de endereços do IBGE, guardado no próprio site. Nenhuma posição sai do aparelho. */
import { Geo } from '../motor/geo.js';
import { MUNICIPIO } from '../motor/municipio.js';
import type { Crs, Vertice } from '../motor/tipos';
import { temKml } from './documento';

type P = [number, number];
interface Base { locais: string[]; distritos: string[]; ceps: string[]; /** nome, local, distrito, CEP e pontos (diferenças, em 0,00001 grau) */ ruas: [string, number, number, number, number[]][] }
interface Ponto { la: number; lo: number; r: number }
export interface Endereco { lat: number; lon: number; /** Fora do município coberto. */ fora?: boolean; rua: string; local: string; distrito: string; cep: string; /** Metros até o endereço cadastrado mais próximo; 0 se está dentro do perímetro. */ dist: number; outras: string[]; texto: string }
export const FONTE_ENDERECO = 'IBGE, Cadastro Nacional de Endereços (Censo 2022)', CIDADE = 'Mata de São João - BA', LONGE = 100;

let base: Base | null = null, pontos: Ponto[] = [], pedido: Promise<boolean> | null = null;
export function usarEnderecos(b: Base) { base = b; pontos = b.ruas.flatMap(([, , , , f], r) => { const o: Ponto[] = []; let la = 0, lo = 0; for (let i = 0; i < f.length; i += 2) { la += f[i]; lo += f[i + 1]; o.push({ la: la / 1e5, lo: lo / 1e5, r }); } return o; }); }
export const carregarEnderecos = () => pedido ??= fetch('enderecos.json').then(async r => { if (!r.ok) throw 0; usarEnderecos(await r.json()); return true; }).catch(() => { pedido = null; return false; });

const dentro = (a: P[], x: number, y: number) => { let c = false; for (let i = 0, j = a.length - 1; i < a.length; j = i++) if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) c = !c; return c; };
const maisComum = (l: string[]) => { const n = new Map<string, number>(); l.forEach(x => n.set(x, (n.get(x) ?? 0) + 1)); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; };
export const metros = (d: number) => d < 1000 ? Geo.fmt(Math.max(1, Math.round(d)), 0) + ' m' : Geo.fmt(d / 1000, 1) + ' km';

/** null: sem posição no mapa ou cadastro ainda não carregado. */
export function localizar(v: Vertice[], crs: Crs): Endereco | null {
  if (!base || !temKml(crs) || v.length < 3) return null;
  let g: P[]; try { g = Geo.densify(v, 0.05).map(p => { const w = Geo.toWGS84(p.e, p.n, crs); return [w.lon, w.lat]; }); } catch { return null; } if (g.some(q => !isFinite(q[0]) || !isFinite(q[1]))) return null;
  const xs = g.map(q => q[0]), ys = g.map(q => q[1]), lon = (Math.min(...xs) + Math.max(...xs)) / 2, lat = (Math.min(...ys) + Math.max(...ys)) / 2, ky = 110574, kx = 111320 * Math.cos(lat * Math.PI / 180), B = base;
  const nada = { lat, lon, rua: '', local: '', distrito: '', cep: '', dist: Infinity, outras: [], texto: '' }; if (!MUNICIPIO.some(a => dentro(a, lon, lat))) return { ...nada, fora: true };
  const L = g.map(([x, y]): P => [(x - lon) * kx, (y - lat) * ky]), ate = (x: number, y: number) => { if (dentro(L, x, y)) return 0; let d = Infinity; L.forEach(([ax, ay], i) => { const [bx, by] = L[(i + 1) % L.length], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy)); }); return d; };
  const perto = pontos.map(p => ({ r: p.r, x: (p.lo - lon) * kx, y: (p.la - lat) * ky })).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).filter((p, i) => i < 60 || dentro(L, p.x, p.y)).map(p => ({ r: B.ruas[p.r], d: ate(p.x, p.y) })).sort((a, b) => a.d - b.d); if (!perto.length) return nada;
  const dist = perto[0].d, juntos = perto.filter(p => p.d <= dist + 60).slice(0, 25), local = maisComum(juntos.map(p => B.locais[p.r[1]]).filter(Boolean)), rua = dist <= LONGE ? maisComum(perto.filter(p => p.d === dist).map(p => p.r[0])) : '';
  const distrito = B.distritos[perto[0].r[2]], cep = maisComum(juntos.map(p => B.ceps[p.r[3]])).replace(/^(\d{5})(\d{3})$/, '$1-$2');
  const outras = rua ? [...new Set(perto.filter(p => p.d <= Math.max(dist + 15, 25) && p.r[0] !== rua).map(p => p.r[0]))].slice(0, 2) : [];
  const bairro = local && local !== rua && !rua.endsWith(' ' + local) ? local : '', texto = [rua, bairro, distrito !== 'Mata de São João' && distrito !== local ? 'distrito de ' + distrito : '', CIDADE, 'CEP ' + cep].filter(Boolean).join(', ');
  return { lat, lon, rua, local, distrito, cep, dist, outras, texto };
}

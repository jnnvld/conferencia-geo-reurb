/* Leitura de desenhos e dados geográficos: DXF, KML, KMZ, LandXML, GML, GPX, XML com coordenadas, GeoJSON e Shapefile. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Parser } from '../motor/parser.js';
import { parseXml, type No } from '../motor/xml.js';
import type { Crs, FormaCad } from '../motor/tipos';
import { abrirZip, decodificar } from './arquivos';

/** crs nulo: o arquivo não informa. Com geo, os pontos estão em longitude e latitude. */
export interface Vetor { tipo: string; formas: FormaCad[]; crs: Crs | null; geo: boolean; anotado: boolean; avisos: string[]; camadas?: Record<string, unknown> }
type P2 = [number, number]; type V3 = [number, number, number];
const EXT = /\.(dxf|kml|kmz|xml|gml|gpx|geojson|json|shp|zip)$/i;
export const ehVetor = (f: File) => EXT.test(f.name);
/** Acompanhantes do Shapefile, que não são documentos por si. */
export const ehAnexo = (f: File) => /\.(dbf|prj|shx|cpg|qpj|sbn|sbx|qmd)$/i.test(f.name);
const camada = (s: string) => (s || 'DADOS').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[<>/\\":;?*|=,`]/g, '_').trim().slice(0, 80) || 'DADOS';
const igual = (a: P2 | V3, b: P2 | V3, t: number) => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t;
const geografico = (l: P2[]) => l.length > 0 && l.every(p => Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
/** No Brasil, longitude e latitude quase não se confundem: decide a ordem pelos valores, não pela convenção do arquivo. */
function ordemGeo(l: P2[]): boolean { const lon = (x: number) => x >= -75 && x <= -28, lat = (y: number) => y >= -35 && y <= 6; const certo = l.filter(p => lon(p[0]) && lat(p[1])).length, troca = l.filter(p => lon(p[1]) && lat(p[0])).length; return troca > certo; }
const trocar = (f: FormaCad[]) => f.forEach(s => { s.pts = s.pts.map(p => [p[1], p[0]]); if (s.vert) s.vert = s.vert.map(p => [p[1], p[0], -p[2]]); });
const EPSG = (s: string) => { const m = /(?:EPSG|epsg)[^0-9]*(?:[\d.]*[:/#])?(\d{4,6})/.exec(s) || /^\s*(\d{4,6})\s*$/.exec(s); return m ? Geo.crsFromEpsg(+m[1]) : null; };
function sistemaDe(textos: (string | undefined)[]): (Crs & { geographic?: boolean }) | null {
  for (const t of textos) if (t) { const c = EPSG(t); if (c) return { ...c, zone: c.zone ?? 0, south: c.south ?? true }; }
  for (const t of textos) if (t) { const c = Parser.crsDe(t.replace(/_/g, ' ')); if (c.datum) return { datum: c.datum, zone: c.zone ?? 0, south: c.south && !/\d\s*N\b|north/i.test(t), geographic: !c.zone && !/utm/i.test(t) }; }
  return null;
}
const achar = (e: No, n: string): No[] => { const out: No[] = [], ir = (x: No) => { if (x.name === n) out.push(x); x.children.forEach(ir); }; ir(e); return out; };
const nums = (s: string) => s.trim().split(/[\s,]+/).map(Number).filter(isFinite);
/** Completa o Vetor: ordem dos eixos, fuso pela longitude e aviso quando algo foi trocado. */
function fechar(tipo: string, formas: FormaCad[], c: (Crs & { geographic?: boolean }) | null, avisos: string[], x: Partial<Vetor> = {}): Vetor {
  if (!formas.length) throw new Error('Nenhum ponto, linha ou polígono reconhecido no arquivo ' + tipo + '.');
  const todos = formas.flatMap(f => f.pts), geo = x.geo ?? ((c?.geographic === true && geografico(todos)) || (geografico(todos) && (!c || !c.zone) && todos.some(p => p[0] % 1 || p[1] % 1) && todos.every(p => (p[0] <= -28 && p[0] >= -75) || (p[1] <= -28 && p[1] >= -75))));
  if (geo && ordemGeo(todos)) trocar(formas);
  if (!geo && todos.every(p => p[0] >= 1e6 && p[1] >= 1e5 && p[1] < 1e6)) { trocar(formas); avisos.push('O arquivo traz N antes de E; a ordem foi ajustada.'); }
  const p = formas[0].pts[0]; let crs: Crs | null = c?.datum ? { datum: c.datum, zone: c.zone || 0, south: c.south } : null;
  if (geo) crs = { datum: crs?.datum ?? '', zone: Geo.zoneFromLon(p[0]), south: p[1] < 0 };
  return { tipo, formas, crs, geo, anotado: false, avisos, ...x };
}

/* ---------- KML ---------- */
function lerKml(textos: string[], tipo: string): Vetor { const f = textos.flatMap(t => Cad.readKML(t)); return fechar(tipo, f, { datum: 'WGS84', zone: 0, south: true, geographic: true }, []); }

/* ---------- LandXML ---------- */
function lerLandXml(r: No): Vetor {
  const avisos: string[] = [], im = achar(r, 'Imperial')[0], un = im?.attrs.linearUnit ?? '', k = !im ? 1 : /US/i.test(un) ? 1200 / 3937 : 0.3048; if (im) avisos.push('O LandXML estava em pés; as coordenadas foram convertidas para metros.');
  const cs = achar(r, 'CoordinateSystem')[0], a = cs?.attrs ?? {}, crs = sistemaDe([a.epsgCode, a.horizontalCoordinateSystemName, a.name, a.ogcWktCode, a.desc, a.horizontalDatum && a.projectedCoordinateSystemName ? a.horizontalDatum + ' ' + a.projectedCoordinateSystemName : a.horizontalDatum]);
  const cg = new Map<string, P2>(), pt = (e?: No): P2 | null => { if (!e) return null; const n = nums(e.text), q = n.length < 2 && e.attrs.pntRef ? cg.get(e.attrs.pntRef) : null; return q ?? (n.length >= 2 ? [n[1] * k, n[0] * k] : null); };
  const formas: FormaCad[] = [], pontos: FormaCad[] = [];
  achar(r, 'CgPoint').forEach(e => { const p = pt(e); if (!p) return; const nome = e.attrs.name ?? ''; if (nome) cg.set(nome, p); pontos.push({ kind: 'point', layer: 'PONTOS', name: nome, pts: [p] }); });
  achar(r, 'CgPoint').forEach(e => { if (e.attrs.name && !cg.has(e.attrs.name)) { const p = pt(e); if (p) cg.set(e.attrs.name, p); } });
  const nomeDe = (p: P2) => { for (const [n, q] of cg) if (igual(p, q, 0.0011)) return n; return ''; }, f = (e: No, n: string) => e.children.find(c => c.name === n);
  let espirais = 0;
  const geom = (g: No, nome: string, cam: string, area?: number) => {
    let v: V3[] = []; const solta = (fechada: boolean) => { if (v.length > 1) formas.push(comArcos({ kind: 'path', layer: cam, name: nome, pts: [], vert: v, closed: fechada, nomes: v.map(p => nomeDe([p[0], p[1]])), ...(area && { area }) })); v = []; };
    g.children.forEach(e => {
      let l: V3[] = []; const s = pt(f(e, 'Start')), z = pt(f(e, 'End'));
      if (e.name === 'Line' && s && z) l = [[...s, 0], [...z, 0]];
      else if (e.name === 'Curve' && s && z) { const c = pt(f(e, 'Center')), cw = e.attrs.rot === 'cw'; let b = 0; if (c) { const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), a1 = Math.atan2(z[1] - c[1], z[0] - c[0]); let t = cw ? a0 - a1 : a1 - a0; while (t <= 1e-9) t += 2 * Math.PI; b = Math.tan(t / 4) * (cw ? -1 : 1); } else if (+e.attrs.radius > 0) { const h = Math.hypot(z[0] - s[0], z[1] - s[1]) / 2 / (+e.attrs.radius * k); b = Math.tan(Math.asin(Math.min(1, h)) / 2) * (cw ? -1 : 1); } l = [[...s, b], [...z, 0]]; }
      else if (e.name === 'IrregularLine') { const p2 = f(e, 'PntList2D'), p3 = f(e, 'PntList3D'), n = nums((p2 ?? p3)?.text ?? ''), st = p2 ? 2 : 3; for (let i = 0; i + 1 < n.length; i += st) l.push([n[i + 1] * k, n[i] * k, 0]); if (s && (!l.length || !igual(l[0], s, 0.001))) l.unshift([...s, 0]); if (z && !igual(l[l.length - 1], z, 0.001)) l.push([...z, 0]); }
      else if (e.name === 'Chain') e.text.trim().split(/\s+/).forEach(n => { const q = cg.get(n); if (q) l.push([...q, 0]); });
      else if (e.name === 'Spiral' && s && z) { espirais++; l = [[...s, 0], [...z, 0]]; }
      if (l.length < 2) return; if (v.length && !igual(v[v.length - 1], l[0], 0.01)) solta(false); if (v.length) v[v.length - 1][2] = l[0][2]; v.push(...(v.length ? l.slice(1) : l));
    });
    if (v.length > 3 && igual(v[0], v[v.length - 1], 0.01)) { v.pop(); solta(true); } else if (v.length === 3 && igual(v[0], v[2], 0.01)) { v.pop(); solta(true); } else solta(false);
  };
  const ir = (e: No, nome: string, cam: string, area?: number) => { const c = { Parcel: 'PARCELAS', PlanFeature: 'FEICOES', Alignment: 'ALINHAMENTOS' }[e.name], ar = e.name === 'Parcel' ? +e.attrs.area * k * k || undefined : area; if (c) { nome = e.attrs.name ?? ''; cam = c; } if (e.name === 'CoordGeom') geom(e, nome, cam, ar); else e.children.forEach(x => ir(x, nome, cam, ar)); }; ir(r, '', 'GEOMETRIA');
  if (espirais) avisos.push(espirais + ' curva(s) de transição (espiral) foram lidas como reta.'); if (achar(r, 'Surface').length) avisos.push('As superfícies de terreno do LandXML não são convertidas.');
  return fechar('LandXML', [...formas, ...pontos], crs, avisos, { geo: false });
}
/** Preenche pts com as curvas em segmentos. */
function comArcos(f: FormaCad): FormaCad { const v = f.vert!; f.pts = Cad.curvas(v, !!f.closed); if (!v.some(p => p[2])) { f.pts = v.map(p => [p[0], p[1]]); } return f; }

/* ---------- GML ---------- */
function lerGml(r: No): Vetor {
  const formas: FormaCad[] = [], srs = new Set<string>(), GEOM = /^(Point|LineString|LinearRing|Polygon|PolygonPatch|LineStringSegment|Curve|Surface|Multi\w+|Arc|ArcString|Circle)$/; let arcos = 0;
  const ir = (e: No, cam: string, nome: string, dim: number, furo: boolean, tipo: string) => {
    if (e.attrs.srsName) srs.add(e.attrs.srsName); dim = +(e.attrs.srsDimension ?? e.attrs.dimension) || dim;
    if (e.children.some(c => c.children.some(g => GEOM.test(g.name)))) { cam = camada(e.name); nome = e.children.find(c => !c.children.length && /^(nome|name|nm_\w+|identificacao|codigo|matricula)$/i.test(c.name) && c.text.trim())?.text.trim() ?? nome; }
    if (/^(interior|innerBoundaryIs)$/.test(e.name)) furo = true; if (GEOM.test(e.name)) tipo = e.name; if (/^(Arc|ArcString|Circle)$/.test(e.name)) arcos++;
    if (e.name === 'pos' && /LinearRing|LineString/.test(tipo)) return;
    let pts: P2[] = [];
    if (/^(LinearRing|LineString)$/.test(e.name) && e.children.some(c => c.name === 'pos')) pts = e.children.filter(c => c.name === 'pos').map(c => nums(c.text).slice(0, 2) as P2);
    else if (e.name === 'posList') { const n = nums(e.text), d = dim || (n.length % 2 ? 3 : 2); for (let i = 0; i + 1 < n.length; i += d) pts.push([n[i], n[i + 1]]); }
    else if (e.name === 'coordinates') pts = e.text.trim().split(/\s+/).map(s => s.split(',').map(Number).slice(0, 2) as P2).filter(p => isFinite(p[0]) && isFinite(p[1]));
    else if (e.name === 'pos') { formas.push({ kind: 'point', layer: cam, name: nome, pts: [nums(e.text).slice(0, 2) as P2] }); return; }
    if (pts.length === 1 && tipo === 'Point') formas.push({ kind: 'point', layer: cam, name: nome, pts });
    else if (pts.length > 1) { const cl = pts.length > 3 && igual(pts[0], pts[pts.length - 1], 1e-9); if (cl) pts.pop(); formas.push({ kind: 'path', layer: cam, name: nome, pts, closed: cl || tipo === 'LinearRing', ...(furo && { furo }) }); }
    e.children.forEach(c => ir(c, cam, nome, dim, furo, tipo));
  };
  ir(r, 'GML', '', 0, false, ''); return fechar('GML', formas, sistemaDe([...srs]), arcos ? ['Os arcos do GML foram lidos como segmentos retos.'] : []);
}

/* ---------- GPX ---------- */
function lerGpx(r: No): Vetor {
  const p = (e: No): P2 => [+e.attrs.lon, +e.attrs.lat], nome = (e: No) => e.children.find(c => c.name === 'name')?.text.trim() ?? '', formas: FormaCad[] = [];
  const linha = (l: No[], n: string, cam: string) => { const pts = l.map(p), cl = pts.length > 3 && igual(pts[0], pts[pts.length - 1], 1e-9); if (cl) pts.pop(); if (pts.length > 1) formas.push({ kind: 'path', layer: cam, name: n, pts, closed: cl }); };
  achar(r, 'trk').forEach(t => achar(t, 'trkseg').forEach(s => linha(achar(s, 'trkpt'), nome(t), 'TRILHAS'))); achar(r, 'rte').forEach(t => linha(achar(t, 'rtept'), nome(t), 'ROTAS'));
  achar(r, 'wpt').forEach(e => formas.push({ kind: 'point', layer: 'PONTOS', name: nome(e), pts: [p(e)] }));
  return fechar('GPX', formas, { datum: 'WGS84', zone: 0, south: true, geographic: true }, ['GPX costuma vir de GPS de navegação, com erro de metros. Confira a origem dos pontos.']);
}

/* ---------- XML sem formato conhecido: procura listas de elementos com E/N ou latitude/longitude ---------- */
function lerXmlLivre(r: No): Vetor {
  const formas: FormaCad[] = [], valor = (s: string) => { const g = Parser.parseGrau(s); return g != null && !Number.isNaN(g) ? g : NaN; }; let texto = '';
  const campos = (e: No) => { const o: Record<string, string> = {}, por = (n: string, t: string) => { const k = Parser.coluna(n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')); if (k && t.trim() && !(k in o)) o[k] = t.trim(); }, ir = (x: No, nivel: number) => { Object.entries(x.attrs).forEach(([n, t]) => por(n, t)); x.children.forEach(c => { if (c.children.length) { if (nivel < 2) ir(c, nivel + 1); } else { por(c.name, c.text); Object.entries(c.attrs).forEach(([n, t]) => por(n, t)); } }); }; ir(e, 0); return o; };
  const ponto = (e: No): { p: P2; nome: string } | null => { const o = campos(e), g = o.lat && o.lon ? [valor(o.lon), valor(o.lat)] : o.e && o.n ? [Parser.parseNum(o.e, 'coord', /,\d+$/.test(o.e)), Parser.parseNum(o.n, 'coord', /,\d+$/.test(o.n))] : null; return g && isFinite(g[0]) && isFinite(g[1]) ? { p: [g[0], g[1]], nome: o.name ?? '' } : null; };
  const ir = (e: No, nome: string) => {
    texto += ' ' + Object.entries(e.attrs).map(a => a.join(' ')).join(' ').slice(0, 200) + ' ' + (e.children.length ? '' : e.name + ' ' + e.text.trim().slice(0, 80)); const nm = e.attrs.nome ?? e.attrs.name ?? nome, por = new Map<string, No[]>(); e.children.forEach(c => por.set(c.name, [...(por.get(c.name) ?? []), c]));
    const lidos = new Set<No>(); por.forEach((l, n) => { if (l.length < 3) return; const q = l.map(ponto); if (q.filter(Boolean).length < 3) return; const ok = q.filter(x => x != null); l.forEach(x => lidos.add(x)); const f: FormaCad = { kind: 'path', layer: camada(e.name), name: nm || n, pts: ok.map(x => x.p), nomes: ok.map(x => x.nome), closed: true }; if (igual(f.pts[0], f.pts[f.pts.length - 1], 1e-9)) { f.pts.pop(); f.nomes!.pop(); } formas.push(f); });
    e.children.forEach(c => { if (!lidos.has(c)) ir(c, nm); });
  }; ir(r, '');
  if (!formas.length) throw new Error('Este XML não traz coordenadas em um formato reconhecido. São lidos LandXML, GML, KML, GPX e listas de vértices com E e N ou latitude e longitude.');
  return fechar('XML', formas, sistemaDe([texto]), ['O XML não segue um padrão conhecido. Os vértices foram montados na ordem em que aparecem; confira o desenho.']);
}
export function lerXml(t: string): Vetor {
  const r = parseXml(t), n = r.name;
  if (n === 'kml') return lerKml([t], 'KML'); if (n === 'LandXML') return lerLandXml(r); if (n === 'gpx') return lerGpx(r);
  if (/posList|<(\w+:)?(LinearRing|LineString|Point)\b/.test(t) && /gml|srsName/i.test(t)) return lerGml(r);
  return lerXmlLivre(r);
}

/* ---------- GeoJSON ---------- */
interface G { type: string; coordinates?: unknown; geometries?: G[]; geometry?: G | null; features?: G[]; properties?: Record<string, unknown> | null; crs?: { properties?: { name?: string } }; name?: string }
export function lerGeoJson(t: string): Vetor {
  let r: G; try { r = JSON.parse(t.replace(/^\ufeff/, '')); } catch { throw new Error('O arquivo JSON está incompleto ou inválido.'); }
  if (!r || typeof r.type !== 'string') throw new Error('Este JSON não é um GeoJSON.'); const formas: FormaCad[] = [];
  const geom = (g: G | null | undefined, cam: string, nome: string) => {
    if (!g) return; const c = g.coordinates as never, pt = (p: number[]): P2 => [+p[0], +p[1]], ok = (l: P2[]) => l.every(p => isFinite(p[0]) && isFinite(p[1])), anel = (l: number[][], furo: boolean) => { const pts = l.map(pt); if (!ok(pts)) return; if (pts.length > 1 && igual(pts[0], pts[pts.length - 1], 1e-12)) pts.pop(); if (pts.length > 2) formas.push({ kind: 'path', layer: cam, name: nome, pts, closed: true, ...(furo && { furo }) }); }, linha = (l: number[][]) => { const pts = l.map(pt); if (pts.length > 1 && ok(pts)) formas.push({ kind: 'path', layer: cam, name: nome, pts, closed: false }); }, ponto = (p: number[]) => { if (ok([pt(p)])) formas.push({ kind: 'point', layer: cam, name: nome, pts: [pt(p)] }); };
    const pol = (l: number[][][]) => l.forEach((a, i) => anel(a, i > 0));
    ({ Point: () => ponto(c), MultiPoint: () => (c as number[][]).forEach(ponto), LineString: () => linha(c), MultiLineString: () => (c as number[][][]).forEach(linha), Polygon: () => pol(c), MultiPolygon: () => (c as number[][][][]).forEach(pol), GeometryCollection: () => g.geometries?.forEach(x => geom(x, cam, nome)) } as Record<string, () => void>)[g.type]?.();
  };
  const feat = (f: G) => { if (f.type !== 'Feature') { geom(f, 'DADOS', ''); return; } const p = f.properties ?? {}, k = (re: RegExp) => { const q = Object.keys(p).find(x => re.test(x) && p[x] != null && typeof p[x] !== 'object'); return q ? String(p[q]) : ''; }; geom(f.geometry, camada(k(/^(camada|layer)$/i) || r.name || 'DADOS'), k(/^(nome|name|vertice|identificacao|matricula|id)$/i)); };
  (r.type === 'FeatureCollection' ? r.features ?? [] : [r]).forEach(feat);
  const c = sistemaDe([r.crs?.properties?.name]), todos = formas.flatMap(f => f.pts), g = c ? undefined : geografico(todos);
  return fechar('GeoJSON', formas, c ?? (/CRS84/.test(r.crs?.properties?.name ?? '') || g ? { datum: 'WGS84', zone: 0, south: true, geographic: true } : null), []);
}

/* ---------- Shapefile ---------- */
export function sistemaDoPrj(t: string): (Crs & { geographic?: boolean }) | null {
  if (!t.trim()) return null; const c = sistemaDe([t.replace(/["_,[\]]+/g, ' ')]); if (/^\s*GEOG(CS|CRS)/i.test(t)) return c && { ...c, zone: 0, geographic: true };
  if (/PROJECTION\s*\["(?!Transverse_Mercator|Gauss_Kruger)([^"]+)"/i.test(t)) throw new Error('O Shapefile está na projeção ' + /PROJECTION\s*\["([^"]+)"/i.exec(t)![1].replace(/_/g, ' ') + ', que não é UTM. Exporte em UTM ou em coordenadas geográficas e tente de novo.');
  const mc = /central_meridian"\s*,\s*(-?[\d.]+)/i.exec(t), fn = /false_northing"\s*,\s*([\d.]+)/i.exec(t); if (!c) return null;
  return { datum: c.datum, zone: mc ? (+mc[1] + 183) / 6 : c.zone, south: fn ? +fn[1] > 0 : c.south, geographic: false };
}
function lerDbf(b: ArrayBuffer, cpg: string): Record<string, string>[] {
  const v = new DataView(b), n = v.getUint32(4, true), h = v.getUint16(8, true), tam = v.getUint16(10, true), dec = new TextDecoder(/utf-?8|65001/i.test(cpg) ? 'utf-8' : 'windows-1252'), lat = new TextDecoder('latin1'), cs: { n: string; at: number; l: number }[] = []; let at = 1;
  for (let p = 32; p + 32 <= h && v.getUint8(p) !== 13; p += 32) { const l = v.getUint8(p + 16); cs.push({ n: lat.decode(new Uint8Array(b, p, 11)).replace(/\0.*$/, ''), at, l }); at += l; }
  return Array.from({ length: n }, (_, i) => { const o: Record<string, string> = {}, p = h + i * tam; if (p + tam <= b.byteLength) cs.forEach(c => { o[c.n] = dec.decode(new Uint8Array(b, p + c.at, c.l)).replace(/\0/g, '').trim(); }); return o; });
}
export function lerShp(shp: ArrayBuffer, dbf: ArrayBuffer | null, prj: string, cpg: string, cam: string): Vetor {
  if (shp.byteLength < 100 || new DataView(shp).getInt32(0) !== 9994) throw new Error('O arquivo .shp é inválido.');
  const v = new DataView(shp), formas: FormaCad[] = [], avisos: string[] = [], at = dbf ? lerDbf(dbf, cpg) : []; let p = 100, i = 0; if (!prj.trim()) avisos.push('O Shapefile veio sem o arquivo .prj, que informa o sistema de coordenadas. Envie junto os arquivos .shp, .dbf e .prj, ou o ZIP.');
  const d = (q: number): P2 => [v.getFloat64(q, true), v.getFloat64(q + 8, true)];
  for (; p + 12 <= shp.byteLength; i++) {
    const tam = v.getInt32(p + 4) * 2, q = p + 8, t = v.getInt32(q, true) % 10, a = at[i] ?? {}, k = Object.keys(a), nome = a[k.find(x => /^(nome|name|vertice|codigo|cod_\w*|matricula|identific\w*|id)$/i.test(x) && a[x]) ?? ''] ?? ''; p = q + tam; if (tam < 4 || p > shp.byteLength) break;
    if (t === 1) formas.push({ kind: 'point', layer: cam, name: nome, pts: [d(q + 4)] }); else if (t === 8) for (let j = 0; j < v.getInt32(q + 36, true); j++) formas.push({ kind: 'point', layer: cam, name: nome, pts: [d(q + 40 + j * 16)] });
    else if (t === 3 || t === 5) {
      const np = v.getInt32(q + 36, true), nt = v.getInt32(q + 40, true), ini = Array.from({ length: np }, (_, j) => v.getInt32(q + 44 + j * 4, true)), base = q + 44 + np * 4, partes: FormaCad[] = [];
      ini.forEach((s, j) => { const pts: P2[] = []; for (let m = s; m < (ini[j + 1] ?? nt); m++) pts.push(d(base + m * 16)); const cl = pts.length > 3 && igual(pts[0], pts[pts.length - 1], 1e-9); if (cl) pts.pop(); if (pts.length < 2) return; const furo = t === 5 && j > 0 && Geo.signedArea(pts.map(x => ({ e: x[0], n: x[1] }))) > 0; partes.push({ kind: 'path', layer: cam, name: nome, pts, closed: t === 5 || cl, ...(furo && { furo }) }); });
      formas.push(...partes);
    }
  }
  return fechar('Shapefile', formas, sistemaDoPrj(prj), avisos);
}
const base = (n: string) => n.replace(/\.[^.]+$/, '').toLowerCase();
async function lerShps(l: { name: string; ler: () => Promise<ArrayBuffer | Uint8Array<ArrayBuffer>> }[]): Promise<Vetor> {
  const buf = async (n: string, e: string) => { const f = l.find(x => base(x.name) === n && x.name.toLowerCase().endsWith(e)); if (!f) return null; const b = await f.ler(); return b instanceof Uint8Array ? b.slice().buffer : b; }, vs: Vetor[] = [];
  for (const f of l.filter(x => /\.shp$/i.test(x.name))) { const n = base(f.name), dbf = await buf(n, '.dbf'), prj = await buf(n, '.prj'), cpg = await buf(n, '.cpg'); try { vs.push(lerShp((await buf(n, '.shp'))!, dbf, prj ? decodificar(prj) : '', cpg ? decodificar(cpg) : '', camada(f.name.replace(/^.*[/\\]/, '').replace(/\.[^.]+$/, '')))); } catch (e) { if (l.filter(x => /\.shp$/i.test(x.name)).length === 1) throw e; } }
  return unir(vs, 'Shapefile');
}
function unir(vs: Vetor[], tipo: string): Vetor {
  if (!vs.length) throw new Error('Nenhum dado reconhecido dentro do arquivo.'); const a = vs[0]; if (vs.length === 1) return a;
  const mesmo = vs.filter(v => v.geo === a.geo && v.crs?.datum === a.crs?.datum && (a.geo || (v.crs?.zone === a.crs?.zone && v.crs?.south === a.crs?.south)));
  return { ...a, tipo, formas: mesmo.flatMap(v => v.formas), avisos: [...new Set(mesmo.flatMap(v => v.avisos)), ...(mesmo.length < vs.length ? [vs.length - mesmo.length + ' parte(s) em outro sistema de coordenadas ficaram de fora; envie-as separadamente.'] : [])] };
}

/** Um arquivo, ou o conjunto .shp + .dbf + .prj. */
export async function lerVetor(files: File[], o: { dev?: number } = {}): Promise<Vetor> {
  const f = files.find(x => !ehAnexo(x)) ?? files[0], n = f.name;
  if (ehAnexo(f)) throw new Error('O arquivo ' + n + ' só acompanha o Shapefile. Envie também o .shp, ou o ZIP com todos.');
  if (/\.shp$/i.test(n)) { const l = files.map(x => ({ name: x.name, ler: () => x.arrayBuffer() })); return lerShps(l.filter(x => base(x.name) === base(n))); }
  const buf = await f.arrayBuffer();
  if (/\.(kmz|zip)$/i.test(n)) {
    const z = abrirZip(buf).filter(x => !/(^|\/)(__MACOSX|\.)/.test(x.name)), kml = z.filter(x => /\.kml$/i.test(x.name)); if (z.some(x => /\.shp$/i.test(x.name))) return lerShps(z);
    if (kml.length) return lerKml(await Promise.all(kml.map(async x => decodificar(await x.ler()))), /z$/i.test(n) ? 'KMZ' : 'KML');
    const d = z.filter(x => EXT.test(x.name) && !/\.zip$/i.test(x.name)); if (!d.length) throw new Error(/z$/i.test(n) ? 'O KMZ não contém arquivo KML.' : 'O ZIP não traz Shapefile, KML, DXF, XML nem GeoJSON. Para documentos, envie os arquivos sem compactar.');
    return lerVetor([new File([await d[0].ler()], d[0].name)], o);
  }
  if (/\.dxf$/i.test(n)) { const d = Cad.readDXF(buf, { dev: o.dev }), sk = Object.entries(d.skipped).map(([k, q]) => q + ' ' + k).join(', '); if (!d.shapes.length) throw new Error('Nenhum objeto reconhecido no DXF.'); return { tipo: 'DXF', formas: d.shapes, crs: d.crs, geo: false, anotado: !!d.crs, avisos: sk ? ['Entidades ignoradas: ' + sk + '.'] : [] }; }
  const t = decodificar(buf); if (/^\s*[{[]/.test(t)) return lerGeoJson(t); if (/^\ufeff?\s*</.test(t)) return lerXml(t);
  throw new Error('O conteúdo de ' + n + ' não corresponde à extensão do arquivo.');
}

/* ---------- desenho -> tabela de vértices, para a conferência ---------- */
const areaDe = (f: FormaCad, geo: boolean) => { const c = Math.cos((f.pts[0][1] || 0) * Math.PI / 180); return Math.abs(Geo.signedArea(f.pts.map(p => (geo ? { e: p[0] * 111320 * c, n: p[1] * 110700 } : { e: p[0], n: p[1] })))); };
const NOME = /^[A-Z]{0,4}[-. ]?\d{1,5}[A-Z]?$|^[A-Z0-9]{3,4}-[MPVO]-\d{1,6}$/i;
const escrever = (x: number, casas: number) => { const s = String(+x.toFixed(casas)).split('.'); return s[0] + (s[1] ? ',' + s[1] + (s[1].length === 3 ? '0' : '') : ''); };
export function paraTexto(v: Vetor, arquivo: string): string {
  const avisos = [...v.avisos], tol = v.geo ? 5e-9 : 0.0005; let P = v.formas.filter(f => f.kind === 'path' && !f.circ);
  if (v.anotado) { const q = P.filter(f => /^(PERIMETRO|LOTES)$/.test(f.layer)); if (q.length) P = q; }
  const furos = P.filter(f => f.furo).length; if (furos) avisos.push(furos + ' vão(s) interno(s) do polígono não entram na conferência; a área calculada é a do contorno externo.');
  let pol = P.filter(f => f.closed && !f.furo && (f.vert ?? f.pts).length > 2);
  if (!pol.length) { const j = Cad.joinLines(P, v.geo ? 1e-7 : 0.01); pol = j.shapes.filter(f => f.closed && f.pts.length > 2); if (pol.length) avisos.push('O contorno estava em linhas soltas e foi unido; maior folga: ' + Geo.fmt(v.geo ? j.maxGap * 111320 : j.maxGap, 4) + ' m.'); }
  if (!pol.length) { const l = P.filter(f => !f.furo && (f.vert ?? f.pts).length > 2).sort((a, b) => b.pts.length - a.pts.length)[0]; if (l) { pol = [{ ...l, closed: true }]; avisos.push('A linha estava aberta. Foi fechada do último ao primeiro ponto; confira se é mesmo um perímetro.'); } }
  const pts = v.formas.filter(f => f.kind === 'point'); if (!pol.length && pts.length > 2) { pol = [{ kind: 'path', layer: 'PONTOS', name: '', closed: true, pts: pts.map(p => p.pts[0]), nomes: pts.map(p => p.name) }]; avisos.push('O arquivo só traz pontos. O perímetro foi montado na ordem do arquivo; confira o desenho.'); }
  if (!pol.length) throw new Error('O arquivo ' + v.tipo + ' não traz polígono, contorno nem três pontos para formar um perímetro.');
  pol = pol.map(f => ({ f, a: areaDe(f, v.geo) })).sort((a, b) => b.a - a.a).filter((x, i, l) => !l.slice(0, i).some(y => Math.abs(x.a - y.a) < 1e-6 * y.a && x.f.pts.length === y.f.pts.length && x.f.pts.every(p => y.f.pts.some(q => igual(p, q, tol))))).map(x => x.f);
  if (pol.length > 60) { avisos.push('O arquivo tem ' + pol.length + ' polígonos; vieram os 60 maiores. Para converter todos, use a aba Converter.'); pol = pol.slice(0, 60); }
  const rot = v.formas.filter(f => f.kind !== 'path' && f.name && (f.kind === 'point' || NOME.test(f.name.trim()))), perto = v.geo ? 5e-7 : 0.05;
  const linhas: string[] = [], c = v.crs, varios = pol.length > 1; let arcos = false;
  pol.forEach((f, k) => {
    let w: V3[] = (f.vert ?? f.pts.map(p => [p[0], p[1], 0] as V3)).map(p => [...p] as V3), nm = f.nomes?.slice() ?? w.map(() => ''); const manter = w.map((p, i) => !i || !igual(p, w[i - 1], tol)); w = w.filter((_, i) => manter[i]); nm = nm.filter((_, i) => manter[i]); if (w.length > 3 && igual(w[0], w[w.length - 1], tol)) { w.pop(); nm.pop(); }
    w.forEach((p, i) => { if (!nm[i]) nm[i] = rot.find(r => r.kind === 'point' && igual(r.pts[0], p, perto))?.name ?? ''; });
    if (!v.geo && nm.some(n => !n)) { // rótulos de texto: cada um vai para o vértice mais próximo, se não houver outro quase à mesma distância
      const d = new Map<number, { t: string; d: number }>(); rot.filter(r => r.kind === 'text').forEach(r => { const o = w.map((p, i) => ({ i, d: Math.hypot(p[0] - r.pts[0][0], p[1] - r.pts[0][1]) })).sort((a, b) => a.d - b.d); if (o[0].d < o[1].d * 0.6 && !(d.get(o[0].i)!?.d <= o[0].d)) d.set(o[0].i, { t: r.name.trim(), d: o[0].d }); });
      const u = [...d.values()].map(x => x.t); if (d.size >= w.length / 2 && new Set(u).size === u.length) d.forEach((x, i) => { if (!nm[i]) nm[i] = x.t; });
    }
    const id = (k + 1) + (f.name || f.layer ? ' - ' + (f.name || f.layer).replace(/[;"\r\n]/g, ' ') : '');
    w.forEach((p, i) => { const q = w[(i + 1) % w.length], b = p[2], th = 4 * Math.atan(Math.abs(b)), corda = Math.hypot(q[0] - p[0], q[1] - p[1]), R = b ? corda * (1 + b * b) / (4 * Math.abs(b)) : 0; if (b) arcos = true; linhas.push([...(varios ? [id] : []), (nm[i] ?? '').replace(/[;"\r\n]/g, ' ').trim(), v.geo ? escrever(p[1], 10) : escrever(p[0], 4), v.geo ? escrever(p[0], 10) : escrever(p[1], 4), b && th > Math.PI ? escrever(R * th, 4) : '', b ? escrever(R, 4) : '', b ? (b > 0 ? 'esquerda' : 'direita') : ''].join(';')); });
  });
  const sis = c?.datum === 'LOCAL' ? 'local, coordenadas arbitrárias' : c?.datum ? Geo.DATUMS[c.datum].label + (v.geo ? ', coordenadas geográficas' : c.zone ? ' / UTM fuso ' + c.zone + (c.south ? 'S' : 'N') : '') : 'não consta do arquivo';
  return ['Arquivo lido: ' + arquivo + ' (' + v.tipo + ')', 'Sistema de coordenadas: ' + sis, ...(!varios && pol[0].area ? ['Área: ' + Geo.fmt(pol[0].area, 2) + ' m²'] : []), ...avisos.map(a => 'Observação: ' + a), ...(arcos ? ['Observação: O desenho tem curvas; elas vieram com raio e lado.'] : []), '',
    [...(varios ? ['Perímetro'] : []), 'Vértice', ...(v.geo ? ['Latitude', 'Longitude'] : ['E (m)', 'N (m)']), 'Distância (m)', 'Raio (m)', 'Curva'].join(';'), ...linhas].join('\n');
}

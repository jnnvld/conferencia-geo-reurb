/* Escrita de LandXML, GeoJSON, Shapefile e tabela de vértices a partir das mesmas formas do DXF e do KML. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import type { Crs, FormaCad, Poligono } from '../motor/tipos';
import { zip, type Entrada } from './arquivos';
const esc = (s: unknown) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type V3 = [number, number, number];
const verts = (s: FormaCad): V3[] => s.vert ?? s.pts.map(p => [p[0], p[1], 0]), en = (l: [number, number][]) => l.map(p => ({ e: p[0], n: p[1] }));
const area = (l: [number, number][]) => Geo.signedArea(en(l)), compr = (s: FormaCad) => s.pts.reduce((t, p, i) => { const q = s.pts[i + 1] ?? (s.closed ? s.pts[0] : null); return q ? t + Math.hypot(q[0] - p[0], q[1] - p[1]) : t; }, 0);
/** O perímetro conferido como formas: contorno com arcos e um ponto por vértice. */
export function formasDe(polys: Poligono[], titulo: string): FormaCad[] {
  return polys.flatMap((p, k) => { const v = p.vertices, bul = v.map((_, i) => Geo.bulgeOf(v, i)), nome = titulo + (polys.length > 1 ? ' - Perímetro ' + (k + 1) : ''); return [{ kind: 'path', layer: 'PERIMETRO', name: nome, closed: true, pts: Geo.densify(v).map(q => [q.e, q.n] as [number, number]), vert: v.map((q, i) => [q.e, q.n, bul[i]] as V3), nomes: v.map(q => q.name) }, ...v.map(q => ({ kind: 'point' as const, layer: 'VERTICES', name: q.name, pts: [[q.e, q.n]] as [number, number][] }))] as FormaCad[]; });
}

export function geojson(S: FormaCad[], crs: Crs, titulo: string): string {
  const c = (p: [number, number]) => { const w = Geo.toWGS84(p[0], p[1], crs); return [+w.lon.toFixed(10), +w.lat.toFixed(10)]; }, anel = (s: FormaCad, ccw: boolean) => { const l = area(s.pts) > 0 === ccw ? s.pts : s.pts.slice().reverse(); return [...l, l[0]].map(c); }; // RFC 7946: contorno anti-horário, furo horário
  const f = S.filter(s => !s.furo).map(s => { const pol = s.kind === 'path' && s.closed && s.pts.length > 2; return { type: 'Feature', properties: { nome: s.name || '', camada: s.layer, ...(pol && { area_m2: +(Math.abs(area(s.pts)) - Cad.furosDe(S, s).reduce((t, x) => t + Math.abs(area(x.pts)), 0)).toFixed(3) }), ...(s.kind === 'path' && { comprimento_m: +compr(s).toFixed(3) }) }, geometry: s.kind !== 'path' ? { type: 'Point', coordinates: c(s.pts[0]) } : pol ? { type: 'Polygon', coordinates: [anel(s, true), ...Cad.furosDe(S, s).map(x => anel(x, false))] } : { type: 'LineString', coordinates: s.pts.map(c) } }; });
  return JSON.stringify({ type: 'FeatureCollection', name: titulo, sistema_de_origem: Geo.describe(crs), features: f });
}

export function landxml(S: FormaCad[], crs: Crs, titulo: string, quando = new Date()): string {
  const n = (x: number) => String(+x.toFixed(6)), P = (p: V3 | [number, number]) => n(p[1]) + ' ' + n(p[0]), local = Geo.isLocal(crs), cod = Geo.epsg(crs);
  const geom = (s: FormaCad) => { const v = verts(s); return '<CoordGeom>' + v.map((p, i) => { const q = v[i + 1] ?? (s.closed ? v[0] : null); if (!q) return ''; const b = p[2], c = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!b) return '<Line length="' + n(c) + '"><Start>' + P(p) + '</Start><End>' + P(q) + '</End></Line>'; const k = (1 - b * b) / (4 * b), R = c * (1 + b * b) / (4 * Math.abs(b)), ctr: [number, number] = [(p[0] + q[0]) / 2 - (q[1] - p[1]) * k, (p[1] + q[1]) / 2 + (q[0] - p[0]) * k]; return '<Curve rot="' + (b > 0 ? 'ccw' : 'cw') + '" crvType="arc" radius="' + n(R) + '" chord="' + n(c) + '" length="' + n(R * 4 * Math.atan(Math.abs(b))) + '"><Start>' + P(p) + '</Start><Center>' + P(ctr) + '</Center><End>' + P(q) + '</End></Curve>'; }).join('') + '</CoordGeom>'; };
  const usado = new Map<string, number>(), unico = (s: string) => { const k = usado.get(s) ?? 0; usado.set(s, k + 1); return k ? s + ' (' + (k + 1) + ')' : s; };
  const cam = S.filter(s => s.kind === 'path' && verts(s).length > 1), par = cam.filter(s => s.closed && !s.furo), lin = cam.filter(s => !s.closed || s.furo), pts = S.filter(s => s.kind === 'point'), d = quando.toISOString();
  const pontos = pts.map((s, i) => '<CgPoint name="' + esc(unico(s.name || 'PT-' + (i + 1))) + '">' + P(s.pts[0]) + '</CgPoint>').join('\n'); usado.clear();
  return '<?xml version="1.0" encoding="UTF-8"?>\n<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.landxml.org/schema/LandXML-1.2 http://www.landxml.org/schema/LandXML-1.2/LandXML-1.2.xsd" version="1.2" date="' + d.slice(0, 10) + '" time="' + d.slice(11, 19) + '" readOnly="false" language="Portuguese">\n'
    + '<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="decimal degrees" directionUnit="decimal degrees"/></Units>\n'
    + (local ? '' : '<CoordinateSystem name="' + esc(Geo.DATUMS[crs.datum].label + ' UTM fuso ' + crs.zone + (crs.south ? 'S' : 'N')) + '" desc="' + esc(Geo.describe(crs)) + '"' + (cod ? ' epsgCode="' + cod + '"' : '') + '/>\n') + '<Project name="' + esc(titulo) + '"/>\n<Application name="Conferência Geo REURB"/>\n'
    + (pontos ? '<CgPoints>\n' + pontos + '\n</CgPoints>\n' : '') + (par.length ? '<Parcels>\n' + par.map((s, i) => '<Parcel name="' + esc(unico(s.name || s.layer + ' ' + (i + 1))) + '" area="' + n(Math.abs(areaExata(s))) + '" desc="' + esc(s.layer) + '">' + geom(s) + '</Parcel>').join('\n') + '\n</Parcels>\n' : '')
    + (lin.length ? '<PlanFeatures>\n' + lin.map((s, i) => '<PlanFeature name="' + esc(unico(s.name || s.layer + ' ' + (i + 1))) + '" desc="' + esc(s.layer) + '">' + geom(s) + '</PlanFeature>').join('\n') + '\n</PlanFeatures>\n' : '') + '</LandXML>\n';
}
/** Área com o segmento circular exato de cada arco. */
export function areaExata(s: FormaCad): number { const v = verts(s); return area(v.map(p => [p[0], p[1]])) + v.reduce((t, p, i) => { const b = p[2]; if (!b) return t; const q = v[(i + 1) % v.length], c = Math.hypot(q[0] - p[0], q[1] - p[1]), R = c * (1 + b * b) / (4 * Math.abs(b)), th = 4 * Math.atan(Math.abs(b)); return t + Math.sign(b) * R * R / 2 * (th - Math.sin(th)); }, 0); }

/* ---------- Shapefile ---------- */
function prj(c: Crs): string {
  const g: Record<string, string> = { SIRGAS2000: 'GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]]', WGS84: 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]]', SAD69: 'GEOGCS["GCS_South_American_1969",DATUM["D_South_American_1969",SPHEROID["GRS_1967_Truncated",6378160.0,298.25]]', SAD6996: 'GEOGCS["SAD69(96)",DATUM["D_South_American_Datum_1969_96",SPHEROID["GRS_1967_Truncated",6378160.0,298.25]]', CORREGO: 'GEOGCS["GCS_Corrego_Alegre",DATUM["D_Corrego_Alegre",SPHEROID["International_1924",6378388.0,297.0]]', CORREGO61: 'GEOGCS["Corrego Alegre 1961",DATUM["D_Corrego_Alegre_1961",SPHEROID["International_1924",6378388.0,297.0]]', CHUA: 'GEOGCS["GCS_Chua",DATUM["D_Chua",SPHEROID["International_1924",6378388.0,297.0]]' };
  return 'PROJCS["' + c.datum + '_UTM_Zone_' + c.zone + (c.south ? 'S' : 'N') + '",' + g[c.datum] + ',PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",' + (c.south ? '10000000.0' : '0.0') + '],PARAMETER["Central_Meridian",' + Geo.centralMeridian(c.zone).toFixed(1) + '],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
}
function dbf(l: { nome: string; camada: string; a: number | null; c: number | null }[], d: Date): Uint8Array<ArrayBuffer> {
  const cs = ([['NOME', 'C', 100, 0], ['CAMADA', 'C', 80, 0], ['AREA_M2', 'N', 19, 3], ['COMPR_M', 'N', 19, 3]] as [string, string, number, number][]), tam = 1 + cs.reduce((t, c) => t + c[2], 0), h = 33 + cs.length * 32, b = new Uint8Array(h + tam * l.length + 1), v = new DataView(b.buffer), enc = new TextEncoder();
  b.set([3, d.getFullYear() - 1900, d.getMonth() + 1, d.getDate()]); v.setUint32(4, l.length, true); v.setUint16(8, h, true); v.setUint16(10, tam, true); cs.forEach((c, i) => { const p = 32 + i * 32; b.set(enc.encode(c[0]), p); b[p + 11] = c[1].charCodeAt(0); b[p + 16] = c[2]; b[p + 17] = c[3]; }); b[h - 1] = 13; b.fill(32, h, h + tam * l.length); b[b.length - 1] = 26;
  l.forEach((r, i) => { let p = h + i * tam + 1; [r.nome, r.camada, r.a, r.c].forEach((x, k) => { const w = cs[k][2]; if (typeof x === 'string') { let u = enc.encode(x); while (u.length > w) { x = [...x].slice(0, -1).join(''); u = enc.encode(x); } b.set(u, p); } else if (x != null) b.set(enc.encode(x.toFixed(3).padStart(w)), p); p += w; }); }); return b;
}
export function shapefile(S: FormaCad[], crs: Crs, nome: string, quando = new Date()): Entrada[] {
  const out: Entrada[] = [], grava = (tipo: 1 | 3 | 5, suf: string, l: FormaCad[]) => {
    if (!l.length) return; const recs = l.map(s => {
      if (tipo === 1) { const v = new DataView(new ArrayBuffer(20)); v.setInt32(0, 1, true); v.setFloat64(4, s.pts[0][0], true); v.setFloat64(12, s.pts[0][1], true); return v; }
      const an = tipo === 5 ? [s, ...Cad.furosDe(S, s)].map((x, i) => { const q = area(x.pts) < 0 === !i ? x.pts : x.pts.slice().reverse(); return [...q, q[0]]; }) : [s.pts], n = an.reduce((t, a) => t + a.length, 0), v = new DataView(new ArrayBuffer(44 + an.length * 4 + n * 16)), b = Cad.bbox(en(an.flat())); // contorno horário, furo anti-horário
      v.setInt32(0, tipo, true); [b.x0, b.y0, b.x1, b.y1].forEach((x, i) => v.setFloat64(4 + i * 8, x, true)); v.setInt32(36, an.length, true); v.setInt32(40, n, true); let at = 0, p = 44 + an.length * 4; an.forEach((a, i) => { v.setInt32(44 + i * 4, at, true); at += a.length; a.forEach(q => { v.setFloat64(p, q[0], true); v.setFloat64(p + 8, q[1], true); p += 16; }); }); return v;
    });
    const tam = recs.reduce((t, r) => t + 8 + r.byteLength, 100), b = Cad.bbox(en(l.flatMap(s => s.pts))), cab = (v: DataView, t: number) => { v.setInt32(0, 9994); v.setInt32(24, t / 2); v.setInt32(28, 1000, true); v.setInt32(32, tipo, true); [b.x0, b.y0, b.x1, b.y1].forEach((x, i) => v.setFloat64(36 + i * 8, x, true)); }, shp = new Uint8Array(tam), shx = new Uint8Array(100 + recs.length * 8), A = new DataView(shp.buffer), B = new DataView(shx.buffer); cab(A, tam); cab(B, shx.length); let p = 100;
    recs.forEach((r, i) => { A.setInt32(p, i + 1); A.setInt32(p + 4, r.byteLength / 2); shp.set(new Uint8Array(r.buffer), p + 8); B.setInt32(100 + i * 8, p / 2); B.setInt32(104 + i * 8, r.byteLength / 2); p += 8 + r.byteLength; });
    const N = nome + suf; out.push({ name: N + '.shp', data: shp }, { name: N + '.shx', data: shx }, { name: N + '.dbf', data: dbf(l.map(s => ({ nome: s.name || '', camada: s.layer, a: tipo === 5 ? Math.abs(areaExata(s)) - Cad.furosDe(S, s).reduce((t, x) => t + Math.abs(areaExata(x)), 0) : null, c: tipo === 1 ? null : compr(s) })), quando) }, { name: N + '.cpg', data: 'UTF-8' }); if (!Geo.isLocal(crs)) out.push({ name: N + '.prj', data: prj(crs) });
  };
  grava(5, '_poligonos', S.filter(s => s.kind === 'path' && s.closed && !s.furo && s.pts.length > 2)); grava(3, '_linhas', S.filter(s => s.kind === 'path' && !s.closed && s.pts.length > 1)); grava(1, '_pontos', S.filter(s => s.kind !== 'path'));
  return out;
}
export const zipShapefile = (S: FormaCad[], crs: Crs, nome: string) => zip(shapefile(S, crs, nome));

/** Tabela de vértices para planilha; o próprio site a lê de volta. */
export function tabela(S: FormaCad[], crs: Crs, conf: string[][] = []): string {
  const pol = S.filter(s => s.kind === 'path' && verts(s).length > 1), local = Geo.isLocal(crs), L: string[][] = [['Perímetro', 'Vértice', 'E (m)', 'N (m)', ...(local ? [] : ['Latitude', 'Longitude']), 'Azimute', 'Distância (m)', 'Raio (m)', 'Curva', 'Confrontante']], dado = (nome: string, v: V3[], fechada: boolean, nm: string[], cf: string[]) => v.forEach((p, i) => {
    const q = v[i + 1] ?? (fechada ? v[0] : null), g = local ? null : Geo.toGeo(p[0], p[1], crs), k = q && Geo.polar({ e: p[0], n: p[1] }, { e: q[0], n: q[1] }), b = p[2], R = k && b ? k.dist * (1 + b * b) / (4 * Math.abs(b)) : 0, n4 = (x: number) => x.toFixed(4).replace('.', ',');
    L.push([nome, nm[i] ?? '', n4(p[0]), n4(p[1]), ...(g ? [g.lat.toFixed(9).replace('.', ','), g.lon.toFixed(9).replace('.', ',')] : []), k ? Geo.dms(k.az) : '', k ? n4(b ? R * 4 * Math.atan(Math.abs(b)) : k.dist) : '', b ? n4(R) : '', b ? (b > 0 ? 'esquerda' : 'direita') : '', cf[i] ?? '']);
  });
  pol.forEach((s, i) => dado((i + 1) + (s.name || s.layer ? ' - ' + (s.name || s.layer) : ''), verts(s), !!s.closed, s.nomes ?? [], conf[i] ?? [])); if (!pol.length) S.filter(s => s.kind === 'point').forEach(s => { const g = local ? null : Geo.toGeo(s.pts[0][0], s.pts[0][1], crs), n4 = (x: number) => x.toFixed(4).replace('.', ','); L.push(['', s.name, n4(s.pts[0][0]), n4(s.pts[0][1]), ...(g ? [g.lat.toFixed(9).replace('.', ','), g.lon.toFixed(9).replace('.', ',')] : []), '', '', '', '', '']); });
  if (L.length < 2) throw new Error('Não há linhas, polígonos nem pontos para a tabela.');
  const cel = (s: string) => { const t = /^[=+@]/.test(s) || /^-(?!\d)/.test(s) ? "'" + s : s; return /[;"\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }; return '\ufeffSistema de coordenadas: ' + (local && !crs.falta ? 'local, arbitrário' : Geo.describe(crs)) + '\r\n' + L.map(r => r.map(cel).join(';')).join('\r\n') + '\r\n';
}


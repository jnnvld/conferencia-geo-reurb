/* Geodésia: UTM (série de Krüger), mudança de datum e conferência do perímetro. */
import { MUNICIPIO } from './municipio.js';
const RAD = Math.PI / 180;

// Translações para SIRGAS2000 (dx, dy, dz em metros).
// SAD-69: IBGE R.PR 01/2005. Córrego Alegre: IBGE (via SAD-69). Chuá: valor aproximado.
const DATUMS = {
  SIRGAS2000: { label: 'SIRGAS 2000', a: 6378137, rf: 298.257222101, t: [0, 0, 0] },
  WGS84: { label: 'WGS 84', a: 6378137, rf: 298.257223563, t: [0, 0, 0] },
  SAD69: { label: 'SAD-69', a: 6378160, rf: 298.25, t: [-67.35, 3.88, -38.22], legacy: true },
  SAD6996: { label: 'SAD-69 (96)', a: 6378160, rf: 298.25, t: [-67.35, 3.88, -38.22], legacy: true },
  CORREGO: { label: 'Córrego Alegre 1970-72', a: 6378388, rf: 297, t: [-206.05, 168.28, -3.82], legacy: true },
  CORREGO61: { label: 'Córrego Alegre 1961', a: 6378388, rf: 297, t: null, legacy: true }, // só com grade NTv2
  CHUA: { legacy: true, label: 'Astro Chuá', a: 6378388, rf: 297, t: [-144.35, 242.88, -33.2] }
};

function tmParams(d) {
  const f = 1 / d.rf, n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  return {
    e: Math.sqrt(f * (2 - f)),
    A: d.a / (1 + n) * (1 + n2 / 4 + n4 / 64),
    al: [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280],
    be: [n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360, n2 / 48 + n3 / 15 - 437 * n4 / 1440, 17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280]
  };
}
const centralMeridian = zone => zone * 6 - 183;
const zoneFromLon = lon => Math.floor((lon + 180) / 6) + 1;
const isLocal = crs => !crs || crs.datum === 'LOCAL';
const isReady = crs => !!crs && (crs.datum === 'LOCAL' || (!!DATUMS[crs.datum] && crs.zone >= 1 && crs.zone <= 60));

function toUTM(lat, lon, crs) {
  const p = tmParams(DATUMS[crs.datum]);
  const s = Math.sin(lat * RAD), l = (lon - centralMeridian(crs.zone)) * RAD;
  const t = Math.sinh(Math.atanh(s) - p.e * Math.atanh(p.e * s));
  const x1 = Math.atan2(t, Math.cos(l)), y1 = Math.asinh(Math.sin(l) / Math.hypot(t, Math.cos(l)));
  let x = x1, y = y1;
  p.al.forEach((a, i) => { const k = 2 * (i + 1); x += a * Math.sin(k * x1) * Math.cosh(k * y1); y += a * Math.cos(k * x1) * Math.sinh(k * y1); });
  return { e: 500000 + 0.9996 * p.A * y, n: (crs.south ? 1e7 : 0) + 0.9996 * p.A * x };
}
function toGeo(e, n, crs) {
  const p = tmParams(DATUMS[crs.datum]);
  const x = (n - (crs.south ? 1e7 : 0)) / (0.9996 * p.A), y = (e - 500000) / (0.9996 * p.A);
  let x1 = x, y1 = y;
  p.be.forEach((b, i) => { const k = 2 * (i + 1); x1 -= b * Math.sin(k * x) * Math.cosh(k * y); y1 -= b * Math.cos(k * x) * Math.sinh(k * y); });
  const q = Math.atanh(Math.sin(x1) / Math.cosh(y1));
  let s = Math.tanh(q);
  for (let i = 0; i < 8; i++) s = Math.tanh(q + p.e * Math.atanh(p.e * s));
  return { lat: Math.asin(s) / RAD, lon: centralMeridian(crs.zone) + Math.atan2(Math.sinh(y1), Math.cos(x1)) / RAD };
}
function toECEF(lat, lon, h, d) {
  const f = 1 / d.rf, e2 = f * (2 - f), s = Math.sin(lat * RAD), c = Math.cos(lat * RAD);
  const N = d.a / Math.sqrt(1 - e2 * s * s);
  return [(N + h) * c * Math.cos(lon * RAD), (N + h) * c * Math.sin(lon * RAD), (N * (1 - e2) + h) * s];
}
function fromECEF(v, d) {
  const f = 1 / d.rf, e2 = f * (2 - f), p = Math.hypot(v[0], v[1]);
  let lat = Math.atan2(v[2], p * (1 - e2));
  for (let i = 0; i < 8; i++) { const s = Math.sin(lat); lat = Math.atan2(v[2] + e2 * d.a / Math.sqrt(1 - e2 * s * s) * s, p); }
  return { lat: lat / RAD, lon: Math.atan2(v[1], v[0]) / RAD };
}
/* ---------- grades NTv2 (.gsb) carregadas pelo usuário ---------- */
const GRIDS = {};
function readNTv2(buf) {
  const v = new DataView(buf), str = p => String.fromCharCode(...new Uint8Array(buf, p, 8)).trim();
  if (buf.byteLength < 352 || str(0) !== 'NUM_OREC') throw new Error('O arquivo não é uma grade NTv2 (.gsb).');
  const le = v.getInt32(8, true) === 11, i32 = p => v.getInt32(p + 8, le), f64 = p => v.getFloat64(p + 8, le);
  if (i32(0) !== 11) throw new Error('Cabeçalho NTv2 inválido.');
  const unit = String.fromCharCode(...new Uint8Array(buf, 56, 8)).trim(), k = { SECONDS: 1, MINUTES: 60, DEGREES: 3600 }[unit];
  if (!k) throw new Error('Unidade da grade NTv2 não reconhecida: ' + unit);
  const n = i32(32), subs = []; let p = 176;
  for (let i = 0; i < n; i++) {
    const s = { s: f64(p + 64) * k, n: f64(p + 80) * k, e: f64(p + 96) * k, w: f64(p + 112) * k, dy: f64(p + 128) * k, dx: f64(p + 144) * k, count: i32(p + 160), at: p + 176 };
    s.nx = Math.round((s.w - s.e) / s.dx) + 1; s.ny = Math.round((s.n - s.s) / s.dy) + 1;
    if (s.nx * s.ny !== s.count || s.at + s.count * 16 > buf.byteLength) throw new Error('Grade NTv2 incompleta ou corrompida.');
    subs.push(s); p = s.at + s.count * 16;
  }
  subs.sort((a, b) => a.dx - b.dx);
  return { shift(lat, lon) { // segundos somados à latitude e à longitude (leste positivo)
    const y = lat * 3600, x = -lon * 3600, s = subs.find(q => y >= q.s && y <= q.n && x >= q.e && x <= q.w);
    if (!s) throw new Error('Há ponto fora da área da grade NTv2. A transformação não foi feita.');
    const fx = (x - s.e) / s.dx, fy = (y - s.s) / s.dy, i = Math.min(s.nx - 2, Math.floor(fx)), j = Math.min(s.ny - 2, Math.floor(fy)), a = fx - i, b = fy - j;
    const at = (ii, jj, o) => v.getFloat32(s.at + (jj * s.nx + ii) * 16 + o, le), mix = o => (1 - a) * (1 - b) * at(i, j, o) + a * (1 - b) * at(i + 1, j, o) + (1 - a) * b * at(i, j + 1, o) + a * b * at(i + 1, j + 1, o);
    return { lat: mix(0) * k / 3600, lon: -mix(4) * k / 3600 };
  } };
}
const isModern = d => d === 'SIRGAS2000' || d === 'WGS84';
// 'exato', 'grade', 'parametros' (ordem de metros) ou 'sem-grade' (não transforma)
const transformKind = d => isModern(d) ? 'exato' : GRIDS[d] ? 'grade' : DATUMS[d].t ? 'parametros' : 'sem-grade';
function toSirgas(lat, lon, d) {
  if (isModern(d)) return { lat, lon };
  if (GRIDS[d]) { const s = GRIDS[d].shift(lat, lon); return { lat: lat + s.lat, lon: lon + s.lon }; }
  const a = DATUMS[d]; if (!a.t) throw new Error(a.label + ' só pode ser transformado com a grade NTv2 do IBGE. Carregue o arquivo .gsb.');
  return fromECEF(toECEF(lat, lon, 0, a).map((c, i) => c + a.t[i]), DATUMS.SIRGAS2000);
}
function fromSirgas(lat, lon, d) {
  if (isModern(d)) return { lat, lon };
  if (GRIDS[d]) { let q = { lat, lon }; for (let i = 0; i < 6; i++) { const s = GRIDS[d].shift(q.lat, q.lon); q = { lat: lat - s.lat, lon: lon - s.lon }; } return q; }
  const b = DATUMS[d]; if (!b.t) throw new Error(b.label + ' só pode ser transformado com a grade NTv2 do IBGE. Carregue o arquivo .gsb.');
  return fromECEF(toECEF(lat, lon, 0, DATUMS.SIRGAS2000).map((c, i) => c - b.t[i]), b);
}
function shift(lat, lon, from, to) { if (from === to) return { lat, lon }; const s = toSirgas(lat, lon, from); return fromSirgas(s.lat, s.lon, to); }

/* ---------- EPSG ---------- */
function epsg(c) {
  if (isLocal(c) || !isReady(c)) return null; const z = c.zone, S = c.south;
  switch (c.datum) {
    case 'SIRGAS2000': return S ? (z >= 18 && z <= 25 ? 31960 + z : null) : (z >= 18 && z <= 22 ? 31954 + z : null);
    case 'WGS84': return (S ? 32700 : 32600) + z;
    case 'SAD69': return S && z >= 18 && z <= 25 ? 29170 + z : null;
    case 'SAD6996': return S && z >= 21 && z <= 25 ? 5510 + z : null;
    case 'CORREGO': return S && z >= 21 && z <= 25 ? 22500 + z : null;
    case 'CORREGO61': return S && z >= 21 && z <= 24 ? 5515 + z : null;
    default: return null;
  }
}
const GEOG = { 4674: 'SIRGAS2000', 4326: 'WGS84', 4618: 'SAD69', 5527: 'SAD6996', 4225: 'CORREGO', 5524: 'CORREGO61' };
function crsFromEpsg(code) {
  if (GEOG[code]) return { datum: GEOG[code], geographic: true };
  for (const datum of Object.keys(DATUMS)) for (let zone = 18; zone <= 25; zone++) for (const south of [true, false]) if (epsg({ datum, zone, south }) === code) return { datum, zone, south };
  return null;
}
// Dentro do limite de Mata de São João (BA), malha municipal do IBGE. Serve de alerta, não de prova de limite.
function inMata(p) { let c = false; MUNICIPIO.forEach(R => { for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > p.lat) !== (R[j][1] > p.lat) && p.lon < (R[j][0] - R[i][0]) * (p.lat - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; }); return c; }
function toWGS84(e, n, crs) { const p = toGeo(e, n, crs); return shift(p.lat, p.lon, crs.datum, 'WGS84'); }
function reproject(e, n, from, to) {
  const p = toGeo(e, n, from), q = shift(p.lat, p.lon, from.datum, to.datum);
  return toUTM(q.lat, q.lon, to);
}

const norm360 = a => ((a % 360) + 360) % 360;
const angDiff = (a, b) => { const d = norm360(a - b); return d > 180 ? d - 360 : d; };
function polar(p, q) { const de = q.e - p.e, dn = q.n - p.n; return { az: norm360(Math.atan2(de, dn) / RAD), dist: Math.hypot(de, dn) }; }
function forward(p, az, dist) { return { e: p.e + dist * Math.sin(az * RAD), n: p.n + dist * Math.cos(az * RAD) }; }
function signedArea(v) { let s = 0; v.forEach((p, i) => { const q = v[(i + 1) % v.length]; s += (p.e - v[0].e) * (q.n - v[0].n) - (q.e - v[0].e) * (p.n - v[0].n); }); return s / 2; }
/* ---------- lados em curva ----------
   v[i].arco = { raio, esq }: o lado que começa em v[i] é um arco de circunferência; esq = curva à esquerda de quem caminha (null: o documento não diz).
   v[i].dist é o desenvolvimento. A forma sai sempre das coordenadas: corda e raio definem o arco. */
const chordOf = (R, L) => 2 * R * Math.sin(Math.min(L, 2 * Math.PI * R) / 2 / R);
const reach = p => (p.arco && p.arco.raio > 0 && p.dist != null ? chordOf(p.arco.raio, p.dist) : p.dist); // distância em linha reta até o próximo vértice
function arcOf(v, i, chord) {
  const p = v[i], a = p.arco; if (!a || !(a.raio > 0)) return null; const R = a.raio, c = chord ?? polar(p, v[(i + 1) % v.length]).dist;
  if (!(c > 0) || c > 2 * R + 0.05) return null;
  const half = Math.asin(Math.min(1, c / 2 / R)), th = 2 * (p.dist > Math.PI * R ? Math.PI - half : half), s = a.esq == null ? 0 : a.esq ? 1 : -1;
  return { R, th, s, chord: c, half, len: R * th, seg: s * R * R / 2 * (th - Math.sin(th)), bulge: s * Math.tan(th / 4) };
}
const bulgeOf = (v, i) => arcOf(v, i)?.bulge || 0;
// Ponto a uma fração t do arco de p a q com o "bulge" do DXF; devolve também o azimute da tangente.
function arcAt(p, q, b, t) {
  const th = 4 * Math.atan(b), k = (1 - b * b) / (4 * b), cx = (p.e + q.e) / 2 - (q.n - p.n) * k, cy = (p.n + q.n) / 2 + (q.e - p.e) * k, a = th * t, ux = p.e - cx, uy = p.n - cy, x = ux * Math.cos(a) - uy * Math.sin(a), y = ux * Math.sin(a) + uy * Math.cos(a), s = Math.sign(b);
  return { e: cx + x, n: cy + y, az: norm360(Math.atan2(-y * s, x * s) / RAD) };
}
function sideAt(v, i, t) { const p = v[i], q = v[(i + 1) % v.length], b = bulgeOf(v, i); return b ? arcAt(p, q, b, t) : { e: p.e + (q.e - p.e) * t, n: p.n + (q.n - p.n) * t, az: polar(p, q).az }; }
// Perímetro com os arcos em segmentos (desvio máximo dev, em metros); "side" é o lado de onde o ponto saiu.
function densify(v, dev = 0.002) {
  return v.flatMap((p, i) => { const g = arcOf(v, i), out = [{ e: p.e, n: p.n, side: i }]; if (!g || !g.bulge) return out; const n = Math.min(2000, Math.max(4, Math.ceil(g.th / (2 * Math.acos(Math.max(0, 1 - Math.min(1, dev / g.R))))))); for (let k = 1; k < n; k++) { const z = arcAt(p, v[(i + 1) % v.length], g.bulge, k / n); out.push({ e: z.e, n: z.n, side: i }); } return out; });
}
// O mesmo para um desenho: pontos [x, y] e um bulge por ponto.
function flatten(pts, bul, closed, dev) { if (!bul) return pts; return pts.flatMap((p, i) => { const q = pts[i + 1] || (closed ? pts[0] : null), b = q && bul[i]; if (!b) return [p]; const c = Math.hypot(q[0] - p[0], q[1] - p[1]), R = c * (1 + b * b) / (4 * Math.abs(b)), n = Math.min(2000, Math.max(4, Math.ceil(4 * Math.atan(Math.abs(b)) / (2 * Math.acos(Math.max(0, 1 - Math.min(1, (dev || 0.01) / R))))))), P = { e: p[0], n: p[1] }, Q = { e: q[0], n: q[1] }; return [p, ...Array.from({ length: n - 1 }, (_, k) => { const z = arcAt(P, Q, b, (k + 1) / n); return [z.e, z.n]; })]; }); }
const areaWithArcs = v => signedArea(v) + v.reduce((s, _, i) => s + (arcOf(v, i)?.seg || 0), 0);
function perimeter(v) { return v.reduce((s, p, i) => s + polar(p, v[(i + 1) % v.length]).dist, 0); }

// Plano topográfico local (leste, norte) com origem em "o".
function enu(p, o, d) {
  const a = toECEF(p.lat, p.lon, p.h || 0, d), b = toECEF(o.lat, o.lon, o.h || 0, d);
  const [x, y, z] = a.map((c, i) => c - b[i]);
  const sf = Math.sin(o.lat * RAD), cf = Math.cos(o.lat * RAD), sl = Math.sin(o.lon * RAD), cl = Math.cos(o.lon * RAD);
  return { e: -sl * x + cl * y, n: -sf * cl * x - sf * sl * y + cf * z };
}

// Vértices sem coordenada no documento são obtidos por azimute + distância.
function recomputeDerived(v) {
  v.forEach((p, i) => {
    const q = v[i - 1];
    if (p.derived && q && (q.az == null || q.dist == null || q.e == null || !isFinite(q.e))) Object.assign(p, { e: null, n: null, lat: null, lon: null });
    else if (p.derived && q) Object.assign(p, forward(q, q.az, reach(q)), { lat: null, lon: null });
  });
}
function applyGeographic(v, crs) {
  if (isLocal(crs) || !isReady(crs)) return;
  v.forEach(p => { if (p.lat != null) Object.assign(p, toUTM(p.lat, p.lon, crs)); });
}

function legs(v, crs, mode) {
  const d = !isLocal(crs) && DATUMS[crs.datum];
  const geo = mode === 'sgl' ? v.map(p => Object.assign(p.lat != null ? { lat: p.lat, lon: p.lon } : toGeo(p.e, p.n, crs), { h: p.h || 0 })) : null;
  return v.map((p, i) => {
    const j = (i + 1) % v.length;
    return geo ? polar({ e: 0, n: 0 }, enu(geo[j], geo[i], d)) : polar(p, v[j]);
  });
}
const median = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

const decimals = x => { const s = String(Math.round(x * 1e4) / 1e4).split('.')[1]; return s ? s.length : 0; };
function coordStep(v) { // resolução das coordenadas lidas, em metros
  const own = v.filter(p => !p.derived);
  if (own.some(p => p.lat != null)) return 0.01;
  return Math.pow(10, -Math.min(3, Math.max(0, ...own.map(p => (p.cdec != null ? p.cdec : Math.max(decimals(p.e), decimals(p.n)))))));
}
// tol: { dist: metros, az: segundos ou null (calculada pelo arredondamento e pelo comprimento do lado) }
function verify(v, crs, mode, tol) {
  if (v.length < 3) return null;
  const step = coordStep(v), eff = tol.dist + step;
  const canSgl = !isLocal(crs) && isReady(crs) && v.every(p => p.lat != null || (p.e > 0 && p.e < 1e6 && p.n >= 0 && p.n <= 1.01e7));
  const run = m => legs(v, crs, m).map((c, i) => {
    const p = v[i], g = arcOf(v, i, c.dist), r = { az: c.az, dist: g ? g.len : c.dist, corda: c.dist, seg: g ? g.seg : 0, dAz: null, dDist: null, off: null, status: 'none' };
    if (p.dist != null) r.dDist = r.dist - p.dist;
    const tolD = g ? eff / Math.max(0.1, Math.cos(g.half)) : eff; // perto da meia-volta, o comprimento do arco varia mais que a corda
    if (p.az != null) {
      const round = Math.abs(p.az * 60 - Math.round(p.az * 60)) < 1e-6 ? 30 : 0.5; // azimute declarado sem segundos
      r.tolAz = tol.az != null ? tol.az : eff / Math.max(c.dist, 0.01) / RAD * 3600 + round;
      r.dAz = angDiff(c.az, p.az) * 3600; r.off = Math.abs(2 * Math.sin(r.dAz / 3600 * RAD / 2) * c.dist);
    }
    if (r.dDist != null || r.dAz != null) {
      r.okD = r.dDist == null || Math.abs(r.dDist) <= tolD + 1e-9;
      r.okA = r.dAz == null || Math.abs(r.dAz) <= r.tolAz + 1e-6 || r.off <= eff;
      r.status = r.okD && r.okA ? 'ok' : 'fail';
    }
    return r;
  });
  const score = rows => median(rows.filter(r => r.dDist != null || r.off != null).map(r => Math.abs(r.dDist || 0) + (r.off || 0)));
  const fails = rows => rows.filter(r => r.status === 'fail').length, geographic = v.some(p => p.lat != null);
  let used = mode === 'sgl' && canSgl ? 'sgl' : 'plano', rows = run(used), terrain = false;
  if (mode === 'auto' && canSgl) {
    const alt = run('sgl'), a = score(rows), b = score(alt);
    if (geographic ? (a == null || b < a) : (fails(rows) > 0 && fails(alt) < fails(rows) && b < a)) { used = 'sgl'; rows = alt; terrain = !geographic; }
  }
  const segs = rows.reduce((s, r) => s + r.seg, 0); let area = Math.abs(signedArea(v) + segs);
  if (used === 'sgl') {
    const d = DATUMS[crs.datum], G = v.map(p => Object.assign(p.lat != null ? { lat: p.lat, lon: p.lon } : toGeo(p.e, p.n, crs), { h: p.h || 0 }));
    const mean = k => G.reduce((s, p) => s + p[k], 0) / G.length, o = { lat: mean('lat'), lon: mean('lon'), h: mean('h') };
    area = Math.abs(signedArea(G.map(p => enu(p, o, d))) + segs);
  }
  const per = rows.reduce((s, r) => s + r.dist, 0);
  return { mode: used, terrain, rows, area, perimeter: per, step, tolDist: eff, tolArea: 0.01 + per * step / 2, tolPer: eff + v.length * 0.005, suggestions: suggest(v, rows, { dist: eff }, step) };
}

// Procura uma troca de um único algarismo que leve o valor lido ao valor esperado.
function digitSlip(read, target, step) {
  const dec = Math.max(0, Math.round(-Math.log10(step))), s = read.toFixed(dec);
  let best = null;
  for (let i = 0; i < s.length; i++) if (/\d/.test(s[i])) for (let d = 0; d < 10; d++) {
    const x = Number(s.slice(0, i) + d + s.slice(i + 1)), gap = Math.abs(x - target);
    if (String(d) !== s[i] && gap < 0.1 && (!best || gap < best.gap)) best = { value: x, from: s[i], to: String(d), pos: s.slice(0, i + 1).replace(/\D/g, '').length, gap };
  }
  return best;
}
function kAndConvergence(e, n, crs) {
  const g0 = toGeo(e, n, crs), dl = 1e-4, a = toUTM(g0.lat - dl, g0.lon, crs), b = toUTM(g0.lat + dl, g0.lon, crs), d = DATUMS[crs.datum], f = 1 / d.rf, e2 = f * (2 - f);
  const M = d.a * (1 - e2) / Math.pow(1 - e2 * Math.pow(Math.sin(g0.lat * RAD), 2), 1.5);
  // Convergência positiva quando o norte da quadrícula fica a leste do norte verdadeiro.
  return { k: Math.hypot(b.e - a.e, b.n - a.n) / (M * 2 * dl * RAD), conv: -Math.atan2(b.e - a.e, b.n - a.n) / RAD };
}

/* ---------- topologia ---------- */
function topology(v) {
  const n = v.length, cross = [], repeated = [], o = (a, b, c) => (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (polar(v[i], v[j]).dist < 0.001) repeated.push([i, j]);
  }
  const S = densify(v, 0.25), m = S.length, seen = new Set();
  for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) {
    if ((i === 0 && j === m - 1) || S[i].side === S[j].side) continue; const a = S[i], b = S[i + 1], c = S[j], d = S[(j + 1) % m], k = a.side + '-' + c.side;
    if (!seen.has(k) && o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) { seen.add(k); cross.push([a.side, c.side]); }
  }
  const nums = v.map(p => /^(.*?)(\d+)$/.exec(p.name || '')), missing = [];
  if (nums.every(m => m && m[1] === nums[0][1])) { const k = nums.map(m => +m[2]).sort((a, b) => a - b); if (k[k.length - 1] - k[0] < 3 * n) for (let x = k[0]; x < k[k.length - 1]; x++) if (!k.includes(x)) missing.push(nums[0][1] + String(x).padStart(nums[0][2].length, '0')); }
  return { cross, repeated, missing, clockwise: areaWithArcs(v) < 0 };
}

// Alinha dois perímetros mesmo com outro ponto inicial ou sentido.
function match(A, B, tol) {
  const near = () => A.map(a => B.map((b, j) => ({ j, d: polar(a, b).dist })).sort((x, y) => x.d - y.d)[0]);
  let best = null; const n = A.length;
  if (B.length === n) for (const dir of [1, -1]) for (let s = 0; s < n; s++) {
    const m = A.map((a, i) => { const j = ((s + dir * i) % n + n) % n; return { j, d: polar(a, B[j]).dist }; }), t = m.reduce((q, x) => q + Math.min(x.d, 1e5), 0);
    if (!best || t < best.t) best = { t, m, start: s, reversed: dir < 0 };
  }
  const r = best || { m: near(), start: null, reversed: null };
  return { pairs: r.m, start: r.start, reversed: r.reversed, equal: !!best && r.m.every(x => x.d <= tol) };
}
// Coordenada isolada errada (típico de OCR): os lados vizinhos concordam entre si sobre outra posição.
function suggest(v, rows, tol, step) {
  const n = v.length, out = [];
  const good = rows.findIndex((r, i) => r.status === 'ok' && r.dist > 5 && v[i].dist != null && !v[i].arco);
  const plane = i => polar(v[i], v[(i + 1) % n]);
  const rot = good >= 0 ? angDiff(plane(good).az, rows[good].az) : 0;
  const k = good >= 0 ? plane(good).dist / rows[good].dist : 1;
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, A = v[a], P = v[i], B = v[(i + 1) % n];
    if (P.derived || rows[a].status !== 'fail' || rows[i].status !== 'fail') continue;
    if (A.az == null || A.dist == null || P.az == null || P.dist == null) continue;
    const p1 = forward(A, A.az + rot, reach(A) * k), p2 = forward(B, P.az + rot + 180, reach(P) * k);
    const lim = Math.max(0.5, tol.dist * 3);
    if (polar(p1, p2).dist < lim && polar(p1, P).dist > lim) {
      const e = (p1.e + p2.e) / 2, m = (p1.n + p2.n) / 2, st = step || 0.001, near = 0.1;
      const slipE = Math.abs(P.e - e) > near ? digitSlip(P.e, e, st) : null, slipN = Math.abs(P.n - m) > near ? digitSlip(P.n, m, st) : null;
      out.push({ i, slipE, slipN, e: Math.abs(P.e - e) <= near ? P.e : slipE ? slipE.value : e, n: Math.abs(P.n - m) <= near ? P.n : slipN ? slipN.value : m, move: polar(p1, P).dist });
    }
  }
  return out;
}

function dms(a, dec) {
  dec = dec || 0;
  const neg = a < 0, f = Math.pow(10, dec);
  let t = Math.round(Math.abs(a) * 3600 * f);
  if (!neg && t >= 1296000 * f) t -= 1296000 * f;
  const s = t % (60 * f), m = Math.floor(t / (60 * f)) % 60, d = Math.floor(t / (3600 * f));
  return (neg ? '-' : '') + d + '°' + String(m).padStart(2, '0') + "'" + (s / f).toFixed(dec).padStart(dec ? 3 + dec : 2, '0').replace('.', ',') + '"';
}
function fmt(x, dec) {
  if (x == null || !isFinite(x)) return '';
  const p = Math.abs(x).toFixed(dec).split('.');
  return (x < 0 && Number(x.toFixed(dec)) !== 0 ? '-' : '') + p[0].replace(/\B(?=(\d{3})+$)/g, '.') + (p[1] ? ',' + p[1] : '');
}
function describe(crs) {
  if (crs?.falta) return crs.falta; if (isLocal(crs)) return 'Sistema local / arbitrário';
  const mc = centralMeridian(crs.zone);
  return DATUMS[crs.datum].label + ' / UTM fuso ' + crs.zone + (crs.south ? 'S' : 'N') + ' (MC ' + Math.abs(mc) + '°' + (mc < 0 ? 'W' : 'E') + (epsg(crs) ? ', EPSG:' + epsg(crs) : '') + ')';
}

export const Geo = { DATUMS, GRIDS, readNTv2, transformKind, epsg, crsFromEpsg, inMata, topology, match, kAndConvergence, centralMeridian, zoneFromLon, isLocal, isReady, toUTM, toGeo, toWGS84, shift, reproject, polar, forward, signedArea, areaWithArcs, arcOf, bulgeOf, chordOf, reach, sideAt, densify, flatten, perimeter, recomputeDerived, applyGeographic, verify, angDiff, dms, fmt, describe };

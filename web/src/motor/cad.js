/* Desenho (camadas + malha), escrita de DXF R12, leitura de DXF e escrita de KML. */
import { Geo } from './geo.js';
import { parseXml } from './xml.js';
import { textWidth } from './pdf.js';
const LAYERS = { PERIMETRO: 7, LOTES: 2, VERTICES: 1, TEXTO_VERTICES: 1, COTAS: 4, AZIMUTES: 3, CONFRONTANTES: 30, IDENTIFICACAO: 5, MALHA: 8, TEXTO_MALHA: 8, TABELA: 7, CARIMBO: 7, FOLHA: 7 };
const SCALES = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 50000, 100000, 250000];
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
let DEV = 0.01; // desvio máximo ao converter curvas em segmentos (m)

function bbox(pts) { return pts.reduce((b, p) => ({ x0: Math.min(b.x0, p.e), x1: Math.max(b.x1, p.e), y0: Math.min(b.y0, p.n), y1: Math.max(b.y1, p.n) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }); }
const span = v => { const b = bbox(v); return Math.max(b.x1 - b.x0, b.y1 - b.y0); };
function autoScale(v) { const b = bbox(v), need = Math.max((b.x1 - b.x0) / 0.27, (b.y1 - b.y0) / 0.19); return SCALES.find(s => s >= need) || Math.ceil(need / 1e5) * 1e5; }
// 1:500 = 50 m, 1:1000 = 100 m; reduz em lotes pequenos para haver ao menos 3 intervalos
function autoGrid(scale, size) { const ok = STEPS.filter(k => k <= scale * 0.1 && (!size || size / k >= 3)); return ok.length ? ok[ok.length - 1] : 1; }

/* textos sem sobreposição: retângulos girados comparados por eixos separadores */
function textBox(x, y, s, h, rot, ha, va) {
  const w = textWidth(s, h) * 1.06, a = rot * Math.PI / 180, x0 = ha === 1 ? -w / 2 : ha === 2 ? -w : 0, y0 = va === 2 ? -h / 2 : va === 3 ? -h : 0, m = h * 0.3;
  return [[x0 - m, y0 - m], [x0 + w + m, y0 - m], [x0 + w + m, y0 + h + m], [x0 - m, y0 + h + m]].map(p => [x + p[0] * Math.cos(a) - p[1] * Math.sin(a), y + p[0] * Math.sin(a) + p[1] * Math.cos(a)]);
}
function hit(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], nx = q[1] - p[1], ny = p[0] - q[0], r = Q => Q.reduce((m, z) => { const d = z[0] * nx + z[1] * ny; return [Math.min(m[0], d), Math.max(m[1], d)]; }, [Infinity, -Infinity]), a = r(A), b = r(B);
    if (a[1] <= b[0] || b[1] <= a[0]) return false;
  }
  return true;
}
function clip(x1, y1, x2, y2, f) {
  let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - f.x0], [dx, f.x1 - x1], [-dy, y1 - f.y0], [dy, f.y1 - y1]]) { if (!p) { if (q < 0) return null; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } }
  return t0 < t1 ? [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy] : null;
}

// Primitivas: line, circle, poly, text. A prévia e o DXF usam a mesma lista.
function buildScene(v, crs, o) {
  const S = [], scale = o.scale || autoScale(Geo.densify(v, 0.05)), h = 0.002 * scale, tx = h * (o.txt || 1), hm = h * (o.malha || 1), step = o.gridStep || autoGrid(scale, span(Geo.densify(v, 0.05))), local = Geo.isLocal(crs), placed = [], D = Geo.densify(v, 0.05);
  const line = (layer, x1, y1, x2, y2) => S.push({ t: 'line', layer, x1, y1, x2, y2 });
  const text = (layer, x, y, s, size, rot, ha, va) => S.push({ t: 'text', layer, x, y, s, h: size, rot: rot || 0, ha: ha || 0, va: va || 0 });
  let omitted = 0;
  const cruzes = [], divisas = D.map((p, i) => { const q = D[(i + 1) % D.length]; return [[p.e, p.n], [q.e, q.n]]; }), caixa = (q, s, size) => textBox(q.x, q.y, s, size, q.rot || 0, q.ha, q.va);
  const place = (layer, s, size, options) => { // primeira posição livre e, se não houver, com texto menor; a cruz da malha que ficar embaixo do texto sai
    for (const k of [1, 0.8]) for (const q of options(k)) {
      const B = caixa(q, s, size * k); if (placed.some(P => hit(P, B)) || divisas.some(P => hit(P, B))) continue;
      placed.push(B); text(layer, q.x, q.y, s, size * k, q.rot, q.ha, q.va); return;
    }
    omitted++;
  };
  /** Identificação dentro do imóvel, no ponto livre mais perto do centro; em lote estreito, gira com o lado maior. */
  const noCentro = (blocos, tamanhos = [0.8, 0.65, 0.5], perto = 1) => {
    const quebra = n => blocos.flatMap(s => s.split(/\s+/).reduce((l, w) => { const u = l[l.length - 1]; if (u && (u + ' ' + w).length <= n) l[l.length - 1] = u + ' ' + w; else l.push(w); return l; }, []));
    const junta = n => blocos.reduce((l, s) => { const u = l[l.length - 1]; if (u && (u + ' - ' + s).length <= n) l[l.length - 1] = u + ' - ' + s; else l.push(s); return l; }, []), jeitos = [junta(44), quebra(32), junta(75), junta(130)]; // compacto: poucas linhas; as outras formas são para quando não couber
    const c = centro(D), M = D.reduce((m, p, i) => { const g = Geo.polar(p, D[(i + 1) % D.length]); return g.dist > m.dist ? g : m; }, { dist: 0, az: 90 }), B = bbox(D), G = [[c.e, c.n]]; let giro = 90 - M.az; while (giro > 90.001) giro -= 180; while (giro < -89.999) giro += 180;
    for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) { const e = B.x0 + (B.x1 - B.x0) * i / 16, n = B.y0 + (B.y1 - B.y0) * j / 16; if (inside(D, e, n) && Math.hypot(e - c.e, n - c.n) < span(D) * perto) G.push([e, n]); } G.sort((a, b) => Math.hypot(a[0] - c.e, a[1] - c.n) - Math.hypot(b[0] - c.e, b[1] - c.n));
    for (const k of tamanhos) for (const linhas of jeitos) for (const rot of [0, giro]) for (const [x, y] of G) {
      const z = tx * k, a = rot * Math.PI / 180, L = linhas.map((s, i) => { const d = ((linhas.length - 1) / 2 - i) * z * 1.45; return { x: x - Math.sin(a) * d, y: y + Math.cos(a) * d, s, rot, ha: 1, va: 2 }; }), C = L.map(q => caixa(q, q.s, z));
      if (C.some(q => q.some(p => !inside(D, p[0], p[1])) || divisas.some(P => hit(P, q)) || placed.some(P => hit(P, q)))) continue;
      L.forEach((q, i) => { placed.push(C[i]); text('IDENTIFICACAO', q.x, q.y, q.s, z, rot, 1, 2); }); return true;
    }
    return false;
  };
  const b = bbox(D), pad = Math.max(step * 0.35, h * 6);
  const fr = o.frame, x0 = fr ? fr.x0 : Math.floor((b.x0 - pad) / step) * step, x1 = fr ? fr.x1 : Math.ceil((b.x1 + pad) / step) * step, y0 = fr ? fr.y0 : Math.floor((b.y0 - pad) / step) * step, y1 = fr ? fr.y1 : Math.ceil((b.y1 + pad) / step) * step, frame = { x0, x1, y0, y1 };
  if ((x1 - x0) / step > 200 || (y1 - y0) / step > 200) throw new Error('Espaçamento da malha pequeno demais para o tamanho do perímetro. Informe um valor maior ou deixe em branco.');
  const M = 'MALHA', TM = 'TEXTO_MALHA', dec = Number.isInteger(step) ? 0 : 2;
  if (o.grid !== 'none') {
    const gx = Math.ceil(x0 / step - 1e-6) * step, gy = Math.ceil(y0 / step - 1e-6) * step, nx = Math.floor((x1 - gx) / step + 1e-6), ny = Math.floor((y1 - gy) / step + 1e-6), c = 0.003 * scale, inX = x => x > x0 + step * 1e-6 && x < x1 - step * 1e-6, inY = y => y > y0 + step * 1e-6 && y < y1 - step * 1e-6;
    S.push({ t: 'poly', layer: M, closed: true, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
    const every = Math.max(1, Math.ceil(('E 8.614.700'.length * hm) / step)); // rótulos que cabem na borda
    for (let i = 0; i <= nx; i++) {
      const x = gx + i * step, s = 'E ' + Geo.fmt(x, dec);
      if (o.grid === 'lines') { if (inX(x)) line(M, x, y0, x, y1); } else { line(M, x, y0, x, y0 + c); line(M, x, y1, x, y1 - c); }
      if (i % every === 0) { const a = x - x0 < hm * 5 ? 0 : x1 - x < hm * 5 ? 2 : 1; text(TM, x, y0 - h * 0.8, s, hm, 0, a, 3); text(TM, x, y1 + h * 0.8, s, hm, 0, a, 1); }
    }
    for (let j = 0; j <= ny; j++) {
      const y = gy + j * step, s = 'N ' + Geo.fmt(y, dec);
      if (o.grid === 'lines') { if (inY(y)) line(M, x0, y, x1, y); } else { line(M, x0, y, x0 + c, y); line(M, x1, y, x1 - c, y); }
      if (j % every === 0) { const a = y - y0 < hm * 5 ? 0 : y1 - y < hm * 5 ? 2 : 1; text(TM, x0 - h * 0.8, y, s, hm, 90, a, 1); text(TM, x1 + h * 0.8, y, s, hm, 90, a, 3); }
    }
    if (o.grid !== 'lines') for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const x = gx + i * step, y = gy + j * step; if (x - c < x0 || x + c > x1 || y - c < y0 || y + c > y1) continue; cruzes.push({ x, y, c, B: [[x - c, y - c], [x + c, y - c], [x + c, y + c], [x - c, y + c]] }); }
  }
  if (o.geoGrid && !local) { // meridianos e paralelos no datum do desenho
    const G = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => Geo.toGeo(p[0], p[1], crs)), mm = k => [Math.min(...G.map(p => p[k])), Math.max(...G.map(p => p[k]))], la = mm('lat'), lo = mm('lon');
    const sec = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1800, 3600].filter(k => (la[1] - la[0]) * 3600 / k >= 3).pop() || 0.05, sd = sec < 0.1 ? 2 : sec < 1 ? 1 : 0;
    const draw = (fixed, isLat) => {
      const R = isLat ? lo : la, at = t => { const q = R[0] + (R[1] - R[0]) * t; return isLat ? Geo.toUTM(fixed, q, crs) : Geo.toUTM(q, fixed, crs); }; let first = null;
      for (let i = 0; i < 12; i++) { const p = at(i / 12), q = at((i + 1) / 12), c = clip(p.e, p.n, q.e, q.n, frame); if (c) { line(M, ...c); first = first || c; } }
      const lab = Geo.dms(Math.round(fixed * 3600 / sec) * sec / 3600, sd);
      if (first) { if (isLat) text(TM, first[0] - h * 2.4, first[1], 'Lat ' + lab, h * 0.8, 90, 1, 1); else text(TM, first[0], first[1] - h * 2.4, 'Long ' + lab, h * 0.8, 0, 1, 3); }
    };
    [[la, true], [lo, false]].forEach(([r, isLat]) => { for (let k = Math.ceil(r[0] * 3600 / sec); k <= Math.floor(r[1] * 3600 / sec); k++) draw(k * sec / 3600, isLat); });
  }
  S.push({ t: 'poly', layer: 'PERIMETRO', closed: true, pts: v.map(p => [p.e, p.n]), ...(v.some((_, i) => Geo.bulgeOf(v, i)) && { bul: v.map((_, i) => Geo.bulgeOf(v, i)) }) });
  const ccw = Geo.areaWithArcs(v) > 0, n = v.length, rows = o.rows || [];
  const legText = i => { const p = v[i], c = rows[i] || Geo.polar(p, v[(i + 1) % n]); return { az: p.az != null ? p.az : c.az, dist: p.dist != null ? p.dist : c.dist }; };
  v.forEach((p, i) => {
    S.push({ t: 'circle', layer: 'VERTICES', x: p.e, y: p.n, r: 0.0007 * scale, i });
    const a = Geo.sideAt(v, (i + n - 1) % n, 1).az, c = Geo.sideAt(v, i, 0).az, side = ccw ? 90 : -90;
    const mean = Math.atan2(Math.sin((a + side) * Math.PI / 180) + Math.sin((c + side) * Math.PI / 180), Math.cos((a + side) * Math.PI / 180) + Math.cos((c + side) * Math.PI / 180));
    const out = pickOutside(D, p, mean, tx * 1.4);
    place('TEXTO_VERTICES', p.name, tx, z => [1.5, 2.6, 4].flatMap(k => [0, 0.7, -0.7, 1.4, -1.4].map(t => { const q = out + t, d = tx * z * k; return { x: p.e + Math.sin(q) * d, y: p.n + Math.cos(q) * d, ha: Math.sin(q) < -0.3 ? 2 : Math.sin(q) > 0.3 ? 0 : 1, va: 2 }; })));
  });
  const along = (i, inner, gaps) => z => {
    return gaps.flatMap(k => [0.5, 0.35, 0.65, 0.25, 0.75].map(t => { const g = Geo.sideAt(v, i, t), sd = (g.az + (ccw === inner ? -90 : 90)) * Math.PI / 180; let rot = 90 - g.az; while (rot > 90.001) rot -= 180; while (rot < -89.999) rot += 180; return { x: g.e + Math.sin(sd) * tx * z * k, y: g.n + Math.cos(sd) * tx * z * k, rot, ha: 1, va: 2 }; }));
  };
  const cotas = () => { if (o.labels !== false) v.forEach((p, i) => { const L = legText(i), c = Geo.arcOf(v, i); place('COTAS', (c ? 'D=' : '') + Geo.fmt(L.dist, 2) + ' m', tx * 0.8, along(i, true, [1.1, 2.4])); if (c || o.azimutes) place('AZIMUTES', c ? 'R=' + Geo.fmt(c.R, 2) + ' m' : Geo.dms(L.az), tx * 0.8, along(i, true, [2.5, 3.8])); }); };
  // a identificação fica no centro no maior tamanho que não desloca as medidas ou, em lote apertado, que não tira nenhuma; se não houver, vai para o espaço que sobrar
  if (o.centro?.length) {
    const volta = [S.length, placed.length, omitted], desfaz = () => { S.length = volta[0]; placed.length = volta[1]; omitted = volta[2]; }; cotas(); const falta = omitted, pos = () => JSON.stringify(S.slice(volta[0]).filter(i => i.layer !== 'IDENTIFICACAO')), livre = pos();
    const tenta = (ks, mexe) => ks.some(k => { desfaz(); if (!noCentro(o.centro, [k], 0.12)) return false; cotas(); return omitted <= falta && (mexe || pos() === livre); });
    if (!tenta([0.8, 0.65, 0.5], false) && !tenta([0.8, 0.65, 0.5], true)) { desfaz(); cotas(); if (!noCentro(o.centro)) omitted++; }
  } else cotas();
  if (o.conf !== false) confRuns(v).forEach(r => place('CONFRONTANTES', r.s, tx, along(r.i, false, [1.6, 2.8, 4.2])));
  cruzes.forEach(q => { if (placed.some(P => hit(P, q.B)) || v.some(p => Math.hypot(p.e - q.x, p.n - q.y) < q.c)) return; line(M, q.x - q.c, q.y, q.x + q.c, q.y); line(M, q.x, q.y - q.c, q.x, q.y + q.c); }); // a malha dá lugar ao texto
  if (o.bare) return { items: S, scale, step, omitted, layers: LAYERS };
  // norte e carimbo
  const ax = x1 + h * 4, ay = y1 - h * 7, C = 'CARIMBO'; line(C, ax, ay, ax, y1 - h * 2); S.push({ t: 'poly', layer: C, closed: true, pts: [[ax, y1 - h * 2], [ax - h * 0.8, y1 - h * 4], [ax + h * 0.8, y1 - h * 4]] }); text(C, ax, y1 - h * 1.6, local ? 'N' : 'NQ', h * 1.2, 0, 1, 1);
  const kc = local ? null : Geo.kAndConvergence((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, crs);
  let y = y0 - h * (o.geoGrid ? 8 : 6);
  [o.title || 'PERÍMETRO', crs.falta ? 'SEM GEORREFERENCIAMENTO: ' + crs.falta : local ? 'SISTEMA LOCAL: COORDENADAS ARBITRÁRIAS, SEM GEORREFERENCIAMENTO' : 'Sistema de referência: ' + Geo.describe(crs), o.origin ? 'Origem do sistema: ' + o.origin : '',
    'Área: ' + Geo.fmt(o.area, 2) + ' m² (' + Geo.fmt(o.area / 1e4, 4) + ' ha)   Perímetro: ' + Geo.fmt(o.perimeter, 2) + ' m' + (o.mode === 'sgl' ? '   (plano topográfico local)' : '   (plano da projeção)'),
    kc ? 'NQ: norte de quadrícula   Convergência meridiana: ' + Geo.dms(kc.conv) + '   Fator K: ' + Geo.fmt(kc.k, 8) : '',
    'Escala de referência 1:' + Geo.fmt(scale, 0) + (o.grid !== 'none' ? '   Malha a cada ' + Geo.fmt(step, dec) + ' m' + (local && !crs.falta ? ' em coordenadas arbitrárias' : '') : ''), 'Documento de apoio. Não substitui a conferência do responsável técnico nem a ART/RRT/TRT.'].filter(Boolean).forEach((s, i) => { text(C, x0, y, s, i ? h : h * 1.4); y -= h * 2; });
  if (o.table !== false) {
    const T = 'TABELA', H = ['VÉRTICE', 'E (m)', 'N (m)', 'AZIMUTE', 'DISTÂNCIA (m)'].concat(local ? [] : ['FATOR K', 'LATITUDE', 'LONGITUDE'], ['CONFRONTANTE']);
    const R = [H].concat(v.map((p, i) => { const L = legText(i), gg = local ? null : Geo.toGeo(p.e, p.n, crs); return [p.name, Geo.fmt(p.e, 3), Geo.fmt(p.n, 3), Geo.dms(L.az), Geo.fmt(L.dist, 2) + (p.arco ? ' (curva R=' + Geo.fmt(p.arco.raio, 2) + ')' : '')].concat(local ? [] : [Geo.fmt(Geo.kAndConvergence(p.e, p.n, crs).k, 8), Geo.fmt(gg.lat, 8), Geo.fmt(gg.lon, 8)], [(p.conf || '').slice(0, 58)]); }));
    const w = H.map((_, k) => (Math.max(...R.map(r => r[k].length)) + 2) * h * 0.92), X = [x1 + h * 8]; w.forEach(k => X.push(X[X.length - 1] + k)); const E = X[X.length - 1], rh = h * 2;
    R.forEach((r, j) => { const yy = y1 - j * rh; line(T, X[0], yy, E, yy); r.forEach((s, k) => s && text(T, X[k] + h * 0.6, yy - rh / 2, s, h * 0.9, 0, 0, 2)); });
    const yb = y1 - R.length * rh; line(T, X[0], yb, E, yb); X.forEach(x => line(T, x, y1, x, yb));
    if (!local) text(T, X[0], yb - h * 1.6, 'Latitude e longitude no datum ' + Geo.DATUMS[crs.datum].label, h * 0.8);
  }
  return { items: S, scale, step, omitted, layers: LAYERS };
}
function inside(v, x, y) { let c = false; for (let i = 0, j = v.length - 1; i < v.length; j = i++) if ((v[i].n > y) !== (v[j].n > y) && x < (v[j].e - v[i].e) * (y - v[i].n) / (v[j].n - v[i].n) + v[i].e) c = !c; return c; }
/** Ponto interno mais central: o centro da área ou, se ele cair fora ou perto demais da divisa, o ponto mais afastado delas. */
function centro(v) {
  const o = v[0]; let A = 0, x = 0, y = 0; v.forEach((p, i) => { const q = v[(i + 1) % v.length], a = p.e - o.e, b = p.n - o.n, c = q.e - o.e, d = q.n - o.n, k = a * d - c * b; A += k; x += (a + c) * k; y += (b + d) * k; });
  const c = { e: o.e + x / (3 * A), n: o.n + y / (3 * A) }, folga = p => Math.min(...v.map((a, i) => { const b = v[(i + 1) % v.length], dx = b.e - a.e, dy = b.n - a.n, t = Math.max(0, Math.min(1, ((p.e - a.e) * dx + (p.n - a.n) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.e - a.e - t * dx, p.n - a.n - t * dy); }));
  const B = bbox(v); let m = null, f = -1; for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) { const p = { e: B.x0 + (B.x1 - B.x0) * i / 24, n: B.y0 + (B.y1 - B.y0) * j / 24 }; if (inside(v, p.e, p.n)) { const q = folga(p); if (q > f) { f = q; m = p; } } }
  return isFinite(c.e) && inside(v, c.e, c.n) && folga(c) > f * 0.4 ? c : m ?? { e: o.e, n: o.n };
}
function pickOutside(v, p, a, d) { return inside(v, p.e + Math.sin(a) * d * 0.5, p.n + Math.cos(a) * d * 0.5) ? a + Math.PI : a; }
function confRuns(v) {
  const out = [], n = v.length; let i = 0;
  while (i < n) {
    let j = i, best = i, len = 0; const s = v[i].conf;
    while (j < n && v[j].conf === s) { const d = Geo.arcOf(v, j)?.len ?? Geo.polar(v[j], v[(j + 1) % n]).dist; if (d > len) { len = d; best = j; } j++; }
    if (s) out.push({ i: best, s }); i = j;
  }
  return out;
}

/* ---------- DXF R2010 (AC1024), em metros ---------- */
function writeDXF(scene, crs) {
  const L = [], w = (c, x) => L.push(String(c), String(x)), f = x => (Math.abs(x) < 1e-6 ? '0.0' : Number.isInteger(x) ? x + '.0' : String(x)); // valor exato, sem arredondar
  const clean = s => String(s).replace(/[\r\n]+/g, ' ').replace(/°/g, '%%d'), P = (k, x, y) => { w(10 + k, f(x)); w(20 + k, f(y)); w(30 + k, '0.0'); };
  const layers = scene.layers || LAYERS, all = [], add = (x, y) => all.push({ e: x, n: y });
  scene.items.forEach(i => { if (i.t === 'poly') Geo.flatten(i.pts, i.bul, i.closed, 0.05).forEach(p => add(p[0], p[1])); else if (i.t === 'line') { add(i.x1, i.y1); add(i.x2, i.y2); } else add(i.x, i.y); });
  const b = bbox(all), tag = Geo.isLocal(crs) ? 'LOCAL' : [crs.datum, crs.zone, crs.south ? 'S' : 'N'].join(';');
  let next = 0x100; const H = () => (next++).toString(16).toUpperCase(), MS = '1F', PS = '1B';
  w(999, 'CONFGEO-CRS=' + tag); w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1024'); w(9, '$DWGCODEPAGE'); w(3, 'ANSI_1252'); w(9, '$HANDSEED'); w(5, 'SEED'); const seed = L.length - 1;
  w(9, '$INSUNITS'); w(70, 6); w(9, '$MEASUREMENT'); w(70, 1); w(9, '$EXTMIN'); P(0, b.x0, b.y0); w(9, '$EXTMAX'); P(0, b.x1, b.y1); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'CLASSES'); w(0, 'ENDSEC'); w(0, 'SECTION'); w(2, 'TABLES');
  const table = (name, h, n) => { w(0, 'TABLE'); w(2, name); w(5, h); w(330, 0); w(100, 'AcDbSymbolTable'); w(70, n); }, rec = (type, sub, h, own, name, flag) => { w(0, type); w(type === 'DIMSTYLE' ? 105 : 5, h); w(330, own); w(100, 'AcDbSymbolTableRecord'); w(100, sub); w(2, name); w(70, flag || 0); }, end = () => w(0, 'ENDTAB');
  const wd = Math.max(b.x1 - b.x0, 1), ht = Math.max(b.y1 - b.y0, 1);
  table('VPORT', '8', 1); rec('VPORT', 'AcDbViewportTableRecord', H(), '8', '*Active');
  [[10, '0.0'], [20, '0.0'], [11, '1.0'], [21, '1.0'], [12, f((b.x0 + b.x1) / 2)], [22, f((b.y0 + b.y1) / 2)], [13, '0.0'], [23, '0.0'], [14, '10.0'], [24, '10.0'], [15, '10.0'], [25, '10.0'], [16, '0.0'], [26, '0.0'], [36, '1.0'], [17, '0.0'], [27, '0.0'], [37, '0.0'], [40, f(Math.max(ht, wd / 1.8) * 1.05)], [41, '1.8'], [42, '50.0'], [43, '0.0'], [44, '0.0'], [50, '0.0'], [51, '0.0'], [71, 0], [72, 1000], [73, 1], [74, 3], [75, 0], [76, 0], [77, 0], [78, 0]].forEach(x => w(x[0], x[1])); end();
  table('LTYPE', '5', 3); [['ByBlock', '14'], ['ByLayer', '15'], ['Continuous', '16']].forEach(([n, h]) => { rec('LTYPE', 'AcDbLinetypeTableRecord', h, '5', n); w(3, n === 'Continuous' ? 'Solid line' : ''); w(72, 65); w(73, 0); w(40, '0.0'); }); end();
  const names = Object.keys(layers).filter(n => n !== '0'); table('LAYER', '2', names.length + 1);
  [['0', 7]].concat(names.map(n => [n, layers[n]])).forEach(([n, c], i) => { rec('LAYER', 'AcDbLayerTableRecord', i ? H() : '10', '2', n); if (typeof c === 'string') { w(62, 7); w(420, parseInt(c, 16)); } else w(62, c); w(6, 'Continuous'); }); end();
  table('STYLE', '3', 1); rec('STYLE', 'AcDbTextStyleTableRecord', '11', '3', 'Standard'); w(40, '0.0'); w(41, '1.0'); w(50, '0.0'); w(71, 0); w(42, '2.5'); w(3, 'arial.ttf'); w(4, ''); end();
  table('VIEW', '6', 0); end(); table('UCS', '7', 0); end(); table('APPID', '9', 1); rec('APPID', 'AcDbRegAppTableRecord', '12', '9', 'ACAD'); end();
  table('DIMSTYLE', 'A', 1); w(100, 'AcDbDimStyleTable'); w(71, 0); rec('DIMSTYLE', 'AcDbDimStyleTableRecord', '27', 'A', 'Standard'); w(340, '11'); end();
  table('BLOCK_RECORD', '1', 2); [['*Model_Space', MS, '22'], ['*Paper_Space', PS, '1E']].forEach(([n, h, l]) => { w(0, 'BLOCK_RECORD'); w(5, h); w(330, '1'); w(100, 'AcDbSymbolTableRecord'); w(100, 'AcDbBlockTableRecord'); w(2, n); w(340, l); w(70, 0); w(280, 1); w(281, 0); }); end(); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'BLOCKS');
  [['*Model_Space', MS], ['*Paper_Space', PS]].forEach(([n, o]) => { const e = () => { w(5, H()); w(330, o); w(100, 'AcDbEntity'); if (o === PS) w(67, 1); w(8, '0'); }; w(0, 'BLOCK'); e(); w(100, 'AcDbBlockBegin'); w(2, n); w(70, 0); P(0, 0, 0); w(3, n); w(1, ''); w(0, 'ENDBLK'); e(); w(100, 'AcDbBlockEnd'); }); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  const ent = (type, i, sub) => { w(0, type); w(5, H()); w(330, MS); w(100, 'AcDbEntity'); w(8, i.layer); if (i.color) w(420, parseInt(i.color, 16)); w(100, sub); };
  scene.items.forEach(i => {
    if (i.so === 'papel') return; // fundos coloridos e logomarca só existem no PDF e na tela
    if (i.t === 'line') { ent('LINE', i, 'AcDbLine'); P(0, i.x1, i.y1); P(1, i.x2, i.y2); }
    else if (i.t === 'circle') { ent('CIRCLE', i, 'AcDbCircle'); P(0, i.x, i.y); w(40, f(i.r)); }
    else if (i.t === 'point') { ent('POINT', i, 'AcDbPoint'); P(0, i.x, i.y); }
    else if (i.t === 'poly') { ent('LWPOLYLINE', i, 'AcDbPolyline'); w(90, i.pts.length); w(70, i.closed ? 1 : 0); w(43, '0.0'); i.pts.forEach((p, k) => { w(10, f(p[0])); w(20, f(p[1])); if (i.bul && i.bul[k]) w(42, f(i.bul[k])); }); }
    else { ent('TEXT', i, 'AcDbText'); P(0, i.x, i.y); w(40, f(i.h)); w(1, clean(i.s)); w(50, f(i.rot || 0)); w(7, 'Standard'); const al = i.ha || i.va; if (al) { w(72, i.ha || 0); P(1, i.x, i.y); } w(100, 'AcDbText'); if (al) w(73, i.va || 0); }
  });
  w(0, 'ENDSEC'); w(0, 'SECTION'); w(2, 'OBJECTS');
  const dict = (h, own, kv) => { w(0, 'DICTIONARY'); w(5, h); w(330, own); w(100, 'AcDbDictionary'); w(281, 1); kv.forEach(([k, x]) => { w(3, k); w(350, x); }); };
  dict('C', '0', [['ACAD_GROUP', 'D'], ['ACAD_LAYOUT', '1A']]); dict('D', 'C', []); dict('1A', 'C', [['Layout1', '1E'], ['Model', '22']]);
  [['Model', '22', MS, 1024, 0], ['Layout1', '1E', PS, 0, 1]].forEach(([n, h, br, fl, ord]) => {
    w(0, 'LAYOUT'); w(5, h); w(330, '1A'); w(100, 'AcDbPlotSettings'); w(1, ''); w(2, 'none_device'); w(4, ''); w(6, ''); [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 140, 141].forEach(c => w(c, '0.0')); w(142, '1.0'); w(143, '1.0'); w(70, fl); w(72, 1); w(73, 0); w(74, 5); w(7, ''); w(75, 16); w(147, '1.0'); w(148, '0.0'); w(149, '0.0');
    w(100, 'AcDbLayout'); w(1, n); w(70, 1); w(71, ord); w(10, '0.0'); w(20, '0.0'); w(11, '420.0'); w(21, '297.0'); P(2, 0, 0); P(4, 0, 0); P(5, 0, 0); w(146, '0.0'); P(3, 0, 0); P(6, 1, 0); P(7, 0, 1); w(76, 0); w(330, br);
  });
  w(0, 'ENDSEC'); w(0, 'EOF'); L[seed] = next.toString(16).toUpperCase();
  return new TextEncoder().encode(L.join('\r\n') + '\r\n');
}
// Reabre o DXF gerado e exige vértices e área idênticos aos revisados.
function checkDXF(bytes, v) {
  const p = readDXF(bytes.buffer).shapes.filter(s => s.layer === 'PERIMETRO' && s.kind === 'path')[0];
  const P = p && (p.vert || p.pts.map(q => [q[0], q[1], 0])), B = v.map((_, i) => { const b = Geo.bulgeOf(v, i); return Math.abs(b) < 1e-6 ? 0 : b; });
  if (!p || !p.closed || P.length !== v.length || P.some((q, i) => q[0] !== v[i].e || q[1] !== v[i].n || q[2] !== B[i])) throw new Error('A releitura do DXF não reproduziu os vértices revisados. O arquivo não foi entregue.');
  const a = Geo.signedArea(P.map(q => ({ e: q[0], n: q[1] }))); if (a !== Geo.signedArea(v)) throw new Error('A releitura do DXF deu área diferente. O arquivo não foi entregue.');
  return Math.abs(Geo.areaWithArcs(v));
}
/* ---------- leitura de DXF ---------- */
function decode(buf) {
  const u = new Uint8Array(buf), head = new TextDecoder('latin1').decode(u.slice(0, 4096));
  if (head.startsWith('AutoCAD Binary DXF')) throw new Error('Este DXF é binário. Salve-o como DXF ASCII no CAD e tente de novo.');
  if (/^AC10\d\d/.test(head)) throw new Error('Este arquivo é um DWG. Salve-o como DXF no CAD e tente de novo.');
  const ver = /\$ACADVER\s+1\s+AC(\d+)/.exec(head);
  if (ver && +ver[1] >= 1021) return new TextDecoder('utf-8').decode(u);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (_) { return new TextDecoder('windows-1252').decode(u); }
}
function aci(c) {
  const base = { 1: 'ff0000', 2: 'ffff00', 3: '00ff00', 4: '00ffff', 5: '0000ff', 6: 'ff00ff', 7: 'ffffff', 8: '808080', 9: 'c0c0c0' };
  if (base[c]) return base[c]; if (c >= 250 && c < 256) { const k = Math.round(51 + (c - 250) * 40.8).toString(16).padStart(2, '0'); return k + k + k; }
  if (c < 10 || c > 249) return 'ffffff';
  const hue = Math.floor((c - 10) / 10) * 15, val = [1, 0.74, 0.5, 0.4, 0.3][Math.floor((c % 10) / 2)], sat = c % 2 ? 0.5 : 1;
  return [5, 3, 1].map(n => { const k = (n + hue / 60) % 6; return Math.round(255 * val * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
}
function readDXF(buf, opt) {
  DEV = opt && opt.dev > 0 ? opt.dev : 0.01;
  const raw = decode(buf).split(/\r\n|\n|\r/), P = [];
  for (let i = 0; i + 1 < raw.length; i += 2) { const c = parseInt(raw[i], 10); if (isNaN(c)) { if (!raw[i].trim() && i > raw.length - 4) break; throw new Error('Arquivo DXF inválido perto da linha ' + (i + 1) + '.'); } P.push([c, raw[i + 1]]); }
  let crs = null; const tag = P.find(p => p[0] === 999 && /(CONFGEO|GEOMEMORIAL)-CRS=/.test(p[1]));
  if (tag) { const a = tag[1].split('=')[1].trim().split(';'); crs = a[0] === 'LOCAL' ? { datum: 'LOCAL' } : { datum: a[0], zone: +a[1], south: a[2] !== 'N' }; }
  const layers = {}, blocks = {}, ents = []; let section = '', block = null, cur = null, sink = null, polyline = null;
  const flush = () => {
    if (!cur) return; const e = cur; cur = null;
    if (section === 'TABLES') { if (e.type === 'LAYER') layers[one(e, 2)] = { color: num(e, 420) != null ? num(e, 420).toString(16).padStart(6, '0') : aci(Math.abs(num(e, 62, 7))) }; return; }
    if (e.type === 'BLOCK') { block = { base: [num(e, 10, 0), num(e, 20, 0)], ents: [] }; blocks[one(e, 2)] = block; sink = block.ents; return; }
    if (e.type === 'ENDBLK') { block = null; sink = null; return; }
    if (!sink) return;
    if (e.type === 'POLYLINE') { polyline = e; e.verts = []; sink.push(e); return; }
    if (e.type === 'VERTEX') { if (polyline && !(num(e, 70, 0) & 16)) polyline.verts.push([num(e, 10, 0), num(e, 20, 0), num(e, 42, 0)]); return; }
    if (e.type === 'SEQEND') { polyline = null; return; }
    sink.push(e);
  };
  for (let i = 0; i < P.length; i++) {
    const [c, x] = P[i];
    if (c === 0) {
      flush(); const type = x.trim();
      if (type === 'SECTION') { section = (P[i + 1] || [0, ''])[1].trim(); sink = section === 'ENTITIES' ? ents : null; i++; }
      else if (type === 'ENDSEC') { section = ''; sink = null; }
      else if (type !== 'EOF' && type !== 'TABLE' && type !== 'ENDTAB') cur = { type, d: [] };
    } else if (cur) cur.d.push([c, x]);
  }
  flush();
  const shapes = [], skipped = {};
  explode(ents, p => p, 1, null, 0);
  return { shapes, layers, skipped, crs };

  function explode(list, tf, sc, parent, depth) {
    list.forEach(e => {
      if (num(e, 67, 0) === 1) return; // espaço do papel
      let layer = (one(e, 8) || '0').trim(); if (layer === '0' && parent) layer = parent.layer;
      const c62 = num(e, 62, 256), tc = num(e, 420), ls = layers[layer];
      const color = tc != null ? tc.toString(16).padStart(6, '0') : c62 === 256 ? (ls ? ls.color : 'ffffff') : c62 === 0 && parent ? parent.color : aci(c62);
      const flip = num(e, 230, 1) < 0 && !['LINE', 'POINT', 'SPLINE', 'ELLIPSE'].includes(e.type), at = (x, y) => tf([flip ? -x : x, y]);
      const push = (pts, closed, vert) => pts.length > 1 && shapes.push({ kind: 'path', layer, color, pts: pts.map(p => at(p[0], p[1])), closed: !!closed, ...(vert && !depth && !flip && vert.some(q => q[2]) && { vert }) });
      const x = num(e, 10, 0), y = num(e, 20, 0);
      switch (e.type) {
        case 'LINE': push([[x, y], [num(e, 11, 0), num(e, 21, 0)]]); break;
        case 'LWPOLYLINE': { const v = []; e.d.forEach(([c, s]) => { if (c === 10) v.push([+s, 0, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = +s; else if (c === 42 && v.length) v[v.length - 1][2] = +s; }); const cl = num(e, 70, 0) & 1; push(bulges(v, cl), cl, v); break; }
        case 'POLYLINE': { if (num(e, 70, 0) & 80) { skipped['malha 3D'] = (skipped['malha 3D'] || 0) + 1; break; } const cl = num(e, 70, 0) & 1; push(bulges(e.verts, cl), cl, e.verts); break; }
        case 'POINT': shapes.push({ kind: 'point', layer, color, pts: [at(x, y)], name: '' }); break;
        case 'CIRCLE': push(arc(x, y, num(e, 40, 0), 0, 360).slice(0, -1), true); shapes[shapes.length - 1].circ = true; break;
        case 'ARC': { const p = arc(x, y, num(e, 40, 0), num(e, 50, 0), num(e, 51, 360)); let t = num(e, 51, 360) - num(e, 50, 0); while (t <= 0) t += 360; push(p, false, [[...p[0], Math.tan(t * Math.PI / 720)], [...p[p.length - 1], 0]]); break; }
        case 'ELLIPSE': {
          const mx = num(e, 11, 0), my = num(e, 21, 0), r = num(e, 40, 1) * (num(e, 230, 1) < 0 ? -1 : 1), a = num(e, 41, 0); let b = num(e, 42, 2 * Math.PI); if (b <= a) b += 2 * Math.PI;
          const pts = [], N = segs(Math.hypot(mx, my), b - a); for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N; pts.push([x + mx * Math.cos(t) - my * r * Math.sin(t), y + my * Math.cos(t) + mx * r * Math.sin(t)]); }
          push(pts, b - a > 6.283); break;
        }
        case 'SPLINE': push(spline(e), num(e, 70, 0) & 1); break;
        case 'SOLID': case '3DFACE': push([[x, y], [num(e, 11, 0), num(e, 21, 0)], ...(e.type === 'SOLID' ? [[num(e, 13, 0), num(e, 23, 0)], [num(e, 12, 0), num(e, 22, 0)]] : [[num(e, 12, 0), num(e, 22, 0)], [num(e, 13, 0), num(e, 23, 0)]])], true); break;
        case 'TEXT': case 'MTEXT': case 'ATTRIB': {
          const j = e.type !== 'MTEXT' && (num(e, 72, 0) || num(e, 73, 0)) && num(e, 11) != null;
          const s = (e.d.filter(p => p[0] === 3).map(p => p[1]).join('') + (one(e, 1) || '')).replace(/%%d/gi, '°').replace(/%%[uo]/gi, '').replace(/%%c/gi, 'Ø').replace(/%%p/gi, '±').replace(/\\U\+([0-9A-F]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/\\P/g, ' ').replace(/\\~/g, ' ').replace(/\\[ACcFfHQTWp][^;\\{}]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/[{}]/g, '').trim();
          if (s) shapes.push({ kind: 'text', layer, color, pts: [j ? at(num(e, 11), num(e, 21, 0)) : at(x, y)], name: s, h: num(e, 40, 0) }); break;
        }
        case 'INSERT': {
          const b = blocks[one(e, 2)]; if (!b || depth > 8) break;
          const sx = num(e, 41, 1), sy = num(e, 42, 1), r = num(e, 50, 0) * Math.PI / 180, cols = Math.max(1, num(e, 70, 1)), rows = Math.max(1, num(e, 71, 1)), cg = num(e, 44, 0), rg = num(e, 45, 0);
          for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) explode(b.ents, p => { const px = (p[0] - b.base[0]) * sx + i * cg, py = (p[1] - b.base[1]) * sy + j * rg; return at(x + px * Math.cos(r) - py * Math.sin(r), y + px * Math.sin(r) + py * Math.cos(r)); }, sc, { layer, color }, depth + 1);
          break;
        }
        case 'ATTDEF': case 'VIEWPORT': break;
        default: skipped[e.type] = (skipped[e.type] || 0) + 1;
      }
    });
  }
}
function one(e, c) { const p = e.d.find(x => x[0] === c); return p ? p[1] : null; }
function num(e, c, def) { const s = one(e, c), x = s == null ? NaN : parseFloat(s); return isNaN(x) ? (def === undefined ? null : def) : x; }
const segs = (r, ang) => Math.min(20000, Math.max(8, Math.ceil(Math.abs(ang) / (2 * Math.acos(Math.max(0, 1 - Math.min(1, DEV / Math.max(Math.abs(r), 1e-9))))))));
function arc(x, y, r, a, b) { if (b <= a) b += 360; const n = segs(r, (b - a) * Math.PI / 180), out = []; for (let i = 0; i <= n; i++) { const t = (a + (b - a) * i / n) * Math.PI / 180; out.push([x + r * Math.cos(t), y + r * Math.sin(t)]); } return out; }
function bulges(v, closed) {
  const out = [];
  v.forEach((p, i) => {
    out.push([p[0], p[1]]); const q = v[i + 1] || (closed ? v[0] : null); if (!p[2] || !q) return;
    const th = 4 * Math.atan(p[2]), dx = q[0] - p[0], dy = q[1] - p[1], k = (1 - p[2] * p[2]) / (4 * p[2]), cx = (p[0] + q[0]) / 2 - dy * k, cy = (p[1] + q[1]) / 2 + dx * k, n = segs(Math.hypot(p[0] - cx, p[1] - cy), th);
    for (let j = 1; j < n; j++) { const a = th * j / n, ux = p[0] - cx, uy = p[1] - cy; out.push([cx + ux * Math.cos(a) - uy * Math.sin(a), cy + ux * Math.sin(a) + uy * Math.cos(a)]); }
  });
  return out;
}
function spline(e) {
  const get = (a, b) => { const o = []; e.d.forEach(([c, s]) => { if (c === a) o.push([+s, 0]); else if (c === b && o.length) o[o.length - 1][1] = +s; }); return o; };
  const C = get(10, 20), F = get(11, 21), U = e.d.filter(p => p[0] === 40).map(p => +p[1]), W = e.d.filter(p => p[0] === 41).map(p => +p[1]), k = num(e, 71, 3);
  if (C.length <= k || U.length !== C.length + k + 1) return F.length > 1 ? F : C;
  const a = U[k], b = U[C.length], n = Math.min(5000, C.length * 40), out = [];
  for (let i = 0; i <= n; i++) {
    const t = a + (b - a) * i / n; let s = k; while (s < C.length - 1 && t >= U[s + 1]) s++;
    const d = []; for (let j = 0; j <= k; j++) { const w = W[s - k + j] || 1, c = C[s - k + j]; d.push([c[0] * w, c[1] * w, w]); }
    for (let r = 1; r <= k; r++) for (let j = k; j >= r; j--) { const u0 = U[j + s - k], q = U[j + 1 + s - r] - u0, al = q ? (t - u0) / q : 0; d[j] = d[j].map((x, m) => (1 - al) * d[j - 1][m] + al * x); }
    out.push([d[k][0] / d[k][2], d[k][1] / d[k][2]]);
  }
  return out;
}

/* ---------- KML ---------- */
const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kc = (rgb, a) => a + rgb.slice(4, 6) + rgb.slice(2, 4) + rgb.slice(0, 2);
const doc = (name, body) => '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n<name>' + esc(name) + '</name>\n' + body + '</Document>\n</kml>\n';
const ll = (e, n, crs) => { const p = Geo.toWGS84(e, n, crs); return p.lon.toFixed(10) + ',' + p.lat.toFixed(10) + ',0'; };

function kmlFromVertices(v, crs, o) {
  const c = v.map(p => ll(p.e, p.n, crs)), anel = Geo.densify(v).map(p => ll(p.e, p.n, crs));
  return doc(o.title, '<Style id="p"><LineStyle><color>ff2a50ff</color><width>3</width></LineStyle><PolyStyle><color>332a50ff</color></PolyStyle></Style>\n<Style id="v"><IconStyle><scale>0.6</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>\n<Style id="i"><IconStyle><scale>0</scale></IconStyle><LabelStyle><scale>1.1</scale></LabelStyle></Style>\n'
    + '<Placemark><name>' + esc(o.title) + '</name><description>' + esc('Área: ' + Geo.fmt(o.area / 1e4, 4) + ' ha. Perímetro: ' + Geo.fmt(o.perimeter, 2) + ' m. Origem: ' + Geo.describe(crs) + (o.origin ? ' (' + o.origin + ')' : '') + (Geo.transformKind(crs.datum) === 'parametros' ? '. ATENÇÃO: posição transformada por parâmetros, precisão da ordem de metros' : '') + '. SIRGAS 2000 e WGS 84 tratados como equivalentes para visualização.') + '</description><styleUrl>#p</styleUrl><Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>' + anel.concat(anel[0]).join(' ') + '</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>\n'
    + (o.placa ? '<Placemark><name>' + esc(o.placa.nome) + '</name><description>' + esc(o.placa.linhas.join('\n')) + '</description><styleUrl>#i</styleUrl><Point><coordinates>' + ll(...(q => [q.e, q.n])(centro(Geo.densify(v))), crs) + '</coordinates></Point></Placemark>\n' : '')
    + '<Folder><name>Vértices</name>\n' + v.map((p, i) => '<Placemark><name>' + esc(p.name) + '</name><description>' + esc('E ' + Geo.fmt(p.e, 3) + ' / N ' + Geo.fmt(p.n, 3)) + '</description><styleUrl>#v</styleUrl><Point><coordinates>' + c[i] + '</coordinates></Point></Placemark>').join('\n') + '\n</Folder>\n');
}
// Os furos vêm logo depois do polígono a que pertencem.
function furosDe(shapes, s) { const out = []; for (let i = shapes.indexOf(s) + 1; i < shapes.length && shapes[i].furo; i++) out.push(shapes[i]); return out; }
function kmlFromShapes(shapes, crs, o) {
  const by = {}, styles = {};
  shapes.forEach(s => { (by[s.layer] = by[s.layer] || []).push(s); styles[s.color] = 1; });
  const st = Object.keys(styles).map(c => '<Style id="c' + c + '"><LineStyle><color>' + kc(c, 'ff') + '</color><width>2</width></LineStyle><PolyStyle><color>' + kc(c, '40') + '</color></PolyStyle><IconStyle><color>' + kc(c, 'ff') + '</color><scale>0.5</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>\n<Style id="t' + c + '"><IconStyle><scale>0</scale></IconStyle><LabelStyle><color>' + kc(c, 'ff') + '</color><scale>0.7</scale></LabelStyle></Style>\n').join('');
  return doc(o.title, st + Object.keys(by).map(l => '<Folder><name>' + esc(l) + '</name>\n' + by[l].map(s => {
    const c = s.pts.map(p => ll(p[0], p[1], crs)); let geom;
    if (s.furo && o.fill) return '';
    if (s.kind !== 'path') geom = '<Point><coordinates>' + c[0] + '</coordinates></Point>';
    else if (s.closed && c.length > 2 && o.fill) geom = '<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>' + c.concat(c[0]).join(' ') + '</coordinates></LinearRing></outerBoundaryIs>' + furosDe(shapes, s).map(f => { const k = f.pts.map(p => ll(p[0], p[1], crs)); return '<innerBoundaryIs><LinearRing><coordinates>' + k.concat(k[0]).join(' ') + '</coordinates></LinearRing></innerBoundaryIs>'; }).join('') + '</Polygon>';
    else geom = '<LineString><tessellate>1</tessellate><coordinates>' + (s.closed ? c.concat(c[0]) : c).join(' ') + '</coordinates></LineString>';
    return '<Placemark><name>' + esc(s.name || l) + '</name><styleUrl>#' + (s.kind === 'text' ? 't' : 'c') + s.color + '</styleUrl>' + geom + '</Placemark>';
  }).join('\n') + '\n</Folder>\n').join(''));
}

  /* ---------- linhas soltas em polígono ---------- */
function joinLines(shapes, tol) {
  const out = shapes.filter(s => s.kind !== 'path' || s.closed), by = {}; let joined = 0, maxGap = 0;
  shapes.filter(s => s.kind === 'path' && !s.closed).forEach(s => (by[s.layer] = by[s.layer] || []).push(s));
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), V = s => s.vert || s.pts.map(p => [p[0], p[1], 0]), inv = v => v.map((_, j) => { const p = v[v.length - 1 - j], q = v[v.length - 2 - j]; return [p[0], p[1], q && q[2] ? -q[2] : 0]; }); // ao inverter, a curva muda de lado
  Object.values(by).forEach(list => {
    const free = new Set(list);
    for (const s of list) {
      if (!free.has(s)) continue; const used = [s]; let pts = V(s).map(p => p.slice()), gap = 0, done = false; free.delete(s);
      for (;;) {
        const end = pts[pts.length - 1]; if (pts.length > 2 && d(end, pts[0]) <= tol) { gap = Math.max(gap, d(end, pts[0])); done = true; break; }
        let nx = null; for (const q of free) for (const rev of [false, true]) { const P = rev ? inv(V(q)) : V(q), k = d(end, P[0]); if (k <= tol && (!nx || k < nx.k)) nx = { q, P, k }; }
        if (!nx) break; gap = Math.max(gap, nx.k); free.delete(nx.q); used.push(nx.q); pts[pts.length - 1][2] = nx.P[0][2]; pts = pts.concat(nx.P.slice(1).map(p => p.slice()));
      }
      if (done) { pts.pop(); out.push(Object.assign({}, s, { pts: bulges(pts, true), closed: true, vert: pts.some(p => p[2]) ? pts : undefined })); joined++; maxGap = Math.max(maxGap, gap); } else used.forEach(q => out.push(q));
    }
  });
  return { shapes: out, joined, maxGap };
}

/* ---------- KML para DXF ---------- */
function readKML(text) {
  const root = parseXml(text), out = []; if (root.name !== 'kml') throw new Error('O arquivo não é um KML válido.');
  const child = (e, n) => e.children.find(c => c.name === n);
  const walk = (e, folder) => {
    if (e.name === 'Folder') folder = e;
    if (e.name === 'Placemark') { placemark(e, folder); return; }
    e.children.forEach(c => walk(c, folder));
  };
  const placemark = (p, f) => {
    const nm = child(p, 'name'), name = nm ? nm.text.trim() : '', fn = f && child(f, 'name'), layer = ((fn && fn.text.trim()) || 'KML').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[<>\/\\":;?*|=,`]/g, '_').slice(0, 80);
    const coords = (e, parent, furo) => {
      if (e.name === 'innerBoundaryIs') furo = true;
      if (e.name === 'Track') { const pts = e.children.filter(c => c.name === 'coord').map(c => c.text.trim().split(/\s+/).map(Number)).filter(a => isFinite(a[0]) && isFinite(a[1])); if (pts.length > 1) out.push({ kind: 'path', layer, name, pts, closed: false }); return; }
      if (e.name === 'coordinates') {
        const pts = e.text.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(a => isFinite(a[0]) && isFinite(a[1])); if (!pts.length) return;
        if (parent.name === 'Point') { out.push({ kind: 'point', layer, name, pts }); return; }
        const a = pts[0], z = pts[pts.length - 1], cl = pts.length > 3 && a[0] === z[0] && a[1] === z[1]; if (cl) pts.pop();
        if (pts.length > 1) out.push({ kind: 'path', layer, name, pts, closed: parent.name === 'LinearRing' || cl, ...(furo && { furo }) });
      } else e.children.forEach(c => coords(c, e, furo));
    };
    coords(p, p);
  };
  walk(root, null);
  return out;
}
// Leva as formas de um sistema a outro. Com geo, a origem está em longitude e latitude no datum "de". Os arcos mantêm o ângulo central.
function projetar(shapes, de, para) {
  const f = de.geo ? p => { const q = Geo.shift(p[1], p[0], de.datum, para.datum), u = Geo.toUTM(q.lat, q.lon, para); return [u.e, u.n]; } : p => { const u = Geo.reproject(p[0], p[1], de, para); return [u.e, u.n]; };
  if (!de.geo && (Geo.isLocal(para) || (de.datum === para.datum && de.zone === para.zone && de.south === para.south))) return shapes;
  return shapes.map(s => Object.assign({}, s, { pts: s.pts.map(f) }, s.vert && { vert: s.vert.map(p => [...f(p), p[2] || 0]) }));
}
const kmlToScene = (shapes, crs) => shapesToScene(projetar(shapes, { geo: true, datum: 'WGS84' }, crs));
// Formas já no sistema do desenho -> itens de DXF. Cada camada nova recebe uma cor.
function shapesToScene(S) {
  const items = [], layers = {}; let k = 1;
  const size = span(S.flatMap(s => s.pts.map(p => ({ e: p[0], n: p[1] })))) / 100 || 1;
  S.forEach(s => {
    if (!(s.layer in layers)) layers[s.layer] = LAYERS[s.layer] || s.color || (k++ % 6) + 1; const [x, y] = s.pts[0], V = s.vert;
    if (s.kind === 'path') items.push({ t: 'poly', layer: s.layer, closed: s.closed, pts: V ? V.map(p => [p[0], p[1]]) : s.pts, ...(V && V.some(p => p[2]) && { bul: V.map(p => p[2] || 0) }) });
    else if (s.kind === 'text') items.push({ t: 'text', layer: s.layer, x, y, s: s.name, h: s.h || size });
    else { items.push({ t: 'point', layer: s.layer, x, y }); if (s.name) items.push({ t: 'text', layer: s.layer, x: x + size * 0.4, y: y + size * 0.4, s: s.name, h: size }); }
  });
  return { items, layers };
}

// Cores para tela e PDF
const THEME = { PERIMETRO: '#0f6b4c', VERTICES: '#b03a16', TEXTO_VERTICES: '#b03a16', COTAS: '#123c4e', AZIMUTES: '#5b4a8a', CONFRONTANTES: '#85540f', IDENTIFICACAO: '#0f6b4c', MALHA: '#9db0ac', TEXTO_MALHA: '#55696a', TABELA: '#24363c', CARIMBO: '#1d2f36', FOLHA: '#123c4e' };
export const Cad = { centro, curvas: (v, fechada) => Geo.flatten(v.map(p => [p[0], p[1]]), v.map(p => p[2]), fechada, 0.002), THEME, checkDXF, joinLines, readKML, furosDe, projetar, kmlToScene, shapesToScene, bbox, LAYERS, aci, autoScale, autoGrid, buildScene, writeDXF, readDXF, kmlFromVertices, kmlFromShapes };

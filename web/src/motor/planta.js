/* Planta 2D em folha (A4 a A1): o mesmo desenho serve para PDF e DXF, em coordenadas reais. */
import { Geo } from './geo.js';
import { Cad } from './cad.js';
import { textWidth } from './pdf.js';

export const FOLHAS = { A4: [297, 210, 7], A3: [420, 297, 7], A2: [594, 420, 7], A1: [841, 594, 10] };
const SCALES = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 50000, 100000, 250000];
const F = Geo.fmt;

function wrap(s, h, w) { // quebra pela largura real do texto, em mm
  const out = []; let l = '';
  String(s).split(/\s+/).forEach(p => { const t = l ? l + ' ' + p : p; if (textWidth(t, h) <= w || !l) l = t; else { out.push(l); l = p; } }); if (l) out.push(l); return out;
}
const cut = (s, h, w) => { s = String(s ?? ''); if (textWidth(s, h) <= w) return s; while (s && textWidth(s + '...', h) > w) s = s.slice(0, -1); return s + '...'; };

export function montarPlanta(v, crs, o) {
  const [W, H, mg] = FOLHAS[o.folha] || FOLHAS.A3, local = Geo.isLocal(crs), PW = 82, k = 2; // texto de 2 mm
  const inner = { x0: 25, x1: W - mg, y0: mg, y1: H - mg }, px = inner.x1 - PW, dw = px - inner.x0;
  // tabela de coordenadas sob o desenho
  const HEAD = ['Vértice', 'E (m)', 'N (m)', 'Azimute', 'Dist. (m)'].concat(local ? [] : ['Fator K', 'Latitude', 'Longitude'], ['Confrontante']);
  const rows = v.map((p, i) => { const c = o.rows[i], g = local ? null : Geo.toGeo(p.e, p.n, crs); return [p.name, F(p.e, 3), F(p.n, 3), Geo.dms(p.az ?? c.az), F(p.dist ?? c.dist, 2) + (p.arco ? ' (curva R=' + F(p.arco.raio, 2) + ')' : '')].concat(local ? [] : [F(Geo.kAndConvergence(p.e, p.n, crs).k, 8), F(g.lat, 8), F(g.lon, 8)], [p.conf || '']); });
  const th = 1.7, rh = 3.6, cw = HEAD.map((t, j) => Math.max(...[t].concat(rows.map(r => r[j])).map(s => textWidth(s, th))) + 2.4), fixed = cw.slice(0, -1).reduce((a, b) => a + b, 0);
  cw[cw.length - 1] = Math.max(16, Math.min(cw[cw.length - 1], dw - 4 - fixed)); const tw = Math.min(fixed + cw[cw.length - 1], dw - 4);
  const maxRows = Math.max(3, Math.floor((inner.y1 - inner.y0) * 0.3 / rh) - 2), first = rows.length <= maxRows ? rows : []; // se não couber inteira, vai para folhas próprias
  const tableH = first.length ? (first.length + 1) * rh + 6 : 0, pad = o.geoGrid ? 10 : 6.5;
  const box = { x0: inner.x0 + pad, x1: px - pad, y0: inner.y0 + tableH + pad, y1: inner.y1 - pad };
  // escala
  const b = Cad.bbox(Geo.densify(v, 0.05)), ratio = q => Math.max((b.x1 - b.x0) / (box.x1 - box.x0 - q), (b.y1 - b.y0) / (box.y1 - box.y0 - q)) * 1000, need = ratio(24), fit = ratio(0);
  const scale = o.scale || SCALES.find(s => s >= need); if (!scale) throw new Error('O perímetro é grande demais para as escalas disponíveis. Use uma folha maior.');
  if (scale < fit) throw new Error('Na escala 1:' + F(scale, 0) + ' o perímetro não cabe na folha ' + o.folha + '. Use 1:' + F(SCALES.find(s => s >= fit) || Math.ceil(fit), 0) + ' ou uma folha maior.');
  const m = scale / 1000, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, ox = cx - (box.x0 + box.x1) / 2 * m, oy = cy - (box.y0 + box.y1) / 2 * m;
  const frame = { x0: ox + box.x0 * m, x1: ox + box.x1 * m, y0: oy + box.y0 * m, y1: oy + box.y1 * m };
  const core = Cad.buildScene(v, crs, Object.assign({}, o, { scale, frame, bare: true, gridStep: o.gridStep || Cad.autoGrid(scale, (frame.x1 - frame.x0) * 0.6) }));

  const sheets = []; let S, X, Y;
  const line = (x1, y1, x2, y2, color) => S.items.push({ t: 'line', layer: 'FOLHA', x1: X(x1), y1: Y(y1), x2: X(x2), y2: Y(y2), color });
  const rect = (x0, y0, x1, y1, color) => S.items.push({ t: 'poly', layer: 'FOLHA', closed: true, color, pts: [[X(x0), Y(y0)], [X(x1), Y(y0)], [X(x1), Y(y1)], [X(x0), Y(y1)]] });
  const text = (x, y, s, h, ha, layer) => { if (s) S.items.push({ t: 'text', layer: layer || 'CARIMBO', x: X(x), y: Y(y), s: String(s), h: h * m, rot: 0, ha: ha || 0, va: 0 }); };
  const use = s => { S = s; X = x => s.ox + x * m; Y = y => s.oy + y * m; };
  const novaFolha = n => { const s = { w: W, h: H, items: [], ox: ox + n * (W + 20) * m, oy, m }; sheets.push(s); use(s); rect(0, 0, W, H, '999999'); rect(inner.x0, inner.y0, inner.x1, inner.y1); };
  novaFolha(0); S.items.push(...core.items); line(px, inner.y0, px, inner.y1);

  /* painel lateral */
  const L = px + 3, R = inner.x1 - 3; let y = inner.y1;
  const head = t => { y -= 4.6; text(L, y, t, 2.2); y -= 1.2; line(px, y, inner.x1, y, 'a3957a'); }, close = () => { y -= 1.6; line(px, y, inner.x1, y); };
  const pair = (a, c, lines) => { wrap(c, k, R - L - 27).slice(0, lines || 2).forEach((s, i) => { y -= 3.3; if (!i) text(L, y, a, k); text(L + 27, y, s, k); }); };
  const kc = local ? null : Geo.kAndConvergence(cx, cy, crs);
  head('NORTE E ESCALA');
  const nx = L + 7, ny = y - 17; line(nx, ny, nx, ny + 12); S.items.push({ t: 'poly', layer: 'CARIMBO', closed: true, pts: [[X(nx), Y(ny + 12)], [X(nx - 1.4), Y(ny + 7.5)], [X(nx + 1.4), Y(ny + 7.5)]] }); text(nx, ny + 13, local ? 'N' : 'NQ', 2.2, 1);
  const seg = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].filter(q => q * 4 / m <= 44).pop() || 1, sl = seg / m, bx = L + 19, by = y - 9;
  for (let i = 0; i < 4; i++) { rect(bx + i * sl, by, bx + (i + 1) * sl, by + 1.4); if (i % 2 === 0) line(bx + i * sl, by + 0.7, bx + (i + 1) * sl, by + 0.7); }
  text(bx, by + 2.4, '0', 1.7, 1); text(bx + 2 * sl, by + 2.4, F(2 * seg, 0), 1.7, 1); text(bx + 4 * sl, by + 2.4, F(4 * seg, 0) + ' m', 1.7, 1); text(bx, by - 4, 'Escala 1:' + F(scale, 0), 2.2); if (kc) text(bx, by - 7.6, 'Convergência: ' + Geo.dms(kc.conv), 1.8);
  y -= 17.9; close();
  head('LEGENDA');
  const C = Cad.THEME, leg = (fn, t) => { y -= 3.7; fn(y + 0.8); text(L + 14, y, t, k); };
  leg(q => S.items.push({ t: 'line', layer: 'FOLHA', x1: X(L), y1: Y(q), x2: X(L + 10), y2: Y(q), color: C.PERIMETRO.slice(1), w: 0.5 }), 'Limite do imóvel');
  leg(q => S.items.push({ t: 'circle', layer: 'FOLHA', x: X(L + 5), y: Y(q), r: 0.7 * m, color: C.VERTICES.slice(1) }), 'Vértice');
  if (o.grid !== 'none') leg(q => { line(L + 3.5, q, L + 6.5, q, C.MALHA.slice(1)); line(L + 5, q - 1.5, L + 5, q + 1.5, C.MALHA.slice(1)); }, 'Malha a cada ' + F(core.step, core.step < 1 ? 2 : 0) + ' m' + (local && !crs.falta ? ' (arbitrária)' : ''));
  close();
  head('SIGLAS'); (local ? [crs.falta ? 'E, N: coordenadas como no documento' : 'E, N: leste e norte, em valores arbitrários'] : ['E, N: coordenadas leste e norte', 'NQ: norte de quadrícula   MC: meridiano central', 'K: fator de escala   UTM: projeção plana']).forEach(s => { y -= 3.2; text(L, y, s, 1.8); }); close();
  head('QUADRO TÉCNICO'); pair('Área', F(o.area, 2) + ' m² (' + F(o.area / 1e4, 4) + ' ha)'); pair('Perímetro', F(o.perimeter, 2) + ' m'); pair('Cálculo', o.mode === 'sgl' ? 'plano topográfico local' : 'plano da projeção');
  if (local) pair('Sistema', crs.falta || 'local, coordenadas arbitrárias', 3);
  else { const g = Geo.toGeo(cx, cy, crs), e = Geo.epsg(crs); pair('Datum', Geo.DATUMS[crs.datum].label + (e ? ' (EPSG:' + e + ')' : '')); pair('Projeção', 'UTM, fuso ' + crs.zone + (crs.south ? 'S' : 'N') + ', MC ' + Math.abs(Geo.centralMeridian(crs.zone)) + '°W'); pair('Fator K', F(kc.k, 8)); pair('Centro (lat)', F(g.lat, 6) + '°'); pair('Centro (long)', F(g.lon, 6) + '°'); }
  pair('Origem', o.origin || '-', 3); close();
  const D = o.dados || {}, stamp = [['Imóvel', D.imovel], ['Matrícula', D.matricula], ['Município', D.municipio], ['Resp. técnico', D.responsavel], ['ART/RRT/TRT', D.art], ['Conferido por', o.who], ['Data', o.date]];
  const notice = wrap('Documento de apoio. Não substitui a conferência do responsável técnico nem a ART/RRT/TRT.', 1.7, R - L), title = wrap(o.title || 'PLANTA', 3, R - L).slice(0, 2), sh = title.length * 4.8 + stamp.length * 3.5 + notice.length * 2.8 + 4;
  if (y - inner.y0 < sh) throw new Error('O quadro técnico não coube na folha ' + o.folha + '. Use uma folha maior ou um título mais curto.');
  y = inner.y0 + sh; line(px, y, inner.x1, y); title.forEach(s => { y -= 4.8; text(L, y, s, 3); }); y -= 0.8; stamp.forEach(([a, c]) => { y -= 3.5; text(L, y, a, k); text(L + 27, y, cut(c || '-', k, R - L - 27), k); }); y -= 0.8; notice.forEach(s => { y -= 2.8; text(L, y, s, 1.7); });

  /* tabela de coordenadas */
  const tabela = (list, x, yt) => {
    const put = (r, yy) => { let xx = x; r.forEach((s, j) => { text(xx + 1.1, yy - rh + 1, cut(s, th, cw[j] - 1.6), th, 0, 'TABELA'); xx += cw[j]; }); }, end = yt - (list.length + 1) * rh;
    put(HEAD, yt); list.forEach((r, i) => put(r, yt - (i + 1) * rh)); for (let i = 0; i <= list.length + 1; i++) line(x, yt - i * rh, x + tw, yt - i * rh, 'a3957a');
    let xx = x; line(x, yt, x, end, 'a3957a'); cw.forEach(q => { xx = Math.min(xx + q, x + tw); line(xx, yt, xx, end, 'a3957a'); });
  };
  if (first.length) tabela(first, inner.x0 + 2, inner.y0 + tableH - 3);
  else {
    text(box.x0, inner.y0 + 0.8, 'Quadro de coordenadas nas folhas seguintes.', 1.5); const per = Math.floor((inner.y1 - inner.y0 - 16) / rh) - 1;
    for (let i = 0, n = 1; i < rows.length; i += per, n++) { novaFolha(n); text(inner.x0 + 4, inner.y1 - 7, cut('QUADRO DE COORDENADAS' + (o.title ? ' - ' + o.title : ''), 3, dw), 3); tabela(rows.slice(i, i + per), inner.x0 + 4, inner.y1 - 11); }
  }
  sheets.forEach((s, i) => { use(s); text(inner.x1 - 3, i ? inner.y1 - 7 : inner.y1 - 4.6, 'Folha ' + (i + 1) + '/' + sheets.length, 1.8, 2); });
  return { sheets, scale, step: core.step, omitted: core.omitted, layers: Cad.LAYERS, items: sheets.flatMap(s => s.items) };
}

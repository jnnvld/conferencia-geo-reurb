/* Planta 2D em folha (A4 a A1): o mesmo desenho serve para PDF e DXF, em coordenadas reais. */
import { Geo } from './geo.js';
import { Cad } from './cad.js';
import { textWidth } from './pdf.js';
import { MARCA } from './marca.js';

export const FOLHAS = { A4: [297, 210, 7], A3: [420, 297, 7], A2: [594, 420, 7], A1: [841, 594, 10] };
const SCALES = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 50000, 100000, 250000];
const F = Geo.fmt;

function wrap(s, h, w) { // quebra pela largura real do texto, em mm
  const out = []; let l = '';
  String(s).split(/\s+/).forEach(p => { const t = l ? l + ' ' + p : p; if (textWidth(t, h) <= w || !l) l = t; else { out.push(l); l = p; } }); if (l) out.push(l); return out;
}
const cut = (s, h, w) => { s = String(s ?? ''); if (textWidth(s, h) <= w) return s; while (s && textWidth(s + '...', h) > w) s = s.slice(0, -1); return s + '...'; };

const COR = { azul: '123c4e', verde: '128564', fio: 'c3d2ce', faixa: 'e6f0ec', zebra: 'f5f9f7', lote: 'eef7f2', suave: '5b6f74' };
const AUMENTO = { A2: 1.2, A1: 1.5 }; // folhas grandes são lidas de mais longe

export function montarPlanta(v, crs, o) {
  const [W, H, mg] = FOLHAS[o.folha] || FOLHAS.A3, local = Geo.isLocal(crs), u = AUMENTO[o.folha] || 1, PW = 82 * u, k = 2 * u;
  const inner = { x0: 25, x1: W - mg, y0: mg, y1: H - mg }, px = inner.x1 - PW, dw = px - inner.x0;
  // tabela de coordenadas sob o desenho
  const HEAD = ['Vértice', 'E (m)', 'N (m)', 'Azimute', 'Dist. (m)'].concat(local ? [] : ['Fator K', 'Latitude', 'Longitude'], ['Confrontante']), DIR = HEAD.map((_, j) => j > 0 && j < HEAD.length - 1);
  const rows = v.map((p, i) => { const c = o.rows[i], g = local ? null : Geo.toGeo(p.e, p.n, crs); return [p.name, F(p.e, 3), F(p.n, 3), Geo.dms(p.az ?? c.az), F(p.dist ?? c.dist, 2) + (p.arco ? ' (curva R=' + F(p.arco.raio, 2) + ')' : '')].concat(local ? [] : [F(Geo.kAndConvergence(p.e, p.n, crs).k, 8), F(g.lat, 8), F(g.lon, 8)], [p.conf || '']); });
  const th = 1.75 * u, rh = 4 * u, cw = HEAD.map((t, j) => Math.max(textWidth(t, th, true), ...rows.map(r => textWidth(r[j], th))) + 3 * u), fixed = cw.slice(0, -1).reduce((a, b) => a + b, 0);
  cw[cw.length - 1] = Math.max(16 * u, Math.min(cw[cw.length - 1], dw - 4 - fixed)); const tw = Math.min(fixed + cw[cw.length - 1], dw - 4);
  const maxRows = Math.max(3, Math.floor((inner.y1 - inner.y0) * 0.3 / rh) - 2), first = rows.length <= maxRows ? rows : []; // se não couber inteira, vai para folhas próprias
  const tableH = first.length ? (first.length + 1) * rh + 6 : 4 * u, pad = o.geoGrid ? 10 : 6.5;
  const box = { x0: inner.x0 + pad, x1: px - pad, y0: inner.y0 + tableH + pad, y1: inner.y1 - pad };
  // escala
  const b = Cad.bbox(Geo.densify(v, 0.05)), ratio = q => Math.max((b.x1 - b.x0) / (box.x1 - box.x0 - q), (b.y1 - b.y0) / (box.y1 - box.y0 - q)) * 1000, need = ratio(28 * u), fit = ratio(0);
  const scale = o.scale || SCALES.find(s => s >= need); if (!scale) throw new Error('O perímetro é grande demais para as escalas disponíveis. Use uma folha maior.');
  if (scale < fit) throw new Error('Na escala 1:' + F(scale, 0) + ' o perímetro não cabe na folha ' + o.folha + '. Use 1:' + F(SCALES.find(s => s >= fit) || Math.ceil(fit), 0) + ' ou uma folha maior.');
  const m = scale / 1000, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, ox = cx - (box.x0 + box.x1) / 2 * m, oy = cy - (box.y0 + box.y1) / 2 * m;
  const frame = { x0: ox + box.x0 * m, x1: ox + box.x1 * m, y0: oy + box.y0 * m, y1: oy + box.y1 * m };
  const core = Cad.buildScene(v, crs, Object.assign({}, o, { scale, frame, bare: true, txt: 1.25 * u, malha: o.geoGrid ? 1 : u, gridStep: o.gridStep || Cad.autoGrid(scale, (frame.x1 - frame.x0) * 0.6) }));

  const sheets = []; let S, X, Y;
  const add = i => S.items.push(i), line = (x1, y1, x2, y2, color, w) => add({ t: 'line', layer: 'FOLHA', x1: X(x1), y1: Y(y1), x2: X(x2), y2: Y(y2), color, w });
  const quad = (x0, y0, x1, y1) => [[X(x0), Y(y0)], [X(x1), Y(y0)], [X(x1), Y(y1)], [X(x0), Y(y1)]];
  const rect = (x0, y0, x1, y1, color, w) => add({ t: 'poly', layer: 'FOLHA', closed: true, color, w, pts: quad(x0, y0, x1, y1) }), fundo = (pts, cor) => add({ t: 'poly', layer: 'FOLHA', closed: true, so: 'papel', fundo: cor, pts });
  const text = (x, y, s, h, ha, x2) => { if (s) add({ t: 'text', layer: 'CARIMBO', x: X(x), y: Y(y), s: String(s), h: h * m, rot: 0, ha: ha || 0, va: 0, ...x2 }); }, NEG = { b: true, color: COR.azul }, SUAVE = { color: COR.suave };
  const use = s => { S = s; X = x => s.ox + x * m; Y = y => s.oy + y * m; };
  const novaFolha = n => { const s = { w: W, h: H, items: [], ox: ox + n * (W + 20) * m, oy, m }; sheets.push(s); use(s); rect(0, 0, W, H, 'd5dcda', 0.1); rect(inner.x0, inner.y0, inner.x1, inner.y1, COR.azul, 0.5); };
  novaFolha(0); fundo(Geo.flatten(v.map(p => [p.e, p.n]), v.map((_, i) => Geo.bulgeOf(v, i)), true, 0.05).map(p => [p[0], p[1]]), COR.lote); S.items.push(...core.items); line(px, inner.y0, px, inner.y1, COR.azul, 0.35);

  /* painel lateral */
  const L = px + 4 * u, R = inner.x1 - 4 * u, col = L + 25 * u; let y = inner.y1;
  const head = t => { fundo(quad(px + 0.2, y - 5.4 * u, inner.x1 - 0.25, y), COR.faixa); y -= 5.4 * u; text(L, y + 1.65 * u, t, 2.1 * u, 0, NEG); line(px, y, inner.x1, y, COR.verde, 0.25); y -= 0.9 * u; }, close = () => { y -= 1.8 * u; line(px, y, inner.x1, y, COR.fio); };
  const pair = (a, c, lines) => { wrap(c, k, R - col).slice(0, lines || 2).forEach((s, i) => { y -= 3.35 * u; if (!i) text(L, y, a, k, 0, SUAVE); text(col, y, s, k); }); };
  const kc = local ? null : Geo.kAndConvergence(cx, cy, crs), D = o.dados || {};
  // o carimbo é medido antes, para saber quanto sobra para a logomarca e a assinatura
  const stamp = [['Imóvel', D.imovel, 2], ...(D.lote || D.quadra ? [['Lote e quadra', [D.lote, D.quadra && '(Quadra ' + D.quadra + ')'].filter(Boolean).join(' ')]] : []), ...(D.proprietario ? [['Proprietário', D.proprietario, 2]] : []), ...(D.endereco ? [['Endereço', D.endereco, 4]] : []), ['Matrícula', D.matricula], ['Município', D.municipio], ['Resp. técnico', D.responsavel], ['ART/RRT/TRT', D.art], ['Conferido por', o.who], ['Data', o.date]].map(([a, c, n]) => [a, n ? wrap(c || '-', k, R - col).slice(0, n).map((s, i, l) => cut(i === n - 1 && l.length === n ? wrap(c, k, R - col).slice(i).join(' ') : s, k, R - col)) : [cut(c || '-', k, R - col)]]);
  const notice = wrap('Documento de apoio. Não substitui a conferência do responsável técnico nem a ART/RRT/TRT.', 1.7 * u, R - L), larg = R - L; let corpo = 3.3 * u, title = [];
  for (; ; corpo -= 0.2 * u) { title = []; let l = ''; String(o.title || 'PLANTA').split(/\s+/).forEach(p => { const t = l ? l + ' ' + p : p; if (textWidth(t, corpo, true) <= larg || !l) l = t; else { title.push(l); l = p; } }); if (l) title.push(l); if (title.length <= 2 || corpo <= 2.3 * u) break; }
  title = title.slice(0, 2); const sh = (title.length * 5 + stamp.reduce((a, q) => a + q[1].length, 0) * 3.45 + notice.length * 2.7 + 6) * u;
  const quadro = local ? [['Sistema', crs.falta || 'local, coordenadas arbitrárias', 3]] : (() => { const g = Geo.toGeo(cx, cy, crs), e = Geo.epsg(crs); return [['Datum', Geo.DATUMS[crs.datum].label + (e ? ' (EPSG:' + e + ')' : '')], ['Projeção', 'UTM, fuso ' + crs.zone + (crs.south ? 'S' : 'N') + ', MC ' + Math.abs(Geo.centralMeridian(crs.zone)) + '°W'], ['Fator K', F(kc.k, 8)], ['Convergência', Geo.dms(kc.conv)], ['Centro', F(g.lat, 6) + '°, ' + F(g.lon, 6) + '°']]; })();
  quadro.push(['Cálculo', o.mode === 'sgl' ? 'plano topográfico local' : 'plano da projeção'], ['Origem', o.origin || '-', 3]);
  const siglas = local ? [crs.falta ? 'E, N: coordenadas como no documento' : 'E, N: leste e norte, em valores arbitrários'] : ['E, N: coordenadas leste e norte   K: fator de escala', 'NQ: norte de quadrícula   MC: meridiano central']; siglas.push('D: desenvolvimento da curva   R: raio'); if (!v.some((_, i) => Geo.arcOf(v, i))) siglas.pop();
  const C = Cad.THEME, legenda = [];
  const leg = (fn, t) => legenda.push([fn, t]), amostra = (s, c) => q => text(L + 5 * u, q - 0.8 * u, s, 1.6 * u, 1, { color: c.slice(1) });
  leg(q => { fundo(quad(L, q - 1.3 * u, L + 10 * u, q + 1.3 * u), COR.lote); rect(L, q - 1.3 * u, L + 10 * u, q + 1.3 * u, C.PERIMETRO.slice(1), 0.5); }, 'Limite do imóvel');
  leg(q => add({ t: 'circle', layer: 'FOLHA', x: X(L + 5 * u), y: Y(q), r: 0.8 * u * m, color: C.VERTICES.slice(1) }), 'Vértice');
  if (o.labels !== false) { leg(amostra('0,00 m', C.COTAS), 'Distância do lado'); if (o.azimutes) leg(amostra('0°00\'00"', C.AZIMUTES), 'Azimute do lado'); } if (o.conf !== false && v.some(p => p.conf)) leg(amostra('Nome', C.CONFRONTANTES), 'Confrontante');
  if (o.grid !== 'none') leg(q => { line(L + 3.5 * u, q, L + 6.5 * u, q, C.MALHA.slice(1)); line(L + 5 * u, q - 1.5 * u, L + 5 * u, q + 1.5 * u, C.MALHA.slice(1)); }, 'Malha a cada ' + F(core.step, core.step < 1 ? 2 : 0) + ' m' + (local && !crs.falta ? ' (arbitrária)' : ''));
  const fixo = (6.3 + 14.6 + 1.8) * u + (6.3 + legenda.length * 3.8 + 1.8) * u + (siglas.length * 3 + 2.4) * u + (6.3 + 10.5 + quadro.reduce((a, q) => a + Math.min(q[2] || 2, wrap(q[1], k, R - col).length), 0) * 3.35 + 1.8) * u, sobra = inner.y1 - inner.y0 - fixo - sh;
  const altMarca = Math.min(23 * u, sobra - 1); if (altMarca < 9 * u) throw new Error('O quadro técnico não coube na folha ' + o.folha + '. Use uma folha maior ou um título mais curto.');
  const assina = sobra - altMarca - 1 >= 15 * u;

  // logomarca (no CAD, só o nome)
  const lh = Math.min(altMarca - 3.4 * u, 20 * u), lw = lh * MARCA.w / MARCA.h, lx = (px + inner.x1 - lw) / 2; y -= (altMarca + lh) / 2; add({ t: 'img', layer: 'CARIMBO', so: 'papel', x: X(lx), y: Y(y), lw: lw * m, lh: lh * m });
  text((px + inner.x1) / 2, y + lh / 2 - 1.5 * u, 'CONFERÊNCIA GEO REURB', 3 * u, 1, { so: 'cad' }); y = inner.y1 - altMarca; line(px, y, inner.x1, y, COR.verde, 0.25);

  head('NORTE E ESCALA');
  const nx = L + 7 * u, ny = y - 13.6 * u, seta = 9.6 * u; fundo([[X(nx), Y(ny + seta)], [X(nx - 2.6 * u), Y(ny)], [X(nx), Y(ny + 2.2 * u)]], COR.azul);
  add({ t: 'poly', layer: 'CARIMBO', closed: true, color: COR.azul, w: 0.2, pts: [[X(nx), Y(ny + seta)], [X(nx - 2.6 * u), Y(ny)], [X(nx), Y(ny + 2.2 * u)], [X(nx + 2.6 * u), Y(ny)]] }); line(nx, ny + 2.2 * u, nx, ny + seta, COR.azul, 0.2); text(nx, ny + seta + 0.9 * u, local ? 'N' : 'NQ', 2.3 * u, 1, NEG);
  const seg = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].filter(q => q * 4 / m <= 46 * u).pop() || 1, sl = seg / m, bx = L + 20 * u, by = y - 7.6 * u;
  for (let i = 0; i < 4; i++) { if (i % 2 === 0) { fundo(quad(bx + i * sl, by, bx + (i + 1) * sl, by + 1.5 * u), COR.azul); line(bx + i * sl, by + 0.75 * u, bx + (i + 1) * sl, by + 0.75 * u, COR.azul); } rect(bx + i * sl, by, bx + (i + 1) * sl, by + 1.5 * u, COR.azul); }
  [0, 2, 4].forEach(q => text(bx + q * sl, by + 2.5 * u, F(q * seg, 0) + (q === 4 ? ' m' : ''), 1.8 * u, 1)); text(bx, by - 5 * u, 'Escala 1:' + F(scale, 0), 2.8 * u, 0, NEG);
  y -= 14.6 * u; close();
  head('LEGENDA'); legenda.forEach(([fn, t]) => { y -= 3.8 * u; fn(y + 0.85 * u); text(L + 14 * u, y, t, k); }); y -= 1 * u;
  siglas.forEach(s => { y -= 3 * u; text(L, y, s, 1.65 * u, 0, SUAVE); }); y += 0.4 * u; close();
  head('QUADRO TÉCNICO');
  const meio = (px + inner.x1) / 2; [['Área', F(o.area, 2) + ' m²', F(o.area / 1e4, 4) + ' ha', L], ['Perímetro', F(o.perimeter, 2) + ' m', '', meio + 2 * u]].forEach(([a, c, e, x]) => { const q = Math.min(2.9 * u, 2.9 * u * (meio - L - 1) / textWidth(c, 2.9 * u, true)); text(x, y - 2.7 * u, a, 1.8 * u, 0, SUAVE); text(x, y - 6.8 * u, c, q, 0, NEG); text(x, y - 9.7 * u, e, 1.8 * u, 0, SUAVE); });
  y -= 10.5 * u; quadro.forEach(q => pair(...q)); close();
  if (assina) { const ay = inner.y0 + sh + 6.4 * u; line(L + 4 * u, ay, R - 4 * u, ay, COR.azul, 0.2); text(meio, ay - 3.2 * u, 'Assinatura do responsável técnico', 1.7 * u, 1, SUAVE); }
  y = inner.y0 + sh; fundo(quad(px + 0.2, y - (title.length * 5 + 1.8) * u, inner.x1 - 0.25, y), COR.faixa); line(px, y, inner.x1, y, COR.azul, 0.35); title.forEach(s => { y -= 5 * u; text(L, y, cut(s, corpo * 1.08, larg), corpo, 0, NEG); }); y -= 1.8 * u; line(px, y, inner.x1, y, COR.verde, 0.25); y -= 0.7 * u;
  stamp.forEach(([a, l]) => l.forEach((s, i) => { y -= 3.45 * u; if (!i) text(L, y, a, k, 0, SUAVE); text(col, y, s, k); })); y -= 1 * u; notice.forEach(s => { y -= 2.7 * u; text(L, y, s, 1.7 * u, 0, SUAVE); });

  /* tabela de coordenadas */
  const tabela = (list, x, yt) => {
    const fim = yt - (list.length + 1) * rh; fundo(quad(x, yt - rh, x + tw, yt), COR.faixa); list.forEach((_, i) => { if (i % 2) fundo(quad(x, yt - (i + 2) * rh, x + tw, yt - (i + 1) * rh), COR.zebra); });
    const put = (r, yy, neg) => { let xx = x; r.forEach((s, j) => { const c = Math.min(cw[j], x + tw - xx), t = cut(s, neg ? th * 1.08 : th, c - 2 * u); text(DIR[j] ? xx + c - 1.4 * u : xx + 1.4 * u, yy - rh + 1.15 * u, t, th, DIR[j] ? 2 : 0, { layer: 'TABELA', ...(neg && NEG) }); xx += cw[j]; }); };
    put(HEAD, yt, true); list.forEach((r, i) => put(r, yt - (i + 1) * rh)); for (let i = 1; i <= list.length; i++) line(x, yt - i * rh, x + tw, yt - i * rh, i === 1 ? COR.verde : COR.fio, i === 1 ? 0.25 : 0.1);
    let xx = x; cw.slice(0, -1).forEach(q => { xx += q; line(xx, yt, xx, fim, COR.fio, 0.1); }); rect(x, fim, x + tw, yt, COR.azul, 0.2);
  };
  if (first.length) tabela(first, inner.x0 + 2, inner.y0 + tableH - 3);
  else {
    text(box.x0, inner.y0 + 1.6 * u, 'Quadro de coordenadas nas folhas seguintes.', 1.8 * u, 0, SUAVE); const per = Math.floor((inner.y1 - inner.y0 - 16 * u) / rh) - 1;
    for (let i = 0, n = 1; i < rows.length; i += per, n++) { novaFolha(n); text(inner.x0 + 4, inner.y1 - 7 * u, cut('QUADRO DE COORDENADAS' + (o.title ? ' - ' + o.title : ''), 3.2 * u, dw), 3 * u, 0, NEG); tabela(rows.slice(i, i + per), inner.x0 + 4, inner.y1 - 11 * u); }
  }
  sheets.forEach((s, i) => { use(s); text(inner.x1 - 4 * u, i ? inner.y1 - 7 * u : inner.y1 - altMarca - 3.75 * u, 'Folha ' + (i + 1) + '/' + sheets.length, 1.8 * u, 2, SUAVE); });
  return { sheets, scale, step: core.step, omitted: core.omitted, layers: Cad.LAYERS, items: sheets.flatMap(s => s.items) };
}

/* Leitura de memoriais descritivos e certidões: texto -> vértices, lados e sistema de referência. */
import { Geo } from './geo.js';

// Troca um caractere por exatamente um: as posições continuam valendo no texto original.
function normalize(s) {
  return s.replace(/[º˚∘]/g, '°').replace(/[’‘´`′ʼ]/g, "'").replace(/[”“″„]/g, '"')
    .replace(/[\u00a0\u2000-\u200b\t\r\n]/g, ' ').replace(/[–—−]/g, '-').replace(/''/g, '" ')
    .replace(/(\d)\*(?=\s?\d)/g, '$1°')
    // o OCR troca o zero de P0 pela letra O; só onde o contexto é de vértice
    .replace(/(?<![A-Za-zÀ-ú0-9])([PMV])[Oo](?=\s*-\s*[PMVpmv]\d|,?\s+[EN]\s*[=:])/g, '$10').replace(/((?:\d\s*-\s*|at[ée]\s+[oa]\s+|partindo\s+d[oa]\s+|(?:ponto|v[ée]rtice|marco)\s+)[PMV])[Oo](?![A-Za-zÀ-ú0-9])/gi, '$10');
}

const NUM = "(?:\\d{1,3}(?:\\.\\s?\\d{3})+(?:,\\s?\\d+)?(?![\\d])|\\d+(?:[.,]\\d+)*)";
const NUMC = "(?:\\d{1,3}(?: \\d{3}){1,2}(?:[.,]\\d+)?(?!\\d)|" + NUM + ")";

// hint 'coord': "333.456" são milhares. Nas distâncias depende de o documento usar vírgula decimal.
function parseNum(raw, hint, commaDoc) {
  const s = String(raw).replace(/\s/g, ''), seps = s.match(/[.,]/g) || [];
  if (!seps.length) return Number(s);
  const cut = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')), head = s.slice(0, cut), tail = s.slice(cut + 1);
  const asDecimal = () => Number(head.replace(/[.,]/g, '') + '.' + tail), asInt = () => Number(s.replace(/[.,]/g, ''));
  if (new Set(seps).size > 1) return asDecimal();
  if (seps.length > 1) return tail.length === 3 ? asInt() : asDecimal();
  if (tail.length === 3 && head.length <= 3) {
    if (hint === 'coord') return asInt();
    if (seps[0] === '.' && commaDoc) return asInt();
  }
  return asDecimal();
}

// Casas decimais escritas no documento, contando os zeros finais (062,500 = 3)
function decOf(raw, x) { const s = String(raw).replace(/\s/g, ''), m = /[.,](\d+)$/.exec(s); if (!m) return 0; return !Number.isInteger(x) || (/\./.test(s) && /,/.test(s)) || s.length - m[0].length > 3 && (s.match(/[.,]/g) || []).length === 1 ? m[1].length : 0; }

const DMS = "(\\d{1,3})\\s*°\\s*(?:(\\d{1,2})\\s*'\\s*(?:(\\d{1,2}(?:[.,]\\d+)?)\\s*(?:\"|')?)?)?";
const val = (d, m, s) => Number(d) + Number(m || 0) / 60 + Number(String(s || 0).replace(',', '.')) / 3600;
function quadrant(a, q) {
  q = q.replace(/[OL]/g, c => (c === 'O' ? 'W' : 'E'));
  return ({ NE: a, SE: 180 - a, SW: 180 + a, NW: 360 - a })[q];
}

function all(re, t) { const out = []; let m; re.lastIndex = 0; while ((m = re.exec(t))) { out.push(m); if (!m[0].length) re.lastIndex++; } return out; }

/* ---------- ângulos ---------- */
function readAngles(t) {
  const az = [], geo = [], used = [], bad = [];
  const before = (p, n) => t.slice(Math.max(0, p - n), p);
  const re = new RegExp('(-\\s?)?' + DMS, 'g');
  all(re, t).forEach(m => {
    const s = m.index, e = s + m[0].trimEnd().length, a = val(m[2], m[3], m[4]), pre = before(s, 45), post = t.slice(e, e + 8);
    if (/(meridiano|central|\bM\.?\s?C\.?)[^0-9]{0,30}$/i.test(pre) || /^\s*W\s*\.?\s*Gr/i.test(post)) return;
    if (/(ângulo|angulo|deflex[aã]o)[^0-9]{0,30}$/i.test(pre) || (Number(m[3] || 0) >= 60 && !/azimute|rumo|\baz\b/i.test(pre))) return;
    // minuto ou segundo ilegível: o valor fica em branco, nunca é completado com zero
    const cut = m[4] ? (!/["']\s*$/.test(m[0]) && /^(?:[A-Za-z0-9?]{1,3}\s*["']|\s*m(?![A-Za-zÀ-ú]))/.test(post)) : m[3] ? /^\s?[A-Za-z0-9?]{1,3}\s*"/.test(post) : /^(?:\d|\s?\d{1,4}\s*["'])/.test(post);
    if (cut || Number(m[3] || 0) >= 60 || parseFloat(String(m[4] || 0).replace(',', '.')) >= 60) { if (/(azimute|rumo|\baz\.?)[^0-9]{0,30}$/i.test(pre) || !m[1] && !/(lat|long?)[a-z]*\.?[^0-9]{0,12}$/i.test(pre)) bad.push({ s, e: e + (/^\s*m/.test(post) ? 0 : /^\s?[A-Za-z0-9?]{0,6}\s*["']?/.exec(post)[0].length), v: null, bad: true }); return; }
    // rumo: "NE 45°30'", "45°30' NE", "N 45°30' E"
    const q1 = /(?:^|[^A-Za-zÀ-ú])(NE|SE|SW|SO|NW|NO)\s*[-:]?\s*$/.exec(pre), q2 = /^\s*[-]?\s*(NE|SE|SW|SO|NW|NO)(?![A-Za-zÀ-ú])/.exec(post);
    const q3 = /(?:^|[^A-Za-zÀ-ú])([NS])\s*$/.exec(pre), q4 = /^\s*([EWOL])(?![A-Za-zÀ-ú])/.exec(post);
    const quad = q2 ? q2[1] : (q3 && q4) ? q3[1] + q4[1] : q1 ? q1[1] : null;
    if (quad && a <= 90 && !m[1]) { az.push({ s, e: e + (q2 ? q2[0].length : q4 && !q1 ? q4[0].length : 0), v: quadrant(a, quad), q: true }); used.push([s, e]); return; }
    const label = /(lat(?:itude)?|long?(?:itude)?|φ|λ)\.?\s*[:=(]?\s*(?:de\s*)?(?:[SNWO]\s*)?$/i.exec(pre), suf = /^\s*([SNWO])(?![A-Za-zÀ-ú])/.exec(post);
    const isAz = /(azimute|\baz\.?)[^0-9]{0,30}$/i.test(pre);
    if (m[3] && !isAz && (m[1] || label || suf) && a < 75) {
      const isLon = a >= 28 && a < 75 && !(label && /^lat/i.test(label[1])) && !(suf && /[SN]/.test(suf[1]));
      const north = !isLon && !m[1] && ((suf && suf[1] === 'N'));
      geo.push({ s, e: e + (suf ? suf[0].length : 0), v: isLon ? -a : (north ? a : -a), lon: isLon });
      used.push([s, e]); return;
    }
    if ((m[3] || isAz) && a <= 360 && !m[1]) { az.push({ s, e, v: a % 360 }); used.push([s, e]); }
  });
  const free = (s, e) => !used.some(u => s < u[1] && e > u[0]);
  // graus decimais e símbolos perdidos pelo OCR, só quando precedidos de "azimute"
  all(/(?:azimute|\bAz\.?)[^0-9]{0,25}(\d{1,3}[.,]\d{2,})\s*°/gi, t).forEach(m => { const e = m.index + m[0].length, s = e - m[1].length - 1; az.push({ s, e, v: Number(m[1].replace(',', '.')) }); used.push([m.index, e]); });
  all(/(?:azimute|\bAz\.?)[^0-9]{0,25}(\d{1,3})([^0-9,.;]{1,3})(\d{2})([^0-9,.;]{1,3})(\d{2}(?:[.,]\d+)?)(?!\d)/gi, t).forEach(m => {
    const e = m.index + m[0].length, s = e - (m[1] + m[2] + m[3] + m[4] + m[5]).length;
    const a = val(m[1], m[3], m[5]);
    if (free(s, e) && a < 360 && +m[3] < 60 && parseFloat(m[5]) < 60) az.push({ s, e: e + (/^\s*["']/.exec(t.slice(e)) || [''])[0].length, v: a, fuzzy: true });
  });
  all(/-\s?(\d{1,2}[.,]\d{5,})/g, t).forEach(m => { const a = parseFloat(m[1].replace(',', '.')); if (free(m.index, m.index + m[0].length) && a < 75) geo.push({ s: m.index, e: m.index + m[0].length, v: -a, lon: a >= 34 }); });
  bad.forEach(b => { if (free(b.s, b.e)) az.push(b); });
  az.sort((a, b) => a.s - b.s); geo.sort((a, b) => a.s - b.s);
  return { az, geo };
}

/* ---------- pares de coordenadas ---------- */
function readPairs(t, geo, commaDoc, notes) {
  const SEP = '\\s*(?:\\(\\s*(?:[NEXY]|UTM|m)\\s*\\))?\\s*[=:-]?\\s*(?:de\\s+)?';
  const tok = (names, low) => all(new RegExp('(?<![A-Za-zÀ-ú0-9])(?:' + names + '|[' + low + '](?=\\s*[=:]))' + SEP + '(' + NUMC + ')(?!\\d|[.,]\\d|\\s*°)', 'g'), t)
    .map(m => { const v = parseNum(m[1], 'coord', commaDoc); return { s: m.index, e: m.index + m[0].length, v, dec: decOf(m[1], v) }; });
  const N = tok('Norte|NORTE|norte|N|Y', 'ny'), E = tok('Este|ESTE|este|Leste|LESTE|leste|E|X', 'ex');
  const fits = (n, e) => (n >= 1e6 && n <= 1e7 && e >= 1e5 && e < 1e6) || (n < 1e6 && e < 1e6);
  const collect = dir => {
    const out = [], taken = new Set();
    N.forEach(n => {
      const c = E.filter(e => !taken.has(e) && (dir > 0 ? e.s >= n.e && e.s - n.e <= 40 : n.s >= e.e && n.s - e.e <= 40)).sort((a, b) => Math.abs(a.s - n.s) - Math.abs(b.s - n.s))[0];
      if (!c) return;
      const nv = n.v, ev = c.v; // valores trocados são mantidos como lidos; a conferência avisa
      if (!fits(nv, ev) && !(ev >= 1e6 && fits(ev, nv))) return;
      taken.add(c); out.push({ s: Math.min(n.s, c.s), e: Math.max(n.e, c.e), n: nv, e_: ev, cdec: Math.max(n.dec, c.dec), gap: Math.max(n.s, c.s) - Math.min(n.e, c.e) });
    });
    return out;
  };
  const A = collect(1), B = collect(-1), gap = l => l.reduce((s, p) => s + p.gap, 0) / (l.length || 1);
  let pairs = B.length > A.length || (B.length === A.length && gap(B) < gap(A)) ? B : A;
  if (!pairs.length) {
    // tabela sem rótulos, ou "7.395.123,45 mN": E e N são distinguidos pela ordem de grandeza
    const had = pairs.length;
    const nums = all(new RegExp('(?<![\\d.,])' + NUM + '(?!\\d|[.,]\\d|\\s*°)', 'g'), t).map(m => ({ s: m.index, e: m.index + m[0].length, v: parseNum(m[0], 'coord', commaDoc), raw: m[0] }));
    for (let i = 0; i + 1 < nums.length; i++) {
      const a = nums[i], b = nums[i + 1], between = t.slice(a.e, b.s);
      if (!/^\s*(?:m\s*)?(?:[NEXY]\b)?[\s;|,/e]{0,12}$/.test(between)) continue;
      const nf = a.v >= 1e6 && a.v <= 1e7 && b.v >= 1e5 && b.v < 1e6, ef = b.v >= 1e6 && b.v <= 1e7 && a.v >= 1e5 && a.v < 1e6;
      if (nf || ef) { pairs.push({ s: a.s, e: b.e, n: nf ? a.v : b.v, e_: nf ? b.v : a.v, cdec: Math.max(decOf(a.raw, a.v), decOf(b.raw, b.v)) }); i++; }
    }
    if (pairs.length > had) notes.push('As coordenadas não têm rótulo E/N junto do número; foram distinguidas pela ordem de grandeza.');
  }
  if (geo.length > 1) {
    const gp = [];
    for (let i = 0; i + 1 < geo.length; i++) {
      const a = geo[i], b = geo[i + 1];
      if (a.lon === b.lon || b.s - a.e > 60) continue;
      const p = { s: a.s, e: b.e, lat: a.lon ? b.v : a.v, lon: a.lon ? a.v : b.v };
      const h = new RegExp('^\\s{1,4}(?:altitude\\s*(?:de\\s*)?[:=]?\\s*)?(' + NUM + ')(?!\\d|[.,]\\d|\\s*°)', 'i').exec(t.slice(b.e, b.e + 40));
      if (h) { const x = parseNum(h[1], 'dist', commaDoc); if (x < 3100) { p.h = x; p.e = b.e + h[0].length; } }
      gp.push(p); i++;
    }
    if (gp.length > pairs.length) { if (pairs.length) notes.push('O documento traz coordenadas UTM e geográficas; foram usadas as geográficas, que são mais numerosas.'); pairs = gp; }
  }
  return pairs.sort((a, b) => a.s - b.s);
}

/* ---------- lados ---------- */
function readLegs(t, az, pairs, commaDoc, notes) {
  const fz = az.filter(a => a.fuzzy).length; if (fz) notes.push(fz + ' azimute(s) com símbolos de grau, minuto ou segundo ilegíveis. Confira os valores.');
  const bd = az.filter(a => a.bad).length; if (bd) notes.push(bd + ' azimute(s) ilegível(is) no texto; ficaram em branco na tabela. Digite o valor que consta do documento.');
  const inPair = p => pairs.some(q => p >= q.s && p < q.e);
  const D = all(new RegExp('(?<![\\d.,°])(' + NUM + ')\\s*(?:m|M|metros?|METROS?|mts?\\.?)(?![A-Za-zÀ-ú²2³])', 'g'), t)
    .filter(m => !inPair(m.index) && !/(altitude|cota|\bh)\s*(?:de\s*)?[:=]?\s*$/i.test(t.slice(Math.max(0, m.index - 20), m.index)))
    .map(m => ({ s: m.index, e: m.index + m[0].length, v: parseNum(m[1], 'dist', commaDoc) }));
  const blocked = (a, b) => pairs.some(q => q.s >= a && q.s < b);
  const after = az.map((a, i) => {
    const lim = Math.min(i + 1 < az.length ? az[i + 1].s : t.length, a.e + 110);
    const d = D.find(x => x.s >= a.e && x.s < lim);
    if (d && !blocked(a.e, d.s)) return d;
    const b = new RegExp('^\\s{0,6}[|;]?\\s{0,3}(' + NUM + ')(?!\\d|[.,]\\d|\\s*°)').exec(t.slice(a.e, a.e + 30));
    return b && !inPair(a.e + b[0].length - 1) ? { s: a.e + b[0].length - b[1].length, e: a.e + b[0].length, v: parseNum(b[1], 'dist', commaDoc) } : null;
  });
  const before = az.map((a, i) => { const lo = Math.max(i ? az[i - 1].e : 0, a.s - 110); const c = D.filter(x => x.s >= lo && x.e <= a.s); const d = c[c.length - 1]; return d && !blocked(d.e, a.s) ? d : null; });
  const count = l => l.filter(Boolean).length;
  const gap = (l, f) => l.reduce((s, d, i) => s + (d ? f(d, az[i]) : 0), 0) / (count(l) || 1);
  const useBefore = count(before) > count(after) || (count(before) === count(after) && gap(before, (d, a) => a.s - d.e) < gap(after, (d, a) => d.s - a.e));
  const pick = useBefore ? before : after, legs = [];
  az.forEach((a, i) => { const d = pick[i]; if (d) legs.push({ s: Math.min(a.s, d.s), e: Math.max(a.e, d.e), az: a.v, dist: d.v }); });
  if (legs.length < az.length) notes.push((az.length - legs.length) + ' azimute(s)/rumo(s) sem distância reconhecida. Confira no texto.');
  return legs;
}

function readNames(t) {
  const out = [];
  const add = (m, v) => { const s = m.index + m[0].lastIndexOf(v); if (!out.some(o => s < o.e && s + v.length > o.s)) out.push({ s, e: s + v.length, v: v.replace(/\s+/g, '') }); };
  all(/(?<![A-Z0-9-])[A-Z0-9]{3,4}-[MPVO]-\d{1,6}(?!\d)/g, t).forEach(m => add(m, m[0]));
  all(/(?:v[ée]rtice|marco|ponto|estaca|piquete)s?\s*(?:n[°o.]{0,2}\s*)?["']?\s*([A-Z]{0,4}\s?[-.]?\s?\d{1,5}(?:[-.]?[A-Z](?![A-Za-zÀ-ú]))?)(?![\d,°])/gi, t).forEach(m => { if (!/^\s*°/.test(t.slice(m.index + m[0].length))) add(m, m[1]); });
  all(/(?<![A-Za-z0-9-])(?:P|M|V|PT|MP|PV|PP|MC|MV)-?\d{1,4}[A-Z]?(?![A-Za-z0-9°.,]\d|[A-Za-z0-9°])/g, t).forEach(m => add(m, m[0]));
  return out.sort((a, b) => a.s - b.s);
}
function readConf(t, legs, names) {
  const out = all(/(?:confront(?:ando|a|ação|ações|antes?)|divis(?:a|ando)|limit(?:ando|a))\s*(?:-se\s*)?(?:neste trecho\s*|por este lado\s*)?,?\s*(?:com|:)\s+(?:(?:as?|os?)\s+)?([^;]{3,120}?)(?=\s*[;,.]\s|\s*[;.]|,|\s+(?:com|e)\s+(?:os?\s+)?(?:seguintes?|azimutes?|rumos?|dist[âa]ncias?)|\s+(?:at[ée]|segue)\s|\s+(?:do|no|na)\s+(?:ponto|marco|v[ée]rtice|azimute|rumo|dist)|\s+(?:por|em)\s+\d|$)/gi, t)
    .map(m => ({ s: m.index, v: m[1].trim() }));
  if (!out.length) legs.forEach(l => { // tabela: texto após a distância
    const nx = names.find(n => n.s > l.e), raw = t.slice(l.e, Math.min(nx ? nx.s : t.length, l.e + 100)).trim().replace(/^[|;,\s]+|[|;,\s]+$/g, '');
    if (nx && raw.length >= 4 && /^[A-ZÀ-Ú]/.test(raw) && !/\d{4}/.test(raw.slice(0, 6))) out.push({ s: l.s, v: raw });
  });
  return out;
}

/* ---------- sistema de referência ---------- */
function readCRS(t) {
  const defs = [['SIRGAS2000', /SIRGAS/i], ['SAD6996', /SAD[\s\-]*(?:19)?69\s*[\/(]\s*(?:19)?96/i], ['SAD69', /S\.?A\.?D\.?[\s\-/]*(?:19)?69|South\s+American\s+Datum/i], ['CORREGO61', /C[óo]rrego\s+Alegre\s*(?:\(?\s*)(?:19)?61/i], ['CORREGO', /C[óo]rrego\s+Alegre/i], ['CHUA', /Chu[áa]\b|Chuá/i], ['WGS84', /WGS[\s-]*(?:19)?84/i]];
  const quote = m => m ? t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).replace(/\s+/g, ' ').trim() : '';
  let found = defs.map(d => ({ d: d[0], at: t.search(d[1]) })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at).map(x => x.d);
  if (found.includes('SAD6996')) found = found.filter(d => d !== 'SAD69'); if (found.includes('CORREGO61')) found = found.filter(d => d !== 'CORREGO');
  const evDatum = found[0] ? quote(defs.find(d => d[0] === found[0])[1].exec(t)) : '';
  const notes = []; let zone = null, south = true;
  const mc = /(?:meridiano\s+central|\bM\.?\s?C\.?(?=[\s:=°-]))[^0-9]{0,30}(\d{2})(?!\d)/i.exec(t);
  if (mc && (183 - mc[1]) % 6 === 0) zone = (183 - Number(mc[1])) / 6;
  const z = /(?:fuso|zona)\s*(?:UTM)?\s*(?:n[°o.]*\s*)?[:=-]?\s*(\d{2})(?!\d)\s*[-]?\s*([A-Z])?(?![A-Za-zÀ-ú])/i.exec(t) || /UTM\s*[-,/:]?\s*(?:zone\s*)?(1[89]|2[0-5])\s*°?\s*([A-Z])(?![A-Za-zÀ-ú])/.exec(t);
  if (z) {
    const zz = Number(z[1]);
    if (zz >= 18 && zz <= 25) { if (zone && zone !== zz) notes.push('Fuso ' + zz + ' e meridiano central ' + mc[1] + '° não combinam. Confirme o fuso.'); zone = zz; if (z[2] && /[NP]/i.test(z[2])) south = false; }
  }
  if (/hemisf[ée]rio\s+norte/i.test(t)) south = false;
  if (found.length > 1) notes.push('O texto cita mais de um datum (' + found.map(d => Geo.DATUMS[d].label).join(', ') + '). Foi usado o primeiro; confirme.');
  return { datum: found[0] || null, zone, south, notes, evidence: { datum: evDatum, zone: quote(z || mc) } };
}

function readTotals(t, commaDoc) {
  const a = new RegExp('[áa]rea[^\\d;]{0,60}(' + NUM + ')\\s*(hectares?|ha\\b|m\\s?[²2?*]|metros\\s+quadrados)', 'i').exec(t);
  const p = new RegExp('per[íi]metro[^\\d;]{0,30}(' + NUM + ')\\s*(?:m\\b|metros)?(?!\\s*°)', 'i').exec(t);
  const area = a ? parseNum(a[1], 'dist', commaDoc) * (/^h/i.test(a[2]) ? 1e4 : 1) : null;
  const res = a ? Math.pow(10, -((/,(\d+)$/.exec(a[1]) || /\.(\d+)$/.exec(a[1]) || ['', ''])[1].length)) * (/^h/i.test(a[2]) ? 1e4 : 1) / 2 : 0;
  return { area, areaRes: res, perimeter: p ? parseNum(p[1], 'dist', commaDoc) : null };
}

/* ---------- montagem ---------- */
const same = (a, b) => (a.lat != null ? Math.hypot(a.lat - b.lat, a.lon - b.lon) < 5e-7 : Math.hypot(a.n - b.n, a.e_ - b.e_) < 0.05);

function splitRings(pairs, end) {
  const list = pairs.filter((p, i) => !i || !same(p, pairs[i - 1])), rings = [];
  let s = 0;
  for (let i = 0; i < list.length; i++) if (i - s >= 3 && same(list[i], list[s])) { rings.push({ P: list.slice(s, i), end: list[i].e }); s = i + 1; }
  if (s < list.length) rings.push({ P: list.slice(s), end });
  if (!rings.length) rings.push({ P: [], end });
  rings.forEach((r, i) => { r.start = i ? rings[i - 1].end : 0; });
  return rings;
}

function buildRing(ring, legsAll, names, conf) {
  const P = ring.P, legs = legsAll.filter(l => l.s >= ring.start && l.s < ring.end), n = P.length;
  if (!n && legs.length < 2) return null;
  const mk = (p, extra) => Object.assign({ name: '', n: null, e: null, lat: null, lon: null, h: null, derived: false, az: null, dist: null, conf: '', pos: null }, p, extra);
  const lastName = (a, b) => { const c = names.filter(x => x.s >= a && x.e <= b); return c.length ? c[c.length - 1].v : ''; };
  const out = [];
  const chain = (list, closes) => { // vários lados até a próxima coordenada: cria vértices intermediários
    list.forEach((l, k) => {
      const cur = out[out.length - 1]; cur.az = l.az; cur.dist = l.dist; cur.legPos = [l.s, l.e];
      if (k < list.length - 1 || !closes) out.push(mk({}, { derived: true, name: lastName(l.e, k < list.length - 1 ? list[k + 1].s : Math.min(l.e + 200, ring.end)), pos: [l.s, l.e] }));
    });
  };
  const openChainCloses = list => {
    if (list.some(l => l.az == null)) return true; let p = { e: 0, n: 0 }, tot = 0;
    list.forEach(l => { p = Geo.forward(p, l.az, l.dist); tot += l.dist; });
    return Math.hypot(p.e, p.n) < Math.max(2, tot * 0.01);
  };
  if (!n) {
    out.push(mk({}, { n: 0, e: 0, name: lastName(ring.start, legs[0].s), pos: [legs[0].s, legs[0].e] }));
    chain(legs, openChainCloses(legs));
  } else {
    const slots = Array.from({ length: n + 1 }, () => []); // slots[i] = lados antes de P[i]
    legs.forEach(l => { let i = P.findIndex(p => l.s < p.s); slots[i < 0 ? n : i].push(l); });
    const V = P.map((p, i) => mk({ n: p.n == null ? null : p.n, e: p.e_ == null ? null : p.e_, lat: p.lat == null ? null : p.lat, lon: p.lon == null ? null : p.lon, h: p.h == null ? null : p.h, cdec: p.cdec }, { pos: [p.s, p.e], name: lastName(Math.max(i ? P[i - 1].e : ring.start, p.s - 200), p.s) }));
    let first = false;
    if (n >= 3 && slots[0].length && slots.every(s => s.length <= 1)) {
      // Tabelas em que azimute e distância vêm antes da coordenada: decide pelo menor erro
      const pt = V.map(v => (v.lat != null ? { e: v.lon * 111320 * Math.cos(v.lat * Math.PI / 180), n: v.lat * 110700 } : v));
      const err = f => { const r = V.map((v, i) => { const l = f(i); if (!l || l.az == null) return null; const c = Geo.polar(pt[i], pt[(i + 1) % n]); return Math.abs(c.dist - l.dist) + Math.abs(Geo.angDiff(c.az, l.az)) / 57.3 * c.dist; }).filter(x => x != null).sort((a, b) => a - b); return r.length ? r[r.length >> 1] : Infinity; };
      first = err(i => slots[i][0]) < err(i => (slots[i + 1][0] || (i === n - 1 ? slots[0][0] : null)));
    }
    if (first) V.forEach((v, i) => {
      const l = slots[i][0]; if (l) Object.assign(v, { az: l.az, dist: l.dist, legPos: [l.s, l.e] });
      const c = names.filter(x => x.s >= (i ? P[i - 1].e : ring.start) && x.e <= P[i].s && x.s > P[i].s - 200); if (c.length > 1) v.name = c[c.length - 2].v;
      out.push(v);
    });
    else V.forEach((v, i) => {
      out.push(v);
      let list = slots[i + 1]; if (i === n - 1 && !list.length && slots[0].length === 1 && n > 2) list = slots[0];
      if (list.length) chain(list, i < n - 1 || n > 2 || openChainCloses(list));
    });
  }
  if (out.length < 3) return null;
  if (out[0].e != null) Geo.recomputeDerived(out);
  let cur = '';
  out.forEach((v, i) => {
    const from = v.derived ? v.pos[1] : (v.legPos && v.legPos[0] < v.pos[0] ? v.legPos[0] : v.pos[0]), nx = out[i + 1];
    const to = nx ? nx.pos[v.derived || nx.derived ? 1 : 0] : ring.end, c = conf.find(x => x.s >= from && x.s < to);
    if (c) cur = c.v; v.conf = cur;
    if (!v.name) { v.name = 'P-' + String(i + 1).padStart(2, '0'); v.autoName = true; }
  });
  return out;
}

/* Descrição e coordenadas em blocos separados: "P1-P2 azimute ... distância ..." e, só no fim, a lista de coordenadas. */
function linkByName(v, legs, t, commaDoc, notes) {
  const ID = '([A-Z]{1,4}-?\\d{1,5}[A-Z]?)', key = s => s.replace(/[\s-]/g, '').toUpperCase(), n = v.length, F = Geo.fmt, num = s => parseNum(s, 'dist', commaDoc);
  const at = s => { const l = v.map((x, i) => (!x.autoName && key(x.name) === key(s) ? i : -1)).filter(i => i >= 0); return l.length === 1 ? l[0] : -1; };
  const from = (a, b) => { const i = at(a); return i >= 0 && at(b) === (i + 1) % n ? i : -1; }, to = b => { const i = at(b); return i < 0 ? -1 : (i + n - 1) % n; };
  if (v.every(x => x.az == null && x.dist == null && !x.derived)) legs.forEach(l => {
    const a = new RegExp(ID + '\\s*-\\s*' + ID + '[^0-9]{0,40}$', 'i').exec(t.slice(Math.max(0, l.s - 70), l.s)), b = new RegExp('^\\s*,?\\s*at[ée]\\s+(?:[oa]\\s+)?(?:(?:ponto|v[ée]rtice|marco)\\s+)?' + ID + '(?![0-9])', 'i').exec(t.slice(l.e, l.e + 50));
    const i = a ? from(a[1], a[2]) : b ? to(b[1]) : -1; if (i >= 0 && v[i].az == null && v[i].dist == null) Object.assign(v[i], { az: l.az, dist: l.dist, legPos: [l.s, l.e] });
  });
  const reta = i => Geo.polar(v[i], v[(i + 1) % n]).dist, ok = i => i >= 0 && v[i].e != null && v[(i + 1) % n].e != null, lado = i => v[i].name + '–' + v[(i + 1) % n].name; let curvas = 0;
  all(new RegExp(ID + '\\s*-\\s*' + ID + '\\s*,?\\s*(?:em\\s+)?curva[^0-9]{0,40}raio[^0-9]{0,12}(' + NUM + ')\\s*m?[^0-9]{0,40}(?:extens[ãa]o|desenvolvimento)[^0-9]{0,12}(' + NUM + ')', 'gi'), t).forEach(m => {
    const i = from(m[1], m[2]), R = num(m[3]), L = num(m[4]); if (!ok(i) || !(R > 0) || !(L > 0) || L > 2 * Math.PI * R) return; curvas++;
    const c = 2 * R * Math.sin(L / 2 / R), d = reta(i), bate = Math.abs(c - d) <= 0.05;
    notes.push('O lado ' + lado(i) + ' é uma curva de raio ' + F(R, 2) + ' m e extensão ' + F(L, 2) + ' m. A corda correspondente é de ' + F(c, 2) + ' m e ' + (bate ? 'confere com' : 'NÃO confere com') + ' as coordenadas lidas (' + F(d, 2) + ' m). O lado é desenhado como reta, o que altera a área em cerca de ' + F(R * R / 2 * (L / R - Math.sin(L / R)), 2) + ' m².');
  });
  all(new RegExp('linha\\s+irregular[^0-9]{0,40}(' + NUM + ')\\s*m[^0-9;]{0,20}?at[ée]\\s+(?:[oa]\\s+)?' + ID, 'gi'), t).forEach(m => {
    const i = to(m[2]); if (ok(i)) notes.push('O lado ' + lado(i) + ' é uma linha irregular de ' + F(num(m[1]), 2) + ' m, e o documento não traz os pontos intermediários. Aqui ele é desenhado como reta de ' + F(reta(i), 2) + ' m; por isso a área e o perímetro calculados não têm como coincidir com os do documento.');
  });
  return curvas;
}

/* ---------- CSV com cabeçalho ---------- */
function splitCsv(line, sep) { const out = ['']; let q = false; for (const c of line) { if (c === '"') q = !q; else if (c === sep && !q) out.push(''); else out[out.length - 1] += c; } return out.map(s => s.trim()); }
const COLS = [['name', /^(vertice|ponto|nome|marco|id|codigo|v)$/], ['e', /^(e|x|este|leste|coord\w* e|coord\w* x|utm e)$/], ['n', /^(n|y|norte|coord\w* n|coord\w* y|utm n)$/], ['lat', /^lat(itude)?$/], ['lon', /^lon(g|gitude)?$/], ['az', /^(az|azimute|rumo|azimute ou rumo)$/], ['dist', /^dist(ancia)?$/], ['conf', /^(confrontante|confrontacao|confrontacoes|divisa)$/]];
function parseCsv(text) {
  const lines = []; let at = 0; text.split('\n').forEach(l => { lines.push({ s: at, raw: l.replace(/\r$/, '').replace(/^\ufeff/, '') }); at += l.length + 1; });
  const head = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[_.]/g, ' ').trim();
  let h = null; // procura o cabeçalho nas primeiras linhas; antes dele pode haver texto livre (datum, área)
  for (let i = 0; i < Math.min(lines.length, 40) && !h; i++) for (const sep of [';', '\t', ',', '|']) {
    const map = {}; splitCsv(lines[i].raw, sep).forEach((c, j) => { const k = COLS.find(x => x[1].test(head(c))); if (k && map[k[0]] == null) map[k[0]] = j; });
    if ((map.e != null && map.n != null) || (map.lat != null && map.lon != null)) { h = { i, sep, map }; break; }
  }
  if (!h) return null;
  const notes = [], v = [], comma = /\d,\d/.test(lines.slice(h.i + 1).map(l => h.sep === ',' ? '' : l.raw).join('\n')), M = h.map;
  lines.slice(h.i + 1).forEach((l, k) => {
    if (!l.raw.trim()) return; const c = splitCsv(l.raw, h.sep), get = x => (M[x] == null ? '' : c[M[x]] || ''), num = (s, hint) => s === '' ? null : /^-?[\d.,\s]+(m)?$/i.test(s) ? parseNum(s.replace(/m$/i, ''), hint, comma) : NaN;
    const deg = s => { if (!s) return null; const m = new RegExp('^(-)?\\s*' + DMS + '\\s*([NSWO])?$', 'i').exec(normalize(s)); if (m) return val(m[2], m[3], m[4]) * (m[1] || /[SWO]/i.test(m[5] || '') ? -1 : 1); return /^-?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN; };
    const p = { name: get('name'), e: num(get('e'), 'coord'), n: num(get('n'), 'coord'), lat: deg(get('lat')), lon: deg(get('lon')), h: null, derived: false, az: parseAngle(get('az')), dist: num(get('dist'), 'dist'), conf: get('conf'), pos: [l.s, l.s + l.raw.length] };
    const both = p.e != null && p.n != null && !isNaN(p.e) && !isNaN(p.n), geo = p.lat != null && p.lon != null && !isNaN(p.lat) && !isNaN(p.lon);
    if (both) { p.lat = p.lon = null; p.cdec = Math.max(decOf(get('e'), p.e), decOf(get('n'), p.n)); } else if (!geo) { notes.push('A linha ' + (h.i + k + 2) + ' da tabela não tem coordenadas válidas e ficou de fora: "' + l.raw.trim().slice(0, 60) + '".'); return; }
    ['az', 'dist'].forEach(x => { if (Number.isNaN(p[x])) { notes.push('Linha ' + (h.i + k + 2) + ': ' + (x === 'az' ? 'azimute' : 'distância') + ' ilegível.'); p[x] = null; } });
    if (!p.name) { p.name = 'P-' + String(v.length + 1).padStart(2, '0'); p.autoName = true; } v.push(p);
  });
  if (v.length > 3) { const a = v[0], b = v[v.length - 1]; if (a.lat != null ? Math.hypot(a.lat - b.lat, a.lon - b.lon) < 1e-8 : Math.hypot(a.e - b.e, a.n - b.n) < 0.0005) { v.pop(); notes.push('A última linha repete o primeiro vértice (fechamento) e não foi contada.'); } }
  return { v, notes, comma };
}

function parse(text) {
  const table = parseCsv(text);
  if (table) {
    const t = normalize(text), crs = readCRS(t), T = readTotals(t, table.comma), v = table.v, geographic = v.some(p => p.lat != null), notes = crs.notes.concat(table.notes);
    if (geographic && !crs.zone) { crs.zone = Geo.zoneFromLon(v.find(p => p.lon != null).lon); notes.push('Coordenadas geográficas: fuso ' + crs.zone + ' definido pela longitude.'); }
    if (geographic) crs.south = !v.some(p => p.lat > 0);
    return { polygons: v.length > 2 ? [{ vertices: v, area: T.area, areaRes: T.areaRes, perimeter: T.perimeter }] : [], crs, notes, noCoords: false, geographic, table: true, north: null, counts: { pairs: v.length, legs: v.filter(p => p.dist != null).length } };
  }
  const t = normalize(text), notes = [];
  const commaDoc = (t.match(/\d,\d/g) || []).length >= (t.match(/\d\.\d{1,2}(?!\d)/g) || []).length;
  const crs = readCRS(t), A = readAngles(t), pairs = readPairs(t, A.geo, commaDoc, notes), legs = readLegs(t, A.az, pairs, commaDoc, notes);
  const names = readNames(t), conf = readConf(t, legs, names), rings = splitRings(pairs, t.length);
  let polygons = rings.map((r, i) => {
    const v = buildRing(r, legs, names, conf); if (!v) return null;
    const near = readTotals(t.slice(r.start, r.end), commaDoc), whole = readTotals(t, commaDoc);
    const src = near.area ? near : whole;
    return { vertices: v, areaRes: src.areaRes, area: near.area || (rings.length === 1 || !i ? whole.area : null), perimeter: near.perimeter || (rings.length === 1 || !i ? whole.perimeter : null) };
  }).filter(Boolean);
  const curvas = polygons.reduce((s, p) => s + linkByName(p.vertices, legs, t, commaDoc, notes), 0);
  const geographic = polygons.some(p => p.vertices.some(v => v.lat != null));
  if (geographic && !crs.zone) { const v = polygons[0].vertices.find(x => x.lon != null); crs.zone = Geo.zoneFromLon(v.lon); notes.push('Coordenadas geográficas: fuso ' + crs.zone + ' definido pela longitude.'); }
  if (geographic) crs.south = !polygons[0].vertices.some(v => v.lat > 0);
  const noCoords = polygons.length > 0 && !pairs.length;
  const sujos = [...new Set((t.match(/(?<![\d.,])\d[\d.,]*[^\d\s.,:;°'"\/=mM²-]{1,2}\d[^\s;]{0,12}/g) || []).filter(s => /^\d+[.,]/.test(s)))];
  if (sujos.length) notes.push(sujos.length + ' número(s) com caractere estranho no meio (' + sujos.slice(0, 4).join(', ') + '). O valor na tabela pode estar incompleto; confira no documento.');
  const partidos = [...new Set(t.match(/\d[\d.,]{0,20} {1,3}[.,]\d{1,4}/g) || [])];
  if (partidos.length) notes.push(partidos.length + ' número(s) partido(s) em dois no texto (' + partidos.slice(0, 4).join('; ') + '). A tabela pode ter ficado só com o primeiro pedaço; confira no documento.');
  if (noCoords) notes.push('Nenhuma coordenada no texto: o perímetro foi montado só por azimutes e distâncias, a partir de (0, 0). Informe a coordenada do primeiro vértice para georreferenciar.');
  if (polygons.some(p => p.vertices.some(v => v.autoName))) notes.push('Há vértices sem nome reconhecido no documento; receberam nomes provisórios (P-01, P-02...).');
  if (!curvas && /\b(raio\s+(?:de|=)|desenvolvimento\s+(?:de|=)|em\s+curva)/i.test(t)) notes.push('O texto cita curva. Esta versão desenha o lado como reta; confira se a distância é a corda ou o desenvolvimento.');
  const nm = /norte\s+(magn[ée]tico|verdadeiro|geogr[áa]fico|d[ea]\s+quadr[íi]cula)|azimutes?\s+(magn[ée]ticos?|verdadeiros?|de\s+quadr[íi]cula|planos?)/i.exec(t), north = nm ? (nm[1] || nm[2]).toLowerCase() : null;
  if (polygons.length > 1) notes.push(polygons.length + ' perímetros encontrados. Escolha qual conferir.');
  return { polygons, crs, notes: crs.notes.concat(notes), noCoords, geographic, north, counts: { pairs: pairs.length, legs: legs.length } };
}

// Aceita azimute ("123°45'10"") ou rumo ("45°30' SE")
function parseAngle(s) {
  const t = normalize(String(s).trim().toUpperCase()); if (!t) return null;
  const m = new RegExp(DMS).exec(t);
  let a = m && !/[\d"']/.test(t.replace(m[0], '')) && Number(m[2] || 0) < 60 && parseFloat(String(m[3] || 0).replace(',', '.')) < 60 ? val(m[1], m[2], m[3]) : NaN;
  const dec = /^[NSEWOL\s]*(\d+(?:[.,]\d+)?)\s*°?[NSEWOL\s]*$/.exec(t); if (dec) a = Number(dec[1].replace(',', '.'));
  if (!isFinite(a) || a > 360) return NaN;
  const q = t.replace(/[^NSEWOL]/g, ''); return /^[NS][EWOL]$/.test(q) ? quadrant(a, q) : a % 360;
}

export const Parser = { parse, parseCsv, parseNum, parseAngle, normalize };

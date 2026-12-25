import { Geo } from './geo.js';
/* Escrita de PDF vetorial em tamanho real, com a fonte padrão Helvetica. */
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const WN = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]; // negrito
const EXTRA = { '°': 400, '²': 333, '³': 333, 'º': 365, 'ª': 370, '·': 278 }, CAP = 0.718; // altura das maiúsculas em relação ao corpo
const charW = (c, T) => { if (EXTRA[c]) return EXTRA[c]; const b = c.normalize('NFD')[0].charCodeAt(0); return b >= 32 && b < 127 ? T[b - 32] : 556; };
const plain = s => String(s).replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
export const textWidth = (s, h, negrito) => { const T = negrito ? WN : W; return [...plain(s)].reduce((a, c) => a + charW(c, T), 0) / 1000 * h / CAP; };

// sheets: [{ w, h (mm), items, ox, oy, m }], theme: { CAMADA: '#rrggbb' }
export function writePDF(sheets, theme, title, marca) { // marca: { w, h, jpg em base64 }, usada pelos itens 'img'
  const PT = 72 / 25.4, objs = [], n = x => (Math.round(x * 1000) / 1000).toString(), rgb = c => { const q = c.replace('#', ''); return [0, 2, 4].map(i => n(parseInt(q.substr(i, 2), 16) / 255)).join(' '); };
  const str = s => '(' + plain(s).replace(/[\\()]/g, '\\$&') + ')', LW = { PERIMETRO: 0.5, MALHA: 0.1, TABELA: 0.13 };
  const pages = sheets.map(s => {
    const X = x => (x - s.ox) / s.m * PT, Y = y => (y - s.oy) / s.m * PT, o = ['1 J 1 j'];
    s.items.forEach(i => {
      if (i.so === 'cad') return;
      if (i.t === 'img') { if (marca) o.push('q ' + [n(i.lw / s.m * PT), 0, 0, n(i.lh / s.m * PT), n(X(i.x)), n(Y(i.y))].join(' ') + ' cm /Im1 Do Q'); return; }
      if (i.fundo) { const c = i.pts.map((p, j) => n(X(p[0])) + ' ' + n(Y(p[1])) + (j ? ' l' : ' m')).join(' '); o.push(rgb(i.fundo) + ' rg ' + c + ' h f'); return; }
      const c = rgb(i.color || theme[i.layer] || '#24301f');
      if (i.t === 'text') {
        const h = i.h / s.m, size = h / CAP * PT, w = textWidth(i.s, h, i.b) * PT, a = (i.rot || 0) * Math.PI / 180, dx = i.ha === 1 ? -w / 2 : i.ha === 2 ? -w : 0, dy = i.va === 2 ? -h * PT / 2 : i.va === 3 ? -h * PT : 0, C = Math.cos(a), N = Math.sin(a);
        o.push('BT ' + c + (i.b ? ' rg /F2 ' : ' rg /F1 ') + n(size) + ' Tf ' + [n(C), n(N), n(-N), n(C), n(X(i.x) + dx * C - dy * N), n(Y(i.y) + dx * N + dy * C)].join(' ') + ' Tm ' + str(i.s) + ' Tj ET'); return;
      }
      o.push(c + ' RG ' + n((i.w || LW[i.layer] || 0.18) * PT) + ' w');
      if (i.t === 'line') o.push(n(X(i.x1)) + ' ' + n(Y(i.y1)) + ' m ' + n(X(i.x2)) + ' ' + n(Y(i.y2)) + ' l S');
      else if (i.t === 'poly') o.push(Geo.flatten(i.pts, i.bul, i.closed).map((p, j) => n(X(p[0])) + ' ' + n(Y(p[1])) + (j ? ' l' : ' m')).join(' ') + (i.closed ? ' s' : ' S'));
      else if (i.t === 'circle') { const x = X(i.x), y = Y(i.y), r = i.r / s.m * PT, k = r * 0.5523; o.push(c + ' rg ' + n(x + r) + ' ' + n(y) + ' m ' + [[x + r, y + k, x + k, y + r, x, y + r], [x - k, y + r, x - r, y + k, x - r, y], [x - r, y - k, x - k, y - r, x, y - r], [x + k, y - r, x + r, y - k, x + r, y]].map(q => q.map(n).join(' ') + ' c').join(' ') + ' f'); }
    });
    return o.join('\n');
  });
  objs[1] = '<</Type/Catalog/Pages 2 0 R>>'; objs[2] = '<</Type/Pages/Count ' + sheets.length + '/Kids[' + sheets.map((_, i) => 5 + i * 2 + ' 0 R').join(' ') + ']>>'; objs[3] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>';
  const nb = 5 + sheets.length * 2, jpg = marca ? atob(marca.jpg) : ''; objs[nb] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>';
  if (marca) objs[nb + 1] = '<</Type/XObject/Subtype/Image/Width ' + marca.w + '/Height ' + marca.h + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + jpg.length + '>>stream\n' + jpg + '\nendstream';
  objs[4] = '<</Title' + str(title || 'Planta') + '/Producer' + str('Conferência Geo REURB') + '>>';
  sheets.forEach((s, i) => { objs[5 + i * 2] = '<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + n(s.w * PT) + ' ' + n(s.h * PT) + ']/Resources<</Font<</F1 3 0 R/F2 ' + nb + ' 0 R>>' + (marca ? '/XObject<</Im1 ' + (nb + 1) + ' 0 R>>' : '') + '>>/Contents ' + (6 + i * 2) + ' 0 R>>'; objs[6 + i * 2] = '<</Length ' + pages[i].length + '>>stream\n' + pages[i] + '\nendstream'; });
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
  const at = out.length; out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n' + off.slice(1).map(x => String(x).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer<</Size ' + objs.length + '/Root 1 0 R/Info 4 0 R>>\nstartxref\n' + at + '\n%%EOF\n';
  return Uint8Array.from(out, c => c.charCodeAt(0));
}

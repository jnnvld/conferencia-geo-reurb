/* Memorial fictício, montado a partir de coordenadas para que os lados fechem. */
import { Geo } from './geo.js';
const PTS = [['P-01', 333456.78, 7395123.45, 'Estrada Municipal'], ['P-02', 333702.15, 7395210.32, 'Sítio Boa Vista'], ['P-03', 333815.4, 7394987.61, 'Sítio Boa Vista'], ['P-04', 333690.88, 7394760.09, 'Córrego do Meio'], ['P-05', 333431.27, 7394822.74, 'Fazenda Santa Rita']].map(a => ({ name: a[0], e: a[1], n: a[2], conf: a[3] }));
// Lote fictício do teste de aceitação (SIRGAS 2000 / UTM 24S)
const LOTE = [['V0', 576050, 8614700, 'Rua Projetada A'], ['V1', 576062.5, 8614702.25, 'Lote 02'], ['V2', 576058.1, 8614727.4, 'Lote 15'], ['V3', 576045.55, 8614725.2, 'Lote 04']].map(a => ({ name: a[0], e: a[1], n: a[2], conf: a[3] }));
const CRS24 = 'Coordenadas referidas ao datum SIRGAS 2000, projeção UTM, fuso 24S, Meridiano Central 39° W.';
function memorial(pts, crsText, dec) {
  const D = dec || 2, f = Geo.fmt, co = p => 'N ' + f(p.n, D) + 'm e E ' + f(p.e, D) + 'm';
  const area = Math.abs(Geo.signedArea(pts)) / 1e4, per = Geo.perimeter(pts);
  let s = 'MEMORIAL DESCRITIVO\nImóvel: ' + (D === 3 ? 'Lote 03, Quadra B' : 'Fazenda Exemplo') + ' (dados fictícios)\nÁrea: ' + (D === 3 ? f(area * 1e4, 2) + ' m²' : f(area, 4) + ' ha')  + '    Perímetro: ' + f(per, 2) + ' m\n\nInicia-se a descrição deste perímetro no vértice ' + pts[0].name + ', de coordenadas ' + co(pts[0]) + '; ';
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], c = Geo.polar(p, q); s += 'deste, segue confrontando com ' + p.conf + ', com os seguintes azimutes e distâncias: ' + Geo.dms(c.az) + ' e ' + f(c.dist, 2) + ' m até o vértice ' + q.name + (i === pts.length - 1 ? ', ponto inicial da descrição deste perímetro. ' : ', de coordenadas ' + co(q) + '; '); });
  return s + '\n\n' + (crsText == null ? 'Todas as coordenadas aqui descritas estão georreferenciadas ao Sistema Geodésico Brasileiro e encontram-se representadas no Sistema UTM, referenciadas ao Meridiano Central nº 45°00\', fuso 23S, tendo como datum o SIRGAS2000.' : crsText);
}
export const Sample = { PTS, LOTE, CRS24, memorial };

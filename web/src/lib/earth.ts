/* KMZ de conferência para o Google Earth: perímetro, vértices, malha UTM e limite municipal, em pastas. */
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { MUNICIPIO } from '../motor/municipio.js';
import type { Avaliacao, Crs, Poligono } from '../motor/tipos';
import { zip } from './arquivos';
import { placa, temKml, type Doc } from './documento';
import { AVISO_ZONAS, enquadrar, FONTE_ZONAS, textoZonas, type Zona } from './zonas';
const F = Geo.fmt, PASSOS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
export interface Imovel { doc: Doc; titulo: string; polys: { p: Poligono; res: Avaliacao }[] }
export const AVISO_EARTH = 'A imagem do Google Earth tem erro próprio de posição, que varia de lugar para lugar. Use este arquivo para conferência visual, não para medir divisas.';

const esc = (s: unknown) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ficha = (l: [string, string][], pend: string[], notas: string[] = []) => '<description>' + esc('<table>' + l.map(([a, b]) => '<tr><td><b>' + esc(a) + '</b></td><td>' + esc(b) + '</td></tr>').join('') + '</table>' + (pend.length ? '<p><b>Pendências</b></p><ul>' + pend.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + notas.map(x => '<p>' + esc(x) + '</p>').join('')) + '</description>';
const pasta = (nome: string, corpo: string) => '<Folder><name>' + esc(nome) + '</name>\n' + corpo + '</Folder>\n';
const marca = (nome: string, estilo: string, geom: string, desc = '') => '<Placemark><name>' + esc(nome) + '</name>' + desc + '<styleUrl>#' + estilo + '</styleUrl>' + geom + '</Placemark>\n';
const CHAO = '<tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode>';
const linha = (c: string[]) => '<LineString>' + CHAO + '<coordinates>' + c.join(' ') + '</coordinates></LineString>';
const ponto = (c: string) => '<Point><altitudeMode>clampToGround</altitudeMode><coordinates>' + c + '</coordinates></Point>';
const lugar = (e: number, n: number, crs: Crs) => { const w = Geo.toWGS84(e, n, crs); return w.lon.toFixed(10) + ',' + w.lat.toFixed(10) + ',0'; };

/** Pendências por vértice (o motivo do lado fica no vértice em que ele começa) e as gerais do perímetro. */
export function pendencias(p: Poligono, res: Avaliacao) {
  const v = p.vertices, porVertice: string[][] = v.map(() => []), gerais: string[] = [];
  res.findings.forEach(f => { if (f.info || f.sev === 'Formal') return; if (f.at != null) porVertice[f.at].push(f.what); else gerais.push(f.what); });
  if (!res.semMedidas) v.forEach((x, i) => { if (((x.az == null && !x.arco) || x.dist == null) && !(x.derived && i === v.length - 1)) porVertice[i].push('Lado ' + x.name + '–' + v[(i + 1) % v.length].name + ' sem azimute ou distância no documento; não foi conferido.'); });
  return { porVertice, gerais, tem: gerais.length > 0 || porVertice.some(x => x.length > 0) };
}

function malha(p: Poligono, crs: Crs, passo: number | null): string {
  const b = Cad.bbox(Geo.densify(p.vertices)), vao = Math.max(b.x1 - b.x0, b.y1 - b.y0), s = passo || PASSOS.filter(k => k <= vao / 3).pop() || 1;
  const x0 = Math.floor(b.x0 / s) - 1, x1 = Math.ceil(b.x1 / s) + 1, y0 = Math.floor(b.y0 / s) - 1, y1 = Math.ceil(b.y1 / s) + 1, dec = Number.isInteger(s) ? 0 : 2; // em múltiplos exatos do passo
  if (x1 - x0 > 100 || y1 - y0 > 100) throw new Error('Espaçamento da malha pequeno demais para o Google Earth. Informe um valor maior ou deixe em branco.');
  const seg = (f: (t: number) => string) => Array.from({ length: 21 }, (_, i) => f(i / 20)); // a reta UTM é levemente curva em latitude/longitude
  let L = '', T = '';
  for (let i = x0; i <= x1; i++) { const x = i * s, t = 'E ' + F(x, dec); L += marca(t, 'malha', linha(seg(k => lugar(x, (y0 + (y1 - y0) * k) * s, crs)))); [y0, y1].forEach(y => { T += marca(t, 'rotulo', ponto(lugar(x, y * s, crs))); }); }
  for (let j = y0; j <= y1; j++) { const y = j * s, t = 'N ' + F(y, dec); L += marca(t, 'malha', linha(seg(k => lugar((x0 + (x1 - x0) * k) * s, y, crs)))); [x0, x1].forEach(x => { T += marca(t, 'rotulo', ponto(lugar(x * s, y, crs))); }); }
  return pasta('Malha UTM a cada ' + F(s, dec) + ' m (' + Geo.DATUMS[crs.datum].label + ', fuso ' + crs.zone + (crs.south ? 'S' : 'N') + ')', pasta('Linhas', L) + pasta('Rótulos E/N', T));
}

function imovel(m: Imovel, passo: number | null): string {
  const d = m.doc, c = d.crs, notas = ['Documento de origem: ' + d.arquivo, AVISO_EARTH, Conf.NOTICE];
  if (Geo.transformKind(c.datum) === 'parametros') notas.unshift('Convertido por parâmetros, sem a grade NTv2: precisão da ordem de metros.');
  return m.polys.map(({ p, res }, k) => {
    const P = pendencias(p, res), q = res.check!, w = p.vertices.map(v => lugar(v.e, v.n, c)), anel = Geo.densify(p.vertices).map(v => lugar(v.e, v.n, c)), todas = [...P.gerais, ...P.porVertice.flat()], nome = (P.tem ? 'PENDENTE - ' : '') + m.titulo + (m.polys.length > 1 ? ' - Perímetro ' + (k + 1) : '');
    const dados: [string, string][] = [['Situação', P.tem ? 'COM PENDÊNCIA (' + todas.length + ')' : 'Nenhuma inconsistência encontrada na conferência'], ['Matrícula', d.dados.matricula || 'não informada'], ...(d.dados.lote ? [['Lote', d.dados.lote] as [string, string]] : []), ...(d.dados.quadra ? [['Quadra', d.dados.quadra] as [string, string]] : []), ...(d.dados.proprietario ? [['Proprietário', d.dados.proprietario] as [string, string]] : []), ...(d.dados.endereco ? [['Endereço', d.dados.endereco] as [string, string]] : []), ...(d.dados.confrontantes ?? []).filter(k => k.texto).map((k): [string, string] => ['Confrontante, ' + k.lado.toLowerCase(), k.texto]), ['Área', F(q.area, 2) + ' m² (' + F(q.area / 1e4, 4) + ' ha)'], ['Perímetro', F(q.perimeter, 2) + ' m'], ['Sistema de origem', Geo.describe(c)], ['Zoneamento (aproximado)', textoZonas(enquadrar(p.vertices, c))], ['Origem do sistema', Conf.crsOrigin(d.leitura!, c)], ['Conferido por', d.leitura!.review.who || 'não informado']];
    const pol = '<Polygon>' + CHAO + '<outerBoundaryIs><LinearRing><coordinates>' + [...anel, anel[0]].join(' ') + '</coordinates></LinearRing></outerBoundaryIs></Polygon>';
    const vs = p.vertices.map((v, i) => {
      const r = q.rows[i], pd = P.porVertice[i], g = Geo.toWGS84(v.e, v.n, c), prox = p.vertices[(i + 1) % p.vertices.length].name, doc = (x: string, tem: boolean) => (tem ? x : 'não consta');
      return marca(v.name, pd.length ? 'pendente' : 'vertice', ponto(w[i]), ficha([['E', F(v.e, 3) + ' m' + (v.derived ? ' (calculado)' : '')], ['N', F(v.n, 3) + ' m' + (v.derived ? ' (calculado)' : '')], ['Latitude (WGS 84)', F(g.lat, 8) + '°'], ['Longitude (WGS 84)', F(g.lon, 8) + '°'], ['Lado', v.name + '–' + prox], ['Azimute no documento', doc(Geo.dms(v.az ?? 0), v.az != null)], ['Azimute calculado', Geo.dms(r.az)], ['Distância no documento', doc(F(v.dist, 2) + ' m', v.dist != null)], ['Distância calculada', F(r.dist, 3) + ' m'], ...(v.arco ? [['Curva', 'raio ' + F(v.arco.raio, 2) + ' m; a distância é o desenvolvimento'] as [string, string]] : [])], pd));
    }).join('');
    const pl = placa(d), meio = Cad.centro(Geo.densify(p.vertices));
    return pasta(nome, (pl ? pasta('Identificação', marca(pl.nome, 'nome', ponto(lugar(meio.e, meio.n, c)), '<description>' + esc(pl.linhas.join('\n')) + '</description>')) : '') + pasta('Perímetro', marca(nome, P.tem ? 'perimetroPendente' : 'perimetro', pol, ficha(dados, todas, notas))) + pasta('Vértices', vs) + malha(p, c, passo));
  }).join('');
}

/** KML com uma pasta por imóvel. Sistema local não tem posição e é recusado. */
export function kmlConferencia(imoveis: Imovel[], o: { passo: number | null }): string {
  if (!imoveis.length) throw new Error('Nenhum imóvel com posição no mapa para exportar.');
  imoveis.forEach(m => { if (!temKml(m.doc.crs)) throw new Error('"' + m.titulo + '" usa sistema local ou sem conversão disponível; não há como posicioná-lo no Google Earth.'); });
  const est = (id: string, x: string) => '<Style id="' + id + '">' + x + '</Style>\n', cor = (c: string, w: number) => '<LineStyle><color>' + c + '</color><width>' + w + '</width></LineStyle>', pino = (c: string, k: number) => '<IconStyle><color>' + c + '</color><scale>' + k + '</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><color>' + c + '</color><scale>0.9</scale></LabelStyle>';
  const estilos = est('perimetro', cor('ff4be07a', 3) + '<PolyStyle><color>334be07a</color></PolyStyle>') + est('perimetroPendente', cor('ff1f7cff', 3) + '<PolyStyle><color>331f7cff</color></PolyStyle>') + est('vertice', pino('ff9dffb8', 0.7)) + est('pendente', pino('ff1f7cff', 1.1)) + est('malha', cor('b3d6efff', 1)) + est('rotulo', '<IconStyle><scale>0</scale></IconStyle><LabelStyle><color>ffd6efff</color><scale>0.7</scale></LabelStyle>') + est('nome', '<IconStyle><scale>0</scale></IconStyle><LabelStyle><color>ffffffff</color><scale>1.1</scale></LabelStyle>') + est('zona', cor('ffc07ae0', 2)) + est('municipio', cor('ff5ad7ff', 2));
  const mun = pasta('Limite de Mata de São João (IBGE 2025)', MUNICIPIO.map(r => marca('Limite municipal', 'municipio', linha([...r, r[0]].map(q => q[0] + ',' + q[1] + ',0')))).join(''));
  const zs = new Set<Zona>(); imoveis.forEach(m => m.polys.forEach(({ p }) => enquadrar(p.vertices, m.doc.crs)?.zonas.forEach(z => zs.add(z))));
  const zonas = zs.size ? pasta('Zoneamento dos imóveis (Lei 935/2023, aproximado)', [...zs].map(z => marca(z.zona + ' (' + z.area + ')', 'zona', '<MultiGeometry>' + z.aneis.map(a => linha([...a, a[0]].map(q => q[0] + ',' + q[1] + ',0'))).join('') + '</MultiGeometry>', ficha([['Zona', z.zona + (z.nome ? ' - ' + z.nome : '')], ['Fonte', FONTE_ZONAS]], [], [AVISO_ZONAS]))).join('')) : '';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n<name>Conferência no Google Earth</name><open>1</open>' + ficha([], [], ['Laranja: com pendência. Verde: nenhuma inconsistência encontrada na conferência.', AVISO_EARTH, Conf.NOTICE]) + '\n' + estilos + imoveis.map(m => imovel(m, o.passo)).join('') + zonas + mun + '</Document>\n</kml>\n';
}
export const kmzConferencia = (l: Imovel[], o: { passo: number | null }) => zip([{ name: 'doc.kml', data: kmlConferencia(l, o) }]);

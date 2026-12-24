import { expect, test } from 'vitest';
import { Geo } from '../src/motor/geo.js';
import { Cad } from '../src/motor/cad.js';
import { Parser } from '../src/motor/parser.js';
import { zip } from '../src/lib/arquivos';
import { avaliar, completar, CONFIG, curvar, ler, lerPontos, novoDoc, poligono, type Doc } from '../src/lib/documento';
import { lerEscritorio } from '../src/lib/escritorio';
import { memorialDocx, textoMemorial } from '../src/lib/memorial';
import { formasDe, geojson, landxml, shapefile, tabela } from '../src/lib/saidas';
import { lerVetor, lerXml, paraTexto, type Vetor } from '../src/lib/vetores';
import type { Crs, Vertice } from '../src/motor/tipos';
// Terreno fictício, com o lado P2–P3 em arco de raio 60 m à esquerda.
const CRS: Crs = { datum: 'SIRGAS2000', zone: 24, south: true }, E = 576050, N = 8614700;
const BASE: [string, number, number][] = [['P1', 0, 0], ['P2', 80.125, 5.5], ['P3', 92.75, 71.333], ['P4', 40.02, 95.4], ['P5', -6.5, 60.875]];
const documento = (arco = true): Doc => {
  const d = novoDoc({ arquivo: 'ficticio.csv', titulo: 'TERRENO', texto: 'SIRGAS 2000 / UTM fuso 24S\nVértice;E (m);N (m);Raio (m);Curva;Confrontante\n' + BASE.map(([n, e, y], i) => [n, (E + e).toFixed(4).replace('.', ','), (N + y).toFixed(4).replace('.', ','), arco && i === 1 ? '60' : '', arco && i === 1 ? 'esquerda' : '', i === 2 ? 'Rua A; lado par' : ''].map(s => (/;/.test(s) ? '"' + s + '"' : s)).join(';')).join('\n') });
  expect(ler(d)).toBeNull(); return d;
};
const arq = (dado: BlobPart, nome: string) => new File([dado], nome);
const calc = (d: Doc) => { const p = poligono(d)!; return { p, res: avaliar(d, p, { ...CONFIG, mode: 'plano' }) }; };
/** Texto de volta pela conferência, com o mesmo sistema. */
const volta = (t: string, crs = CRS) => { const d = novoDoc({ texto: t }); expect(ler(d), t.slice(0, 400)).toBeNull(); if (!d.crs.datum || !d.crs.zone) d.crs = { ...crs }; return { d, ...calc(d) }; };
const mesmos = (a: Vertice[], b: Vertice[], tol: number, nomes = true) => { expect(b).toHaveLength(a.length); const m = Geo.match(a, b, tol); expect(m.equal, JSON.stringify(m.pairs)).toBe(true); if (nomes) m.pairs.forEach((q, i) => expect(b[q.j].name).toBe(a[i].name)); };
const D = documento(), { p: P, res: R } = calc(D), S = formasDe([P], 'TERRENO'), AREA = R.check!.area;

test('a base do teste: arco entra na área', () => { expect(R.check!.rows[1].dist).toBeGreaterThan(R.check!.rows[1].corda); expect(AREA).toBeGreaterThan(Math.abs(Geo.signedArea(P.vertices)) + 100); });
test('LandXML: ida e volta exata, com arco e nomes', () => { const x = volta(paraTexto(lerXml(landxml(S, CRS, 'T & "x"')), 'a.xml')); expect(x.d.crs).toMatchObject(CRS); mesmos(P.vertices, x.p.vertices, 0.0002); expect(x.p.vertices[1].arco).toMatchObject({ esq: true }); expect(x.res.check!.area).toBeCloseTo(AREA, 1); expect(x.p.area).toBeCloseTo(AREA, 1); });
test('DXF: ida e volta com arco e nomes pelos rótulos', async () => { const v = await lerVetor([arq(Cad.writeDXF(Cad.shapesToScene(S), CRS), 'a.dxf')]), x = volta(paraTexto(v, 'a.dxf')); mesmos(P.vertices, x.p.vertices, 0.0002); expect(x.p.vertices[1].arco!.raio).toBeCloseTo(60, 3); expect(x.res.check!.area).toBeCloseTo(AREA, 1); });
test('KML e KMZ: contorno com a curva e nomes nos vértices', async () => { const k = Cad.kmlFromShapes(S, CRS, { title: 'x', fill: true }); for (const f of [arq(k, 'a.kml'), arq(zip([{ name: 'pasta/doc.kml', data: k }]), 'a.kmz')]) { const v = await lerVetor([f]), x = volta(paraTexto(v, f.name)); expect(v.geo).toBe(true); expect(x.d.crs).toMatchObject({ datum: 'WGS84', zone: 24, south: true }); expect(Math.abs(x.res.check!.area - AREA)).toBeLessThan(0.3); BASE.forEach(b => expect(x.p.vertices.some(q => q.name === b[0] && Math.hypot(q.e - E - b[1], q.n - N - b[2]) < 0.001)).toBe(true)); } });
test('GeoJSON: ida e volta', async () => { const x = volta(paraTexto(await lerVetor([arq(geojson(S, CRS, 'x'), 'a.geojson')]), 'a.geojson')); expect(Math.abs(x.res.check!.area - AREA)).toBeLessThan(0.3); });
test('Shapefile: ZIP, arquivos soltos e falta do .prj', async () => {
  const l = shapefile(S, CRS, 'terreno'), x = volta(paraTexto(await lerVetor([arq(zip(l), 'a.zip')]), 'a.zip')); expect(x.d.crs).toMatchObject(CRS); expect(Math.abs(x.res.check!.area - AREA)).toBeLessThan(0.3); expect(x.p.vertices.filter(v => /^P\d$/.test(v.name))).toHaveLength(5);
  const soltos = l.filter(f => /poligonos/.test(f.name)).map(f => arq(f.data, f.name)); expect((await lerVetor(soltos)).crs).toMatchObject(CRS); const so = await lerVetor(soltos.filter(f => f.name.endsWith('.shp'))); expect(so.crs).toBeNull(); expect(so.avisos.join()).toMatch(/\.prj/); await expect(lerVetor([soltos.find(f => f.name.endsWith('.dbf'))!])).rejects.toThrow(/só acompanha/);
});
test('CSV de vértices: ida e volta com curva e confrontante', () => { const x = volta(tabela(S, CRS, [P.vertices.map(v => v.conf)])); mesmos(P.vertices, x.p.vertices, 0.0001); expect(x.p.vertices[2].conf).toBe('Rua A; lado par'); expect(x.p.vertices[1].arco).toMatchObject({ esq: true }); expect(x.res.check!.rows.every(r => r.status === 'ok')).toBe(true); });
test('memorial: o site lê o próprio texto e o Word sem perder nada', async () => {
  const m = textoMemorial(D, [{ p: P, res: R }]), docx = await lerEscritorio(arq(zip(memorialDocx(D, [{ p: P, res: R }])), 'm.docx')); expect(docx).toContain(m.perimetros[0].texto);
  const x = volta(docx); expect(x.d.crs).toMatchObject(CRS); mesmos(P.vertices, x.p.vertices, 0.0006); expect(x.p.vertices[1].arco).toMatchObject({ raio: 60, esq: true }); expect(x.res.check!.rows.map(r => r.status)).toEqual(Array(5).fill('ok')); expect(x.p.area).toBeCloseTo(AREA, 1); expect(x.p.vertices[2].conf).toMatch(/Rua A/);
});
test('desenho sem medidas declaradas não vira pendência', async () => { const x = volta(paraTexto(await lerVetor([arq(Cad.writeDXF(Cad.shapesToScene(S), CRS), 'a.dxf')]), 'a')); expect(x.res.findings.filter(f => !f.info)).toEqual([]); const y = volta('SIRGAS 2000 fuso 24S\nVértice;E;N;Azimute;Distância\nA;576000,00;8614000,00;90°00\'00";10,00\nB;576010,00;8614000,00;;\nC;576010,00;8614010,00;;'); expect(y.res.findings.some(f => !f.info && /2 de 3 lados sem/.test(f.what))).toBe(true); });
test('segundos com aspas em planilha não engolem a coluna seguinte', () => {
  const T = (az: string, sep: string) => ['SIRGAS 2000 fuso 24S', ...[['Vértice', 'E', 'N', 'Azimute', 'Distância', 'Confrontante'], ['A', '576000,00', '8614000,00', az, '10,00', '"Rua ""B"" x"'], ['B', '576010,00', '8614000,00', '', '', ''], ['C', '576010,00', '8614010,00', '', '', '']].map(l => l.join(sep))].join('\n');
  for (const t of [T('90°00\'00"', ';'), T('90°00\'00"', '\t'), T('"90°00\'00"""', ';')]) expect(volta(t).p.vertices[0]).toMatchObject({ az: 90, dist: 10, conf: 'Rua "B" x' });
  const r = volta(T('xx', ';').replace('10,00;', ';')).res; expect(r.semMedidas).toBe(false); expect(r.findings.some(f => !f.info)).toBe(true);
});
test('troca de datum e fuso ida e volta', () => { const F23 = { ...CRS, zone: 23 }, v = Cad.projetar(Cad.projetar(S, CRS, F23), F23, CRS); v[0].vert!.forEach((q, i) => { expect(q[0]).toBeCloseTo(S[0].vert![i][0], 4); expect(q[1]).toBeCloseTo(S[0].vert![i][1], 4); }); });
test('furo do polígono sobrevive em KML, GeoJSON e Shapefile', async () => {
  const q = (x: number, y: number, l: number, furo = false) => ({ kind: 'path' as const, layer: 'A', name: 'A', closed: true, pts: [[E + x, N + y], [E + x + l, N + y], [E + x + l, N + y + l], [E + x, N + y + l]] as [number, number][], ...(furo && { furo }) }), F = [q(0, 0, 100), q(20, 20, 10, true)];
  for (const f of [arq(Cad.kmlFromShapes(F, CRS, { title: '', fill: true }), 'f.kml'), arq(geojson(F, CRS, ''), 'f.geojson'), arq(zip(shapefile(F, CRS, 'f')), 'f.zip')]) { const v = await lerVetor([f]); expect(v.formas.map(s => !!s.furo), f.name).toEqual([false, true]); const t = paraTexto(v, 'f'); expect(t).toMatch(/1 vão/); expect(Parser.parse(t).polygons).toHaveLength(1); }
});
test('GML: eixos em qualquer ordem, SAD-69 e UTM', () => {
  const g = Geo.toGeo(E, N, CRS), q = [[0, 0], [1e-3, 0], [1e-3, 1e-3], [0, 0]], gml = (srs: string, l: string) => '<?xml version="1.0"?><gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml"><gml:featureMember><lote><nome>Lote &#233;</nome><geom><gml:Polygon srsName="' + srs + '"><gml:exterior><gml:LinearRing><gml:posList srsDimension="2">' + l + '</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></geom></lote></gml:featureMember></gml:FeatureCollection>';
  const a = lerXml(gml('urn:ogc:def:crs:EPSG::4674', q.map(p => g.lat + p[1] + ' ' + (g.lon + p[0])).join(' '))), b = lerXml(gml('EPSG:4674', q.map(p => g.lon + p[0] + ' ' + (g.lat + p[1])).join(' '))); expect(a.formas[0].pts[0][0]).toBeCloseTo(g.lon, 9); expect(a.formas[0].pts).toEqual(b.formas[0].pts); expect(a.crs).toMatchObject(CRS); expect(a.formas[0].name).toBe('Lote é');
  expect(lerXml(gml('http://www.opengis.net/def/crs/EPSG/0/4618', q.map(p => g.lat + p[1] + ' ' + (g.lon + p[0])).join(' '))).crs!.datum).toBe('SAD69'); const u = lerXml(gml('urn:ogc:def:crs:EPSG::31984', `${E} ${N} ${E + 10} ${N} ${E + 10} ${N + 10} ${E} ${N}`)); expect(u.geo).toBe(false); expect(u.crs).toMatchObject(CRS);
});
test('GPX e XML sem padrão', () => {
  const g = Geo.toGeo(E, N, CRS), x = lerXml('<gpx><trk><name>T</name><trkseg>' + [[0, 0], [1e-3, 0], [1e-3, 1e-3], [0, 0]].map(p => `<trkpt lat="${g.lat + p[1]}" lon="${g.lon + p[0]}"/>`).join('') + '</trkseg></trk></gpx>'); expect(x.formas[0].closed).toBe(true); expect(x.formas[0].pts).toHaveLength(3);
  const livre = '<levantamento datum="SIRGAS 2000" fuso="24S"><imovel nome="Lote 1"><vertices>' + BASE.map(b => `<vertice codigo="${b[0]}"><coordE>${(E + b[1]).toFixed(3).replace('.', ',')}</coordE><coordN>${(N + b[2]).toFixed(3).replace('.', ',')}</coordN></vertice>`).join('') + '</vertices></imovel></levantamento>', y = volta(paraTexto(lerXml(livre), 'l.xml')); mesmos(documento(false).leitura!.polygons[0].vertices, y.p.vertices, 0.001); expect(y.d.crs).toMatchObject(CRS);
  expect(() => lerXml('<nota><item>1</item></nota>')).toThrow(/não traz coordenadas/); expect(() => lerXml('<a><b></a>')).toThrow(/XML válido/);
});
test('planilha: números, texto com vírgula, várias abas e formato antigo', async () => {
  const X = '<?xml version="1.0"?>', col = (i: number) => String.fromCharCode(65 + i), aba = (l: (string | number)[][]) => X + '<worksheet><sheetData>' + l.map((r, i) => `<row r="${i + 1}">` + r.map((c, j) => (typeof c === 'number' ? `<c r="${col(j)}${i + 1}"><v>${c}</v></c>` : `<c r="${col(j)}${i + 1}" t="inlineStr"><is><t>${c}</t></is></c>`)).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const xlsx = (a: (string | number)[][][]) => arq(zip([{ name: 'xl/workbook.xml', data: X + '<workbook xmlns:r="r"><sheets>' + a.map((_, i) => `<sheet name="Quadra ${i + 1}" r:id="r${i}"/>`).join('') + '</sheets></workbook>' }, { name: 'xl/_rels/workbook.xml.rels', data: X + '<Relationships>' + a.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/s${i}.xml"/>`).join('') + '</Relationships>' }, ...a.map((l, i) => ({ name: `xl/worksheets/s${i}.xml`, data: aba(l) }))]), 'p.xlsx');
  const T = (dx: number) => [['Levantamento SIRGAS 2000 fuso 24S'], ['Ponto', 'Coordenada E (m)', 'Coordenada N (m)'], ...BASE.map(b => [b[0], +(E + b[1] + dx).toFixed(3), +(N + b[2]).toFixed(3)])] as (string | number)[][], a = volta(await lerEscritorio(xlsx([T(0)]))); mesmos(documento(false).leitura!.polygons[0].vertices, a.p.vertices, 0.001); expect(a.d.crs).toMatchObject(CRS);
  const b = Parser.parse(await lerEscritorio(xlsx([T(0), T(500)]))); expect(b.polygons.map(p => p.nome)).toEqual(['Quadra 1', 'Quadra 2']); expect(b.polygons[1].vertices[0].e).toBeCloseTo(E + 500, 3);
  const loc = Parser.parse(await lerEscritorio(xlsx([[['P', 'E', 'N'], ['A', 100.123, 200.5], ['B', 110.25, 200.456], ['C', 105.001, 210]]]))); expect(loc.polygons[0].vertices.map(v => [v.e, v.n])).toEqual([[100.123, 200.5], [110.25, 200.456], [105.001, 210]]);
  await expect(lerEscritorio(arq(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'x.xls'))).rejects.toThrow(/formato antigo/); await expect(lerEscritorio(arq(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'x.xlsx'))).rejects.toThrow(/senha/);
});
test('Word: espaços e trechos partidos; ODT mantém a ordem do texto', async () => {
  const w = '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t xml:space="preserve">azimute de 90</w:t></w:r><w:del><w:r><w:delText>X</w:delText></w:r></w:del><w:r><w:sym w:char="F0B0"/></w:r><w:r><w:t>10</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>P1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10,5</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
  expect(await lerEscritorio(arq(zip([{ name: 'word/document.xml', data: w }]), 'a.docx'))).toBe('azimute de 90°10\n\nP1;10,5\n');
  const o = '<office:document-content xmlns:office="o" xmlns:text="t"><office:body><office:text><text:p>raio de <text:span>50,00</text:span><text:s/>m e fim</text:p></office:text></office:body></office:document-content>'; expect(await lerEscritorio(arq(zip([{ name: 'content.xml', data: o }]), 'a.odt'))).toBe('raio de 50,00 m e fim\n');
});
test('desenho com vários lotes, linhas soltas e linha aberta', () => {
  const q = (x: number, l: number) => [[E + x, N], [E + x + l, N], [E + x + l, N + l], [E + x, N + l]] as [number, number][], v = (formas: Vetor['formas']): Vetor => ({ tipo: 'DXF', formas, crs: null, geo: false, anotado: false, avisos: [] }), f = (pts: [number, number][], closed: boolean) => ({ kind: 'path' as const, layer: 'L', name: '', pts, closed });
  const a = Parser.parse(paraTexto(v([f(q(0, 10), true), f(q(50, 30), true), f(q(0, 10), true)]), 'a')); expect(a.polygons.map(p => Math.round(Math.abs(Geo.signedArea(p.vertices))))).toEqual([900, 100]);
  const l = q(0, 10), s = l.map((p, i) => f([p, l[(i + 1) % 4]], false)), b = Parser.parse(paraTexto(v(s), 'b')); expect(b.polygons[0].vertices).toHaveLength(4); expect(b.notes.join()).toMatch(/linhas soltas/);
  const c = Parser.parse(paraTexto(v([f(l, false)]), 'c')); expect(c.notes.join()).toMatch(/estava aberta/); expect(c.crs.datum).toBeNull(); expect(() => paraTexto(v([f([l[0], l[1]], false)]), 'd')).toThrow(/não traz polígono/);
});
test('linhas e arcos soltos do CAD se unem sem perder a curva, em qualquer sentido', () => {
  const v = S[0].vert!, f = (a: number, b: number, inverte = false) => { const p = v[a], q = v[b], x = [[p[0], p[1], p[2]], [q[0], q[1], 0]] as [number, number, number][], w = inverte ? [[q[0], q[1], -p[2]], [p[0], p[1], 0]] as [number, number, number][] : x; return { kind: 'path' as const, layer: 'L', name: '', closed: false, pts: Cad.curvas(w, false), vert: w }; };
  for (const inv of [false, true]) { const j = Cad.joinLines([f(0, 1), f(3, 2, true), f(1, 2, inv), f(4, 0), f(3, 4, true)], 0.01); expect(j.joined).toBe(1); const x = volta(paraTexto({ tipo: 'DXF', formas: j.shapes, crs: CRS, geo: false, anotado: false, avisos: [] }, 'x')); expect(x.p.vertices).toHaveLength(5); expect(x.res.check!.area).toBeCloseTo(AREA, 2); }
});
test('curva aplicada à mão e lado irregular completado', () => {
  const d = documento(false), a = calc(d).res.check!.area; expect(curvar(d, 'T', 1, { raio: '20', dist: '', esq: true })).toMatch(/diâmetro/); expect(curvar(d, 'T', 1, { raio: '60,00', dist: '', esq: true })).toBeNull(); expect(calc(d).res.check!.area).toBeCloseTo(AREA, 3); expect(curvar(d, 'T', 1, null)).toBeNull(); expect(calc(d).res.check!.area).toBeCloseTo(a, 6);
  const v = poligono(d)!.vertices; v[4].irregular = 70; const m = completar(d, 'T', 4, lerPontos(`P1 ${E} ${N}\nE=${E - 12},50; N=${N + 20},25\n576.040,125; 8.614.740,500`)); expect(m).toMatch(/2 ponto\(s\)/); expect(m).toMatch(/70,00/); expect(poligono(d)!.vertices.map(x => x.name)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P5.1', 'P5.2']); expect(poligono(d)!.vertices[5].n).toBeCloseTo(N + 40.5, 6); expect(calc(d).res.check).toBeTruthy(); expect(d.leitura!.review.log.at(-1)!.field).toMatch(/P5–P1/);
  expect(() => completar(d, 'T', 0, [{ name: '', e: E + 90000, n: N }])).toThrow(/a mais de/); expect(() => lerPontos('abc\n12')).toThrow(/linha/);
});
test('arquivos trocados ou corrompidos dão mensagem clara', async () => { await expect(lerVetor([arq('oi', 'a.kml')])).rejects.toThrow(/não corresponde/); await expect(lerVetor([arq('PK...', 'a.kmz')])).rejects.toThrow(/corrompido/); await expect(lerVetor([arq('{"a":', 'a.json')])).rejects.toThrow(/JSON/); await expect(lerVetor([arq(zip([{ name: 'a.txt', data: 'x' }]), 'a.zip')])).rejects.toThrow(/não traz/); });

/* Memorial descritivo em Word, montado com os vértices já revisados. O próprio site o lê de volta. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Conf } from '../motor/conferencia.js';
import type { Avaliacao, Poligono } from '../motor/tipos';
import { zip, type Entrada } from './arquivos';
import { sistema, type Doc } from './documento';
const F = Geo.fmt;
/** Texto seguro para XML. */
export const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Arquivos que formam um .docx com este corpo. */
export function pacoteDocx(corpo: string, deitado = false): Entrada[] {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return [{ name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/_rels/document.xml.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'word/styles.xml', data: X + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>' },
    { name: 'word/document.xml', data: X + '<w:document ' + W + '><w:body>' + corpo + (deitado ? '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850"' : '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1250" w:bottom="1200" w:left="1250"') + ' w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>' }];
}
export function textoMemorial(d: Doc, polys: { p: Poligono; res: Avaliacao }[], quando = new Date()): { titulo: string; campos: [string, string][]; perimetros: { titulo: string; resumo: string; texto: string }[]; notas: string[] } {
  const L = d.leitura!, x = d.dados, crs = sistema(d), local = Geo.isLocal(crs), ou = (s: string) => s.trim() || 'não informado';
  const inc = polys.reduce((t, q) => t + q.res.findings.filter(f => !f.info).length, 0), lado = (p: Poligono, r: Avaliacao, i: number) => {
    const v = p.vertices, a = v[i], b = v[(i + 1) % v.length], q = r.check!.rows[i], g = Geo.arcOf(v, i, q.corda), conf = a.conf ? 'confrontando com ' + a.conf.replace(/[;.]\s*$/, '').replace(/;/g, ',') + ', ' : '';
    const med = g && g.s ? 'em curva à ' + (g.s > 0 ? 'esquerda' : 'direita') + ', com raio de ' + F(g.R, 2) + ' m, desenvolvimento de ' + F(g.len, 2) + ' m, azimute da corda de ' + Geo.dms(q.az) + ' e corda de ' + F(q.corda, 2) + ' m' : 'com azimute de ' + Geo.dms(q.az) + ' e distância de ' + F(q.corda, 2) + ' m';
    return 'deste, segue ' + conf + med + ', até o vértice ' + b.name + (i === v.length - 1 ? ', ponto inicial da descrição deste perímetro.' : ', de coordenadas ' + coord(b) + '; ');
  }, coord = (q: { e: number; n: number }) => 'N ' + F(q.n, 3) + 'm e E ' + F(q.e, 3) + 'm';
  const sis = crs.falta ? 'As coordenadas são as do documento de origem, sem georreferenciamento. ' + crs.falta + '.' : local ? 'As coordenadas são locais e arbitrárias, sem georreferenciamento.' : 'Todas as coordenadas aqui descritas estão referenciadas ao Sistema Geodésico Brasileiro, no sistema UTM, fuso ' + d.crs.zone + (d.crs.south ? ' S' : ' N') + ', Meridiano Central ' + Math.abs(Geo.centralMeridian(d.crs.zone)) + '° WGr, tendo como datum o ' + Geo.DATUMS[d.crs.datum].label + '.';
  const modo = (r: Avaliacao) => (r.check!.mode === 'sgl' ? 'Azimutes, distâncias, área e perímetro foram calculados no plano topográfico local.' : local ? 'Azimutes, distâncias, área e perímetro foram calculados no plano das coordenadas.' : 'Azimutes, distâncias, área e perímetro foram calculados no plano de projeção UTM.');
  return { titulo: 'MEMORIAL DESCRITIVO', campos: [['Imóvel', ou(x.imovel)], ...(x.endereco?.trim() ? [['Endereço', x.endereco.trim()] as [string, string]] : []), ['Matrícula', ou(x.matricula)], ['Município', ou(x.municipio)], ['Responsável técnico', ou(x.responsavel)], ['ART/RRT/TRT', ou(x.art)], ['Data', quando.toLocaleDateString('pt-BR')]],
    perimetros: polys.map(({ p, res }, k) => { const c = res.check!, a = p.vertices[0]; return { titulo: 'DESCRIÇÃO DO PERÍMETRO' + (polys.length > 1 ? ' ' + (k + 1) : ''), resumo: 'Área: ' + F(c.area, 2) + ' m² (' + F(c.area / 1e4, 4) + ' ha). Perímetro: ' + F(c.perimeter, 2) + ' m.', texto: 'Inicia-se a descrição deste perímetro no vértice ' + a.name + ', de coordenadas ' + coord(a) + '; ' + p.vertices.map((_, i) => lado(p, res, i)).join('') + ' ' + sis + ' ' + modo(res) }; }),
    notas: ['Origem do sistema de coordenadas: ' + Conf.crsOrigin(L, crs) + '.', 'Conferido por: ' + (L.review.who || 'não informado') + '. Documento de origem: ' + d.arquivo + '.', ...(inc ? [inc + ' inconsistência(s) identificada(s) na conferência; ver o relatório.'] : []), Conf.NOTICE] };
}
export function memorialDocx(d: Doc, polys: { p: Poligono; res: Avaliacao }[], quando = new Date()): Entrada[] {
  const m = textoMemorial(d, polys, quando);
  const r = (t: string, o = '') => '<w:r>' + (o ? '<w:rPr>' + o + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>', par = (c: string, o = '') => '<w:p><w:pPr>' + o + '</w:pPr>' + c + '</w:p>', B = '<w:b/>', cab = (t: string) => par(r(t, B), '<w:keepNext/><w:spacing w:before="240" w:after="80"/>');
  const linha = (a: string, b: string) => '<w:tr>' + [[a, 2700, B], [b, 6700, '']].map(([t, w, o]) => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/></w:tcPr>' + par(r(String(t), String(o)), '<w:spacing w:before="40" w:after="40"/>') + '</w:tc>').join('') + '</w:tr>', borda = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="999999"/>').join('');
  const corpo = par(r(m.titulo, B + '<w:sz w:val="30"/>'), '<w:spacing w:after="200"/><w:jc w:val="center"/>')
    + '<w:tbl><w:tblPr><w:tblW w:w="9400" w:type="dxa"/><w:tblBorders>' + borda + '</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2700"/><w:gridCol w:w="6700"/></w:tblGrid>' + m.campos.map(([a, b]) => linha(a, b)).join('') + '</w:tbl>'
    + m.perimetros.map(q => cab(q.titulo) + par(r(q.resumo)) + par(r(q.texto), '<w:spacing w:line="360" w:lineRule="auto"/><w:jc w:val="both"/>')).join('')
    + par('', '<w:spacing w:before="700"/>') + par(r('________________________________________'), '<w:keepNext/><w:jc w:val="center"/>') + par(r(d.dados.responsavel.trim() || 'Responsável técnico'), '<w:keepNext/><w:jc w:val="center"/>') + par(r(d.dados.art.trim() ? 'ART/RRT/TRT ' + d.dados.art.trim() : 'ART/RRT/TRT'), '<w:spacing w:after="300"/><w:jc w:val="center"/>') + m.notas.map(t => par(r(t, '<w:sz w:val="16"/>'), '<w:spacing w:after="20"/>')).join('');
  return pacoteDocx(corpo);
}
export const zipMemorial = (d: Doc, polys: { p: Poligono; res: Avaliacao }[]) => zip(memorialDocx(d, polys));

/* Memorial descritivo em Word, montado com os vértices já revisados. O próprio site o lê de volta. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Conf } from '../motor/conferencia.js';
import type { Avaliacao, Poligono } from '../motor/tipos';
import { zip, type Entrada } from './arquivos';
import { sistema, type Doc } from './documento';
import { cabecalho, esc, GELO, logoDoResponsavel, pacoteDocx, rodape, VERDE, SITE } from './papel';
export { esc };
const F = Geo.fmt;
export function textoMemorial(d: Doc, polys: { p: Poligono; res: Avaliacao }[], quando = new Date()): { titulo: string; campos: [string, string][]; perimetros: { titulo: string; resumo: string; texto: string }[]; notas: string[] } {
  const L = d.leitura!, x = d.dados, crs = sistema(d), local = Geo.isLocal(crs), ou = (s: string) => s.trim() || 'não informado';
  const inc = polys.reduce((t, q) => t + q.res.findings.filter(f => !f.info).length, 0), lado = (p: Poligono, r: Avaliacao, i: number) => {
    const v = p.vertices, a = v[i], b = v[(i + 1) % v.length], q = r.check!.rows[i], g = Geo.arcOf(v, i, q.corda), conf = a.conf ? 'confrontando com ' + a.conf.replace(/[;.]\s*$/, '').replace(/;/g, ',') + ', ' : '';
    const med = g && g.s ? 'em curva à ' + (g.s > 0 ? 'esquerda' : 'direita') + ', com raio de ' + F(g.R, 2) + ' m, desenvolvimento de ' + F(g.len, 2) + ' m, azimute da corda de ' + Geo.dms(q.az) + ' e corda de ' + F(q.corda, 2) + ' m' : 'com azimute de ' + Geo.dms(q.az) + ' e distância de ' + F(q.corda, 2) + ' m';
    return 'deste, segue ' + conf + med + ', até o vértice ' + b.name + (i === v.length - 1 ? ', ponto inicial da descrição deste perímetro.' : ', de coordenadas ' + coord(b) + '; ');
  }, coord = (q: { e: number; n: number }) => 'N ' + F(q.n, 3) + 'm e E ' + F(q.e, 3) + 'm';
  const sis = crs.falta ? 'As coordenadas são as do documento de origem, sem georreferenciamento. ' + crs.falta + '.' : local ? 'As coordenadas são locais e arbitrárias, sem georreferenciamento.' : 'Todas as coordenadas aqui descritas estão referenciadas ao Sistema Geodésico Brasileiro, no sistema UTM, fuso ' + d.crs.zone + (d.crs.south ? ' S' : ' N') + ', Meridiano Central ' + Math.abs(Geo.centralMeridian(d.crs.zone)) + '° WGr, tendo como datum o ' + Geo.DATUMS[d.crs.datum].label + '.';
  const modo = (r: Avaliacao) => (r.check!.mode === 'sgl' ? 'Azimutes, distâncias, área e perímetro foram calculados no plano topográfico local.' : local ? 'Azimutes, distâncias, área e perímetro foram calculados no plano das coordenadas.' : 'Azimutes, distâncias, área e perímetro foram calculados no plano de projeção UTM.');
  return { titulo: 'MEMORIAL DESCRITIVO', campos: [['Imóvel', ou(x.imovel)], ...([['Lote', x.lote], ['Quadra', x.quadra]] as const).flatMap(([a, b]): [string, string][] => (b?.trim() ? [[a, b.trim()]] : [])), ...(x.endereco?.trim() ? [['Endereço', x.endereco.trim()] as [string, string]] : []), ['Matrícula', ou(x.matricula)], ...(x.proprietario?.trim() ? [['Proprietário', x.proprietario.trim()] as [string, string]] : []), ['Município', ou(x.municipio)], ['Responsável técnico', ou(x.responsavel)], ['ART/RRT/TRT', ou(x.art)], ['Data', quando.toLocaleDateString('pt-BR')]],
    perimetros: polys.map(({ p, res }, k) => { const c = res.check!, a = p.vertices[0]; return { titulo: 'DESCRIÇÃO DO PERÍMETRO' + (polys.length > 1 ? ' ' + (k + 1) : ''), resumo: 'Área: ' + F(c.area, 2) + ' m² (' + F(c.area / 1e4, 4) + ' ha). Perímetro: ' + F(c.perimeter, 2) + ' m.', texto: 'Inicia-se a descrição deste perímetro no vértice ' + a.name + ', de coordenadas ' + coord(a) + '; ' + p.vertices.map((_, i) => lado(p, res, i)).join('') + ' ' + sis + ' ' + modo(res) }; }),
    notas: ['Origem do sistema de coordenadas: ' + Conf.crsOrigin(L, crs) + '.', 'Conferido por: ' + (L.review.who || 'não informado') + '. Documento de origem: ' + d.arquivo + '.', ...(inc ? [inc + ' inconsistência(s) identificada(s) na conferência; ver o relatório.'] : []), Conf.NOTICE] };
}
/** O cabeçalho leva a logomarca e o nome de quem assina; o site aparece só no rodapé. */
export function memorialDocx(d: Doc, polys: { p: Poligono; res: Avaliacao }[], quando = new Date()): Entrada[] {
  const m = textoMemorial(d, polys, quando), x = d.dados, quem = x.responsavel.trim(), art = x.art.trim(), mat = x.matricula.trim() ? 'Matrícula ' + x.matricula.trim() : '', W = 9400;
  const r = (t: string, o = '') => '<w:r>' + (o ? '<w:rPr>' + o + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>', par = (c: string, o = '') => '<w:p><w:pPr>' + o + '</w:pPr>' + c + '</w:p>', B = '<w:b/>', fundo = '<w:shd w:val="clear" w:color="auto" w:fill="' + GELO + '"/>';
  const cab = (t: string) => par(r(t, B + '<w:color w:val="' + VERDE + '"/>'), '<w:keepNext/><w:spacing w:before="280" w:after="80"/>'), risco = '<w:tcBorders><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CFD9D3"/></w:tcBorders>';
  const linha = (a: string, b: string) => '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + [[a, 2700, B, fundo], [b, 6700, '', '']].map(([t, w, o, f]) => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + risco + f + '</w:tcPr>' + par(r(String(t), String(o)), '<w:spacing w:before="60" w:after="60"/>') + '</w:tc>').join('') + '</w:tr>';
  const corpo = par(r(m.titulo, B + '<w:sz w:val="30"/>'), '<w:spacing w:before="60" w:after="220"/><w:jc w:val="center"/>')
    + '<w:tbl><w:tblPr><w:tblW w:w="' + W + '" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2700"/><w:gridCol w:w="6700"/></w:tblGrid>' + m.campos.map(([a, b]) => linha(a, b)).join('') + '</w:tbl>'
    + m.perimetros.map(q => cab(q.titulo) + par(r(q.resumo, B)) + par(r(q.texto), '<w:spacing w:line="360" w:lineRule="auto"/><w:jc w:val="both"/>')).join('')
    + par('', '<w:keepNext/><w:spacing w:before="700"/>') + par(r('________________________________________'), '<w:keepNext/><w:jc w:val="center"/>') + par(r(quem || 'Responsável técnico'), '<w:keepNext/><w:jc w:val="center"/>') + par(r(art ? 'ART/RRT/TRT ' + art : 'ART/RRT/TRT'), '<w:spacing w:after="300"/><w:jc w:val="center"/>')
    + m.notas.map(t => par(r(t, '<w:color w:val="3C4A42"/><w:sz w:val="16"/>'), '<w:keepLines/><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="1F8A67"/></w:pBdr>' + fundo + '<w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="auto"/><w:ind w:left="200"/>')).join('');
  const logo = logoDoResponsavel();
  return pacoteDocx(corpo, { largura: W, cab: cabecalho(W, logo, quem || 'Memorial descritivo', quem ? 'Responsável técnico' + (art ? ' · ART/RRT/TRT ' + art : '') : mat), rod: rodape(W, ['Memorial descritivo', mat, 'Gerado no ' + SITE.nome].filter(Boolean).join(' · ')), logo });
}
export const zipMemorial = (d: Doc, polys: { p: Poligono; res: Avaliacao }[]) => zip(memorialDocx(d, polys));

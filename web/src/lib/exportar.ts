/* Todos os arquivos que o site gera, em um só lugar: as telas e o histórico usam as mesmas funções. */
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { writePDF } from '../motor/pdf.js';
import { MARCA } from '../motor/marca.js';
import type { Avaliacao, Cena, Crs, FormaCad, Poligono } from '../motor/tipos';
import { erro, nomeArquivo, zip, type Entrada } from './arquivos';
import { cena, numero, placa, planta, sistema, temKml, type Config, type Doc } from './documento';
import { kmzConferencia } from './earth';
import { zipMemorial } from './memorial';
import { montarRelatorio, relatorioDocx, relatorioPdf, relatorioXlsx } from './relatorio';
import { formasDe, geojson, landxml, shapefile, tabela, zipShapefile } from './saidas';

export interface Arquivo { dado: BlobPart; nome: string; mime: string; msg: string }
export interface Caso { doc: Doc; p: Poligono; res: Avaliacao; cfg: Config; cn?: Cena | null }
const M = { dxf: 'application/dxf', kml: 'application/vnd.google-earth.kml+xml', kmz: 'application/vnd.google-earth.kmz', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, F = Geo.fmt;
/** Rótulo de cada formato; "mapa" exige posição no mapa. */
export const FORMATOS = {
  dxf: { t: 'DXF' }, kml: { t: 'KML', mapa: true }, landxml: { t: 'LandXML' }, shapefile: { t: 'Shapefile' }, geojson: { t: 'GeoJSON', mapa: true }, vertices: { t: 'vértices (CSV)' }, memorial: { t: 'memorial (Word)' }, kmz: { t: 'KMZ de conferência', mapa: true }, plantapdf: { t: 'planta em PDF' }, plantadxf: { t: 'planta em DXF' }, relpdf: { t: 'relatório em PDF' }, reldocx: { t: 'relatório em Word' }, relxlsx: { t: 'relatório em Excel' }, tudo: { t: 'tudo (ZIP)' },
} satisfies Record<string, { t: string; mapa?: boolean }>;
export type Formato = keyof typeof FORMATOS;
export const CONVERSOES = { dxf: { t: 'DXF' }, kml: { t: 'KML', mapa: true }, kmz: { t: 'KMZ', mapa: true }, landxml: { t: 'LandXML' }, shapefile: { t: 'Shapefile' }, geojson: { t: 'GeoJSON', mapa: true }, vertices: { t: 'CSV' } } satisfies Record<string, { t: string; mapa?: boolean }>;
export type FormatoConv = keyof typeof CONVERSOES;

export async function gerar(f: Formato, { doc, p, res, cfg, cn }: Caso): Promise<Arquivo> {
  const L = doc.leitura!, crs = sistema(doc), nome = nomeArquivo(doc.titulo), t = doc.titulo.trim() || 'Perímetro', formas = () => formasDe([p], t), a = (dado: BlobPart, fim: string, mime: string, msg = ''): Arquivo => ({ dado, nome: nome + fim, mime, msg: nome + fim + ' ' + (msg || 'gerado.') });
  switch (f) {
    case 'dxf': { const b = Cad.writeDXF(cn ?? cena(doc, p, res, cfg), crs); Cad.checkDXF(b, p.vertices); return a(b, '.dxf', M.dxf, 'gerado. Relido: vértices e área idênticos aos revisados.'); }
    case 'kml': return a(Cad.kmlFromVertices(p.vertices, crs, { title: t, area: res.check!.area, perimeter: res.check!.perimeter, origin: Conf.crsOrigin(L, crs), placa: placa(doc) }), '.kml', M.kml);
    case 'relpdf': return a(relatorioPdf(montarRelatorio(doc, [{ p, res }])), '_relatorio.pdf', 'application/pdf');
    case 'reldocx': return a(zip(relatorioDocx(montarRelatorio(doc, [{ p, res }]))), '_relatorio.docx', M.docx);
    case 'relxlsx': return a(zip(relatorioXlsx(montarRelatorio(doc, [{ p, res }]))), '_relatorio.xlsx', M.xlsx);
    case 'tudo': {
      const fs: Entrada[] = [], falhas: string[] = [];
      for (const k of Object.keys(FORMATOS) as Formato[]) { if (k === 'tudo' || k === 'shapefile' || !podeGerar(k, crs)) continue; try { const x = await gerar(k, { doc, p, res, cfg, cn }); fs.push({ name: x.nome, data: new Uint8Array(await new Blob([x.dado]).arrayBuffer()) }); } catch (e) { falhas.push(FORMATOS[k].t + ' (' + erro(e) + ')'); } }
      fs.push(...shapefile(formas(), crs, nome).map(x => ({ ...x, name: 'shapefile/' + x.name })));
      return a(zip(fs), '_completo.zip', 'application/zip', 'gerado com ' + fs.length + ' arquivos, incluindo o relatório em PDF, Word e Excel.' + (temKml(crs) ? '' : ' Sem KML, KMZ e GeoJSON: falta posição no mapa.') + (falhas.length ? ' Não saiu: ' + falhas.join('; ') + '.' : ''));
    }
    case 'landxml': return a(landxml(formas(), crs, t), '.xml', 'application/xml', '(LandXML) gerado.');
    case 'shapefile': return a(zipShapefile(formas(), crs, nome), '_shapefile.zip', 'application/zip');
    case 'geojson': return a(geojson(formas(), crs, t), '.geojson', 'application/geo+json');
    case 'vertices': return a(tabela(formas(), crs, [p.vertices.map(v => v.conf)]), '_vertices.csv', 'text/csv');
    case 'memorial': return a(zipMemorial(doc, [{ p, res }]), '_memorial.docx', M.docx, 'gerado. Confira o texto antes de assinar.');
    case 'kmz': return a(kmzConferencia([{ doc, titulo: t, polys: [{ p, res }] }], { passo: numero(cfg.gridStep) || null }), '_google_earth.kmz', M.kmz);
    case 'plantapdf': { const f = planta(doc, p, res, cfg); return a(writePDF(f.sheets, Cad.THEME, doc.titulo, MARCA), '_planta_' + cfg.folha + '.pdf', 'application/pdf', 'gerado: escala 1:' + F(f.scale, 0) + ', ' + f.sheets.length + ' folha(s). Imprima em tamanho real (100%).' + (f.omitted ? ' ' + f.omitted + ' rótulo(s) não couberam no desenho e constam só no quadro.' : '')); }
    case 'plantadxf': { const f = planta(doc, p, res, cfg), b = Cad.writeDXF(f, crs); Cad.checkDXF(b, p.vertices); return a(b, '_planta_' + cfg.folha + '.dxf', M.dxf, 'gerado: plotar em 1:' + F(f.scale, 0) + '.'); }
  }
}
export const podeGerar = (f: Formato | FormatoConv, c: Crs) => !((FORMATOS as Record<string, { mapa?: boolean }>)[f]?.mapa) || temKml(c);

/** Desenho já no sistema de saída, pronto para virar qualquer formato. */
export interface Conversao { nome: string; titulo: string; crs: Crs; formas: FormaCad[]; encher: boolean }
export function converter(f: FormatoConv, { nome, titulo, crs, formas, encher }: Conversao): Arquivo {
  const base = nomeArquivo(nome.replace(/\.[^.]+$/, '')), kml = () => Cad.kmlFromShapes(formas, crs, { title: titulo, fill: encher }), a = (dado: BlobPart, fim: string, mime: string): Arquivo => ({ dado, nome: base + fim, mime, msg: base + fim + ' gerado com ' + formas.length + ' objetos' + (Geo.isLocal(crs) ? '' : (CONVERSOES[f] as { mapa?: boolean }).mapa ? ' em WGS 84' : ' em ' + Geo.describe(crs)) + '.' });
  switch (f) {
    case 'dxf': return a(Cad.writeDXF(Cad.shapesToScene(formas), crs), '.dxf', M.dxf);
    case 'kml': return a(kml(), '.kml', M.kml);
    case 'kmz': return a(zip([{ name: 'doc.kml', data: kml() }]), '.kmz', M.kmz);
    case 'landxml': return a(landxml(formas, crs, nome), '.xml', 'application/xml');
    case 'shapefile': return a(zipShapefile(formas, crs, base), '_shapefile.zip', 'application/zip');
    case 'geojson': return a(geojson(formas, crs, nome), '.geojson', 'application/geo+json');
    case 'vertices': return a(tabela(formas, crs), '_vertices.csv', 'text/csv');
  }
}

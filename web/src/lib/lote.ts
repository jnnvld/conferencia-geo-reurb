/* Lote: situação de cada documento, nomes finais e conteúdo do ZIP. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { memorialDocx } from './memorial';
import { formasDe, geojson, landxml, shapefile, tabela } from './saidas';
import { writePDF } from '../motor/pdf.js';
import { MARCA } from '../motor/marca.js';
import type { Avaliacao } from '../motor/tipos';
import { erro, semAcento, zip, type Entrada } from './arquivos';
import { avaliar, cena, planta, sistema, temKml, type Config, type Doc, placa } from './documento';
import { montarRelatorio, relatorioDocx, relatorioPdf, relatorioXlsx } from './relatorio';
import { enquadrar, textoZonas } from './zonas';
const F = Geo.fmt;
export interface ItemLote { id: number; file: File; estado: 'fila' | 'lendo' | 'lido' | 'erro'; msg: string; doc: Doc }
export type Status = 'fila' | 'lendo' | 'erro' | 'bloqueado' | 'revisar' | 'pendente' | 'pronto';
export interface Situacao { it: ItemLote; res: Avaliacao[]; motivos: string[]; status: Status; vai: boolean; nome: string }
const parte = (s: string, n: number) => semAcento(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n).replace(/-+$/, '');
export function nomeBase(d: Doc) {
  const c = d.crs, s = !Geo.isReady(c) ? 'SEM-DATUM' : Geo.isLocal(c) ? 'LOCAL' : c.datum + '-' + c.zone + (c.south ? 'S' : 'N');
  return [d.dados.matricula ? 'MAT-' + parte(d.dados.matricula, 20) : 'SEM-MATRICULA', parte(d.dados.imovel, 40) || 'IMOVEL', s].join('_');
}
export function situacoes(itens: ItemLote[], cfg: Config): Situacao[] {
  const usados = new Set<string>();
  return itens.map(it => {
    const m: string[] = [], l = it.doc.leitura; let res: Avaliacao[] = [], bloq = false;
    if (it.estado === 'lido') {
      if (!l) { m.push('nenhum perímetro reconhecido'); bloq = true; }
      else {
        res = l.polygons.map(p => avaliar(it.doc, p, cfg)); bloq = res.some(r => !r.check);
        res.forEach(r => { const f = r.findings.filter(x => !x.info && x.sev !== 'Formal'); f.slice(0, 3).forEach(x => { if (!m.includes(x.what)) m.push(x.what); }); if (f.length > 3) m.push('e mais ' + (f.length - 3)); });
      }
    }
    const status: Status = it.estado !== 'lido' ? it.estado : bloq ? 'bloqueado' : !l!.review.comoEsta && !(l!.review.table && l!.review.crs) ? 'revisar' : m.length ? 'pendente' : 'pronto', vai = status === 'pronto' || status === 'pendente';
    const b = nomeBase(it.doc); let nome = b, k = 2; if (vai) { while (usados.has(nome.toLowerCase())) nome = b + '_' + k++; usados.add(nome.toLowerCase()); }
    return { it, res, motivos: m, status, vai, nome };
  });
}
export async function montarLote(sits: Situacao[], cfg: Config, o: { original: boolean; planta: boolean; outros?: boolean }): Promise<Entrada[]> {
  const files: Entrada[] = [], sum: unknown[][] = [['Situação', 'Arquivo original', 'Pasta', 'Matrícula', 'Imóvel', 'Sistema de referência', 'Vértices', 'Área (ha)', 'Perímetro (m)', 'Zoneamento (aproximado, verificar)', 'Inconsistências']];
  const livre = { ...cfg, scale: '', gridStep: '', plantaEscala: '' }; // escala e malha automáticas para cada imóvel
  for (const s of sits) {
    const { it, res, vai, nome } = s, d = it.doc, crs = sistema(d), l = d.leitura, cks = res.flatMap(r => (r.check ? [r.check] : [])), obs = [...s.motivos], zonas = l?.polygons.map((p, i) => textoZonas(res[i]?.check ? enquadrar(p.vertices, crs) : null)) ?? [];
    if (vai && l) {
      l.polygons.forEach((p, i) => {
        const c = res[i].check!, suf = l.polygons.length > 1 ? '_P' + (i + 1) : '', cam = nome + '/' + nome + suf;
        const titulo = d.dados.imovel + (d.dados.matricula ? ' - Matrícula ' + d.dados.matricula : '') + (suf ? ' - Perímetro ' + (i + 1) : ''), dd = { ...d, titulo };
        const dxf = Cad.writeDXF(cena(dd, p, res[i], livre), crs); Cad.checkDXF(dxf, p.vertices); files.push({ name: cam + '.dxf', data: dxf });
        if (temKml(crs)) files.push({ name: cam + '.kml', data: Cad.kmlFromVertices(p.vertices, crs, { title: titulo, area: c.area, perimeter: c.perimeter, origin: Conf.crsOrigin(l, crs), placa: placa(d) }) });
        if (o.planta) try { files.push({ name: cam + '_planta.pdf', data: writePDF(planta(dd, p, res[i], livre).sheets, Cad.THEME, titulo, MARCA) }); } catch (e) { obs.push('planta não gerada: ' + erro(e)); }
      });
      const rel = montarRelatorio(d, l.polygons.map((p, i) => ({ p, res: res[i] }))), bin = async (e: Entrada[]) => new Uint8Array(await zip(e).arrayBuffer());
      files.push({ name: nome + '/' + nome + '_relatorio.pdf', data: relatorioPdf(rel) }, { name: nome + '/' + nome + '_relatorio.docx', data: await bin(relatorioDocx(rel)) }, { name: nome + '/' + nome + '_relatorio.xlsx', data: await bin(relatorioXlsx(rel)) });
      if (o.outros) {
        const tit = d.dados.imovel, S = formasDe(l.polygons, tit), P = l.polygons.map((p, i) => ({ p, res: res[i] })), b = nome + '/outros_formatos/' + nome;
        files.push({ name: b + '.xml', data: landxml(S, crs, tit) }, ...shapefile(S, crs, nome).map(f => ({ ...f, name: nome + '/outros_formatos/' + f.name })), { name: b + '_vertices.csv', data: tabela(S, crs, l.polygons.map(p => p.vertices.map(v => v.conf))) }, { name: b + '_memorial.docx', data: new Uint8Array(await zip(memorialDocx(d, P)).arrayBuffer()) });
        if (temKml(crs)) files.push({ name: b + '.geojson', data: geojson(S, crs, tit) });
      }
      if (o.original) for (const f of d.arquivos.length ? d.arquivos : [it.file]) files.push({ name: nome + '/' + nome + '_original' + (/\.[A-Za-z0-9]+$/.exec(f.name)?.[0] ?? '').toLowerCase(), data: new Uint8Array(await f.arrayBuffer()) });
    }
    const tot = (k: 'area' | 'perimeter') => cks.reduce((t, c) => t + c[k], 0);
    sum.push([vai ? (s.motivos.length ? 'INCLUÍDO COM INCONSISTÊNCIAS' : 'CONFERIDO') : 'NÃO EXPORTADO', it.file.name, vai ? nome : '', d.dados.matricula, d.dados.imovel, Geo.isReady(d.crs) ? Geo.describe(d.crs) : 'não informado', l ? l.polygons.reduce((t, p) => t + p.vertices.length, 0) : 0, cks.length ? F(tot('area') / 1e4, 4) : '', cks.length ? F(tot('perimeter'), 2) : '', zonas.join(' | '), it.estado === 'lido' ? (l?.review.table && l.review.crs ? '' : l?.review.comoEsta ? 'gerado como está, sem revisão da leitura; ' : 'sem revisão do usuário; ') + obs.join('; ') : it.msg || 'não lido']);
  }
  files.unshift({ name: 'RESUMO.csv', data: Conf.csv(sum) }); return files;
}

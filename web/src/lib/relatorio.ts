/* Relatório de inconsistências: um só conteúdo para a tela, Word, Excel e PDF. Sem interface. */
import { linhasConferidas } from './imovel';
import { Geo } from '../motor/geo.js';
import { Conf } from '../motor/conferencia.js';
import { textWidth, writePDF } from '../motor/pdf.js';
import type { Achado, Avaliacao, Folha, Poligono } from '../motor/tipos';
import type { Entrada } from './arquivos';
import { abertas, sistema, type Doc } from './documento';
import { TOPO } from '../motor/marca.js';
import { AZUL, cabecalho, esc, GELO, pacoteDocx, rodape, SITE, VERDE } from './papel';
import { AVISO_ZONAS, enquadrar, FONTE_ZONAS, textoZonas } from './zonas';

const F = Geo.fmt, ORDEM: Achado['sev'][] = ['Grave', 'Saneável', 'Verificar', 'Formal'];
/** Texto, ou número com a quantidade de casas (no Excel, sai como número). */
export type Celula = string | [number | null | undefined, number];
export interface Secao { titulo: string; aba: string; cab: string[]; larg: number[]; linhas: Celula[][]; vazio: string }
export interface Relatorio { titulo: string; imovel: string; sub: string; /** Quantidade por gravidade, na ordem de ORDEM. */ conta: number[]; campos: [string, string][]; resumo: string; secoes: Secao[]; notas: string[] }
export type Polys = { p: Poligono; res: Avaliacao }[];
const mostra = (c: Celula) => (typeof c === 'string' ? c : c[0] == null || !isFinite(c[0]) ? '' : F(c[0], c[1]).replace(/^-(?=[0.,]+$)/, ''));

/** Inconsistências da mais séria para a menos séria; observações não contam como inconsistência. */
export function separar(r: Avaliacao[]): { inc: Achado[]; obs: Achado[] } {
  const t = r.flatMap(x => x.findings), inc = t.filter(f => !f.info).sort((a, b) => ORDEM.indexOf(a.sev) - ORDEM.indexOf(b.sev)); return { inc, obs: t.filter(f => f.info) };
}
export function contagem(inc: Achado[]): string {
  if (!inc.length) return 'Nenhuma inconsistência identificada.'; if (inc.length === 1) return '1 inconsistência identificada (' + { Grave: 'grave', Saneável: 'saneável', Verificar: 'a verificar', Formal: 'formal' }[inc[0].sev] + ').'; const n = (s: Achado['sev']) => inc.filter(f => f.sev === s).length, nome: [Achado['sev'], string, string][] = [['Grave', 'grave', 'graves'], ['Saneável', 'saneável', 'saneáveis'], ['Verificar', 'a verificar', 'a verificar'], ['Formal', 'formal', 'formais']];
  return inc.length + ' inconsistências identificadas: ' + nome.filter(([s]) => n(s)).map(([s, a, b]) => n(s) + ' ' + (n(s) > 1 ? b : a)).join(', ') + '.';
}
/** Números em que as duas leituras do OCR divergem e que ninguém decidiu. */
export const duvidasAbertas = (d: Doc): string[][] => d.duvidas ?? abertas(d).map(({ v, q }) => [v.name, { e: 'E', n: 'N', az: 'Azimute', dist: 'Distância', name: 'Vértice', conf: 'Confrontante' }[q.campo], q.w.t, q.w.alt ?? 'sem segunda leitura']);

export function montarRelatorio(d: Doc, polys: Polys, quando = new Date()): Relatorio {
  const L = d.leitura!, x = d.dados, crs = sistema(d), v = L.review, { inc, obs } = separar(polys.map(q => q.res)), varios = polys.length > 1, dv = duvidasAbertas(d), ou = (s: string) => s.trim() || 'não informado';
  const med: Celula[][] = polys.flatMap(({ p, res }, k) => {
    const c = res.check, s = varios ? ', perímetro ' + (k + 1) : '', com = c?.rows.filter(r => r.status !== 'none') ?? [], ruim = com.filter(r => r.status === 'fail').length; if (!c) return [['Medidas' + s, '', '', '', 'Não calculadas']];
    const l = (t: string, doc: number | null, cal: number, u: string, tol: number): Celula[] => [t + s + ' (' + u + ')', doc ? [doc, 2] : 'não consta', [cal, 2], doc ? [cal - doc, 2] : '', !doc ? 'Sem dado no documento' : Math.abs(cal - doc) <= tol ? 'Confere' : 'Não confere'];
    return [l('Área', p.area, c.area, 'm²', c.tolArea + (p.areaRes || 0)), l('Perímetro', p.perimeter, c.perimeter, 'm', c.tolPer), ['Lados' + s, com.length ? [com.length, 0] : 'sem azimute e distância', [c.rows.length, 0], '', !com.length ? 'Sem dado no documento' : ruim ? ruim + ' de ' + com.length + ' não conferem' : 'Conferem']];
  });
  const secoes: Secao[] = [
    { titulo: 'Inconsistências identificadas', aba: 'Inconsistências', cab: ['Nº', 'Inconsistência', 'Fundamento', 'Gravidade', 'Providência sugerida'], larg: [4, 46, 22, 9, 26], linhas: inc.map((f, i) => [[i + 1, 0], f.what, f.basis, f.sev, f.action]), vazio: 'Nenhuma inconsistência identificada.' },
    { titulo: 'Documento e cálculo', aba: 'Documento e cálculo', cab: ['Item', 'No documento', 'Calculado', 'Diferença', 'Situação'], larg: [30, 20, 18, 16, 26], linhas: med, vazio: '' },
    ...(x.conferido ? [{ titulo: 'Dados do imóvel conferidos no documento', aba: 'Dados do imóvel', cab: ['Campo', 'Informação', 'Origem'], larg: [26, 56, 28], linhas: linhasConferidas(x), vazio: '' }] : []),
    ...(obs.length ? [{ titulo: 'Observações', aba: 'Observações', cab: ['Nº', 'Observação', 'Fundamento', 'Providência sugerida'], larg: [4, 52, 24, 27], linhas: obs.map((f, i): Celula[] => [[i + 1, 0], f.what, f.basis, f.action]), vazio: '' }] : []),
    ...(dv.length ? [{ titulo: 'Dúvidas da leitura por OCR', aba: 'Dúvidas do OCR', cab: ['Vértice', 'Campo', 'Lido', 'Segunda leitura'], larg: [16, 16, 24, 24], linhas: dv, vazio: '' }] : []),
    { titulo: 'Correções manuais', aba: 'Correções', cab: ['Data', 'Quem', 'Vértice', 'Campo', 'Valor lido', 'Valor corrigido', 'Origem'], larg: [16, 16, 12, 14, 18, 18, 24], linhas: v.log.map(l => [l.when, l.who || 'não informado', l.vertex, l.field, l.read, l.value, l.source]), vazio: 'Nenhum valor foi alterado.' },
    { titulo: 'Vértices e medidas', aba: 'Vértices', cab: [...(varios ? ['Per.'] : []), 'Vértice', 'E (m)', 'N (m)', 'Azimute doc.', 'Azimute calc.', 'Dist. doc. (m)', 'Dist. calc. (m)', 'Diferença (m)', 'Situação', 'Curva', 'Confrontante'], larg: [...(varios ? [4] : []), 9, 12, 13, 12, 12, 10, 10, 10, 13, 16, 24], vazio: '',
      linhas: polys.flatMap(({ p, res }, k) => p.vertices.map((q, j): Celula[] => { const r = res.check?.rows[j]; return [...(varios ? [[k + 1, 0] as Celula] : []), q.name, [q.e, 3], [q.n, 3], q.az == null ? '' : Geo.dms(q.az), r ? Geo.dms(r.az) : '', [q.dist, 3], [r?.dist, 3], [r?.dDist, 3], r ? { ok: 'Confere', fail: 'Não confere', none: 'Sem dados' }[r.status] : '', q.arco ? 'raio ' + F(q.arco.raio, 2) + ' m' + (q.arco.esq == null ? '' : q.arco.esq ? ', à esquerda' : ', à direita') + (r ? '; corda ' + F(r.corda, 3) + ' m' : '') : '', q.conf ?? '']; })) },
  ];
  return {
    titulo: 'RELATÓRIO DE INCONSISTÊNCIAS', imovel: x.imovel.trim() || d.titulo.trim() || 'Imóvel não informado', conta: ORDEM.map(s => inc.filter(f => f.sev === s).length), sub: (x.matricula.trim() ? 'Matrícula ' + x.matricula.trim().slice(0, 40) + ' · ' : '') + 'emitido em ' + quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
    campos: [['Documento', d.arquivo], ['Imóvel', ou(x.imovel)], ['Matrícula', ou(x.matricula)], ['Lote e quadra', [x.lote?.trim(), x.quadra?.trim() && '(Quadra ' + x.quadra.trim() + ')'].filter(Boolean).join(' ') || 'não informado'], ['Proprietário', ou(x.proprietario ?? '')], ['Município', ou(x.municipio)], ['Sistema de coordenadas', Geo.describe(crs)], ['Origem do sistema', Conf.crsOrigin(L, crs)],
      ['Zoneamento', polys.map(({ p, res }, k) => (varios ? 'Perímetro ' + (k + 1) + ': ' : '') + textoZonas(res.check ? enquadrar(p.vertices, crs) : null)).join('; ')], ['Leitura', v.table ? 'Tabela revisada com o documento' : v.comoEsta ? 'Gerado como está, sem revisão dos valores lidos com o original' : 'Ainda não revisada com o original'], ['Conferido por', v.who || 'não informado'], ['Data', quando.toLocaleString('pt-BR')]],
    resumo: contagem(inc) + ' ' + (v.log.length ? v.log.length + ' correção(ões) ou decisão(ões) manual(is), listada(s) abaixo.' : 'Nenhum valor foi alterado: os dados são os lidos no documento.') + (dv.length ? ' Há ' + dv.length + ' número(s) com dúvida de leitura; confira no original.' : ''),
    secoes, notas: ['Os arquivos gerados usam as coordenadas desta tabela. No memorial, azimutes e distâncias são os calculados por elas.', AVISO_ZONAS + ' Fonte: ' + FONTE_ZONAS + '.', Conf.NOTICE],
  };
}

/** O que as três saídas têm em comum. */
const TITULO = 'Relatório de inconsistências', PE = SITE.nome + ' · ' + SITE.url, CARTOES = ['Graves', 'Saneáveis', 'A verificar', 'Formais'], FICHA = ['Documento', 'Matrícula', 'Lote e quadra', 'Proprietário', 'Município', 'Conferido por', 'Sistema de coordenadas', 'Origem do sistema', 'Zoneamento', 'Leitura'];
const VERM = 'B3261E', AMAR = '7A5200', tomCartao = (i: number, n: number): [string, string] => (!n ? ['FFFFFF', '66736B'] : i === 0 ? ['FCEBE8', VERM] : i === 3 ? ['E8F3EC', VERDE] : ['FDF0CF', AMAR]);
const ficha = (r: Relatorio) => FICHA.map(k => r.campos.find(c => c[0] === k)!);
/** Cor da situação e da gravidade; vazio nas outras colunas. */
const tom = (cab: string, t: string) => (cab === 'Gravidade' ? (t === 'Grave' ? VERM : t === 'Formal' ? VERDE : AMAR) : cab !== 'Situação' ? '' : /^(Confere|Conferem)$/.test(t) ? VERDE : /não confere/i.test(t) ? VERM : '');

/* Word */
export function relatorioDocx(r: Relatorio): Entrada[] {
  const W = 15100, run = (t: string, o = '') => '<w:r>' + (o ? '<w:rPr>' + o + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>', par = (c: string, o = '') => '<w:p><w:pPr>' + o + '</w:pPr>' + c + '</w:p>', B = '<w:b/>', cor = (c: string) => '<w:color w:val="' + c + '"/>', sz = (n: number) => '<w:sz w:val="' + n + '"/>', fundo = (c: string) => '<w:shd w:val="clear" w:color="auto" w:fill="' + c + '"/>', esp = (a: number, b: number) => '<w:spacing w:before="' + a + '" w:after="' + b + '"/>';
  const tabela = (w: number[], linhas: string, borda = '', margem = '') => '<w:tbl><w:tblPr><w:tblW w:w="' + w.reduce((a, b) => a + b, 0) + '" w:type="dxa"/>' + borda + '<w:tblLayout w:type="fixed"/>' + margem + '</w:tblPr><w:tblGrid>' + w.map(x => '<w:gridCol w:w="' + x + '"/>').join('') + '</w:tblGrid>' + linhas + '</w:tbl>', cel = (w: number, c: string, o = '') => '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + o + '</w:tcPr>' + c + '</w:tc>', lin = (c: string, o = '') => '<w:tr><w:trPr><w:cantSplit/>' + o + '</w:trPr>' + c + '</w:tr>';
  const tab = (s: Secao) => { const soma = s.larg.reduce((a, b) => a + b, 0), w = s.larg.map(x => Math.round(x / soma * W)); return tabela(w, lin(s.cab.map((t, i) => cel(w[i], par(run(t, B + cor('FFFFFF') + sz(16)), esp(40, 40)), fundo(AZUL))).join(''), '<w:tblHeader/>') + s.linhas.map((l, j) => lin(l.map((c, i) => { const t = mostra(c), k = tom(s.cab[i], t); return cel(w[i], par(run(t, (k && B + cor(k)) + sz(17)), esp(40, 40)), j % 2 ? fundo(GELO) : ''); }).join(''))).join(''), '<w:tblBorders>' + ['bottom', 'insideH'].map(k => '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="CFD9D3"/>').join('') + '</w:tblBorders>'); };
  const f = ficha(r), F4 = [4400, 3500, 3600, 3600], dados = tabela(F4, [0, 4].map(k => lin(f.slice(k, k + 4).map(([a, b], i) => cel(F4[i], par(run(a, cor('526158') + sz(15)), esp(30, 0)) + par(run(b, B + sz(17)), esp(0, 50)))).join(''))).join(''), '', '<w:tblCellMar><w:left w:w="0" w:type="dxa"/></w:tblCellMar>');
  const C = [1550, 1550, 1550, 1550, W - 6200], lado = (c: string) => '<w:tcBorders>' + ['top', 'left', 'bottom', 'right'].map(k => '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="' + c + '"/>').join('') + '</w:tcBorders>', cartoes = tabela(C, lin(r.conta.map((n, i) => { const [bg, t] = tomCartao(i, n); return cel(C[i], par(run(String(n), B + cor(t) + sz(30)), esp(30, 0)) + par(run(CARTOES[i], cor(t) + sz(15)), esp(0, 40)), lado('DBE4DE') + fundo(bg)); }).join('') + cel(C[4], par(run(r.resumo, B + sz(18)), esp(40, 40) + '<w:ind w:left="160"/>'), '<w:vAlign w:val="center"/>')));
  return pacoteDocx(par(run(r.imovel, B + sz(30)), esp(0, 100)) + dados + par('', esp(0, 60)) + cartoes
    + r.secoes.map(s => par(run(s.titulo, B + cor(VERDE) + sz(23)), '<w:keepNext/>' + esp(260, 80)) + (s.linhas.length ? tab(s) : par(run(s.vazio, sz(18))))).join('') + par('', esp(80, 0)) + r.notas.map(t => par(run(t, cor('3C4A42') + sz(15)), '<w:keepLines/><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="1F8A67"/></w:pBdr>' + fundo(GELO) + '<w:spacing w:before="0" w:after="0" w:line="270" w:lineRule="auto"/><w:ind w:left="200"/>')).join(''),
  { deitado: true, largura: W, logo: TOPO, cab: cabecalho(W, TOPO, TITULO, r.sub), rod: rodape(W, PE) });
}

/* Excel */
const COL = (i: number): string => (i > 25 ? COL(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
export function relatorioXlsx(r: Relatorio): Entrada[] {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const txt = (ref: string, s: string, st: number) => '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><t xml:space="preserve">' + esc(s) + '</t></is></c>', cel = (ref: string, c: Celula) => (typeof c === 'string' ? txt(ref, c, 2) : c[0] == null || !isFinite(c[0]) ? '<c r="' + ref + '" s="2"/>' : '<c r="' + ref + '" s="' + (c[1] === 0 ? 5 : c[1] === 2 ? 3 : 4) + '"><v>' + +c[0].toFixed(6) + '</v></c>');
  const cols = (l: number[]) => '<cols>' + l.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>', pag = '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>', cabo = '<worksheet ' + NS + '><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
  const resumo = [r.campos.map(([a, b]) => [a, b]), [['Resumo', r.resumo]], r.notas.map((t, i) => [i ? '' : 'Notas', t])].flat(), n1 = resumo.map(([a, b], i) => '<row r="' + (i + 3) + '">' + txt('A' + (i + 3), a, 1) + txt('B' + (i + 3), b, 2) + '</row>').join('');
  const abas = [{ nome: 'Resumo', xml: cabo + cols([26, 110]) + '<sheetData><row r="1">' + txt('A1', r.titulo, 6) + '</row><row r="2">' + txt('A2', PE, 8) + '</row>' + n1 + '</sheetData>' + pag + '</worksheet>' },
    ...r.secoes.map(s => { const fim = COL(s.cab.length - 1), L = s.linhas.length ? s.linhas : [[s.vazio]]; return { nome: s.aba, xml: cabo + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + cols(s.larg.map(w => Math.max(7, w * 1.35))) + '<sheetData><row r="1">' + s.cab.map((t, i) => txt(COL(i) + 1, t, 7)).join('') + '</row>' + L.map((l, j) => '<row r="' + (j + 2) + '">' + l.map((c, i) => cel(COL(i) + (j + 2), c)).join('') + '</row>').join('') + '</sheetData>' + (s.linhas.length ? '<autoFilter ref="A1:' + fim + (s.linhas.length + 1) + '"/>' : '') + pag + '</worksheet>' }; })];
  const borda = '<border><left/><right/><top/><bottom/><diagonal/></border><border>' + ['left', 'right', 'top', 'bottom'].map(k => '<' + k + ' style="thin"><color rgb="FFBBBBBB"/></' + k + '>').join('') + '<diagonal/></border>', xf = (n: number, f: number, p: number, h = '') => '<xf numFmtId="' + n + '" fontId="' + f + '" fillId="' + p + '" borderId="' + (f === 2 || f === 4 ? 0 : 1) + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"' + h + '/></xf>', q = ' wrapText="1"';
  return [
    { name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml"/>' + abas.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + CT + 'worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + RT + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: X + '<workbook ' + NS + ' xmlns:r="' + RT + '"><sheets>' + abas.map((a, i) => '<sheet name="' + esc(a.nome) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + abas.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + RT + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (abas.length + 1) + '" Type="' + RT + '/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: X + '<styleSheet ' + NS + '><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000"/></numFmts><fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FF' + AZUL + '"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF526158"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F3EC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF' + AZUL + '"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2">' + borda + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' + xf(0, 1, 2, q) + xf(0, 0, 0, q) + xf(4, 0, 0) + xf(164, 0, 0) + xf(1, 0, 0) + xf(0, 2, 0) + xf(0, 3, 3, q) + xf(0, 4, 0) + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    ...abas.map((a, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: X + a.xml })),
  ];
}

/* PDF: A4 deitado, com o cabeçalho das tabelas repetido em cada página */
export function quebrar(s: string, h: number, w: number, b = false): string[] {
  const out: string[] = []; let l = '';
  for (let p of s.split(/\s+/)) {
    if (l && textWidth(l + ' ' + p, h, b) <= w) { l += ' ' + p; continue; } if (l) out.push(l); l = '';
    while (textWidth(p, h, b) > w && p.length > 1) { let n = p.length - 1; while (n > 1 && textWidth(p.slice(0, n), h, b) > w) n--; out.push(p.slice(0, n)); p = p.slice(n); } l = p;
  }
  if (l) out.push(l); return out.length ? out : [''];
}
export function relatorioPdf(r: Relatorio): Uint8Array<ArrayBuffer> {
  const W = 297, H = 210, M = 12, U = W - 2 * M, PISO = 14.5, SUAVE = '526158', TINTA = '16231c', folhas: Folha[] = []; let S!: Folha, y = 0;
  const texto = (x: number, yy: number, s: string, h: number, color = TINTA, b = false, ha = 0) => { if (s) S.items.push({ t: 'text', layer: 'FOLHA', x, y: yy, s, h, rot: 0, ha, va: 0, color, b }); }, caixa = (x: number, topo: number, w: number, h: number, fundo: string) => S.items.push({ t: 'poly', layer: 'FOLHA', fundo, pts: [[x, topo], [x + w, topo], [x + w, topo - h], [x, topo - h]] }), risco = (yy: number, x = M, w = U) => S.items.push({ t: 'line', layer: 'FOLHA', x1: x, y1: yy, x2: x + w, y2: yy, color: 'cfd9d3', w: 0.15 });
  const nova = () => {
    S = { w: W, h: H, items: [], ox: 0, oy: 0, m: 1 }; folhas.push(S); const lh = 14, a = H - 9;
    S.items.push({ t: 'img', layer: 'FOLHA', x: M, y: a - lh, lw: lh * TOPO.w / TOPO.h, lh }); texto(W - M, a - 6.4, TITULO, 3, AZUL, true, 2); texto(W - M, a - 10.8, r.sub, 2, SUAVE, false, 2); caixa(M, a - lh - 2, U, 0.9, AZUL); caixa(M, a - lh - 2, U * .28, 0.9, '1f8a67'); y = a - lh - 5;
  };
  const paragrafo = (s: string, h: number, cor?: string, b = false) => quebrar(s, h, U, b).forEach(t => { if (y - h * 1.9 < PISO) nova(); y -= h * 1.9; texto(M, y, t, h, cor, b); });
  const tabela = (s: Secao, h = 1.8) => {
    const soma = s.larg.reduce((a, b) => a + b, 0), w = s.larg.map(x => x / soma * U), P = h * 1.95, F_ = 1.4;
    const por = (cs: string[], j: number) => { // j < 0: cabeçalho
      const cab = j < 0, ton = cs.map((c, i) => (cab ? 'ffffff' : tom(s.cab[i], c))), q = cs.map((c, i) => quebrar(c, h, w[i] - 3, !!ton[i])), n = Math.max(...q.map(c => c.length)); let k = 0;
      while (k < n) {
        const cabe = Math.floor((y - PISO - F_) / P); if (cabe < Math.min(n - k, 6)) { nova(); if (!cab) por(s.cab, -1); continue; } // linha inteira na página sempre que couber
        const m = Math.min(cabe, n - k), alt = m * P + F_; let x = M; if (cab || j % 2) caixa(M, y, U, alt, cab ? AZUL : GELO);
        q.forEach((c, i) => { c.slice(k, k + m).forEach((t, l) => texto(x + 1.5, y - F_ / 2 - (l + 1) * P + (P - h) / 2, t, h, ton[i] || undefined, !!ton[i])); x += w[i]; }); y -= alt; if (!cab) risco(y); k += m;
      }
    };
    if (y - PISO < 5 * P) nova(); por(s.cab, -1); s.linhas.forEach((l, j) => por(l.map(mostra), j));
  };
  nova(); paragrafo(r.imovel, 3.6, undefined, true); y -= 3;
  const f = ficha(r), C = [80, 62, 66, U - 208]; // quatro colunas; valor comprido quebra dentro da sua
  for (const k of [0, 4]) { const q = f.slice(k, k + 4).map(([, v], i) => quebrar(v, 2, C[i] - 4, true)), n = Math.max(...q.map(c => c.length)); let x = M; if (y - 5 - n * 3.8 < PISO) nova(); f.slice(k, k + 4).forEach(([a], i) => { texto(x, y - 2, a, 1.7, SUAVE); q[i].forEach((t, l) => { if (y - 6 - l * 3.8 > PISO) texto(x, y - 6 - l * 3.8, t, 2, undefined, true); }); x += C[i]; }); y -= 5 + n * 3.8; }
  const linhas = quebrar(r.resumo, 2.2, U - 122, true), alt = Math.max(14, linhas.length * 4.2 + 3); if (y - alt < PISO) nova(); y -= 1;
  r.conta.forEach((n, i) => { const [bg, t] = tomCartao(i, n), x = M + i * 29; caixa(x, y, 26, 14, 'dbe4de'); caixa(x + .25, y - .25, 25.5, 13.5, bg); texto(x + 3, y - 7, String(n), 3.8, t, true); texto(x + 3, y - 11.6, CARTOES[i], 1.8, t); });
  linhas.forEach((t, l) => texto(M + 121, y - (alt - linhas.length * 4.2) / 2 - l * 4.2 - 3, t, 2.2, undefined, true)); y -= alt;
  r.secoes.forEach(s => { if (y < PISO + 26) nova(); y -= 3; paragrafo(s.titulo, 2.6, VERDE, true); y -= 2; if (s.linhas.length) tabela(s); else paragrafo(s.vazio, 2, SUAVE); });
  y -= 5; r.notas.forEach(t => quebrar(t, 1.7, U - 6).forEach(l => { if (y - 3.6 < PISO) nova(); caixa(M, y, U, 3.65, GELO); caixa(M, y, 1, 3.65, '1f8a67'); texto(M + 4, y - 2.7, l, 1.7, '3c4a42'); y -= 3.6; }));
  folhas.forEach((g, i) => { S = g; risco(12.4); texto(M, 8.4, PE, 1.7, SUAVE); texto(W - M, 8.4, 'Página ' + (i + 1) + ' de ' + folhas.length, 1.7, SUAVE, false, 2); });
  return writePDF(folhas, {}, r.titulo + ' - ' + r.campos[0][1], TOPO);
}

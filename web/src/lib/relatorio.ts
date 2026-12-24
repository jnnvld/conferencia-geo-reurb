/* Relatório de inconsistências: um só conteúdo para a tela, Word, Excel e PDF. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Conf } from '../motor/conferencia.js';
import { textWidth, writePDF } from '../motor/pdf.js';
import type { Achado, Avaliacao, Folha, Poligono } from '../motor/tipos';
import type { Entrada } from './arquivos';
import { abertas, sistema, type Doc } from './documento';
import { esc, pacoteDocx } from './memorial';
import { AVISO_ZONAS, enquadrar, FONTE_ZONAS, textoZonas } from './zonas';

const F = Geo.fmt, ORDEM: Achado['sev'][] = ['Grave', 'Saneável', 'Verificar', 'Formal'];
/** Texto, ou número com a quantidade de casas (no Excel, sai como número). */
export type Celula = string | [number | null | undefined, number];
export interface Secao { titulo: string; aba: string; cab: string[]; larg: number[]; linhas: Celula[][]; vazio: string }
export interface Relatorio { titulo: string; campos: [string, string][]; resumo: string; secoes: Secao[]; notas: string[] }
export type Polys = { p: Poligono; res: Avaliacao }[];
const mostra = (c: Celula) => (typeof c === 'string' ? c : c[0] == null || !isFinite(c[0]) ? '' : F(c[0], c[1]));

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
    ...(obs.length ? [{ titulo: 'Observações', aba: 'Observações', cab: ['Nº', 'Observação', 'Fundamento', 'Providência sugerida'], larg: [4, 52, 24, 27], linhas: obs.map((f, i): Celula[] => [[i + 1, 0], f.what, f.basis, f.action]), vazio: '' }] : []),
    ...(dv.length ? [{ titulo: 'Dúvidas da leitura por OCR', aba: 'Dúvidas do OCR', cab: ['Vértice', 'Campo', 'Lido', 'Segunda leitura'], larg: [16, 16, 24, 24], linhas: dv, vazio: '' }] : []),
    { titulo: 'Correções manuais', aba: 'Correções', cab: ['Data', 'Quem', 'Vértice', 'Campo', 'Valor lido', 'Valor corrigido', 'Origem'], larg: [16, 16, 12, 14, 18, 18, 24], linhas: v.log.map(l => [l.when, l.who || 'não informado', l.vertex, l.field, l.read, l.value, l.source]), vazio: 'Nenhum valor foi alterado.' },
    { titulo: 'Vértices e medidas', aba: 'Vértices', cab: [...(varios ? ['Per.'] : []), 'Vértice', 'E (m)', 'N (m)', 'Azimute doc.', 'Azimute calc.', 'Dist. doc. (m)', 'Dist. calc. (m)', 'Diferença (m)', 'Situação', 'Curva', 'Confrontante'], larg: [...(varios ? [4] : []), 9, 12, 13, 12, 12, 10, 10, 10, 11, 18, 24], vazio: '',
      linhas: polys.flatMap(({ p, res }, k) => p.vertices.map((q, j): Celula[] => { const r = res.check?.rows[j]; return [...(varios ? [[k + 1, 0] as Celula] : []), q.name, [q.e, 3], [q.n, 3], q.az == null ? '' : Geo.dms(q.az), r ? Geo.dms(r.az) : '', [q.dist, 3], [r?.dist, 3], [r?.dDist, 3], r ? { ok: 'Confere', fail: 'Não confere', none: 'Sem dados' }[r.status] : '', q.arco ? 'raio ' + F(q.arco.raio, 2) + ' m' + (q.arco.esq == null ? '' : q.arco.esq ? ', à esquerda' : ', à direita') + (r ? '; corda ' + F(r.corda, 3) + ' m' : '') : '', q.conf ?? '']; })) },
  ];
  return {
    titulo: 'RELATÓRIO DE INCONSISTÊNCIAS',
    campos: [['Documento', d.arquivo], ['Imóvel', ou(x.imovel)], ['Matrícula', ou(x.matricula)], ['Município', ou(x.municipio)], ['Sistema de coordenadas', Geo.describe(crs)], ['Origem do sistema', Conf.crsOrigin(L, crs)],
      ['Zoneamento', polys.map(({ p, res }, k) => (varios ? 'Perímetro ' + (k + 1) + ': ' : '') + textoZonas(res.check ? enquadrar(p.vertices, crs) : null)).join('; ')], ['Leitura', v.table ? 'Tabela revisada com o documento' : v.comoEsta ? 'Gerado como está, sem revisão dos valores lidos com o original' : 'Ainda não revisada com o original'], ['Conferido por', v.who || 'não informado'], ['Data', quando.toLocaleString('pt-BR')]],
    resumo: contagem(inc) + ' ' + (v.log.length ? v.log.length + ' correção(ões) ou decisão(ões) manual(is), listada(s) abaixo.' : 'Nenhum valor foi alterado: os dados são os lidos no documento.') + (dv.length ? ' Há ' + dv.length + ' número(s) com dúvida de leitura; confira no original.' : ''),
    secoes, notas: ['Os arquivos gerados usam as coordenadas desta tabela. No memorial, azimutes e distâncias são os calculados por elas.', AVISO_ZONAS + ' Fonte: ' + FONTE_ZONAS + '.', Conf.NOTICE],
  };
}

/* Word */
export function relatorioDocx(r: Relatorio): Entrada[] {
  const W = 15100, run = (t: string, o = '') => '<w:r>' + (o ? '<w:rPr>' + o + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(t) + '</w:t></w:r>', par = (c: string, o = '') => '<w:p><w:pPr>' + o + '</w:pPr>' + c + '</w:p>', B = '<w:b/>', P = '<w:sz w:val="17"/>';
  const borda = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="999999"/>').join('') + '</w:tblBorders>';
  const tab = (larg: number[], cab: string[] | null, linhas: string[][], neg = false) => {
    const s = larg.reduce((a, b) => a + b, 0), w = larg.map(x => Math.round(x / s * W)), cel = (t: string, i: number, h: boolean) => '<w:tc><w:tcPr><w:tcW w:w="' + w[i] + '" w:type="dxa"/>' + (h ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EFE6"/>' : '') + '</w:tcPr>' + par(run(t, (h || (neg && !i) ? B : '') + P), '<w:spacing w:before="30" w:after="30"/>') + '</w:tc>';
    return '<w:tbl><w:tblPr><w:tblW w:w="' + W + '" w:type="dxa"/>' + borda + '<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>' + w.map(x => '<w:gridCol w:w="' + x + '"/>').join('') + '</w:tblGrid>' + (cab ? '<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>' + cab.map((t, i) => cel(t, i, true)).join('') + '</w:tr>' : '') + linhas.map(l => '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + l.map((t, i) => cel(t, i, false)).join('') + '</w:tr>').join('') + '</w:tbl>';
  };
  return pacoteDocx(par(run(r.titulo, B + '<w:sz w:val="30"/>'), '<w:spacing w:after="160"/>') + tab([22, 78], null, r.campos, true) + par(run(r.resumo, B), '<w:spacing w:before="200" w:after="120"/>')
    + r.secoes.map(s => par(run(s.titulo, B + '<w:sz w:val="24"/>'), '<w:keepNext/><w:spacing w:before="260" w:after="80"/>') + (s.linhas.length ? tab(s.larg, s.cab, s.linhas.map(l => l.map(mostra))) : par(run(s.vazio)))).join('') + par('', '<w:spacing w:before="160"/>') + r.notas.map(t => par(run(t, '<w:sz w:val="16"/>'), '<w:spacing w:after="20"/>')).join(''), true);
}

/* Excel */
const COL = (i: number): string => (i > 25 ? COL(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
export function relatorioXlsx(r: Relatorio): Entrada[] {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const txt = (ref: string, s: string, st: number) => '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><t xml:space="preserve">' + esc(s) + '</t></is></c>', cel = (ref: string, c: Celula) => (typeof c === 'string' ? txt(ref, c, 2) : c[0] == null || !isFinite(c[0]) ? '<c r="' + ref + '" s="2"/>' : '<c r="' + ref + '" s="' + (c[1] === 0 ? 5 : c[1] === 2 ? 3 : 4) + '"><v>' + +c[0].toFixed(6) + '</v></c>');
  const cols = (l: number[]) => '<cols>' + l.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>', pag = '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>', cabo = '<worksheet ' + NS + '><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
  const resumo = [r.campos.map(([a, b]) => [a, b]), [['Resumo', r.resumo]], r.notas.map((t, i) => [i ? '' : 'Notas', t])].flat(), n1 = resumo.map(([a, b], i) => '<row r="' + (i + 3) + '">' + txt('A' + (i + 3), a, 1) + txt('B' + (i + 3), b, 2) + '</row>').join('');
  const abas = [{ nome: 'Resumo', xml: cabo + cols([26, 110]) + '<sheetData><row r="1">' + txt('A1', r.titulo, 6) + '</row>' + n1 + '</sheetData>' + pag + '</worksheet>' },
    ...r.secoes.map(s => { const fim = COL(s.cab.length - 1), L = s.linhas.length ? s.linhas : [[s.vazio]]; return { nome: s.aba, xml: cabo + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + cols(s.larg.map(w => Math.max(7, w * 1.35))) + '<sheetData><row r="1">' + s.cab.map((t, i) => txt(COL(i) + 1, t, 1)).join('') + '</row>' + L.map((l, j) => '<row r="' + (j + 2) + '">' + l.map((c, i) => cel(COL(i) + (j + 2), c)).join('') + '</row>').join('') + '</sheetData>' + (s.linhas.length ? '<autoFilter ref="A1:' + fim + (s.linhas.length + 1) + '"/>' : '') + pag + '</worksheet>' }; })];
  const borda = '<border><left/><right/><top/><bottom/><diagonal/></border><border>' + ['left', 'right', 'top', 'bottom'].map(k => '<' + k + ' style="thin"><color rgb="FFBBBBBB"/></' + k + '>').join('') + '<diagonal/></border>', xf = (n: number, f: number, p: number, h = '') => '<xf numFmtId="' + n + '" fontId="' + f + '" fillId="' + p + '" borderId="' + (f === 2 ? 0 : 1) + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"' + h + '/></xf>', q = ' wrapText="1"';
  return [
    { name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml"/>' + abas.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + CT + 'worksheet+xml"/>').join('') + '</Types>' },
    { name: '_rels/.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + RT + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: X + '<workbook ' + NS + ' xmlns:r="' + RT + '"><sheets>' + abas.map((a, i) => '<sheet name="' + esc(a.nome) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + abas.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + RT + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (abas.length + 1) + '" Type="' + RT + '/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: X + '<styleSheet ' + NS + '><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFE6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2">' + borda + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' + xf(0, 1, 2, q) + xf(0, 0, 0, q) + xf(4, 0, 0) + xf(164, 0, 0) + xf(1, 0, 0) + xf(0, 2, 0) + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    ...abas.map((a, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: X + a.xml })),
  ];
}

/* PDF: A4 deitado, com o cabeçalho das tabelas repetido em cada página */
function quebrar(s: string, h: number, w: number): string[] {
  const out: string[] = []; let l = '';
  for (let p of s.split(/\s+/)) {
    if (l && textWidth(l + ' ' + p, h) <= w) { l += ' ' + p; continue; } if (l) out.push(l); l = '';
    while (textWidth(p, h) > w && p.length > 1) { let n = p.length - 1; while (n > 1 && textWidth(p.slice(0, n), h) > w) n--; out.push(p.slice(0, n)); p = p.slice(n); } l = p;
  }
  if (l) out.push(l); return out.length ? out : [''];
}
export function relatorioPdf(r: Relatorio): Uint8Array<ArrayBuffer> {
  const W = 297, H = 210, M = 12, U = W - 2 * M, CINZA = 'a9a9a0', folhas: Folha[] = []; let S!: Folha, y = 0;
  const nova = () => { S = { w: W, h: H, items: [], ox: 0, oy: 0, m: 1 }; folhas.push(S); y = H - M; }, linha = (x1: number, y1: number, x2: number, y2: number) => S.items.push({ t: 'line', layer: 'FOLHA', x1, y1, x2, y2, color: CINZA, w: 0.12 }), texto = (x: number, yy: number, s: string, h: number, color = '1f2a1c', ha = 0) => { if (s) S.items.push({ t: 'text', layer: 'FOLHA', x, y: yy, s, h, rot: 0, ha, va: 0, color }); };
  const paragrafo = (s: string, h: number, cor?: string) => quebrar(s, h, U).forEach(t => { if (y - h * 1.9 < M + 5) nova(); y -= h * 1.9; texto(M, y, t, h, cor); });
  const tabela = (larg: number[], cab: string[] | null, linhas: string[][], h = 1.75) => {
    const soma = larg.reduce((a, b) => a + b, 0), w = larg.map(x => x / soma * U), P = h * 1.95, fundo = M + 5;
    const por = (cs: string[], cor?: string) => {
      const q = cs.map((c, i) => quebrar(c, h, w[i] - 2.4)), n = Math.max(...q.map(c => c.length)); let k = 0;
      while (k < n) {
        const cabe = Math.floor((y - fundo - 1.6) / P); if (cabe < Math.min(n - k, 6)) { nova(); if (cab && cs !== cab) por(cab, '3c5a35'); continue; } // linha inteira na página sempre que couber
        const m = Math.min(cabe, n - k), alt = m * P + 1.6; let x = M; linha(M, y, M + U, y);
        q.forEach((c, i) => { c.slice(k, k + m).forEach((t, j) => texto(x + 1.2, y - 0.7 - (j + 1) * P + (P - h) / 2, t, h, cor)); linha(x, y, x, y - alt); x += w[i]; }); linha(M + U, y, M + U, y - alt); y -= alt; linha(M, y, M + U, y); k += m;
      }
    };
    if (cab) { if (y - fundo < 5 * P) nova(); por(cab, '3c5a35'); } linhas.forEach(l => por(l));
  };
  nova(); paragrafo(r.titulo, 3.6); y -= 3; tabela([20, 80], null, r.campos, 1.9); y -= 3; paragrafo(r.resumo, 2.2);
  r.secoes.forEach(s => { if (y < M + 28) nova(); y -= 5; paragrafo(s.titulo, 2.6, '3c5a35'); y -= 2; if (s.linhas.length) tabela(s.larg, s.cab, s.linhas.map(l => l.map(mostra))); else paragrafo(s.vazio, 1.9); });
  y -= 4; r.notas.forEach(t => paragrafo(t, 1.6, '55604f'));
  folhas.forEach((f, i) => { S = f; texto(M, M - 3, r.campos[0][1].slice(0, 110), 1.5, '6a7264'); texto(W - M, M - 3, 'Página ' + (i + 1) + ' de ' + folhas.length, 1.5, '6a7264', 2); });
  return writePDF(folhas, {}, r.titulo + ' - ' + r.campos[0][1]);
}

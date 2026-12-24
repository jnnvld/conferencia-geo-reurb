/* Texto de documentos do Word e tabelas do Excel e do LibreOffice (DOCX, XLSX, ODT, ODS), sem interface. */
import { Parser } from '../motor/parser.js';
import { parseXml, type No } from '../motor/xml.js';
import { abrirZip, decodificar, type NoZip } from './arquivos';
export const ehEscritorio = (n: string) => /\.(docx|docm|xlsx|xlsm|odt|ods|doc|xls|rtf)$/i.test(n);
const filhos = (e: No, n: string) => e.children.filter(c => c.name === n), todos = (e: No, n: string, o: No[] = []): No[] => { e.children.forEach(c => { if (c.name === n) o.push(c); todos(c, n, o); }); return o; };
/** Três casas depois da vírgula seriam lidas como milhar em números pequenos; o zero a mais desfaz a dúvida. */
const numero = (s: string) => { const x = Number(s); if (s.trim() === '' || !isFinite(x)) return s; const [a, b] = String(+x.toFixed(9)).split('.'); return b ? a + ',' + b + (b.length === 3 ? '0' : '') : a; };
const plano = (e: No): string => e.nos.map(c => (typeof c === 'string' ? c : plano(c))).join('');
const celula = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); return /[;"]/.test(t) ? '"' + t.replace(/"/g, "''") + '"' : t; };

async function abrir(z: NoZip[], nome: string): Promise<No | null> { const f = z.find(x => x.name === nome); return f ? parseXml(decodificar(await f.ler())) : null; }

function docx(r: No): string {
  const texto = (e: No): string => e.children.map(c => (c.name === 't' ? c.text : c.name === 'tab' ? '\t' : c.name === 'br' || c.name === 'cr' ? '\n' : c.name === 'noBreakHyphen' ? '-' : c.name === 'sym' && /F0?B0/i.test(c.attrs.char ?? '') ? '°' : /^(del|moveFrom|instrText|delText|rPr|pPr|Fallback)$/.test(c.name) ? '' : c.name === 'tbl' ? tabela(c) : texto(c))).join('');
  const tabela = (t: No): string => '\n' + filhos(t, 'tr').map(l => filhos(l, 'tc').map(c => celula(filhos(c, 'p').map(texto).join(' '))).join(';')).join('\n') + '\n';
  const corpo = (e: No): string => e.children.map(c => (c.name === 'p' ? texto(c) + '\n' : c.name === 'tbl' ? tabela(c) : /^(sdt|sdtContent|ins)$/.test(c.name) ? corpo(c) : '')).join('');
  return corpo(r.children.find(c => c.name === 'body') ?? r);
}
function odt(r: No): string {
  const texto = (e: No): string => e.nos.map(c => (typeof c === 'string' ? c.replace(/\s+/g, ' ') : c.name === 's' ? ' '.repeat(+c.attrs.c || 1) : c.name === 'tab' ? '\t' : c.name === 'line-break' ? '\n' : /^(annotation|note)$/.test(c.name) ? '' : texto(c))).join('');
  const corpo = (e: No): string => e.children.map(c => (/^(p|h)$/.test(c.name) ? texto(c) + '\n' : c.name === 'table' ? folhaOds(c).map(l => l.map(celula).join(';')).join('\n') + '\n' : /^(section|list|list-item|text-box|frame)$/.test(c.name) ? corpo(c) : '')).join('');
  return corpo(todos(r, 'text')[0] ?? r);
}
function folhaOds(t: No): string[][] {
  const out: string[][] = [], linhas = [...filhos(t, 'table-header-rows').flatMap(h => filhos(h, 'table-row')), ...t.children.flatMap(c => (c.name === 'table-row' ? [c] : c.name === 'table-row-group' || c.name === 'table-rows' ? todos(c, 'table-row') : []))];
  linhas.forEach(l => { const cs: string[] = []; l.children.forEach(c => { if (!/^(covered-)?table-cell$/.test(c.name)) return; const v = c.attrs['value-type'] === 'float' && c.attrs.value != null ? numero(c.attrs.value) : filhos(c, 'p').map(plano).join(' '), n = Math.min(+c.attrs['number-columns-repeated'] || 1, 200); for (let i = 0; i < n; i++) cs.push(v); }); while (cs.length && !cs[cs.length - 1]) cs.pop(); if (cs.length) out.push(cs); });
  return out;
}
async function xlsx(z: NoZip[]): Promise<{ nome: string; l: string[][] }[]> {
  const wb = await abrir(z, 'xl/workbook.xml'), rel = await abrir(z, 'xl/_rels/workbook.xml.rels'), ss = await abrir(z, 'xl/sharedStrings.xml'); if (!wb) throw new Error('A planilha está incompleta ou protegida por senha.');
  const S = ss ? filhos(ss, 'si').map(e => todos(e, 't').map(t => t.text).join('')) : [], out: { nome: string; l: string[][] }[] = [];
  for (const s of todos(wb, 'sheet')) {
    if (s.attrs.state && s.attrs.state !== 'visible') continue; const alvo = rel && filhos(rel, 'Relationship').find(r => r.attrs.Id === s.attrs.id)?.attrs.Target; if (!alvo) continue;
    const f = await abrir(z, alvo.startsWith('/') ? alvo.slice(1) : 'xl/' + alvo); if (!f) continue; const l: string[][] = [];
    todos(f, 'row').forEach(r => { const cs: string[] = []; filhos(r, 'c').forEach((c, k) => { const ref = /^[A-Z]+/.exec(c.attrs.r ?? '')?.[0], i = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : k, v = filhos(c, 'v')[0]?.text ?? ''; while (cs.length < i) cs.push(''); cs[i] = c.attrs.t === 's' ? S[+v] ?? '' : c.attrs.t === 'inlineStr' ? todos(c, 't').map(t => t.text).join('') : c.attrs.t === 'str' || c.attrs.t === 'e' ? (c.attrs.t === 'e' ? '' : v) : numero(v); }); if (cs.some(Boolean)) l.push(cs); });
    out.push({ nome: s.attrs.name ?? '', l });
  }
  return out;
}
/** Planilha -> texto com ";". Se várias abas têm tabela de vértices com o mesmo cabeçalho, cada uma vira um perímetro. */
function planilha(abas: { nome: string; l: string[][] }[]): string {
  const cab = (l: string[][]) => l.slice(0, 40).findIndex(r => { const k = r.map(c => Parser.coluna(c)); return (k.includes('e') && k.includes('n')) || (k.includes('lat') && k.includes('lon')); }), T = abas.map(a => ({ ...a, h: cab(a.l) })), boas = T.filter(a => a.h >= 0 && a.l.length - a.h > 3), txt = (l: string[][]) => l.map(r => r.map(celula).join(';')).join('\n');
  if (!boas.length) { if (!abas.some(a => a.l.length)) throw new Error('A planilha está vazia.'); return abas.map(a => txt(a.l)).join('\n'); }
  const antes = T.filter(a => a.h < 0).map(a => a.l.map(r => r.map(celula).filter(Boolean).join(' ')).join('\n')).join('\n'), chave = (a: { l: string[][]; h: number }) => a.l[a.h].map(c => c.trim().toLowerCase()).join('|'), A = boas[0], iguais = boas.filter(b => chave(b) === chave(A)), topo = antes ? antes.split('\n').slice(0, 25).join('\n') + '\n' : '';
  const resto = boas.length - iguais.length, obs = resto ? 'Observação: ' + resto + ' aba(s) com outro cabeçalho não foram lidas.\n' : '';
  if (iguais.length === 1) return topo + obs + txt(A.l);
  return topo + obs + txt(A.l.slice(0, A.h)) + (A.h ? '\n' : '') + txt([['Perímetro', ...A.l[A.h]], ...iguais.flatMap(b => b.l.slice(b.h + 1).map(r => [b.nome, ...r]))]);
}
export async function lerEscritorio(f: File): Promise<string> {
  const b = await f.arrayBuffer(), u = new Uint8Array(b), ext = /\.([^.]+)$/.exec(f.name)?.[1].toLowerCase() ?? '';
  if (ext === 'rtf') throw new Error('O formato RTF não é lido. Abra no Word e salve como DOCX ou PDF.');
  if (u[0] === 0xd0 && u[1] === 0xcf) throw new Error(/x$|m$/.test(ext) ? 'O arquivo ' + f.name + ' está protegido por senha. Envie uma cópia sem senha.' : 'O arquivo ' + f.name + ' é do formato antigo do Office. Abra e salve como ' + (ext === 'xls' ? 'XLSX' : 'DOCX') + '.');
  if (u[0] !== 0x50) { const t = decodificar(b); if (/^\s*<\?xml[\s\S]{0,400}(Excel\.Sheet|urn:schemas-microsoft-com:office:spreadsheet)/.test(t)) return excel2003(parseXml(t)); throw new Error('O conteúdo de ' + f.name + ' não corresponde à extensão do arquivo.'); }
  const z = abrirZip(b); if (z.some(x => x.name === 'word/document.xml')) return docx((await abrir(z, 'word/document.xml'))!); if (z.some(x => x.name === 'xl/workbook.xml')) return planilha(await xlsx(z));
  const c = await abrir(z, 'content.xml'); if (!c) throw new Error('O conteúdo de ' + f.name + ' não foi reconhecido.'); const s = todos(c, 'spreadsheet')[0]; return s ? planilha(filhos(s, 'table').map(t => ({ nome: t.attrs.name ?? '', l: folhaOds(t) }))) : odt(c);
}
export const ehExcel2003 = (r: No) => r.name === 'Workbook';
export const excel2003 = (r: No) => planilha(filhos(r, 'Worksheet').map(w => ({ nome: w.attrs.Name ?? '', l: todos(w, 'Row').map(l => { const cs: string[] = []; filhos(l, 'Cell').forEach(c => { const i = +c.attrs.Index || 0; while (i && cs.length < i - 1) cs.push(''); const d = filhos(c, 'Data')[0]; cs.push(d?.attrs.Type === 'Number' ? numero(d.text) : d?.text ?? ''); }); return cs; }).filter(l => l.some(Boolean)) })));

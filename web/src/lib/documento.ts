/* Um documento em conferência: leitura, correções registradas e travas de exportação. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Parser } from '../motor/parser.js';
import { Cad, type OpcoesCena } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { montarPlanta, type DadosPlanta } from '../motor/planta.js';
import { deslocar, divergente, duvidosa, temNumero, type Palavra } from './duvidas';
import type { FolhaLida } from './achar';
import type { Ficha } from './imovel';
import type { Analise } from './ocorrencias';
import type { Outra } from './paginas';
import type { Ajuste, Avaliacao, Crs, Leitura, Poligono, Vertice } from '../motor/tipos';

export interface Config { mode: string; tolD: string; tolA: string; grid: string; gridStep: string; scale: string; geo: boolean; labels: boolean; /** Azimutes dentro do desenho; na tabela eles saem sempre. */ azimutes: boolean; conf: boolean; /** Identificação do imóvel no centro do desenho. */ ident: boolean; table: boolean; quem: string; folha: string; plantaEscala: string; /** Formato do relatório que acompanha os arquivos; vazio não baixa. */ junto: string }
export const CONFIG: Config = { mode: 'auto', tolD: '0,01', tolA: '', grid: 'cross', gridStep: '', scale: '', geo: false, labels: true, azimutes: false, conf: true, ident: true, table: true, quem: '', folha: 'A3', plantaEscala: '', junto: 'relpdf' };
export interface Doc { arquivo: string; arquivos: File[]; texto: string; /** Texto como saiu do arquivo; null se foi colado. */ extraido: string | null; /** Texto que gerou a tabela. */ lido: string; base: number; ocr: LeituraOcr | null; titulo: string; leitura: Leitura | null; ring: number; crs: Crs; dados: DadosPlanta; /** Veio do histórico, sem o texto do documento. */ reaberto?: boolean; /** Dúvidas do OCR guardadas no histórico: só o número lido. */ duvidas?: string[][]; /** Leitura do módulo Dados do imóvel; fica só no aparelho. */ ficha?: Ficha; /** Onde começa e termina cada página no texto lido. */ folhas?: FolhaLida[]; /** Leitura filtrada por termo; fica só no aparelho. */ analise?: Analise }
export interface LeituraOcr { paginas: number; conf: number | null; palavras: Palavra[]; imagens: Blob[]; soltas: string[]; /** O que só as outras leituras trouxeram, para a busca. */ outras?: Outra[] }
export type Campo = 'name' | 'e' | 'n' | 'az' | 'dist' | 'conf';
export const ROTULO: Record<Campo, string> = { name: 'Nome', e: 'E', n: 'N', az: 'Azimute', dist: 'Distância', conf: 'Confrontante' };
const F = Geo.fmt;

export const novoDoc = (x: Partial<Doc> = {}): Doc => ({ arquivo: 'texto colado', arquivos: [], texto: '', extraido: null, lido: '', base: 0, ocr: null, titulo: 'PERÍMETRO', leitura: null, ring: 0, crs: { datum: '', zone: 0, south: true }, dados: { imovel: '', matricula: '', municipio: '', responsavel: '', art: '' }, ...x });
export function numero(s: string): number | null { const x = Parser.parseNum(s.trim() || 'x', 'dist', true); return isFinite(x) && x >= 0 ? x : null; }
export const tolerancia = (c: Config) => ({ dist: numero(c.tolD) ?? 0.01, az: numero(c.tolA) });
export const poligono = (d: Doc): Poligono | null => d.leitura?.polygons[d.ring] ?? null;

/** O texto mudou depois da leitura: a tabela e os trechos de origem já não correspondem a ele. */
export const mudouTexto = (d: Doc) => !!d.leitura && d.texto !== d.lido;
export function mudarTexto(d: Doc, t: string) { if (d.ocr) d.ocr.palavras = deslocar(d.ocr.palavras, d.texto, t); d.texto = t; if (mudouTexto(d)) d.leitura!.review.table = false; }
/** Trecho em que o texto do arquivo e o editado diferem. */
function diferenca(a: string, b: string): [string, string] {
  let i = 0, f = 0; const n = Math.min(a.length, b.length); while (i < n && a[i] === b[i]) i++; while (f < n - i && a[a.length - 1 - f] === b[b.length - 1 - f]) f++;
  const c = (s: string) => { const x = s.slice(Math.max(0, i - 15), Math.min(s.length, s.length - f + 15)).replace(/\s+/g, ' '); return x.length > 160 ? x.slice(0, 160) + '…' : x; }; return [c(a), c(b)];
}
export const TEXTO = 'Texto antes da leitura';
/** Lê o texto (ou só um trecho). Devolve a mensagem de erro, ou null se formou um perímetro. */
export function ler(d: Doc, a = 0, b = d.texto.length, quem = ''): string | null {
  const r = Parser.parse(d.texto.slice(a, b)); r.review = Conf.newReview(); r.crs.evidence ??= {}; d.base = a; d.ring = 0; d.lido = d.texto;
  d.ocr?.palavras.forEach(w => { w.ok = false; }); // a tabela volta ao valor lido, e as dúvidas também
  if (!r.crs.datum || !r.crs.zone) { // o sistema pode estar fora do trecho selecionado
    const w = Parser.parse(d.texto).crs;
    if (!r.crs.datum) { r.crs.datum = w.datum; r.crs.evidence.datum = w.evidence?.datum; } if (!r.crs.zone) { r.crs.zone = w.zone; r.crs.evidence.zone = w.evidence?.zone; }
  }
  d.crs = { datum: r.crs.datum || (r.noCoords ? 'LOCAL' : ''), zone: r.crs.zone || 0, south: r.crs.south };
  if (!r.polygons.length) { d.leitura = null; return d.texto.trim() ? 'Foram achadas ' + r.counts.pairs + ' coordenada(s) e ' + r.counts.legs + ' lado(s), e isso não forma um perímetro. Corrija o texto ou selecione só a descrição.' : 'Carregue um documento ou cole o texto do memorial.'; }
  r.polygons.forEach(p => p.vertices.forEach(v => { v.read = { name: v.name, e: v.e, n: v.n, az: v.az, dist: v.dist, conf: v.conf }; }));
  if (d.extraido != null && d.texto !== d.extraido) { const [read, value] = diferenca(d.extraido, d.texto); r.review.log.push({ when: new Date().toLocaleString('pt-BR'), who: quem.trim(), vertex: 'Documento', field: TEXTO, read, value, source: 'texto editado pelo usuário' }); }
  d.leitura = r; return null;
}
export function mostrar(v: Partial<Vertice>, k: Campo): string {
  if (k === 'az') return v.az == null ? '' : Geo.dms(v.az, Math.abs(v.az * 3600 - Math.round(v.az * 3600)) > 1e-4 ? 2 : 0);
  if (k === 'dist') return v.dist == null ? '' : F(v.dist, Math.abs(v.dist * 100 - Math.round(v.dist * 100)) > 1e-6 ? 3 : 2);
  if (k === 'e' || k === 'n') return v[k] == null ? '' : F(v[k], 3);
  return v[k] ?? '';
}
function registrar(d: Doc, quem: string, v: Vertice, field: string, read: string, value: string) {
  const r = d.leitura!.review, source = v.pos ? d.texto.slice(d.base + v.pos[0], d.base + v.pos[1]).replace(/\s+/g, ' ').slice(0, 160) : 'sem trecho de origem';
  r.log.push({ when: new Date().toLocaleString('pt-BR'), who: quem.trim(), vertex: v.name, field, read, value, source }); r.table = false; // toda mudança pede nova revisão
}
export function mudar(d: Doc, quem: string, v: Vertice, k: Campo, x: string | number | null) {
  const antes = mostrar(v.read ?? {}, k) || 'vazio'; (v as unknown as Record<string, unknown>)[k] = x;
  if (k === 'e' || k === 'n') { v.derived = false; v.lat = v.lon = null; } if (k === 'name') v.autoName = false;
  duvidas(d, v).forEach(q => { if (q.campo === k) q.w.ok = true; }); // quem digitou o valor já decidiu
  registrar(d, quem, v, ROTULO[k], antes, mostrar(v, k) || 'vazio');
}
export interface Duvida { w: Palavra; campo: Campo; diverge: boolean }
const alg = (s: string) => s.replace(/\D/g, '');
/** Palavras do OCR que formam a coordenada e o lado de um vértice. */
export function palavrasDe(d: Doc, v: Vertice): Palavra[] {
  const t = [v.pos, (v as Vertice & { legPos?: [number, number] }).legPos].filter((x): x is [number, number] => !!x);
  return d.ocr?.palavras.filter(w => t.some(([a, b]) => w.b > a + d.base && w.a < b + d.base)) ?? [];
}
/** Números lidos com dúvida em um vértice e o campo a que pertencem. */
export function duvidas(d: Doc, v: Vertice): Duvida[] {
  const L = (v as Vertice & { legPos?: [number, number] }).legPos;
  let antes: Campo = 'e';
  return palavrasDe(d, v).filter(duvidosa).map(w => {
    const n = alg(w.t), bate = (k: Campo) => { const x = alg(mostrar(v.read ?? {}, k)); return n.length > 1 && !!x && (x.startsWith(n) || n.startsWith(x) || x.includes(n)); }, lado = !!L && w.b > L[0] + d.base && w.a < L[1] + d.base;
    antes = w.partida && /^[.,]/.test(w.t) ? antes : lado ? (/[°º'"]/.test(w.t) || !bate('dist') ? 'az' : 'dist') : bate('n') && !bate('e') ? 'n' : 'e';
    return { w, campo: antes, diverge: divergente(w) };
  });
}
/** Divergências entre as duas leituras (ou números com caractere estranho), nos vértices, que o usuário ainda não decidiu. */
export const abertas = (d: Doc) => d.leitura?.polygons.flatMap(p => p.vertices.flatMap(v => duvidas(d, v).filter(q => q.diverge).map(q => ({ v, q })))) ?? [];
/** Dúvidas em números fora dos vértices (área, matrícula, datum...). */
export const outras = (d: Doc) => { const u = new Set(d.leitura?.polygons.flatMap(p => p.vertices.flatMap(v => palavrasDe(d, v)))); return d.ocr?.palavras.filter(w => duvidosa(w) && temNumero(w.t) && !u.has(w)) ?? []; };
export function conferi(d: Doc, quem: string, v: Vertice, q: Duvida) {
  q.w.ok = true; d.leitura!.review.log.push({ when: new Date().toLocaleString('pt-BR'), who: quem.trim(), vertex: v.name, field: ROTULO[q.campo] + ' (dúvida do OCR)', read: q.w.t, value: 'valor da tabela mantido: ' + (mostrar(v, q.campo) || 'vazio'), source: q.w.alt != null ? 'segunda leitura: ' + q.w.alt : q.w.partida ? 'número partido em dois pelo OCR' : 'confiança de ' + Math.round(q.w.conf) + '%' });
}
/** Correção digitada na tabela. Devolve a mensagem de erro, ou null. */
export function editar(d: Doc, quem: string, v: Vertice, k: Campo, raw: string): string | null {
  let x: string | number | null = raw;
  if (k === 'az') x = raw ? Parser.parseAngle(raw) : null; else if (k !== 'name' && k !== 'conf') x = raw ? Parser.parseNum(raw.replace(/m$/i, ''), k === 'dist' ? 'dist' : 'coord', true) : null;
  if ((typeof x === 'number' && !isFinite(x)) || (x == null && (k === 'e' || k === 'n'))) return 'Valor inválido em ' + ROTULO[k] + '. ' + (k === 'az' ? 'Use, por exemplo, 79°47\'46" ou 45°30\' SE.' : 'Use, por exemplo, 576.050,000.');
  mudar(d, quem, v, k, x); return null;
}
export function excluir(d: Doc, quem: string, i: number): string | null {
  const v = poligono(d)!.vertices; if (v.length <= 3) return 'O perímetro precisa de pelo menos 3 vértices.';
  const nx = v[i + 1], an = v[(i + v.length - 1) % v.length]; if (nx?.derived) nx.derived = false; an.arco = null; an.irregular = null; // o lado anterior passa a ser outro
  registrar(d, quem, v[i], 'Vértice', 'E ' + F(v[i].e, 3) + ' N ' + F(v[i].n, 3), 'excluído'); v.splice(i, 1); return null;
}
export function incluir(d: Doc, quem: string): string | null {
  const v = poligono(d)!.vertices, a = v[v.length - 1], b = v[0]; if (a.e == null || b.e == null) return 'Confirme antes o sistema de coordenadas.';
  const p: Vertice = { name: 'Novo', e: (a.e + b.e) / 2, n: (a.n + b.n) / 2, lat: null, lon: null, h: null, derived: false, az: null, dist: null, conf: a.conf, pos: null, read: {} };
  a.arco = null; v.push(p); registrar(d, quem, p, 'Vértice', 'não consta da leitura', 'incluído no meio do último lado'); return null;
}
const descArco = (v: Vertice) => (v.arco ? 'raio ' + F(v.arco.raio, 2) + ' m, ' + (v.arco.esq == null ? 'lado não informado' : v.arco.esq ? 'à esquerda' : 'à direita') + (v.dist != null ? ', desenvolvimento ' + F(v.dist, 2) + ' m' : '') : 'reta');
/** Define (ou retira, com null) a curva do lado que começa no vértice. */
export function curvar(d: Doc, quem: string, i: number, x: { raio: string; dist: string; esq: boolean | null } | null): string | null {
  const v = poligono(d)!.vertices, p = v[i], antes = descArco(p), lado = p.name + '–' + v[(i + 1) % v.length].name;
  if (!x) { p.arco = null; registrar(d, quem, p, 'Curva', antes, 'reta'); return null; }
  const R = numero(x.raio), L = x.dist.trim() ? numero(x.dist) : null; if (!R) return 'Informe o raio da curva em metros, por exemplo 50,00.'; if (x.dist.trim() && !L) return 'O desenvolvimento não é um número válido.'; if (L && L > 2 * Math.PI * R) return 'O desenvolvimento é maior que a volta inteira do círculo. Confira o raio.';
  const c = Geo.polar(p, v[(i + 1) % v.length]).dist; if (isFinite(c) && c > 2 * R + 0.05) return 'O lado ' + lado + ' tem ' + F(c, 2) + ' m em linha reta, mais que o diâmetro. Com esse raio a curva não fecha.';
  p.arco = { raio: R, esq: x.esq }; if (L) p.dist = L; registrar(d, quem, p, 'Curva', antes, descArco(p)); return null;
}
export function ladoDaCurva(d: Doc, quem: string, i: number, esq: boolean | null) { const p = poligono(d)!.vertices[i], antes = descArco(p); p.arco = { raio: p.arco!.raio, esq }; registrar(d, quem, p, 'Curva', antes, descArco(p)); }
/** Pontos digitados, um por linha: "nome; E; N", "E N" ou "E=...; N=...". */
export function lerPontos(t: string): { name: string; e: number; n: number }[] {
  return t.split('\n').map(l => l.trim()).filter(Boolean).flatMap((l, k) => {
    const N = /\d[\d.,]*\d|\d/g, val = (s: string) => Parser.parseNum(s, 'coord', /,\d+$/.test(s)), por = (r: string) => new RegExp('(?:^|[^A-Za-z])' + r + '\\s*[=:]?\\s*(\\d[\\d.,]*\\d)', 'i').exec(l)?.[1], E = por('[EX]'), Y = por('[NY]'); let name = /^([A-Za-zÀ-ú]{1,4}[-. ]?\d{1,5}[A-Za-z]?)(?=[\s;,:=]|$)/.exec(l)?.[1] ?? '';
    if (E && Y) return [{ name, e: val(E), n: val(Y) }]; let q = (name ? l.slice(name.length) : l).split(/[;\t]|\s+/).map(s => s.replace(/^[,.]+|[,.]+$|m$/g, '')).filter(s => /\d/.test(s)).flatMap(s => s.match(N) ?? []); if (q.length === 3 && !name && /^\d{1,5}$/.test(q[0])) { name = q[0]; q = q.slice(1); }
    if (q.length < 2) { if (!/\d/.test(l) || (!k && /[A-Za-z]/.test(l))) return []; throw new Error('Não foi possível ler as coordenadas da linha "' + l.slice(0, 50) + '". Use, por exemplo, 576.050,123; 8.614.700,250.'); }
    let [e, n] = q.slice(0, 2).map(val); if (e >= 1e6 && n < 1e6) [e, n] = [n, e]; if (!isFinite(e) || !isFinite(n)) throw new Error('Não foi possível ler as coordenadas da linha "' + l.slice(0, 50) + '".'); return [{ name, e, n }];
  });
}
/** Põe os pontos entre o vértice i e o seguinte. Devolve o comprimento novo do trecho. */
export function completar(d: Doc, quem: string, i: number, pts: { name: string; e: number; n: number }[]): string {
  const v = poligono(d)!.vertices, a = v[i], b = v[(i + 1) % v.length], perto = (p: { e: number; n: number }, q: Vertice) => Geo.polar(p, q).dist < 0.05, reta = Geo.polar(a, b).dist; let l = pts.slice(); if (!l.length) throw new Error('Informe ao menos um ponto.');
  if (Geo.polar(l[0], a).dist + Geo.polar(l[l.length - 1], b).dist > Geo.polar(l[0], b).dist + Geo.polar(l[l.length - 1], a).dist) l.reverse(); l = l.filter(p => !perto(p, a) && !perto(p, b)); if (!l.length) throw new Error('Os pontos informados são os próprios vértices do lado.');
  const longe = l.find(p => Math.min(Geo.polar(p, a).dist, Geo.polar(p, b).dist) > Math.max(1000, reta * 5)); if (longe) throw new Error('Há ponto a mais de ' + F(Math.max(1000, reta * 5), 0) + ' m do lado. Confira as coordenadas e o sistema.');
  const usados = new Set(v.map(x => x.name)), dito = a.irregular, novos = l.map((p, k): Vertice => { let name = p.name && !usados.has(p.name) ? p.name : a.name + '.' + (k + 1); while (usados.has(name)) name += 'A'; usados.add(name); return { name, e: p.e, n: p.n, lat: null, lon: null, h: null, derived: false, az: null, dist: null, conf: a.conf, pos: null, read: {} }; });
  if (b.derived) b.derived = false; a.arco = null; a.irregular = null; a.az = a.dist = null; v.splice(i + 1, 0, ...novos); registrar(d, quem, a, 'Lado ' + a.name + '–' + b.name, 'sem pontos intermediários', novos.length + ' ponto(s) incluído(s)');
  const s = [a, ...novos, b], tot = s.slice(1).reduce((t, p, k) => t + Geo.polar(s[k], p).dist, 0); return novos.length + ' ponto(s) incluído(s). O trecho passou a ter ' + F(tot, 2) + ' m' + (dito ? '; o documento diz ' + F(dito, 2) + ' m (diferença de ' + F(tot - dito, 2) + ' m).' : '.');
}
export function aplicar(d: Doc, quem: string, x: Ajuste) {
  const v = poligono(d)!.vertices;
  if (x.type === 'coord') { if (v[x.i].e !== x.e) mudar(d, quem, v[x.i], 'e', +x.e.toFixed(3)); if (v[x.i].n !== x.n) mudar(d, quem, v[x.i], 'n', +x.n.toFixed(3)); }
  else v.forEach(p => { const e = p.e, n = p.n; mudar(d, quem, p, 'e', n); mudar(d, quem, p, 'n', e); });
}
/** Mudar o sistema desfaz a confirmação dele. */
export function trocarSistema(d: Doc, c: Partial<Crs>) { d.crs = { ...d.crs, ...c }; if (d.leitura) d.leitura.review.crs = false; }

export const avaliar = (d: Doc, p: Poligono, c: Config) => Conf.evaluate(p, d.crs, d.leitura!, { mode: c.mode, tol: tolerancia(c) });
function opcoes(d: Doc, r: Avaliacao, c: Config): OpcoesCena {
  const k = r.check!; return { grid: c.grid, gridStep: numero(c.gridStep) || null, scale: numero(c.scale) || null, geoGrid: c.geo, labels: c.labels, azimutes: c.azimutes, conf: c.conf, table: c.table, title: d.titulo.trim() || 'PERÍMETRO', area: k.area, perimeter: k.perimeter, mode: k.mode, rows: k.rows, origin: Conf.crsOrigin(d.leitura!, sistema(d)), centro: c.ident ? identificar(d).blocos : [] };
}
const SEM = (falta: string): Crs => ({ datum: 'LOCAL', zone: 0, south: true, falta });
/** Sistema com que os arquivos saem. Sem datum e fuso, ou com números que não são UTM, saem as coordenadas do documento, sem posição no mapa. */
export function sistema(d: Doc): Crs {
  if (!Geo.isReady(d.crs)) return SEM('Datum e fuso não informados'); if (Geo.isLocal(d.crs)) return d.crs;
  return d.leitura?.polygons.some(p => p.vertices.some(v => v.e < 1e5 || v.e > 9e5 || v.n < 0 || v.n > 1e7)) ? SEM('Coordenadas fora da faixa UTM do sistema informado') : d.crs;
}
export const cena = (d: Doc, p: Poligono, r: Avaliacao, c: Config) => Cad.buildScene(p.vertices, sistema(d), opcoes(d, r, c));
export const planta = (d: Doc, p: Poligono, r: Avaliacao, c: Config) => montarPlanta(p.vertices, sistema(d), { ...opcoes(d, r, c), scale: numero(c.plantaEscala) || null, folha: c.folha, dados: d.dados, who: d.leitura!.review.who, date: new Date().toLocaleDateString('pt-BR') });
/** O que falta para gerar; lista vazia libera. Inconsistência não trava: ela vai para o relatório. */
export function travas(d: Doc, r: Avaliacao, temCena: boolean): string[] {
  const v = d.leitura!.review, out: string[] = [];
  if (mudouTexto(d)) out.push('ler as coordenadas de novo, porque o texto mudou (etapa 1)'); if (!v.comoEsta) { if (!v.table) out.push('marcar a revisão da tabela (etapa 2)'); if (!v.crs || !Geo.isReady(d.crs)) out.push('confirmar o sistema (etapa 3)'); }
  if (!r.check) out.push('completar a coordenada que falta (etapa 2)'); else if (!temCena) out.push('corrigir a malha ou a escala'); return out;
}
/** Libera os arquivos com os dados como foram lidos, por decisão de quem confere. */
export function aceitarComoEsta(d: Doc, quem: string) { const v = d.leitura!.review; v.comoEsta = true; v.who = quem.trim(); }
export const temKml = (c: Crs) => Geo.isReady(c) && !Geo.isLocal(c) && Geo.transformKind(c.datum) !== 'sem-grade';

/** Matrícula e nome do imóvel, sem confundir com os dos confrontantes. */
export interface Achados { matricula: string; imovel: string; lote: string; quadra: string; proprietario: string }
export function lerDados(t: string): Achados {
  const VIZ = /(confront|divis|dividindo|limit|\b(?:lado|fundos?|frente)\b[^;.]{0,60}\bcom\b)[^;.]{0,120}$/i, vizinho = (at: number) => VIZ.test(t.slice(Math.max(0, at - 130), at));
  const todos = (re: RegExp) => [...t.matchAll(re)].map(m => ({ v: m[1].trim(), viz: vizinho(m.index), fim: m.index + m[0].length })), first = (re: RegExp) => todos(re).find(m => !m.viz)?.v ?? '';
  const matricula = first(/matr[íi]cula\s*(?:n[°ºoéª.]{0,3}\s*)?[:-]?\s*(\d+(?:[.:]\d+)*)/gi).replace(/\D/g, '');
  const imovel = first(/(?:im[óo]vel|denomina[çc][ãa]o|propriedade)\s*(?:rural)?\s*:\s*([^\n;,(]{3,60})/gi) || first(/((?:Fazenda|S[íi]tio|Ch[áa]cara|Est[âa]ncia|Gleba|FAZENDA|S[ÍI]TIO|CH[ÁA]CARA|EST[ÂA]NCIA|GLEBA)(?:\s+(?:d[aeo]s?\s+|D[AEO]S?\s+)?[A-ZÀ-Ú0-9][A-Za-zÀ-ú0-9]*){1,5})/g);
  const N = '\\s*(?:n[°ºoéª.]{0,3}\\s*)?[:-]?\\s*', lotes = todos(new RegExp('\\b(?:lote|LOTE|Lote)(?:\\s+(?:de|DE)\\s+(?:terren[oa]|TERREN[OA])(?:\\s+(?:próprio|urbano|foreiro|PRÓPRIO|URBANO|FOREIRO))?)?,?' + N.replace('n[', '[nN][') + '(\\d{1,4}(?:-?[A-Z])?)(?![\\d.,]*\\d|\\s*m)\\b', 'g'));
  const dosVizinhos = new Set(lotes.filter(x => x.viz).map(x => x.v)), lote = (lotes.find(x => !x.viz && /^[^;.]{0,40}\bquadra\b/i.test(t.slice(x.fim, x.fim + 60))) ?? lotes.find(x => !x.viz && !dosVizinhos.has(x.v)))?.v ?? '';
  const quadra = first(new RegExp('\\b(?:quadra|QUADRA|Quadra|QD|Qd)\\.?' + N.replace('n[', '[nN][') + '["“]?((?!(?:DE|DA|DO|EM|NA|NO|E)\\b)(?:\\d{1,4}(?:-?[A-Z])?|[A-Z]{1,2}(?:-?\\d{1,3})?))\\b', 'g'));
  return { matricula, imovel: imovel.replace(/\s+/g, ' ').replace(/[.:] [A-ZÀ-Ú]{4}.*$/, ''), lote, quadra, proprietario: lerProprietario(t) };
}
/** Último dono que consta dos atos da matrícula, na ordem do texto. É sugestão: quem confere decide, porque há atos que esta leitura não entende. */
export const lerProprietario = (t: string) => lerProprietarios(t).at(-1) ?? '';
/** Todos os donos que os atos citam, na ordem do texto, sem repetir o mesmo nome em seguida. */
export function lerProprietarios(t: string): string[] {
  const x = t.replace(/\n(?=[ \t]*[A-ZÀ-Ú][^\n:;,.]{1,32}:)/g, '; ').replace(/[|\s]+/g, ' ').replace(/\b(DE|DA|DO|DOS|DAS)[.,'’] (?=[A-ZÀ-Ú]{2})/g, '$1 ');
  const FIM = '(?=\\s*(?:[,;:(]|\\.\\s|\\.$|$|\\s[-–]\\s|\\b(?:pessoa|brasileir[oa]|inscrit[oa]|portador|já|CPF|CNPJ|CNPI|RG|e sua|e seu|E SUA|E SEU|e s/m)\\b))', TRAT = '(?:(?:[Ss]r|SR|[Ss]ra|SRA|Dr|Dra)\\.? |[Ss]enhora? )?';
  const LUGAR = '(?!(?:RUA|AV|AVENIDA|TRAVESSA|PRAÇA|RODOVIA|ESTRADA|ALAMEDA|LOTE|QUADRA|MATR[IÍ]CULA|ANTERIOR|R\\.|AV\\.)\\b)', NOME = TRAT + LUGAR + "([A-ZÀ-Ú][A-Za-zÀ-ú0-9.&'’/ -]{4,110}?)" + FIM, CAIXA = TRAT + LUGAR + "([A-ZÀ-Ú][A-ZÀ-Ú0-9.&'’/-]* [A-ZÀ-Ú0-9.&'’/ -]{2,110}?)" + FIM; // CAIXA: só maiúsculas, para quando a frase não deixa claro onde começa o nome
  const varia = (p: string) => '(?:' + [p, p.toUpperCase(), p[0].toUpperCase() + p.slice(1)].join('|') + ')';
  const DONO = varia('propriet[áaÁA]ri[oa]s?'), COMPRA = '(?:' + ['comprador(?:as|es|a)?', 'adquirentes?', 'donat[áaÁA]ri[oa]s?', 'adjudicat[áaÁA]ri[oa]s?', 'cession[áaÁA]ri[oa]s?'].map(varia).join('|') + ')', PL = '(?:\\s?\\([A-Za-z]{1,3}\\)){0,2}', A = ' ao?s?| à| À| AO?S?| para| PARA', AO = '(?:' + A + ')';
  const res = [
    '(?:^|[^A-Za-zÀ-ú])(?:' + DONO + '|' + COMPRA + ')' + PL + '\\s?[:;–-]\\s?' + NOME,
    '(?:^|[^A-Za-zÀ-ú])(?:PROPRIET[ÁA]RI[OA]S?|ADQUIRENTES?|COMPRADOR(?:AS|ES|A)?)' + PL + ' ' + CAIXA,
    '(?:^|[^A-Za-zÀ-ú])' + COMPRA + PL + ',? ' + CAIXA,
    '\\b(?:[Vv]endeu|VENDEU|[Vv]enderam|VENDERAM|[Dd]oou|DOOU|[Dd]oaram|DOARAM|[Tt]ransmitiu|TRANSMITIU|[Tt]ransmitiram|TRANSMITIRAM)' + AO + ' ' + NOME,
    '\\b(?:[Vv]endeu|VENDEU|[Vv]enderam|VENDERAM|[Dd]oou|DOOU|[Dd]oaram|DOARAM|[Tt]ransmitiu|TRANSMITIU|[Tt]ransmitiram|TRANSMITIRAM)\\b[^;]{0,220}?' + AO + ' ' + CAIXA,
    '\\b(?:foi|FOI) (?:adquirid[oa]|ADQUIRID[OA]|adjudicad[oa]|ADJUDICAD[OA]|havid[oa]|vendid[oa]|VENDID[OA]|doad[oa]|DOAD[OA]|transmitid[oa]|TRANSMITID[OA])(?: por| POR|' + A + ') ' + NOME,
    '\\b(?:[Cc]onsolida|CONSOLIDA)\\S* (?:d?a )?propriedade[^.;]{0,60}? (?:em nome d[eoa]|em favor d[eoa]) ' + NOME];
  const achar = (l: string[]) => l.flatMap(r => [...x.matchAll(new RegExp(r, 'g'))].map(m => ({ at: m.index, n: m[1].trim().replace(/[ .-]+$/, '') }))).filter(m => m.n.split(' ').length > 1 && !/^(?:propried|terceir|quem|n[ãa]o |im[óo]vel|acima|d[aeo]s? |ATUAL PROPRIET)/i.test(m.n) && !/(?:^|\s)(?:dever[áã]o?|deve|fica|declar\S*|apresent\S*|requer\S*|poder[áã]o?|documentos?|im[óo]vel|matr[íi]cula|qualificad[oa]s?|outorgantes?|vendedor\S*)(?=\s|$)/i.test(m.n) && !/(confront|divis|lindeir|limit)[^;.]{0,80}$/i.test(x.slice(Math.max(0, m.at - 90), m.at)));
  const l = achar(res), n = (l.length ? l : achar(['\\b(?:de|DE) (?:propriedade|PROPRIEDADE) (?:d[eao]|D[EAO]) ' + CAIXA, '(?<!\\b(?:confront|limit|terr|com |norte|sul|leste|oeste|fundos|lado )[^;.]{0,50})\\b(?:de|DE) (?:propriedade|PROPRIEDADE) (?:d[eao]|D[EAO]) ((?:[A-ZÀ-Ú][a-zà-ú]+|[A-ZÀ-Ú]\\.)(?: (?:d[aeo]s? |e )?[A-ZÀ-Ú][a-zà-ú.]+){1,8})(?![A-Za-zÀ-ú])'])).sort((a, b) => a.at - b.at).map(m => m.n.replace(/ (?:e|E)$/, '')), chave = (s: string) => s.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase(); return n.filter((s, i) => i === n.length - 1 || chave(s) !== chave(n[i + 1]));
}
/** Preenche o que falta com a leitura do texto. Se a pessoa já mexeu na identificação, o que ela deixou em branco fica em branco. */
export function completarDados(d: Doc, texto: string) { if (d.dados.editado || !texto.trim()) return; const m = lerDados(texto); (['matricula', 'imovel', 'lote', 'quadra', 'proprietario'] as const).forEach(k => { if (!d.dados[k]?.trim() && m[k]) d.dados[k] = m[k]; }); }
const milhar = (s: string) => (/^\d+$/.test(s) ? s.replace(/\B(?=(\d{3})+$)/g, '.') : s);
/** Identificação que aparece no centro do imóvel: nome, lote (quadra), matrícula e proprietário. */
export function identificar(d: Pick<Doc, 'dados' | 'arquivo'>): { nome: string; blocos: string[]; linhas: string[] } {
  const x = d.dados, im = x.imovel.trim() === d.arquivo.replace(/\.[^.]+$/, '') ? '' : x.imovel.trim(), l = x.lote?.trim() ?? '', q = x.quadra?.trim() ?? '', m = x.matricula.trim(), p = x.proprietario?.trim() ?? '';
  const lq = [l && 'Lote ' + l, q && (l ? '(Quadra ' + q + ')' : 'Quadra ' + q)].filter(Boolean).join(' '), mat = m && 'Matrícula ' + milhar(m), outro = im && !(l && new RegExp('\\blote\\D{0,6}' + l.replace(/\W/g, '\\$&') + '\\b', 'i').test(im)) ? im : '';
  const blocos = [outro, lq || (outro ? '' : im), mat, p].filter(Boolean); return { nome: [lq || im, mat].filter(Boolean).join(' - '), blocos, linhas: blocos.flatMap(s => partir(s)) };
}
/** Placa para o mapa; null quando não há nada preenchido. */
export const placa = (d: Doc) => { const i = identificar(d); return i.nome ? i : null; };
/** Nome comprido em até três linhas, para caber dentro do lote. */
function partir(s: string, n = 32): string[] { const o: string[] = []; s.split(/\s+/).forEach(w => { const u = o.at(-1); if (u != null && (u + ' ' + w).length <= n) o[o.length - 1] = u + ' ' + w; else o.push(w); }); return o.length > 3 ? [...o.slice(0, 2), o[2].slice(0, n - 1) + '…'] : o; }

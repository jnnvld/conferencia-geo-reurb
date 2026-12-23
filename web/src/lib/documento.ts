/* Um documento em conferência: leitura, correções registradas e travas de exportação. Sem interface. */
import { Geo } from '../motor/geo.js';
import { Parser } from '../motor/parser.js';
import { Cad, type OpcoesCena } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { montarPlanta, type DadosPlanta } from '../motor/planta.js';
import { deslocar, divergente, duvidosa, temNumero, type Palavra } from './duvidas';
import type { Ajuste, Avaliacao, Crs, Leitura, Poligono, Vertice } from '../motor/tipos';

export interface Config { mode: string; tolD: string; tolA: string; grid: string; gridStep: string; scale: string; geo: boolean; labels: boolean; conf: boolean; table: boolean; quem: string; folha: string; plantaEscala: string }
export const CONFIG: Config = { mode: 'auto', tolD: '0,01', tolA: '', grid: 'cross', gridStep: '', scale: '', geo: false, labels: true, conf: true, table: true, quem: '', folha: 'A3', plantaEscala: '' };
export interface Doc { arquivo: string; arquivos: File[]; texto: string; /** Texto como saiu do arquivo; null se foi colado. */ extraido: string | null; /** Texto que gerou a tabela. */ lido: string; base: number; ocr: LeituraOcr | null; titulo: string; leitura: Leitura | null; ring: number; crs: Crs; dados: DadosPlanta }
export interface LeituraOcr { paginas: number; conf: number | null; palavras: Palavra[]; imagens: Blob[]; soltas: string[] }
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
  const nx = v[i + 1]; if (nx?.derived) nx.derived = false;
  registrar(d, quem, v[i], 'Vértice', 'E ' + F(v[i].e, 3) + ' N ' + F(v[i].n, 3), 'excluído'); v.splice(i, 1); return null;
}
export function incluir(d: Doc, quem: string): string | null {
  const v = poligono(d)!.vertices, a = v[v.length - 1], b = v[0]; if (a.e == null || b.e == null) return 'Confirme antes o sistema de coordenadas.';
  const p: Vertice = { name: 'Novo', e: (a.e + b.e) / 2, n: (a.n + b.n) / 2, lat: null, lon: null, h: null, derived: false, az: null, dist: null, conf: a.conf, pos: null, read: {} };
  v.push(p); registrar(d, quem, p, 'Vértice', 'não consta da leitura', 'incluído no meio do último lado'); return null;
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
  const k = r.check!; return { grid: c.grid, gridStep: numero(c.gridStep) || null, scale: numero(c.scale) || null, geoGrid: c.geo, labels: c.labels, conf: c.conf, table: c.table, title: d.titulo.trim() || 'PERÍMETRO', area: k.area, perimeter: k.perimeter, mode: k.mode, rows: k.rows, origin: Conf.crsOrigin(d.leitura!, d.crs) };
}
const sistema = (d: Doc): Crs => (Geo.isReady(d.crs) ? d.crs : { datum: 'LOCAL', zone: 0, south: true });
export const cena = (d: Doc, p: Poligono, r: Avaliacao, c: Config) => Cad.buildScene(p.vertices, sistema(d), opcoes(d, r, c));
export const planta = (d: Doc, p: Poligono, r: Avaliacao, c: Config) => montarPlanta(p.vertices, sistema(d), { ...opcoes(d, r, c), scale: numero(c.plantaEscala) || null, folha: c.folha, dados: d.dados, who: d.leitura!.review.who, date: new Date().toLocaleDateString('pt-BR') });
/** Motivos que ainda impedem exportar; lista vazia libera. */
export function travas(d: Doc, r: Avaliacao, temCena: boolean): string[] {
  const v = d.leitura!.review, out: string[] = [];
  if (mudouTexto(d)) out.push('ler as coordenadas de novo, porque o texto mudou (etapa 1)'); if (!v.table) out.push('marcar a revisão da tabela (etapa 2)'); if (!v.crs || !Geo.isReady(d.crs)) out.push('confirmar o sistema (etapa 3)');
  if (r.blocked) out.push('resolver a inconsistência impeditiva (etapa 4)'); else if (!temCena) out.push('corrigir a malha ou a escala'); return out;
}
export const temKml = (c: Crs) => Geo.isReady(c) && !Geo.isLocal(c) && Geo.transformKind(c.datum) !== 'sem-grade';

/** Matrícula e nome do imóvel, sem confundir com os dos confrontantes. */
export function lerDados(t: string): { matricula: string; imovel: string } {
  const vizinho = (at: number) => /(confront|divis|limit)[^;.]{0,120}$/i.test(t.slice(Math.max(0, at - 130), at));
  const first = (re: RegExp) => { let m; while ((m = re.exec(t))) if (!vizinho(m.index)) return m[1].trim(); return ''; };
  const matricula = first(/matr[íi]cula\s*(?:n[°ºo.]{0,3}\s*)?[:-]?\s*(\d[\d.]*)/gi).replace(/\D/g, '');
  const imovel = first(/(?:im[óo]vel|denomina[çc][ãa]o|propriedade)\s*(?:rural)?\s*:\s*([^\n;,(]{3,60})/gi) || first(/((?:Fazenda|S[íi]tio|Ch[áa]cara|Est[âa]ncia|Gleba|FAZENDA|S[ÍI]TIO|CH[ÁA]CARA|EST[ÂA]NCIA|GLEBA)(?:\s+(?:d[aeo]s?\s+|D[AEO]S?\s+)?[A-ZÀ-Ú0-9][A-Za-zÀ-ú0-9]*){1,5})/g);
  return { matricula, imovel: imovel.replace(/\s+/g, ' ') };
}

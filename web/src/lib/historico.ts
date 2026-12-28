/* Histórico: o que sai do navegador, a fila de envio e a reconstrução de uma conferência guardada. */
import { Geo } from '../motor/geo.js';
import type { Avaliacao, Leitura } from '../motor/tipos';
import { avaliar, CONFIG, novoDoc, poligono, TEXTO, type Config, type Doc } from './documento';
import type { Conversao } from './exportar';
import { duvidasAbertas } from './relatorio';
import { buscar, esquecer, guardar, juntarOriginal } from './guarda';
import { ErroServidor, perfil, registrarNoServidor } from './nuvem';

export const FORA = 'trecho do documento não guardado no histórico', EXEMPLO = 'exemplo fictício', LIMITE = 1_000_000;
export interface Guardado { v: 1; tipo: 'conferencia'; doc: Pick<Doc, 'arquivo' | 'titulo' | 'ring' | 'crs' | 'dados' | 'duvidas'> & { leitura: Leitura }; cfg: Config }
export interface Convertido { v: 1; tipo: 'conversao'; conv: Conversao }
export type Dados = Guardado | Convertido;

/** CPF escrito junto do nome de um confrontante não vai para o histórico. */
export const semCpf = (s: string) => s.replace(/(?<!\d)\d{3}\.?\s?\d{3}\.?\s?\d{3}\s?[-–.\/]\s?\d{2}(?!\d)/g, '***').replace(/(CPF\D{0,12})\d{11}(?!\d)/gi, '$1***');
/** O trecho literal das confrontações é parte do texto do documento: fica no aparelho. */
function dadosSemCpf({ literal: _, ...x }: Doc['dados']): Doc['dados'] { const o = { ...x }; for (const k of ['proprietario', 'logradouro', 'bairro', 'endereco'] as const) if (o[k]) o[k] = semCpf(o[k]); if (o.confrontantes) o.confrontantes = o.confrontantes.map(c => ({ ...c, texto: semCpf(c.texto) })); return o; }
/** Só os dados conferidos: ficam de fora o arquivo, o texto, as imagens e os trechos citados. */
export function resumir(d: Doc, cfg: Config): Guardado {
  const L = d.leitura!, x = structuredClone({ ...L, review: { ...L.review } }) as Leitura & { crs: { evidence: { datum?: string; zone?: string } } };
  x.crs.evidence = {}; x.notes = x.notes.map(semCpf); x.crs.notes = x.crs.notes.map(semCpf);
  x.review.log = x.review.log.map(l => ({ ...l, source: FORA, ...(l.field === TEXTO ? { read: FORA, value: FORA } : { read: semCpf(l.read), value: semCpf(l.value) }) }));
  x.polygons.forEach(p => p.vertices.forEach(v => { delete v.pos; delete (v as { legPos?: unknown }).legPos; v.conf = semCpf(v.conf ?? ''); if (v.read?.conf) v.read.conf = semCpf(v.read.conf); }));
  return { v: 1, tipo: 'conferencia', doc: { arquivo: d.arquivo, titulo: d.titulo, ring: d.ring, crs: { ...d.crs }, dados: dadosSemCpf(d.dados), duvidas: duvidasAbertas(d), leitura: x }, cfg: { ...cfg } };
}
export function restaurar(g: Guardado): { doc: Doc; cfg: Config } { const c = structuredClone(g); return { doc: novoDoc({ ...c.doc, reaberto: true }), cfg: { ...CONFIG, ...c.cfg } }; }
export const situacao = (d: Doc, r: Avaliacao | null) => {
  const v = d.leitura?.review, inc = r?.findings.some(f => !f.info); if (!v || (!v.comoEsta && !(v.table && v.crs))) return 'Falta revisar';
  return v.table && v.crs ? (inc ? 'Com inconsistências' : 'Conferida') : inc ? 'Como está, com inconsistências' : 'Como está';
};

/** Prazo do documento no histórico, contado do último uso pelo dono. A rotina que apaga está em banco/limpeza.sql: mude nos dois lugares. */
export const MESES = 6;
export function expira(ultimoUso: string, agora = new Date()): { data: Date; dias: number } {
  const d = new Date(ultimoUso), dia = d.getDate(); d.setMonth(d.getMonth() + MESES); if (d.getDate() !== dia) d.setDate(0); // 31/08 vira 28/02
  const z = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()); return { data: d, dias: Math.round((z(d) - z(agora)) / 864e5) };
}

interface Marca { id: string; ultimo: string; versao: string; /** Versões que esta cópia já contém. */ contem: string[] }
const marcas = new WeakMap<object, Marca>();
/** Continua o mesmo registro ao reabrir pelo histórico. */
export const ligar = (o: object, id: string, contem: string[] = []) => { marcas.set(o, { id, ultimo: '', versao: '', contem }); };
/** Depois de excluído, continuar no documento aberto cria outro registro em vez de trazer o antigo de volta. */
const excluidos = new Set<string>(); export const aoExcluir = (id: string) => { excluidos.add(id); void esquecer(id); };
const marcaDe = (o: object) => { const m = marcas.get(o); if (m && excluidos.has(m.id)) { marcas.delete(o); return undefined; } return m; };
/** Atualiza a cópia deste aparelho. */
export function copiar(d: Doc, cfg: Config) { const u = perfil(), m = marcaDe(d); if (u && m && d.leitura && d.arquivo !== EXEMPLO) void guardar(u.id, m.id, m.contem, d, cfg); }
/** Abre um documento do histórico. Se este aparelho tem a cópia, voltam o original, os recortes e as correções ainda não enviadas. */
export async function reabrirDoc(id: string, versao: string, g: Guardado, meu: boolean): Promise<{ doc: Doc; cfg: Config }> {
  const r = restaurar(g), u = perfil(), c = meu && u ? await buscar(u.id, id) : null; if (!meu) return r;
  if (c?.versoes.includes(versao)) { ligar(c.doc, id, c.versoes); return { doc: c.doc, cfg: { ...CONFIG, ...c.cfg } }; }
  if (c) juntarOriginal(r.doc, c.doc); ligar(r.doc, id, [versao]); return r; // alterado em outro aparelho: valem os dados do servidor, com o original daqui
}
function versionar(o: object, dados: Dados): { id: string; versao: { id: string; dados?: Dados } | null } {
  let m = marcaDe(o); if (!m) marcas.set(o, m = { id: crypto.randomUUID(), ultimo: '', versao: '', contem: [] });
  const j = JSON.stringify(dados); if (j.length > LIMITE) return { id: m.id, versao: null }; if (j === m.ultimo) return { id: m.id, versao: { id: m.versao } }; // nada mudou: aponta para a versão já enviada
  m.ultimo = j; m.versao = crypto.randomUUID(); m.contem = [...m.contem, m.versao]; return { id: m.id, versao: { id: m.versao, dados: JSON.parse(j) as Dados } };
}
const evento = (acao: string, detalhe: string, formato?: string) => ({ id: crypto.randomUUID(), acao, detalhe: semCpf(detalhe).slice(0, 500), formato: formato ?? null, em: new Date().toISOString() });

export function anotar(acao: string, detalhe = '', formato?: string) { enfileirar({ evento: evento(acao, detalhe, formato) }); }
export function anotarDoc(acao: string, d: Doc, cfg: Config, detalhe = '', formato?: string) {
  if (d.arquivo === EXEMPLO || !d.leitura) return; const g = resumir(d, cfg), v = versionar(d, g), p = poligono(d), r = p && avaliar(d, p, cfg);
  enfileirar({ conferencia: { id: v.id, tipo: 'conferencia', arquivo: semCpf(d.arquivo), titulo: d.titulo, matricula: d.dados.matricula, imovel: d.dados.imovel, sistema: Geo.isReady(d.crs) ? Geo.describe(d.crs) : '', area: r?.check?.area ?? null, vertices: p?.vertices.length ?? null, situacao: situacao(d, r) }, versao: v.versao, evento: evento(acao, detalhe, formato) });
  copiar(d, cfg);
}
export function anotarConv(acao: string, o: object, c: Conversao, detalhe = '', formato?: string) {
  const v = versionar(o, { v: 1, tipo: 'conversao', conv: c });
  enfileirar({ conferencia: { id: v.id, tipo: 'conversao', arquivo: semCpf(c.nome), titulo: c.nome.replace(/\.[^.]+$/, ''), matricula: '', imovel: '', sistema: Geo.isLocal(c.crs) ? 'Sistema local' : Geo.describe(c.crs), area: null, vertices: null, situacao: 'Convertida' }, versao: v.versao, evento: evento(acao, detalhe + (v.versao ? '' : ' (desenho grande demais para guardar)'), formato) });
}

/* Fila: guardada no navegador até o servidor confirmar, para não perder o que foi feito sem internet. */
interface Item { k?: number; usuario: string; r: unknown }
let banco: Promise<IDBDatabase> | null = null, naMemoria: Item[] = [], enviando = false, ouvintes: ((n: number) => void)[] = [], gravando: Promise<unknown> = Promise.resolve();
const abrir = () => (banco ??= new Promise((ok, nao) => { const q = indexedDB.open('geo-reurb', 1); q.onupgradeneeded = () => q.result.createObjectStore('fila', { keyPath: 'k', autoIncrement: true }); q.onsuccess = () => ok(q.result); q.onerror = () => nao(q.error); }));
const loja = async <T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const b = await abrir(); return new Promise((ok, nao) => { const t = b.transaction('fila', modo), q = f(t.objectStore('fila')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => nao(t.error); }); };
const todos = async (u: string): Promise<Item[]> => { let l: Item[] = []; try { l = await loja<Item[]>('readonly', s => s.getAll()); } catch { /* sem armazenamento: vale a memória */ } return [...l, ...naMemoria].filter(x => x.usuario === u); };
const tirar = async (x: Item) => { if (x.k == null) naMemoria = naMemoria.filter(y => y !== x); else await loja('readwrite', s => s.delete(x.k!)); };
export const aoMudarFila = (f: (n: number) => void) => { ouvintes.push(f); return () => { ouvintes = ouvintes.filter(x => x !== f); }; };
export const pendentes = async () => { const p = perfil(); await gravando; return p ? (await todos(p.id)).length : 0; };
const avisar = async () => { const n = await pendentes(); ouvintes.forEach(f => f(n)); };

function enfileirar(r: unknown) {
  const u = perfil(); if (!u) return; const x: Item = { usuario: u.id, r };
  gravando = gravando.then(() => loja('readwrite', s => s.add(x))).catch(() => { delete x.k; naMemoria.push(x); }).then(() => { void enviar(); }); // em ordem: a versão chega antes de quem aponta para ela
}
export async function enviar(): Promise<void> {
  if (enviando) return; enviando = true; let parou = false;
  const rodar = async () => {
    for (;;) {
      const u = perfil(), x = u && (await todos(u.id))[0]; if (!x) return;
      try { await registrarNoServidor(x.r); } catch (e) { const s = e instanceof ErroServidor ? e.status : 0; if (!s || s >= 500 || [401, 403, 408, 429].includes(s)) { parou = true; return; } console.warn('Registro do histórico recusado:', (e as Error).message); } // recusado em definitivo: não trava os seguintes
      await tirar(x); await avisar();
    }
  };
  try { await (navigator.locks ? navigator.locks.request('geo-reurb-fila', rodar) : rodar()); } finally { enviando = false; }
  if (!parou && (await pendentes())) setTimeout(() => void enviar(), 500); await avisar();
}
if (typeof window !== 'undefined') { window.addEventListener('online', () => void enviar()); setInterval(() => { if (perfil() && navigator.onLine) void enviar(); }, 60000); }

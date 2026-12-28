/* Cópia do documento no próprio aparelho: o arquivo, o texto, as imagens do OCR e as correções. Nada daqui é enviado.
   O histórico no servidor guarda só os dados conferidos; esta cópia devolve o original e os recortes ao reabrir. */
import { divergente, duvidosa, type Palavra } from './duvidas';
import { completarDados, novoDoc, type Config, type Doc, type LeituraOcr } from './documento';
import type { Poligono, Vertice } from '../motor/tipos';

const VALE = 183 * 864e5, VALE_ANALISE = 7 * 864e5; // mesmo prazo do histórico, contado do último uso
/** Parte que não muda depois da leitura; fica separada para não regravar o arquivo a cada correção. */
interface Pesada { k: string; arquivos: File[]; imagens: Blob[]; tam: number }
interface Leve { k: string; usuario: string; id: string; em: number; tam: number; versoes: string[]; doc: Omit<Doc, 'arquivos' | 'ocr'> & { ocr: Omit<LeituraOcr, 'imagens'> | null }; cfg: Config }

let banco: Promise<IDBDatabase> | null = null;
const abrir = () => (banco ??= new Promise<IDBDatabase>((ok, nao) => { const q = indexedDB.open('geo-reurb-docs', 1); q.onupgradeneeded = () => { q.result.createObjectStore('leve', { keyPath: 'k' }); q.result.createObjectStore('pesada', { keyPath: 'k' }); }; q.onsuccess = () => ok(q.result); q.onerror = () => nao(q.error); }).catch(e => { banco = null; throw e; }));
const usar = async <T>(modo: IDBTransactionMode, f: (leve: IDBObjectStore, pesada: IDBObjectStore) => IDBRequest<T> | void): Promise<T> => { const b = await abrir(); return new Promise((ok, nao) => { const t = b.transaction(['leve', 'pesada'], modo), q = f(t.objectStore('leve'), t.objectStore('pesada')); t.oncomplete = () => ok((q ? q.result : undefined) as T); t.onerror = t.onabort = () => nao(t.error); }); };
const todas = () => usar<Leve[]>('readonly', l => l.getAll() as IDBRequest<Leve[]>), apagar = (ks: string[]) => usar<void>('readwrite', (l, p) => { ks.forEach(k => { l.delete(k); p.delete(k); }); });

const gravados = new WeakSet<Doc>(); let vez: Promise<unknown> = Promise.resolve();
/** Guarda ou atualiza a cópia. Sem espaço, apaga as mais antigas; se ainda assim não couber, segue sem cópia. */
export function guardar(usuario: string, id: string, versoes: string[], d: Doc, cfg: Config): Promise<void> {
  if (!d.arquivos.length && !d.texto.trim()) return Promise.resolve(); // reaberto sem o original: não há o que guardar
  const k = usuario + '|' + id, { arquivos, ocr, ...resto } = d, tam = arquivos.reduce((t, f) => t + f.size, 0) + (ocr?.imagens.reduce((t, b) => t + b.size, 0) ?? 0);
  const leve: Leve = structuredClone({ k, usuario, id, em: Date.now(), tam, versoes: versoes.slice(-60), doc: { ...resto, ocr: ocr && { paginas: ocr.paginas, conf: ocr.conf, palavras: ocr.palavras, soltas: ocr.soltas, outras: ocr.outras } }, cfg }), pesada: Pesada | null = gravados.has(d) ? null : { k, arquivos, imagens: ocr?.imagens ?? [], tam };
  const gravar = () => usar<void>('readwrite', (l, p) => { l.put(leve); if (pesada) p.put(pesada); });
  const f = vez.then(async () => {
    for (let i = 0; ; i++) try { await gravar(); gravados.add(d); return; } catch (e) { const velhas = i < 5 ? (await todas()).filter(x => x.k !== k).sort((a, b) => a.em - b.em).slice(0, 5) : []; if (!velhas.length) throw e; await apagar(velhas.map(x => x.k)); }
  }).catch(e => { console.warn('Cópia do documento não guardada neste aparelho:', (e as Error)?.message ?? e); });
  vez = f; return f;
}
export interface Copia { doc: Doc; cfg: Config; versoes: string[] }
export async function buscar(usuario: string, id: string): Promise<Copia | null> {
  try {
    await vez; const k = usuario + '|' + id, l = await usar<Leve | undefined>('readonly', s => s.get(k) as IDBRequest<Leve | undefined>), p = l && await usar<Pesada | undefined>('readonly', (_, s) => s.get(k) as IDBRequest<Pesada | undefined>); if (!l || !p) return null;
    const doc = novoDoc({ ...l.doc, arquivos: p.arquivos, ocr: l.doc.ocr && { ...l.doc.ocr, imagens: p.imagens }, reaberto: true }); gravados.add(doc); completarDados(doc, doc.texto); return { doc, cfg: l.cfg, versoes: l.versoes };
  } catch { return null; }
}
export const esquecer = (id: string) => vez = vez.then(async () => apagar((await todas()).filter(x => x.id === id).map(x => x.k))).catch(() => {});
/** Apaga as cópias da pessoa neste aparelho. Os documentos abertos na tela voltam a ser guardados se forem alterados. */
export const esquecerTudo = async (usuario: string) => { await vez; await apagar((await todas()).filter(x => x.usuario === usuario).map(x => x.k)); };
export async function ocupado(usuario: string): Promise<{ n: number; bytes: number }> { try { await vez; const l = (await todas()).filter(x => x.usuario === usuario); return { n: l.length, bytes: l.reduce((t, x) => t + x.tam, 0) }; } catch { return { n: 0, bytes: 0 }; } }
/** Na abertura do site: tira o que passou do prazo. */
export const limpar = async (agora = Date.now()) => { try { const l = (await todas()).filter(x => agora - x.em > (x.id.startsWith('analise-') ? VALE_ANALISE : VALE)); if (l.length) await apagar(l.map(x => x.k)); } catch { /* sem armazenamento */ } };

type Lido = Vertice & { legPos?: [number, number] };
const igual = (a?: number | null, b?: number | null) => a != null && b != null && Math.abs(a - b) < 0.0005;
/** Devolve o original a um documento reaberto sem ele, mantendo as correções. Falso quando os vértices não batem: é outro documento. */
export function juntarOriginal(d: Doc, o: Doc): boolean {
  if (!d.leitura || !o.leitura) return false; const pares: [Lido, Lido][] = []; let total = 0;
  d.leitura.polygons.forEach((p: Poligono, i) => { const livres = [...(o.leitura!.polygons[i]?.vertices ?? [])] as Lido[]; p.vertices.forEach(v => { if (v.read?.name == null && v.read?.e == null) return; total++; const r = v.read, k = livres.findIndex(w => (w.read?.name ?? w.name) === (r?.name ?? v.name) && (igual(w.read?.e, r?.e) && igual(w.read?.n, r?.n) || r?.e == null)); if (k >= 0) pares.push([v, livres.splice(k, 1)[0]]); }); });
  if (!total || pares.length < total * 0.6) return false;
  pares.forEach(([v, w]) => { v.pos = w.pos; if (w.legPos) v.legPos = w.legPos; });
  // o que a pessoa já decidiu continua decidido
  if (o.ocr) { const abertas = new Map<string, number>(); d.duvidas?.forEach(q => abertas.set(q[2], (abertas.get(q[2]) ?? 0) + 1)); o.ocr.palavras.forEach((w: Palavra) => { if (!duvidosa(w) || !divergente(w) || !dentro(pares, w, o.base)) return; const n = abertas.get(w.t) ?? 0; if (n) abertas.set(w.t, n - 1); else w.ok = true; }); }
  d.leitura.crs.evidence = o.leitura.crs.evidence; Object.assign(d, { arquivos: o.arquivos, texto: o.texto, extraido: o.extraido, lido: o.lido, base: o.base, ocr: o.ocr, duvidas: undefined }); completarDados(d, o.texto); return true;
}
const dentro = (pares: [Lido, Lido][], w: Palavra, base: number) => pares.some(([, v]) => [v.pos, v.legPos].some(q => q && w.b > q[0] + base && w.a < q[1] + base));

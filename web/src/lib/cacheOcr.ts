/* Páginas já lidas por OCR, guardadas só neste navegador por 7 dias. Outra busca, ou continuar depois de cancelar, não repete a leitura. */
import type { Leitura } from './paginas';
const PRAZO = 7 * 864e5, LOJA = 'paginas';
interface Reg { k: string; em: number; v: Leitura }
let banco: Promise<IDBDatabase> | null = null;
const abrir = () => (banco ??= new Promise<IDBDatabase>((ok, nao) => { const q = indexedDB.open('geo-reurb-ocr', 1); q.onupgradeneeded = () => { q.result.createObjectStore(LOJA, { keyPath: 'k' }).createIndex('em', 'em'); }; q.onsuccess = () => ok(q.result); q.onerror = () => nao(q.error); }).catch(e => { banco = null; throw e; }));
const usar = async <T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> => { const b = await abrir(); return new Promise((ok, nao) => { const t = b.transaction(LOJA, modo), q = f(t.objectStore(LOJA)); t.oncomplete = () => ok((q ? q.result : undefined) as T); t.onerror = t.onabort = () => nao(t.error); }); };
/** SHA-256 do conteúdo: o nome do arquivo não importa. */
export async function impressao(f: Blob): Promise<string> { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join(''); } catch { return ''; } }
export async function lembrar(k: string): Promise<Leitura | null> { try { const r = await usar<Reg | undefined>('readonly', s => s.get(k) as IDBRequest<Reg | undefined>); return r && Date.now() - r.em < PRAZO ? r.v : null; } catch { return null; } }
/** Sem espaço ou sem armazenamento, a leitura segue sem cópia. */
export async function anotarPagina(k: string, v: Leitura) { try { await usar<void>('readwrite', s => { s.put({ k, em: Date.now(), v }); }); } catch { /* segue sem cópia */ } }
export async function limparOcr(tudo = false) { try { await usar<void>('readwrite', s => { if (tudo) { s.clear(); return; } const q = s.index('em').openCursor(IDBKeyRange.upperBound(Date.now() - PRAZO)); q.onsuccess = () => { const c = q.result; if (c) { c.delete(); c.continue(); } }; }); } catch { /* sem armazenamento */ } }

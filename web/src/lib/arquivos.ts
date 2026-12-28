let ouvintes: ((nome: string) => void)[] = [];
export const aoBaixar = (f: (nome: string) => void) => { ouvintes.push(f); return () => { ouvintes = ouvintes.filter(x => x !== f); }; };
export function baixar(dado: BlobPart, nome: string, tipo: string) {
  const u = URL.createObjectURL(new Blob([dado], { type: tipo })), a = document.createElement('a');
  a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); ouvintes.forEach(f => f(nome));
}
export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const nomeArquivo = (s: string) => (semAcento(s).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'perimetro').slice(0, 80);
export const erro = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ZIP sem compressão */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(b: Uint8Array) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
export interface Entrada { name: string; data: string | Uint8Array<ArrayBuffer> }
export function zip(files: Entrada[]): Blob {
  const enc = new TextEncoder(), parts: Uint8Array<ArrayBuffer>[] = [], dir: Uint8Array<ArrayBuffer>[] = [], d = new Date(); let off = 0, size = 0;
  const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  const rec = (a: number[][]) => { const b = new Uint8Array(a.reduce((s, x) => s + x[1], 0)), v = new DataView(b.buffer); let p = 0; a.forEach(([x, n]) => { if (n === 4) v.setUint32(p, x, true); else v.setUint16(p, x, true); p += n; }); return b; };
  files.forEach(f => {
    const n = enc.encode(f.name), b = typeof f.data === 'string' ? enc.encode(f.data) : f.data, c = crc32(b);
    const common = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [c, 4], [b.length, 4], [b.length, 4], [n.length, 2], [0, 2]];
    const head = rec([[0x04034b50, 4], ...common]), cd = rec([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [off, 4]]);
    parts.push(head, n, b); dir.push(cd, n); off += head.length + n.length + b.length; size += cd.length + n.length;
  });
  if (off + size > 0xFFFFFFFF || files.length > 65535) throw new Error('O lote passou de 4 GB. Divida em partes menores.');
  return new Blob([...parts, ...dir, rec([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [off, 4], [0, 2]])], { type: 'application/zip' });
}
export interface NoZip { name: string; ler: () => Promise<Uint8Array<ArrayBuffer>> }
/** Conteúdo de um ZIP (KMZ, Shapefile compactado, Word e planilhas). */
export function abrirZip(buf: ArrayBuffer): NoZip[] {
  const v = new DataView(buf), dec = new TextDecoder(), ruim = () => new Error('O arquivo compactado está incompleto ou corrompido.'); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw ruim();
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true), out: NoZip[] = [];
  try {
    for (let i = 0; i < n; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw ruim();
      const cifrado = v.getUint16(p + 8, true) & 1, m = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), name = dec.decode(new Uint8Array(buf, p + 46, nl)), at = v.getUint32(p + 42, true);
      if (!name.endsWith('/')) out.push({ name, ler: async () => {
        if (cifrado) throw new Error('O arquivo está protegido por senha. Envie uma cópia sem senha.'); if (m !== 0 && m !== 8) throw new Error('Tipo de compactação não aceito em ' + name + '.');
        const b = new Uint8Array(buf, at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), size); if (m === 0) return b;
        try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); } catch { throw ruim(); }
      } });
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch (x) { throw x instanceof RangeError ? ruim() : x; }
  return out;
}
/** Texto em UTF-8, UTF-16 ou Windows-1252; o XML pode declarar a codificação. */
export function decodificar(b: ArrayBuffer | Uint8Array<ArrayBuffer>): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b); if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u); if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u);
  if (/^\s*<\?xml[^>]*encoding\s*=\s*["'](?:iso-8859-1|windows-1252|latin-?1)["']/i.test(new TextDecoder('latin1').decode(u.subarray(0, 200)))) return new TextDecoder('windows-1252').decode(u);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return new TextDecoder('windows-1252').decode(u); }
}
/** Copia para a área de transferência; em navegador que recusa, usa o modo antigo. */
export async function copiarTexto(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* sem permissão */ }
  const a = document.createElement('textarea'), foco = document.activeElement as HTMLElement | null; a.value = t; a.readOnly = true; a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* não dá */ } a.remove(); foco?.focus(); return ok;
}

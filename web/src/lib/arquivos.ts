export function baixar(dado: BlobPart, nome: string, tipo: string) {
  const u = URL.createObjectURL(new Blob([dado], { type: tipo })), a = document.createElement('a');
  a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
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
export async function kmlDoKmz(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf), dec = new TextDecoder(); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('KMZ inválido.');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const m = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), name = dec.decode(new Uint8Array(buf, p + 46, nl)), at = v.getUint32(p + 42, true);
    if (/\.kml$/i.test(name)) { const b = new Uint8Array(buf, at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), size); return dec.decode(m === 0 ? b : await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error('O KMZ não contém arquivo KML.');
}

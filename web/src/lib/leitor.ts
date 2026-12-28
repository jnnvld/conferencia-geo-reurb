/* Arquivos -> texto, tudo no navegador. PDF com texto é lido direto; digitalizado e imagem passam por OCR. */
import type { PDFPageProxy } from 'pdfjs-dist';
import type { Worker as OcrWorker } from 'tesseract.js';
import { inclinacao, tirarLinhas, tratar } from './imagem';
import { decodificar } from './arquivos';
import { ehEscritorio, ehExcel2003, excel2003, lerEscritorio } from './escritorio';
import { ehAnexo, ehVetor, lerVetor, paraTexto } from './vetores';
import { parseXml } from '../motor/xml.js';
import type { FolhaLida } from './achar';
import { juntar, type Caixa, type Lida, type Palavra } from './duvidas';
type Aviso = (p: number, msg: string) => void;
interface Opcoes { pages: string; forceOcr: boolean; sinal?: AbortSignal }
const seguir = (o: Opcoes) => { if (o.sinal?.aborted) throw new Error('Leitura cancelada.'); };
export interface Lido { text: string; ocrPages: number; confidence: number | null; palavras: Palavra[]; imagens: Blob[]; soltas: string[]; folhas: FolhaLida[] }
interface Parte { text: string; ocrPages: number; conf: number; palavras: Palavra[]; imagens: Blob[]; soltas: string[]; folhas: FolhaLida[] }
const bib = (p: string) => new URL('bib/' + p, document.baseURI).href;

// Dois leitores em paralelo quando o computador aguenta; senão, um faz as duas leituras em sequência.
const N = (navigator.hardwareConcurrency || 2) >= 4 && ((navigator as { deviceMemory?: number }).deviceMemory ?? 4) >= 4 ? 2 : 1;
let ocrP: Promise<OcrWorker[]> | null = null, noOcr: ((i: number, m: { status: string; progress: number }) => void) | null = null;
function ocrWorkers() {
  return ocrP ??= import('tesseract.js').then(async m => {
    const criar = m.createWorker ?? (m as unknown as { default: typeof m }).default.createWorker;
    return Promise.all(Array.from({ length: N }, async (_, i) => {
      const w = await criar('por', 1, { workerPath: bib('ocr/worker.min.js'), corePath: bib('ocr'), langPath: bib('ocr'), workerBlobURL: false, gzip: true, logger: x => noOcr?.(i, x) });
      await w.setParameters({ preserve_interword_spaces: '1' }); return w;
    }));
  }).catch(e => { ocrP = null; throw new Error('Não foi possível iniciar o OCR: ' + (e?.message || e)); });
}
const tela = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return { c, x }; };
function endireitar(c: HTMLCanvasElement): HTMLCanvasElement {
  const k = Math.min(1, 1100 / c.width), p = tela(Math.round(c.width * k), Math.round(c.height * k)); p.x.imageSmoothingQuality = 'high'; p.x.drawImage(c, 0, 0, p.c.width, p.c.height);
  const { limpa } = tratar(p.x.getImageData(0, 0, p.c.width, p.c.height).data, p.c.width, p.c.height), a = inclinacao(limpa, p.c.width, p.c.height); if (!a) return c;
  const r = a * Math.PI / 180, s = Math.abs(Math.sin(r)), q = Math.cos(r), o = tela(Math.round(c.width * q + c.height * s), Math.round(c.height * q + c.width * s)); o.x.imageSmoothingQuality = 'high';
  o.x.translate(o.c.width / 2, o.c.height / 2); o.x.rotate(-r); o.x.drawImage(c, -c.width / 2, -c.height / 2); return o.c;
}
function cinza(g: Uint8Array, w: number, h: number) { const t = tela(w, h), im = t.x.createImageData(w, h); for (let i = 0; i < g.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = g[i]; im.data[i * 4 + 3] = 255; } t.x.putImageData(im, 0, 0); return t.c; }
async function ocr(original: HTMLCanvasElement, aviso: (p: number, carregando: boolean) => void): Promise<Parte> {
  aviso(0, true); const ws = await ocrWorkers(), c = endireitar(original), w = c.width, h = c.height;
  const { limpa, simples } = tratar(c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data, w, h); tirarLinhas(limpa, w, h);
  const prog = [0, 0]; let vez = 0; noOcr = (i, m) => { if (m.status === 'recognizing text') { prog[N === 2 ? i : vez] = m.progress; aviso((prog[0] + prog[1]) / 2, false); } };
  const ler = async (k: OcrWorker, g: Uint8Array): Promise<Lida[]> => { const r = await k.recognize(cinza(g, w, h), {}, { text: false, blocks: true }); let n = 0; return (r.data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => { n++; return l.words.filter(x => x.text.trim()).map((x): Lida => ({ t: x.text.trim(), conf: x.confidence, linha: n, box: [x.bbox.x0, x.bbox.y0, x.bbox.x1, x.bbox.y1] })); }))); };
  try {
    let A: Lida[], B: Lida[]; if (N === 2) [A, B] = await Promise.all([ler(ws[0], limpa), ler(ws[1], simples)]); else { A = await ler(ws[0], limpa); vez = 1; B = await ler(ws[0], simples); }
    const r = juntar(A, B), im = await new Promise<Blob>((ok, er) => c.toBlob(b => (b ? ok(b) : er(new Error('Não foi possível guardar a imagem da página.'))), 'image/jpeg', 0.8));
    return { text: r.text, ocrPages: 1, conf: r.conf, palavras: r.palavras, imagens: [im], soltas: r.soltas, folhas: [{ f: 0, n: 1, total: 1, a: 0, b: r.text.length, p: 0 }] };
  } finally { noOcr = null; }
}
/** Junta páginas ou arquivos, levando as posições das palavras para o texto completo. */
function somar(l: Parte[]): Parte {
  const o: Parte = { text: '', ocrPages: 0, conf: 0, palavras: [], imagens: [], soltas: [], folhas: [] };
  l.forEach((q, i) => { if (i) o.text += '\n'; const d = o.text.length, p = o.imagens.length; q.palavras.forEach(w => o.palavras.push({ ...w, a: w.a + d, b: w.b + d, p: w.p + p })); q.folhas.forEach(z => o.folhas.push({ ...z, a: z.a + d, b: z.b + d, p: z.p < 0 ? -1 : z.p + p })); o.text += q.text; o.ocrPages += q.ocrPages; o.conf += q.conf; o.imagens.push(...q.imagens); o.soltas.push(...q.soltas); });
  return o;
}
const soTexto = (text: string): Parte => ({ text, ocrPages: 0, conf: 0, palavras: [], imagens: [], soltas: [], folhas: [{ f: 0, n: 1, total: 1, a: 0, b: text.length, p: -1 }] });
export function paginas(s: string, total: number): number[] {
  if (!s.trim()) return Array.from({ length: total }, (_, i) => i + 1);
  const out = new Set<number>();
  s.split(/[,;]/).forEach(p => { const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(p); if (!m) throw new Error('Páginas inválidas. Use, por exemplo, 2-4, 7.'); for (let i = +m[1]; i <= Math.min(total, +(m[2] || m[1])); i++) if (i > 0) out.add(i); });
  if (!out.size) throw new Error('O PDF tem ' + total + ' página(s); nenhuma está no intervalo informado.');
  return [...out].sort((a, b) => a - b);
}
/** Texto da página e onde cada pedaço dele está (canto, direção e tamanho, em pontos do PDF). */
async function textoDaPagina(page: PDFPageProxy) {
  const itens: { a: number; b: number; s: string; m: number[]; w: number; h: number }[] = [];
  const c = await page.getTextContent(); let s = '', y: number | null = null, fim: number | null = null;
  c.items.forEach(i => {
    if (!('str' in i)) return; const ny = i.transform[5], h = Math.abs(i.transform[3]) || 10;
    if (y != null && Math.abs(ny - y) > h * 0.5) { if (!s.endsWith('\n')) s += '\n'; } else if (fim != null && i.transform[4] - fim > h * 0.15 && !/\s$/.test(s)) s += ' ';
    if (i.str.trim()) itens.push({ a: s.length, b: s.length + i.str.length, s: i.str, m: i.transform as number[], w: i.width, h: Math.hypot(i.transform[2], i.transform[3]) || 10 }); s += i.str; if (i.str.trim()) { y = ny; fim = i.transform[4] + i.width; }
  });
  return { s, itens };
}
async function abrirLib() {
  const [lib, trab] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  lib.GlobalWorkerOptions.workerSrc = trab.default; return lib;
}
const abrir = (lib: Awaited<ReturnType<typeof abrirLib>>, data: ArrayBuffer) => lib.getDocument({ data, cMapUrl: bib('pdf/cmaps/'), cMapPacked: true, standardFontDataUrl: bib('pdf/standard_fonts/'), wasmUrl: bib('pdf/wasm/'), iccUrl: bib('pdf/iccs/') });
/** Cobre de branco o texto em pé na margem (assinatura digital), que o OCR misturaria às linhas do documento. */
async function apagarCarimbo(page: PDFPageProxy, vp: ReturnType<PDFPageProxy['getViewport']>, c: HTMLCanvasElement) {
  const x = c.getContext('2d')!; x.fillStyle = '#fff';
  (await page.getTextContent()).items.forEach(i => {
    if (!('str' in i) || !i.str.trim() || !i.width) return; const [a, b, , , e, f] = i.transform as number[], h = Math.hypot(a, b); if (Math.abs(b) < 0.9 * h) return;
    const s = Math.sign(b), p = vp.convertToViewportPoint(e - s * h, f), q = vp.convertToViewportPoint(e + s * h * 0.3, f + s * i.width); x.fillRect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
  });
}
/** Páginas do PDF como imagem, para mostrar o original em qualquer aparelho (no Android o navegador não abre PDF dentro do site). */
export async function verPdf(file: File, pagina: (b: Blob, n: number, total: number) => void, sinal: AbortSignal) {
  const lib = await abrirLib(), tarefa = abrir(lib, await file.arrayBuffer());
  try {
    const pdf = await tarefa.promise;
    for (let n = 1; n <= pdf.numPages && !sinal.aborted; n++) {
      const page = await pdf.getPage(n), b = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(3, 1600 / b.width) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await page.render({ canvas: c, viewport: vp }).promise; page.cleanup(); const im = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.85)); if (im && !sinal.aborted) pagina(im, n, pdf.numPages);
    }
  } finally { await tarefa.destroy(); }
}
/** Uma página por vez, com a posição de qualquer trecho do texto dela. O PDF fica aberto até "fechar". */
export async function abrirPdf(file: File) {
  const lib = await abrirLib(), tarefa = abrir(lib, await file.arrayBuffer()), pdf = await tarefa.promise;
  return { fechar: () => void tarefa.destroy(), async pagina(n: number): Promise<{ img: Blob; caixas: (a: number, b: number) => Caixa[] }> {
    const page = await pdf.getPage(n), v = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(3, 1600 / v.width) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvas: c, viewport: vp }).promise; const { itens } = await textoDaPagina(page); page.cleanup(); const x = c.getContext('2d')!, img = await new Promise<Blob>((ok, er) => c.toBlob(b => (b ? ok(b) : er(new Error('Não foi possível mostrar a página.'))), 'image/jpeg', 0.85));
    return { img, caixas: (a, b) => itens.filter(i => i.b > a && i.a < b).map(i => { // o PDF informa a largura do pedaço inteiro; dentro dele, a posição segue a largura das letras
      x.font = '20px Arial, sans-serif'; const L = (n: number) => x.measureText(i.s.slice(0, Math.max(0, n))).width / (x.measureText(i.s).width || 1) * i.w, k0 = L(a - i.a), k1 = L(b - i.a), r = Math.hypot(i.m[0], i.m[1]) || 1, u = [i.m[0] / r, i.m[1] / r], p = ([k, h]: number[]) => vp.convertToViewportPoint(i.m[4] + u[0] * k - u[1] * h, i.m[5] + u[1] * k + u[0] * h), l = [[k0, -.25 * i.h], [k1, -.25 * i.h], [k0, i.h], [k1, i.h]].map(p);
      return [Math.min(...l.map(z => z[0])), Math.min(...l.map(z => z[1])), Math.max(...l.map(z => z[0])), Math.max(...l.map(z => z[1]))] as Caixa; }) };
  } };
}
/** Página digitalizada: uma imagem cobre boa parte dela. O texto que houver é só carimbo de assinatura ou protocolo. */
async function digitalizada(page: PDFPageProxy, OPS: Record<string, number>): Promise<boolean> {
  const l = await page.getOperatorList(), v = page.getViewport({ scale: 1 }), pilha: number[][] = []; let m = [1, 0, 0, 1, 0, 0];
  const vezes = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const imagens = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  for (let i = 0; i < l.fnArray.length; i++) {
    const f = l.fnArray[i], x = l.argsArray[i];
    if (f === OPS.save) pilha.push(m); else if (f === OPS.restore) m = pilha.pop() ?? m;
    else if (f === OPS.transform) m = vezes(m, Array.from(x as number[]));
    else if (f === OPS.paintFormXObjectBegin) { pilha.push(m); if (x?.[0]) m = vezes(m, Array.from(x[0] as number[])); } else if (f === OPS.paintFormXObjectEnd) m = pilha.pop() ?? m;
    else if (imagens.includes(f) && Math.abs(m[0] * m[3] - m[1] * m[2]) > 0.35 * v.width * v.height) return true;
  }
  return false;
}
async function lerPdf(file: File, o: Opcoes, aviso: Aviso): Promise<Parte> {
  const lib = await abrirLib(), tarefa = abrir(lib, await file.arrayBuffer());
  try {
    const pdf = await tarefa.promise.catch(e => { throw new Error(e?.name === 'PasswordException' ? 'O PDF tem senha. Remova a senha e tente de novo.' : 'Não foi possível abrir o PDF: ' + (e?.message || e)); });
    const lista = paginas(o.pages, pdf.numPages), out: Parte[] = [], por = (q: Parte, n: number) => out.push({ ...q, folhas: q.folhas.map(z => ({ ...z, n, total: pdf.numPages })) });
    for (let k = 0; k < lista.length; k++) {
      seguir(o); const page = await pdf.getPage(lista[k]), msg = 'Página ' + lista[k] + ' de ' + pdf.numPages; aviso(k / lista.length, msg);
      const s = o.forceOcr ? '' : (await textoDaPagina(page)).s;
      const letras = (s.match(/[A-Za-zÀ-ú0-9]/g) || []).length;
      if (letras < 80 || (letras < 1200 && await digitalizada(page, lib.OPS as unknown as Record<string, number>))) {
        const b = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(4, 2500 / Math.min(b.width, b.height)) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await page.render({ canvas: c, viewport: vp }).promise; await apagarCarimbo(page, vp, c);
        por(await ocr(c, (p, carr) => aviso((k + p) / lista.length, carr ? 'Carregando o OCR' : msg + ', lendo a imagem duas vezes')), lista[k]);
      } else por(soTexto(s), lista[k]);
    }
    return somar(out);
  } finally { await tarefa.destroy(); }
}
async function lerImagem(file: File, aviso: Aviso): Promise<Parte> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('O navegador não abre a imagem ' + file.name + '. Converta para PNG, JPG ou PDF.'); });
  const k = Math.min(3, Math.max(1, 2200 / Math.min(bmp.width, bmp.height)), 9000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
  return ocr(c, (p, carr) => aviso(p, carr ? 'Carregando o OCR' : 'Lendo ' + file.name + ' duas vezes'));
}
/** Desenho ou dado geográfico como tabela de vértices, para passar pela mesma conferência dos documentos. */
async function textoDoDesenho(f: File, todos: File[]): Promise<string> {
  if (/\.xml$/i.test(f.name)) { const t = decodificar(await f.arrayBuffer()); if (/urn:schemas-microsoft-com:office:spreadsheet/.test(t.slice(0, 1500))) { const r = parseXml(t); if (ehExcel2003(r)) return excel2003(r); } }
  return paraTexto(await lerVetor(/\.shp$/i.test(f.name) ? [f, ...todos.filter(x => x !== f)] : [f]), f.name);
}
let fila: Promise<unknown> = Promise.resolve();
/** Uma leitura por vez: o OCR usa muita memória. */
export function lerArquivos(files: File[], o: Opcoes, aviso: Aviso): Promise<Lido> {
  const p = fila.then(async () => {
    const out: Parte[] = [], anexos = files.filter(ehAnexo); if (anexos.length && !files.some(f => /\.shp$/i.test(f.name))) throw new Error('O arquivo ' + anexos[0].name + ' só acompanha o Shapefile. Envie também o .shp, ou o ZIP com todos.');
    const todos = files; files = files.filter(f => !ehAnexo(f));
    for (let i = 0; i < files.length; i++) {
      seguir(o); const f = files[i], rep: Aviso = (q, m) => aviso((i + q) / files.length, m); let r: Parte;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') r = await lerPdf(f, o, rep);
      else if (ehEscritorio(f.name)) { rep(0.2, 'Lendo ' + f.name); r = soTexto(await lerEscritorio(f)); }
      else if (/\.dwg$/i.test(f.name)) throw new Error('Este arquivo é um DWG. Abra no CAD, use "Salvar como" e escolha DXF; depois envie o DXF.');
      else if (ehVetor(f)) { rep(0.2, 'Lendo ' + f.name); r = soTexto(await textoDoDesenho(f, todos)); }
      else if (/\.(txt|csv|tsv|asc|md)$/i.test(f.name) || f.type.startsWith('text/')) r = soTexto(decodificar(await f.arrayBuffer()));
      else if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name)) r = await lerImagem(f, rep);
      else throw new Error('Formato não aceito: ' + f.name + '. São lidos PDF, imagens, Word, planilhas, TXT, CSV, KML, KMZ, XML, DXF, GeoJSON, GPX e Shapefile.');
      out.push({ ...r, folhas: r.folhas.map(z => ({ ...z, f: i })) });
    }
    seguir(o); const s = somar(out); return { ...s, confidence: s.ocrPages ? s.conf / s.ocrPages : null };
  });
  fila = p.catch(() => {}); return p;
}

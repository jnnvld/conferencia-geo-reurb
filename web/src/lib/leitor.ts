/* Arquivos -> texto, tudo no navegador. PDF com texto é lido direto; digitalizado e imagem passam por OCR. */
import { acordar } from './acordado';
import type { PDFPageProxy } from 'pdfjs-dist';
import type { Worker as OcrWorker } from 'tesseract.js';
import { adaptar, inclinacao, tirarLinhas, tratar } from './imagem';
import { decodificar } from './arquivos';
import { ehEscritorio, ehExcel2003, excel2003, lerEscritorio } from './escritorio';
import { ehAnexo, ehVetor, lerVetor, paraTexto } from './vetores';
import { parseXml } from '../motor/xml.js';
import type { FolhaLida } from './achar';
import { anotarPagina, impressao, lembrar } from './cacheOcr';
import { CONF_MIN, juntar, nota, type Caixa, type Lida, type Palavra } from './duvidas';
import type { Leitura, Outra } from './paginas';
type Aviso = (p: number, msg: string) => void;
/** Leitura de alta precisão: limiar adaptativo ajustável e, se houver, só um pedaço da página (frações da largura e da altura). */
export interface Alta { rigor: number; contraste: number; recorte?: Caixa }
export const ALTA: Alta = { rigor: 0.12, contraste: 1 };
interface Opcoes { pages: string; forceOcr: boolean; /** Fica com o texto de OCR que já veio no PDF. O normal é reler a página: ele costuma ter falhas. */ usarCamada?: boolean; sinal?: AbortSignal; alta?: Alta }
const seguir = (o: Opcoes) => { if (o.sinal?.aborted) throw new Error('Leitura cancelada.'); };
export interface Lido { text: string; ocrPages: number; confidence: number | null; palavras: Palavra[]; imagens: Blob[]; soltas: string[]; folhas: FolhaLida[]; outras: Outra[] }
type Parte = Leitura;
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
/** Encerra os leitores na hora. O próximo OCR abre outros. */
function encerrar() { const p = ocrP; ocrP = null; noOcr = null; void p?.then(l => l.forEach(w => void w.terminate())).catch(() => {}); }
/** Cancelar não espera a página acabar. */
const ouCancelar = <T,>(p: Promise<T>, s?: AbortSignal): Promise<T> => (!s ? p : new Promise((ok, nao) => { const para = () => { encerrar(); p.catch(() => {}); nao(new Error('Leitura cancelada.')); }; if (s.aborted) { para(); return; } s.addEventListener('abort', para, { once: true }); p.then(ok, nao).finally(() => s.removeEventListener('abort', para)); }));
/** A imagem pronta antes de chamar o leitor: se ele a convertesse, um cancelamento no meio cairia em um leitor já encerrado. */
const bytes = async (c: HTMLCanvasElement) => new Uint8Array(await (await new Promise<Blob>((ok, er) => c.toBlob(b => (b ? ok(b) : er(new Error('memória insuficiente para preparar a página'))), 'image/png'))).arrayBuffer());
const soltar = (...l: HTMLCanvasElement[]) => l.forEach(c => { c.width = c.height = 0; }); // devolve a memória sem esperar o navegador
const girar = (c: HTMLCanvasElement, g: number, k: number) => { const w = Math.round(c.width * k), h = Math.round(c.height * k), t = tela(g % 180 ? h : w, g % 180 ? w : h); t.x.imageSmoothingQuality = 'high'; t.x.translate(t.c.width / 2, t.c.height / 2); t.x.rotate(g * Math.PI / 180); t.x.drawImage(c, -w / 2, -h / 2, w, h); return t.c; };
const pixels = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
const raioDe = (c: HTMLCanvasElement) => Math.max(8, Math.round(Math.min(c.width, c.height) / 90));
const recortar = (c: HTMLCanvasElement, r?: Caixa) => { if (!r) return { c, x: 0, y: 0 }; const x = Math.round(r[0] * c.width), y = Math.round(r[1] * c.height), t = tela(Math.max(20, Math.round((r[2] - r[0]) * c.width)), Math.max(20, Math.round((r[3] - r[1]) * c.height))); t.x.drawImage(c, -x, -y); return { c: t.c, x, y }; };
const tela = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return { c, x }; };
/** Quanto a folha foi girada para ficar reta, para levar junto o que já tinha posição nela. */
const giro = new WeakMap<HTMLCanvasElement, number>();
function levar(l: Lida[], de: HTMLCanvasElement, para: HTMLCanvasElement): Lida[] { const r = -(giro.get(para) ?? 0), q = Math.cos(r), s = Math.sin(r); return l.map(w => { const x = (w.box[0] + w.box[2] - de.width) / 2, y = (w.box[1] + w.box[3] - de.height) / 2, X = x * q - y * s + para.width / 2, Y = x * s + y * q + para.height / 2, a = (w.box[2] - w.box[0]) / 2, b = (w.box[3] - w.box[1]) / 2; return { ...w, box: [X - a, Y - b, X + a, Y + b] }; }); }
function endireitar(c: HTMLCanvasElement): HTMLCanvasElement {
  const k = Math.min(1, 1100 / c.width), p = tela(Math.round(c.width * k), Math.round(c.height * k)); p.x.imageSmoothingQuality = 'high'; p.x.drawImage(c, 0, 0, p.c.width, p.c.height);
  const { limpa } = tratar(p.x.getImageData(0, 0, p.c.width, p.c.height).data, p.c.width, p.c.height), a = inclinacao(limpa, p.c.width, p.c.height); if (!a) return c;
  const r = a * Math.PI / 180, s = Math.abs(Math.sin(r)), q = Math.cos(r), o = tela(Math.round(c.width * q + c.height * s), Math.round(c.height * q + c.width * s)); o.x.imageSmoothingQuality = 'high';
  o.x.translate(o.c.width / 2, o.c.height / 2); o.x.rotate(-r); o.x.drawImage(c, -c.width / 2, -c.height / 2); giro.set(o.c, r); return o.c;
}
function cinza(g: Uint8Array, w: number, h: number) { const t = tela(w, h), im = t.x.createImageData(w, h); for (let i = 0; i < g.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = g[i]; im.data[i * 4 + 3] = 255; } t.x.putImageData(im, 0, 0); return t.c; }
type Ler = (g: Uint8Array, w: number, h: number, i?: number) => Promise<Lida[]>;
const media = (l: Lida[]) => (l.length ? l.reduce((s, w) => s + w.conf, 0) / l.length : 0);
/** Linhas em que as outras leituras discordam da principal, com as vizinhas: a busca procura nelas também. */
function divergentes(base: Lida[], l: Lida[], folga = 25): Outra[] {
  const tem = new Map<string, Caixa[]>(); base.forEach(w => tem.set(w.t, [...(tem.get(w.t) ?? []), w.box])); const dif = new Set<number>();
  l.forEach(w => { if (!tem.get(w.t)?.some(b => Math.abs(b[0] - w.box[0]) < folga && Math.abs(b[1] - w.box[1]) < folga)) [-1, 0, 1].forEach(k => dif.add(w.linha + k)); });
  return l.filter(w => dif.has(w.linha)).map(w => ({ p: 0, t: w.t, box: w.box, linha: w.linha }));
}
async function ocr(original: HTMLCanvasElement, aviso: (p: number, carregando: boolean) => void, sinal?: AbortSignal, alta?: Alta, girada = false, reta = false, camada: Lida[] = []): Promise<Parte> {
  aviso(0, true); const ws = await ouCancelar(ocrWorkers(), sinal), c = reta ? original : endireitar(original), { c: k, x: dx, y: dy } = recortar(c, alta?.recorte), w = k.width, h = k.height;
  const { limpa, simples } = tratar(pixels(k), w, h); tirarLinhas(limpa, w, h); const segunda = alta ? adaptar(simples, w, h, { ...alta, raio: raioDe(c) }) : simples;
  const prog = [0, 0]; let vez = 0; noOcr = (i, m) => { if (m.status === 'recognizing text' && vez < 2) { prog[N === 2 ? i : vez] = m.progress; aviso((prog[0] + prog[1]) / 2, false); } };
  const ler: Ler = async (g, w, h, i = 0) => { const t = cinza(g, w, h), foto = await bytes(t); soltar(t); if (sinal?.aborted) throw new Error('Leitura cancelada.');
    const r = await ouCancelar(ws[i % ws.length].recognize(foto as unknown as Blob, {}, { text: false, blocks: true }), sinal); let n = 0; return (r.data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => { n++; return l.words.filter(x => x.text.trim()).map((x): Lida => ({ t: x.text.trim(), conf: x.confidence, linha: n, box: [x.bbox.x0 + dx, x.bbox.y0 + dy, x.bbox.x1 + dx, x.bbox.y1 + dy] })); }))); };
  try {
    let L: Lida[][]; if (N === 2) L = await Promise.all([ler(limpa, w, h, 0), ler(segunda, w, h, 1)]); else { L = [await ler(limpa, w, h)]; vez = 1; L.push(await ler(segunda, w, h)); }
    vez = 2; const ordem = () => L.sort((a, b) => nota(b) - nota(a)); ordem();
    if (media(L[0]) < CONF_MIN) { L.push(await ler(alta ? simples : adaptar(simples, w, h, { raio: raioDe(c) }), w, h)); ordem(); } // papel manchado ou tinta fraca: terceira leitura
    if (media(L[0]) < 50 && !girada && !alta?.recorte) { // quase nada legível: a folha pode estar deitada ou de cabeça para baixo
      let melhor = 0, m = nota(L[0]) * 1.5 + 20; for (const g of [90, 270, 180]) { const t = girar(c, g, .6), q = tratar(pixels(t), t.width, t.height).limpa, n = nota(await ler(q, t.width, t.height)); soltar(t); if (n > m) { m = n; melhor = g; } }
      if (melhor) { const t = girar(c, melhor, 1); return await ocr(t, aviso, sinal, alta, true).finally(() => soltar(t)); }
    }
    const r = juntar(L[0], L[1]), im = await new Promise<Blob>((ok, er) => c.toBlob(b => (b ? ok(b) : er(new Error('Não foi possível guardar a imagem da página.'))), 'image/jpeg', 0.8));
    return { text: r.text, ocrPages: 1, conf: r.conf, palavras: r.palavras, imagens: [im], soltas: r.soltas, folhas: [{ f: 0, n: 1, total: 1, a: 0, b: r.text.length, p: 0 }], outras: L.slice(1).flatMap((l, i) => divergentes(L[0], l).map(x => ({ ...x, linha: x.linha + i * 10000 }))).concat(divergentes(L[0], levar(camada, original, c), 60).map(x => ({ ...x, linha: x.linha + 90000 }))) };
  } finally { noOcr = null; if (k !== c) soltar(k); if (c !== original) soltar(c); }
}
/** Usa a página guardada, se houver; senão lê e guarda. */
async function comCache(k: string, fazer: () => Promise<Parte>): Promise<Parte> { const g = k ? await lembrar(k) : null; if (g) return g; const r = await fazer(); if (k) await anotarPagina(k, r); return r; }
/** Muda quando a leitura mudar: resultado antigo não é reaproveitado. */
const chave = (h: string, n: number, alta?: Alta) => h && ['v3', h, n, alta ? [alta.rigor, alta.contraste, alta.recorte?.map(x => x.toFixed(4)) ?? ''].join('_') : 'normal'].join('|');
/** Junta páginas ou arquivos, levando as posições das palavras para o texto completo. */
function somar(l: Parte[]): Parte {
  const o: Parte = { text: '', ocrPages: 0, conf: 0, palavras: [], imagens: [], soltas: [], folhas: [], outras: [] };
  l.forEach((q, i) => { if (i) o.text += '\n'; const d = o.text.length, p = o.imagens.length; q.palavras.forEach(w => o.palavras.push({ ...w, a: w.a + d, b: w.b + d, p: w.p + p })); q.folhas.forEach(z => o.folhas.push({ ...z, a: z.a + d, b: z.b + d, p: z.p < 0 ? -1 : z.p + p })); o.text += q.text; o.ocrPages += q.ocrPages; o.conf += q.conf; o.imagens.push(...q.imagens); o.soltas.push(...q.soltas); q.outras.forEach(w => o.outras.push({ ...w, p: w.p + p, linha: w.linha })); });
  return o;
}
const soTexto = (text: string): Parte => ({ text, ocrPages: 0, conf: 0, palavras: [], imagens: [], soltas: [], folhas: [{ f: 0, n: 1, total: 1, a: 0, b: text.length, p: -1 }], outras: [] });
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
/** O texto de OCR que já vinha no PDF, palavra por palavra e na posição da imagem. Não vira texto do documento: ajuda a busca a achar o que o OCR do site leu diferente. */
function palavrasDaCamada(itens: Awaited<ReturnType<typeof textoDaPagina>>['itens'], s: string, page: PDFPageProxy, c: HTMLCanvasElement): Lida[] {
  const vp = page.getViewport({ scale: c.width / page.getViewport({ scale: 1 }).width }); let linha = 0, ate = 0;
  return itens.flatMap(t => { for (; ate < t.a; ate++) if (s[ate] === '\n') linha++; const n = Math.hypot(t.m[0], t.m[1]) || 1, ux = t.m[0] / n, uy = t.m[1] / n; return [...t.s.matchAll(/\S+/g)].map((m): Lida => { const A = t.w * m.index / t.s.length, B = t.w * (m.index + m[0].length) / t.s.length, p = [[A, 0], [B, 0], [A, t.h], [B, t.h]].map(([x, y]) => vp.convertToViewportPoint(t.m[4] + ux * x - uy * y, t.m[5] + uy * x + ux * y)), xs = p.map(q => q[0]), ys = p.map(q => q[1]); return { t: m[0], conf: 0, linha, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; }); });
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
      await pintar(page, c, vp); page.cleanup(); const im = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.85)); if (im && !sinal.aborted) pagina(im, n, pdf.numPages);
    }
  } finally { await tarefa.destroy(); }
}
/** Uma página por vez, com a posição de qualquer trecho do texto dela. O PDF fica aberto até "fechar". */
export async function abrirPdf(file: File) {
  const lib = await abrirLib(), tarefa = abrir(lib, await file.arrayBuffer()), pdf = await tarefa.promise;
  return { fechar: () => void tarefa.destroy(), async pagina(n: number): Promise<{ img: Blob; caixas: (a: number, b: number) => Caixa[] }> {
    const page = await pdf.getPage(n), v = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(3, 1600 / v.width) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pintar(page, c, vp); const { itens } = await textoDaPagina(page); page.cleanup(); const x = c.getContext('2d')!, img = await new Promise<Blob>((ok, er) => c.toBlob(b => (b ? ok(b) : er(new Error('Não foi possível mostrar a página.'))), 'image/jpeg', 0.85));
    return { img, caixas: (a, b) => itens.filter(i => i.b > a && i.a < b).map(i => { // o PDF informa a largura do pedaço inteiro; dentro dele, a posição segue a largura das letras
      x.font = '20px Arial, sans-serif'; const L = (n: number) => x.measureText(i.s.slice(0, Math.max(0, n))).width / (x.measureText(i.s).width || 1) * i.w, k0 = L(a - i.a), k1 = L(b - i.a), r = Math.hypot(i.m[0], i.m[1]) || 1, u = [i.m[0] / r, i.m[1] / r], p = ([k, h]: number[]) => vp.convertToViewportPoint(i.m[4] + u[0] * k - u[1] * h, i.m[5] + u[1] * k + u[0] * h), l = [[k0, -.25 * i.h], [k1, -.25 * i.h], [k0, i.h], [k1, i.h]].map(p);
      return [Math.min(...l.map(z => z[0])), Math.min(...l.map(z => z[1])), Math.max(...l.map(z => z[0])), Math.max(...l.map(z => z[1]))] as Caixa; }) };
  } };
}
/** Página digitalizada: uma imagem cobre boa parte dela. O texto que houver é só carimbo de assinatura ou protocolo. */
async function digitalizada(page: PDFPageProxy, OPS: Record<string, number>): Promise<false | 'imagem' | 'camada' | 'desenho'> {
  const l = await page.getOperatorList(), oculto = l.fnArray.some((f, i) => f === OPS.setTextRenderingMode && [l.argsArray[i]].flat()[0] === 3), v = page.getViewport({ scale: 1 }), pilha: number[][] = []; let m = [1, 0, 0, 1, 0, 0];
  const vezes = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const imagens = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  for (let i = 0; i < l.fnArray.length; i++) {
    const f = l.fnArray[i], x = l.argsArray[i];
    if (f === OPS.save) pilha.push(m); else if (f === OPS.restore) m = pilha.pop() ?? m;
    else if (f === OPS.transform) m = vezes(m, Array.from(x as number[]));
    else if (f === OPS.paintFormXObjectBegin) { pilha.push(m); if (x?.[0]) m = vezes(m, Array.from(x[0] as number[])); } else if (f === OPS.paintFormXObjectEnd) m = pilha.pop() ?? m;
    else if (imagens.includes(f) && Math.abs(m[0] * m[3] - m[1] * m[2]) > 0.35 * v.width * v.height) return oculto ? 'camada' : 'imagem';
  }
  return l.fnArray.some(q => imagens.includes(q)) || l.fnArray.filter(q => q === OPS.constructPath).length > 200 ? 'desenho' : false;
}
/** O PDF.js desenha no ritmo da animação da tela, que o navegador suspende com a aba escondida ou a tela bloqueada: a leitura parava ali. Aqui o desenho segue por mensagens, que continuam correndo. */
async function pintar(page: PDFPageProxy, canvas: HTMLCanvasElement, viewport: ReturnType<PDFPageProxy['getViewport']>) {
  const t = page.render({ canvas, viewport }), dentro = (t as unknown as { _internalRenderTask?: { _useRequestAnimationFrame?: boolean } })._internalRenderTask, ch = new MessageChannel(), fila: (() => void)[] = [];
  if (dentro) dentro._useRequestAnimationFrame = false; ch.port1.onmessage = () => fila.shift()?.(); t.onContinue = (segue: () => void) => { fila.push(segue); ch.port2.postMessage(0); };
  try { await t.promise; } finally { ch.port1.close(); }
}
const LADO_MAX = 16e6;
async function desenharPagina(page: PDFPageProxy) {
  const b = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(4, 2500 / Math.min(b.width, b.height), Math.sqrt(LADO_MAX / (b.width * b.height))) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; // cerca de 300 pontos por polegada em A4
  await pintar(page, c, vp); await apagarCarimbo(page, vp, c); return c;
}
const abrirOuDizer = (t: ReturnType<typeof abrir>) => t.promise.catch(e => { throw new Error(e?.name === 'PasswordException' ? 'O PDF tem senha. Remova a senha e tente de novo.' : 'Não foi possível abrir o PDF: ' + (e?.message || e)); });
/** Texto digital com fonte sem tabela de letras sai como símbolos: não serve, a página vai para o OCR. */
export const corrompido = (s: string) => { const l = s.replace(/\s/g, ''); return l.length > 40 && ((l.match(/[\uFFFD\uE000-\uF8FF\u0000-\u001F]/g)?.length ?? 0) > l.length * .05 || /(?:\(cid:\d+\).*){5}/.test(l) || (l.match(/[A-Za-zÀ-ú0-9.,;:()/-]/g)?.length ?? 0) < l.length * .6); };
async function lerPdf(file: File, o: Opcoes, aviso: Aviso): Promise<Parte> {
  const lib = await abrirLib(), tarefa = abrir(lib, await file.arrayBuffer()); let marca: Promise<string> | null = null;
  try {
    const pdf = await abrirOuDizer(tarefa), lista = paginas(o.pages, pdf.numPages), out: Parte[] = [], por = (q: Parte, n: number) => out.push({ ...q, folhas: q.folhas.map(z => ({ ...z, n, total: pdf.numPages })) });
    for (let k = 0; k < lista.length; k++) {
      seguir(o); const page = await pdf.getPage(lista[k]), msg = 'Página ' + lista[k] + ' de ' + pdf.numPages; aviso(k / lista.length, msg);
      const digital = await textoDaPagina(page), s = o.forceOcr ? '' : digital.s;
      const letras = (s.match(/[A-Za-zÀ-ú0-9]/g) || []).length;
      const tipo = await digitalizada(page, lib.OPS as unknown as Record<string, number>);
      if (letras < 15 || corrompido(s) || (tipo === 'camada' && !o.usarCamada) || (tipo && letras < (tipo === 'desenho' ? 80 : 1200))) por(await comCache(chave(await (marca ??= impressao(file)), lista[k], o.alta), async () => {
        const c = await desenharPagina(page); try { return await ocr(c, (p, carr) => aviso((k + p) / lista.length, carr ? 'Carregando o OCR' : msg + ', lendo a imagem duas vezes'), o.sinal, o.alta, false, false, tipo === 'camada' ? palavrasDaCamada(digital.itens, digital.s, page, c) : []); } finally { soltar(c); }
      }), lista[k]); else { const q = soTexto(s); if (tipo === 'camada') q.folhas[0].camada = true; por(q, lista[k]); } // texto invisível sobre a imagem: OCR de outro programa
      page.cleanup();
    }
    return somar(out);
  } finally { await tarefa.destroy(); }
}
async function desenharImagem(file: File) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('O navegador não abre a imagem ' + file.name + '. Converta para PNG, JPG ou PDF.'); });
  const k = Math.min(3, Math.max(1, 2200 / Math.min(bmp.width, bmp.height)), 9000 / Math.max(bmp.width, bmp.height), Math.sqrt(LADO_MAX / (bmp.width * bmp.height))), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); return c;
}
const lerImagem = async (file: File, o: Opcoes, aviso: Aviso) => comCache(chave(await impressao(file), 1, o.alta), async () => { const c = await desenharImagem(file); try { return await ocr(c, (p, carr) => aviso(p, carr ? 'Carregando o OCR' : 'Lendo ' + file.name + ' duas vezes'), o.sinal, o.alta); } finally { soltar(c); } });
/** Uma página aberta para alta precisão: mostra como o OCR vai enxergar e lê de novo a folha ou um recorte. */
export interface Bancada { w: number; h: number; original: string; tratada: (a: Alta) => string; ler: (a: Alta, sinal: AbortSignal, aviso: Aviso) => Promise<Leitura>; fechar: () => void }
/** "imagem" é a página como foi guardada na leitura, já reta: o recorte cai no lugar certo. */
export async function bancada(file: File, n: number, imagem?: Blob): Promise<Bancada> {
  let bruto: HTMLCanvasElement; const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  if (imagem) { const b = await createImageBitmap(imagem); bruto = tela(b.width, b.height).c; bruto.getContext('2d')!.drawImage(b, 0, 0); b.close(); } else if (pdf) { const t = abrir(await abrirLib(), await file.arrayBuffer()); try { bruto = await desenharPagina(await (await abrirOuDizer(t)).getPage(n)); } finally { await t.destroy(); } } else bruto = await desenharImagem(file);
  const c = imagem ? bruto : endireitar(bruto); if (c !== bruto) soltar(bruto); const k = Math.min(1, 1100 / c.width), p = tela(Math.round(c.width * k), Math.round(c.height * k)); p.x.imageSmoothingQuality = 'high'; p.x.drawImage(c, 0, 0, p.c.width, p.c.height); const { simples } = tratar(pixels(p.c), p.c.width, p.c.height), marca = impressao(file);
  return { w: c.width, h: c.height, original: p.c.toDataURL('image/jpeg', .85), tratada: a => { const t = cinza(adaptar(simples, p.c.width, p.c.height, a), p.c.width, p.c.height), u = t.toDataURL('image/png'); soltar(t); return u; }, fechar: () => soltar(c, p.c),
    ler: async (a, sinal, aviso) => comCache(chave(await marca, n, a) && chave(await marca, n, a) + '|reta', () => ocr(c, (q, carr) => aviso(q, carr ? 'Carregando o OCR' : 'Lendo a imagem duas vezes'), sinal, a, false, true)) };
}
/** Desenho ou dado geográfico como tabela de vértices, para passar pela mesma conferência dos documentos. */
async function textoDoDesenho(f: File, todos: File[]): Promise<string> {
  if (/\.xml$/i.test(f.name)) { const t = decodificar(await f.arrayBuffer()); if (/urn:schemas-microsoft-com:office:spreadsheet/.test(t.slice(0, 1500))) { const r = parseXml(t); if (ehExcel2003(r)) return excel2003(r); } }
  return paraTexto(await lerVetor(/\.shp$/i.test(f.name) ? [f, ...todos.filter(x => x !== f)] : [f]), f.name);
}
let fila: Promise<unknown> = Promise.resolve();
/** Uma leitura por vez: o OCR usa muita memória. */
export function lerArquivos(files: File[], o: Opcoes, aviso: Aviso): Promise<Lido> {
  const p = fila.then(async () => { const vivo = acordar(); let certo = false; try {
    const out: Parte[] = [], anexos = files.filter(ehAnexo); if (anexos.length && !files.some(f => /\.shp$/i.test(f.name))) throw new Error('O arquivo ' + anexos[0].name + ' só acompanha o Shapefile. Envie também o .shp, ou o ZIP com todos.');
    const todos = files; files = files.filter(f => !ehAnexo(f));
    for (let i = 0; i < files.length; i++) {
      seguir(o); const f = files[i], rep: Aviso = (q, m) => { vivo.anda((i + q) / files.length); aviso((i + q) / files.length, m); }; let r: Parte;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') r = await lerPdf(f, o, rep);
      else if (ehEscritorio(f.name)) { rep(0.2, 'Lendo ' + f.name); r = soTexto(await lerEscritorio(f)); }
      else if (/\.dwg$/i.test(f.name)) throw new Error('Este arquivo é um DWG. Abra no CAD, use "Salvar como" e escolha DXF; depois envie o DXF.');
      else if (ehVetor(f)) { rep(0.2, 'Lendo ' + f.name); r = soTexto(await textoDoDesenho(f, todos)); }
      else if (/\.(txt|csv|tsv|asc|md)$/i.test(f.name) || f.type.startsWith('text/')) r = soTexto(decodificar(await f.arrayBuffer()));
      else if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name)) r = await lerImagem(f, o, rep);
      else throw new Error('Formato não aceito: ' + f.name + '. São lidos PDF, imagens, Word, planilhas, TXT, CSV, KML, KMZ, XML, DXF, GeoJSON, GPX e Shapefile.');
      out.push({ ...r, folhas: r.folhas.map(z => ({ ...z, f: i })) });
    }
    seguir(o); const s = somar(out); certo = true; return { ...s, confidence: s.ocrPages ? s.conf / s.ocrPages : null };
  } finally { vivo.fim(certo); } });
  fila = p.catch(() => {}); return p.catch(e => { throw /out of memory|allocation failed|array buffer|invalid array length|getImageData/i.test(String(e?.message)) ? new Error('Faltou memória neste aparelho. Feche outras abas ou leia menos páginas por vez, usando o intervalo de páginas.') : e; });
}

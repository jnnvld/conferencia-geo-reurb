import { expect, test } from 'vitest';
import { Sample } from '../src/motor/amostra.js';
import { inclinacao, tirarLinhas, tratar } from '../src/lib/imagem';
import { deslocar, juntar, type Lida } from '../src/lib/duvidas';
import { avaliar, CONFIG, mudarTexto, mudouTexto, poligono as pol, travas, abertas, conferi, duvidas, editar, ler, novoDoc, poligono } from '../src/lib/documento';

const lidas = (t: string): Lida[] => t.split('\n').flatMap((l, n) => { let x = 0; return l.split(/\s+/).filter(Boolean).map((w): Lida => { const a = x; x += w.length * 10 + 10; return { t: w, conf: 95, linha: n, box: [a, n * 40, a + w.length * 10, n * 40 + 30] }; }); });

test('Fundo sombreado fica branco, carimbo colorido some e texto preto permanece', () => {
  const w = 480, h = 480, d = new Uint8ClampedArray(w * h * 4);
  const cor = (x: number, y: number, r: number, g: number, b: number) => d.set([r, g, b, 255], (y * w + x) * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = 1 - x / w * 0.5; cor(x, y, 240 * s, 225 * s, 180 * s); }
  for (let x = 40; x < 440; x += 3) { cor(x, 100, 30, 30, 30); cor(x, 300, 60, 80, 200); }
  const { limpa } = tratar(d, w, h), em = (x: number, y: number) => limpa[y * w + x];
  expect(em(60, 200)).toBeGreaterThan(225); expect(em(420, 200)).toBeGreaterThan(225); expect(em(40, 100)).toBeLessThan(120); expect(em(100, 300)).toBe(255);
});
test('Inclinação medida nos dois sentidos e nula na página reta', () => {
  const pagina = (gr: number) => { const w = 800, h = 1000, g = new Uint8Array(w * h).fill(255), t = Math.tan(gr * Math.PI / 180); for (let l = 0; l < 20; l++) for (let x = 60; x < 740; x++) if (x % 9 < 6) for (let k = 0; k < 10; k++) { const y = Math.round(90 + l * 40 + k + (x - 400) * t); if (y >= 0 && y < h) g[y * w + x] = 0; } return inclinacao(g, w, h); };
  expect(pagina(0)).toBe(0); expect(pagina(1.5)).toBeCloseTo(1.5, 0.8); expect(Math.abs(pagina(1.5) - 1.5)).toBeLessThan(0.11); expect(Math.abs(pagina(-2.3) + 2.3)).toBeLessThan(0.11);
});
test('Linha de tabela é apagada; letra fica', () => {
  const w = 600, h = 400, g = new Uint8Array(w * h).fill(255); for (let x = 20; x < 580; x++) g[50 * w + x] = 0; for (let y = 20; y < 380; y++) g[y * w + 30] = 0; for (let y = 100; y < 140; y++) g[y * w + 200] = 0; for (let x = 200; x < 230; x++) g[120 * w + x] = 0;
  tirarLinhas(g, w, h); expect(g[50 * w + 300]).toBe(255); expect(g[200 * w + 30]).toBe(255); expect(g[110 * w + 200]).toBe(0); expect(g[120 * w + 215]).toBe(0);
});
test('Leituras iguais não geram dúvida; diferença só de aspas ou separação também não', () => {
  const r = juntar(lidas('E 576.050,000 azimute 79°47\'46"'), lidas('E 576.050,000 azimute 79º47’46”')); expect(r.text).toBe('E 576.050,000 azimute 79°47\'46"'); expect(r.palavras.filter(p => p.alt != null)).toEqual([]);
  const a = lidas('x 8.614.700,000'), b: Lida[] = [a[0], { ...a[1], t: '8.614.', box: [20, 0, 80, 30] }, { ...a[1], t: '700,000', box: [82, 0, 150, 30] }]; expect(juntar(a, b).palavras.some(p => p.alt != null)).toBe(false); expect(juntar(b, a).palavras.some(p => p.alt != null)).toBe(false);
});
test('Divergência trava a revisão no campo certo, sem alterar o valor lido, e fica registrada', () => {
  const t = Sample.memorial(Sample.LOTE, Sample.CRS24, 3), r = juntar(lidas(t), lidas(t.replace('576.062,500', '576.082,500').replace('25,53', '26,53')).map(x => ({ ...x, conf: 90 })));
  const d = novoDoc({ texto: r.text, ocr: { paginas: 1, conf: r.conf, palavras: r.palavras, imagens: [], soltas: r.soltas } }); expect(ler(d)).toBeNull();
  const v = poligono(d)!.vertices; expect(v[1].e).toBe(576062.5); expect(abertas(d).map(x => x.v.name + ' ' + x.q.campo + ' ' + x.q.w.alt!.replace(/m?[,;.]*$/, '')).sort()).toEqual(['V1 dist 26,53', 'V1 e 576.082,500']);
  editar(d, 'Ana', v[1], 'dist', '25,53'); expect(abertas(d).length).toBe(1); conferi(d, 'Ana', v[1], abertas(d)[0].q); expect(abertas(d)).toEqual([]);
  expect(d.leitura!.review.log.at(-1)).toMatchObject({ who: 'Ana', vertex: 'V1', source: expect.stringContaining('576.082,500') });
});
test('Número com caractere estranho no meio sempre gera alerta, no OCR e no texto colado', () => {
  const t = Sample.memorial(Sample.LOTE, Sample.CRS24, 3).replace('8.614.702,250', '8.614.702,2)0'), r = juntar(lidas(t), lidas(t)), d = novoDoc({ texto: r.text, ocr: { paginas: 1, conf: 95, palavras: r.palavras, imagens: [], soltas: [] } }); ler(d);
  expect(abertas(d).map(x => x.v.name + ' ' + x.q.campo)).toEqual(['V1 n']); expect(d.leitura!.notes.join()).toMatch(/caractere estranho/);
  const c = novoDoc({ texto: Sample.memorial(Sample.LOTE, Sample.CRS24, 3) }); ler(c); expect(c.leitura!.notes.join()).not.toMatch(/estranho/);
});
test('Número partido pelo OCR trava a revisão no campo certo e avisa também no texto colado', () => {
  const t = Sample.memorial(Sample.LOTE, Sample.CRS24, 3).replace('8.614.727,400', '8.614.727 ,400'), r = juntar(lidas(t), lidas(t)), d = novoDoc({ texto: r.text, ocr: { paginas: 1, conf: 95, palavras: r.palavras, imagens: [], soltas: [] } }); ler(d);
  expect(abertas(d).map(x => x.v.name + ' ' + x.q.campo + ' ' + x.q.w.t)).toEqual(['V2 n 8.614.727', 'V2 n ,400m']); expect(d.leitura!.notes.join()).toMatch(/8\.614\.727 ,400/);
  editar(d, 'Ana', poligono(d)!.vertices[2], 'n', '8.614.727,400'); expect(abertas(d)).toEqual([]);
  const c = novoDoc({ texto: Sample.memorial(Sample.LOTE, Sample.CRS24, 3) }); ler(c); expect(c.leitura!.notes.join()).not.toMatch(/partido/);
});
test('Número quase ilegível trava; baixa confiança comum só alerta', () => {
  const t = Sample.memorial(Sample.LOTE, Sample.CRS24, 3), com = (c: number) => { const l = lidas(t).map(x => (x.t.startsWith('576.062,500') ? { ...x, conf: c } : x)), r = juntar(l, l), d = novoDoc({ texto: r.text, ocr: { paginas: 1, conf: 90, palavras: r.palavras, imagens: [], soltas: [] } }); ler(d); return [duvidas(d, poligono(d)!.vertices[1]).length, abertas(d).length]; };
  expect(com(5)).toEqual([1, 1]); expect(com(60)).toEqual([1, 0]); expect(com(90)).toEqual([0, 0]);
});
test('Reler devolve o valor do OCR à tabela e também a trava', () => {
  const t = Sample.memorial(Sample.LOTE, Sample.CRS24, 3).replace('8.614.727,400', '8.614.727 ,400'), r = juntar(lidas(t), lidas(t)), d = novoDoc({ texto: r.text, extraido: r.text, ocr: { paginas: 1, conf: 95, palavras: r.palavras, imagens: [], soltas: [] } }); ler(d);
  editar(d, 'Ana', pol(d)!.vertices[2], 'n', '8.614.727,400'); expect(abertas(d)).toEqual([]);
  ler(d); expect(pol(d)!.vertices[2].n).toBe(8614727); expect(abertas(d)).toHaveLength(2); expect(d.leitura!.review.log).toEqual([]);
});
test('Texto editado depois da leitura derruba a revisão, trava a exportação e fica registrado', () => {
  const t = Sample.memorial(Sample.LOTE, Sample.CRS24, 3), d = novoDoc({ texto: t, extraido: t }); ler(d); Object.assign(d.leitura!.review, { table: true, crs: true });
  const tr = () => travas(d, avaliar(d, pol(d)!, CONFIG), true); expect(tr()).toEqual([]);
  mudarTexto(d, t.replace('576.062,500', '576.062,900')); expect(mudouTexto(d)).toBe(true); expect(d.leitura!.review.table).toBe(false); expect(tr().join()).toMatch(/texto mudou/);
  d.leitura!.review.table = true; expect(tr()).toHaveLength(1);
  ler(d, 0, d.texto.length, 'Ana'); expect(mudouTexto(d)).toBe(false); const [l] = d.leitura!.review.log; expect([l.who, l.read.includes('576.062,500'), l.value.includes('576.062,900')]).toEqual(['Ana', true, true]);
});
test('Palavra igual não vira dúvida por causa da vizinha', () => {
  const a = lidas('N 8.614.727, 400me'), b: Lida[] = [a[0], { ...a[1], box: [20, 0, 160, 30] }, { ...a[2], t: '4O0m' }]; expect(juntar(a, b).palavras.map(p => p.alt ?? '')).toEqual(['', '', '4O0m']);
});
test('Editar o texto desloca as posições e solta só a palavra tocada', () => {
  const p = juntar(lidas('um 22 tres 44'), lidas('um 22 tres 44')).palavras; expect(deslocar(p, 'um 22 tres 44', 'um 2555 tres 44').map(w => [w.t, w.a])).toEqual([['um', 0], ['tres', 8], ['44', 13]]);
});

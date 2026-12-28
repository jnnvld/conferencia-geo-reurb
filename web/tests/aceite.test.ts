/* Critérios de aceite da leitura filtrada: um teste para cada ponto combinado. Todos os dados são fictícios. */
import { expect, test } from 'vitest';
import { achar, termos } from '../src/lib/achar';
import { ler, novoDoc, type LeituraOcr } from '../src/lib/documento';
import { juntar, type Lida } from '../src/lib/duvidas';
import { porExtenso } from '../src/lib/extenso';
import { adaptar } from '../src/lib/imagem';
import { corrompido } from '../src/lib/leitor';
import { analisarDocumento, paginasFracas } from '../src/lib/ocorrencias';
import { mesclar, trocar, type Leitura } from '../src/lib/paginas';

const PAG = (l: string[], ocr?: Partial<LeituraOcr>) => { const d = novoDoc({ arquivo: 'ficticio.pdf', texto: l.join('\n') }); let a = 0; d.folhas = l.map((s, i) => { const z = { f: 0, n: i + 1, total: l.length, a, b: a + s.length, p: ocr ? i : -1 }; a += s.length + 1; return z; }); if (ocr) d.ocr = { paginas: l.length, conf: 90, palavras: [], imagens: [], soltas: [], ...ocr }; ler(d); return d; };
const busca = (t: string, q: string) => achar(t, termos(t), [], q).achados.map(o => o.meio), cartoes = (l: string[], q: string) => analisarDocumento(PAG(l), q).ocorrencias;

test('rua com letra trocada, abreviada, com quebra de linha e com a palavra "rua" borrada', () => {
  expect(busca('na A1ameda das Estrelas; na Al. das Estrelas; na Alameda das\nEstrelas; na Alameda das Estre-\nlas; na Alemeda das Estrelas; na Avenida das Estrelas; na Alameda das Estradas', 'Alameda das Estrelas')).toEqual(['A1ameda das Estrelas', 'Al. das Estrelas', 'Alameda das Estrelas', 'Alameda das Estre- las', 'Alemeda das Estrelas']);
});
test('citação com erro de leitura não some quando existe outra exata', () => {
  expect(cartoes(['Lote 1 da Quadra A, na Rua das Amoreiras, com 200 m². Lote 2 da Quadra A, na Rua das Amoreairas, com 200 m².'], 'Rua das Amoreiras').map(o => [o.indicadores.numero_lote, o.aproximada])).toEqual([['1', false], ['2', true]]);
});
test('lote 12 em todas as grafias, sem confundir com 13 nem 112', () => {
  for (const s of ['Lote l2', 'Lote nº 12', 'Lt. 12', 'Lote doze', 'LOTE I2', 'lote de terreno nº 12']) { const o = cartoes([s + ' da Quadra C, na Rua A. Lote 13 da Quadra C, na Rua A. Lote 112 da Quadra C, na Rua A.'], 'Lote 12'); expect(o.map(q => q.indicadores.numero_lote), s).toEqual(['12']); }
  expect(cartoes(['Lote Ol da Quadra 2. Lote 02 da Quadra 2.'], 'lote 1').map(q => q.indicadores.numero_lote)).toEqual(['01']);
});
test('Quadra N e Quadra E são nomes; não trazem as outras', () => {
  const l = ['Lote 1 da Quadra N, na Rua A. Lote 2 da Quadra M, na Rua A. Lote 3 da Quadra nº 5, na Rua A. Lote 4 da Quadra E, na Rua A.'];
  expect(cartoes(l, 'Quadra N').map(o => o.indicadores.quadra)).toEqual(['N']); expect(cartoes(l, 'quadra e').map(o => o.indicadores.quadra)).toEqual(['E']); expect(cartoes(l, 'Quadra 5').map(o => o.indicadores.numero_lote)).toEqual(['3']); expect(cartoes(l, 'Quadra Z')).toEqual([]);
});
test('lotes diferentes têm trechos distintos, e citações repetidas ficam em um cartão', () => {
  const o = cartoes(['Lote 1 da Quadra A, na Rua do Mar, com frente para a Rua do Mar e fundos com a Rua do Mar. Lote 2 da Quadra A, na Rua do Mar.'], 'Rua do Mar'); expect(o).toHaveLength(2); expect(o[0].marcas).toHaveLength(3); expect(o[0].trecho_original).not.toContain('Lote 2'); expect(o[1].trecho_original).not.toContain('Lote 1');
});
test('descrição dividida entre duas páginas é uma ocorrência só, na página em que o termo começa', () => {
  const o = cartoes(['Lote 1 da Quadra A, na Rua X. Lote 2 da Quadra A, situado na Rua do', 'Mar, Bairro Jardins, confrontando ao norte com o Lote 3 e ao sul com o Lote 1. Lote 3 da Quadra A, na Rua X.'], 'Rua do Mar');
  expect(o).toHaveLength(1); expect(o[0]).toMatchObject({ pagina: 1, indicadores: { numero_lote: '2', bairro: 'Jardins', confrontantes: { norte: 'Lote 3', sul: 'Lote 1' } } });
});
test('extenso e algarismo que não batem pedem conferência', () => {
  expect([porExtenso('doze'), porExtenso('vinte e três'), porExtenso('cento e um'), porExtenso('casa')]).toEqual([12, 23, 101, null]);
  expect(cartoes(['Lote 12 (treze) da Quadra A, na Rua do Mar.'], 'Rua do Mar')[0].ficha.avisos!.join()).toMatch(/não coincidem/); expect(cartoes(['Lote 12 (doze) da Quadra A, na Rua do Mar.'], 'Rua do Mar')[0].ficha.avisos).toEqual([]);
});
test('dono só com indicação expressa; transmissões em sequência ficam para conferir', () => {
  const de = (t: string) => cartoes(['Lote 1 da Quadra A, na Rua do Mar, ' + t], 'Rua do Mar')[0];
  expect(de('de propriedade de Fulano de Tal.').indicadores.nome_proprietario).toBe('Fulano de Tal'); expect(de('vizinho de Fulano de Tal.').indicadores.nome_proprietario).toBeNull();
  const d = de('PROPRIETÁRIO: FULANO DE TAL, brasileiro. VENDEU a CICRANA DE TAL, brasileira. VENDEU a BELTRANO DE TAL, brasileiro.'); expect(d.indicadores.nome_proprietario).toBeNull(); expect(d.ficha.sugestoes!.proprietario!.v).toBe('BELTRANO DE TAL'); expect(d.ficha.avisos!.join()).toMatch(/Confira os registros/);
});
test('direita e esquerda não viram ponto cardeal', () => {
  const o = cartoes(['Lote 1 da Quadra A, frente para a Rua do Mar; lado direito com o Lote 2; lado esquerdo com o Lote 3; fundos com o Lote 9.'], 'Rua do Mar')[0].indicadores.confrontantes; expect(o).toMatchObject({ norte: null, sul: null, leste: null, oeste: null, lado_direito: 'Lote 2', lado_esquerdo: 'Lote 3', fundos: 'Lote 9' });
});
test('a busca olha também a leitura que não foi escolhida', () => {
  const t = 'na Rua das Pxxxqxxxs numero', pal = juntar([...t.split(' ')].map((w, i): Lida => ({ t: w, conf: 80, linha: 0, box: [i * 100, 0, i * 100 + 90, 30] })), []).palavras, outras = ['na', 'Rua', 'das', 'Palmeiras'].map((w, i) => ({ p: 0, t: w, linha: 0, box: [i * 100, 0, i * 100 + 90, 30] as [number, number, number, number] }));
  const o = analisarDocumento(PAG([t], { palavras: pal, outras }), 'Rua das Palmeiras').ocorrencias; expect(o).toHaveLength(1); expect(o[0]).toMatchObject({ aproximada: true, texto_encontrado: 'Rua das Palmeiras' });
});
test('número solto na segunda leitura não vira quadra', () => {
  const t = 'Quadra 27 do loteamento xxx', cx = (i: number): [number, number, number, number] => [i * 100, 0, i * 100 + 90, 30], pal = juntar(t.split(' ').map((w, i): Lida => ({ t: w, conf: 80, linha: 0, box: cx(i) })), []).palavras;
  const com = (l: string[]) => achar(t, termos(t), [], 'Quadra 27', 'tudo', pal, l.map((w, i) => ({ p: 0, t: w, linha: 0, box: cx(i + 3) }))).achados.length; expect(com(['loteamento', '27'])).toBe(1); expect(com(['Quadra', '27'])).toBe(2);
});
test('entre as leituras, vale a que tem mais letras seguras, não a mais cheia de sujeira', () => {
  const boa: Lida[] = ['Lote', 'doze', 'Quadra'].map((t, i) => ({ t, conf: 90, linha: 0, box: [i * 50, 0, i * 50 + 40, 20] })), suja: Lida[] = Array.from({ length: 12 }, (_, i) => ({ t: 'xq', conf: 45, linha: 0, box: [i * 12, 0, i * 12 + 10, 20] })); expect(juntar(suja, boa).text).toBe('Lote doze Quadra');
});
test('página fraca é avisada; texto digital corrompido vai para o OCR', () => {
  const w = (conf: number, p: number) => ({ a: 0, b: 1, t: 'x', p, box: [0, 0, 1, 1] as [number, number, number, number], conf }); expect(paginasFracas(PAG(['a', 'b', 'c'], { palavras: [w(90, 0), w(40, 1)] }))).toEqual([1, 2]);
  expect(corrompido('Lote 12 da Quadra C, situado na Rua do Mar, com 200,00 m², Bairro Centro.')).toBe(false); expect(corrompido('\uE001\uE002\uE003 '.repeat(20))).toBe(true); expect(corrompido('(cid:12)(cid:44)(cid:3)(cid:9)(cid:71)(cid:8)')).toBe(true);
});
test('limiar adaptativo separa tinta fraca do papel escurecido', () => {
  const w = 300, h = 120, g = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = 230 - x * .5; for (let y = 50; y < 60; y++) for (let x = 10; x < 290; x += 12) for (let k = 0; k < 3; k++) g[y * w + x + k] -= 45;
  const o = adaptar(g, w, h); for (const x of [10, 142, 286]) { expect(o[55 * w + x], 'tinta ' + x).toBe(0); expect(o[20 * w + x], 'papel ' + x).toBe(255); }
});
test('recorte e página relida trocam só a parte deles e mantêm as posições', () => {
  const L = (t: string, linha: number, x: number, conf = 90): Lida => ({ t, conf, linha, box: [x, linha * 40, x + 30, linha * 40 + 20] }), j = juntar([L('um', 0, 0), L('dxxs', 1, 0, 20), L('fim', 1, 100), L('tres', 2, 0)], []), m = mesclar(j.palavras, j.text, [L('dois', 1, 0)], [0, 30, 60, 70]);
  expect(m.text.split('\n').sort()).toEqual(['dois', 'fim', 'tres', 'um']); m.palavras.forEach(w => expect(m.text.slice(w.a, w.b)).toBe(w.t));
  const P = (text: string): Leitura => { const q = juntar(text.split(' ').map((t, i) => L(t, 0, i * 50)), []); return { text: q.text, ocrPages: 1, conf: 90, palavras: q.palavras, imagens: [new Blob([text])], soltas: [], folhas: [{ f: 0, n: 1, total: 1, a: 0, b: q.text.length, p: 0 }], outras: [] }; }, a = P('pagina um'), b = P('pagina dois');
  const d: Leitura = { ...a, text: a.text + '\n' + b.text, ocrPages: 2, palavras: [...a.palavras, ...b.palavras.map(w => ({ ...w, p: 1, a: w.a + a.text.length + 1, b: w.b + a.text.length + 1 }))], imagens: [a.imagens[0], b.imagens[0]], folhas: [a.folhas[0], { f: 0, n: 2, total: 2, a: a.text.length + 1, b: a.text.length + 1 + b.text.length, p: 1 }] };
  const r = trocar(d, 0, P('primeira folha inteira')); expect(r.text).toBe('primeira folha inteira\npagina dois'); r.palavras.forEach(w => expect(r.text.slice(w.a, w.b)).toBe(w.t)); r.folhas.forEach((f, i) => expect(r.text.slice(f.a, f.b)).toBe(['primeira folha inteira', 'pagina dois'][i])); expect(r.ocrPages).toBe(2);
});

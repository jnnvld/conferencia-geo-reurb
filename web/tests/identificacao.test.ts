import { expect, test } from 'vitest';
import { Cad } from '../src/motor/cad.js';
import { Geo } from '../src/motor/geo.js';
import { Sample } from '../src/motor/amostra.js';
import { avaliar, cena, CONFIG, conferi, abertas, editar, identificar, ler, lerDados, novoDoc, planta, poligono, type Doc } from '../src/lib/documento';
import { gerar } from '../src/lib/exportar';
import { juntarOriginal } from '../src/lib/guarda';
import { restaurar, resumir } from '../src/lib/historico';
import { textoMemorial } from '../src/lib/memorial';

const MAT = `Matrícula nº 12.345. IMÓVEL: LOTE nº 12 da QUADRA 05 do Loteamento Exemplo, medindo 10,00 m de frente com a Rua A, pelo lado direito com o LOTE 13, pelo lado esquerdo com o LOTE 11.
PROPRIETÁRIA: EMPRESA EXEMPLO PARTICIPAÇÕES LTDA, pessoa jurídica de direito privado, inscrita no CNPJ. REGISTRO ANTERIOR: 999.
R.01 - COMPRA E VENDA - a proprietária, EMPRESA EXEMPLO PARTICIPAÇÕES LTDA, acima qualificada, VENDEU a FULANO DE.
| TAL DA SILVA, brasileiro, casado, o imóvel objeto da presente matrícula.`;
test('lote, quadra e último proprietário', () => {
  expect(lerDados(MAT)).toMatchObject({ matricula: '12345', imovel: 'LOTE nº 12 da QUADRA 05 do Loteamento Exemplo', lote: '12', quadra: '05', proprietario: 'FULANO DE TAL DA SILVA' });
  expect(lerDados(MAT + '\nR.02 - COMPRA E VENDA. TRANSMITENTE: FULANO DE TAL DA SILVA, já qualificado. ADQUIRENTE: BELTRANA EXEMPLO, brasileira.').proprietario).toBe('BELTRANA EXEMPLO');
  expect(lerDados(MAT + '\nAV.03 - Consolidação da propriedade fiduciária em nome da CAIXA EXEMPLO S/A, inscrita no CNPJ.').proprietario).toMatch(/^CAIXA EXEMPLO S/);
  expect(lerDados(MAT.split('\nR.01')[0]).proprietario).toBe('EMPRESA EXEMPLO PARTICIPAÇÕES LTDA');
});
test('nº trocado por né no OCR', () => { expect(lerDados('MATRÍCULA né 12:345; LOTE né 12 da QUADRA 05')).toMatchObject({ matricula: '12345', lote: '12', quadra: '05' }); });
test('lote e dono dos vizinhos não viram os do imóvel', () => {
  const t = 'Do vértice P-01, dividindo com a RUA A; do vértice 2, confrontando com o LOTE 13; do vértice 4, confrontando com LOTE 11, Proprietário: VIZINHO DE TAL, até o início.';
  expect(lerDados(t)).toMatchObject({ lote: '', quadra: '', proprietario: '' });
  expect(lerDados('Área do lote 360,00 m². quadra de esportes. Lote de 300 m').lote + lerDados('quadra DE esportes').quadra).toBe('');
});
test('texto da identificação', () => {
  const d = novoDoc({ arquivo: 'x.pdf' }); d.dados = { ...d.dados, imovel: 'Loteamento Exemplo', lote: '12', quadra: '05', matricula: '12345', proprietario: 'FULANO DE TAL' };
  expect(identificar(d)).toMatchObject({ nome: 'Lote 12 (Quadra 05) - Matrícula 12.345', linhas: ['Loteamento Exemplo', 'Lote 12 (Quadra 05)', 'Matrícula 12.345', 'FULANO DE TAL'] });
  d.dados = { ...d.dados, imovel: 'x', lote: '', quadra: '', matricula: '', proprietario: '' }; expect(identificar(d)).toEqual({ nome: '', blocos: [], linhas: [] });
});
const dentro = (v: { e: number; n: number }[], x: number, y: number) => { let c = false; v.forEach((a, i) => { const b = v[(i + 1) % v.length]; if ((a.n > y) !== (b.n > y) && x < (b.e - a.e) * (y - a.n) / (b.n - a.n) + a.e) c = !c; }); return c; };
function lote(pts: number[][]): Doc {
  const d = novoDoc({ arquivo: 'ficticio.txt', titulo: 'LOTE 12', texto: Sample.memorial(pts.map((p, i) => ({ name: 'V' + i, e: 576000 + p[0], n: 8614000 + p[1], conf: 'LOTE ' + (20 + i) })), Sample.CRS24, 3) }); expect(ler(d)).toBeNull();
  d.dados = { ...d.dados, imovel: 'Loteamento Exemplo das Palmeiras', lote: '12', quadra: '05', matricula: '12345', proprietario: 'FUNDO DE INVESTIMENTO IMOBILIÁRIO EXEMPLO DO LITORAL NORTE' }; return d;
}
const CASOS: [string, number[][]][] = [['lote estreito e inclinado', [[0, 0], [7, -7.2], [-25.3, -39], [-32.9, -32.4]]], ['quadrado', [[0, 0], [20, 0], [20, 20], [0, 20]]], ['em L', [[0, 0], [60, 0], [60, 12], [12, 12], [12, 60], [0, 60]]], ['gleba', [[0, 0], [900, 60], [1000, 700], [100, 900]]]];
test.each(CASOS)('a identificação fica inteira dentro do imóvel: %s', async (_n, pts) => {
  const d = lote(pts), p = poligono(d)!, r = avaliar(d, p, CONFIG), todo = identificar(d).blocos.join(' ');
  for (const itens of [cena(d, p, r, CONFIG).items, ...['A4', 'A3', 'A1'].map(folha => planta(d, p, r, { ...CONFIG, folha }).items)]) { const T = itens.filter(i => i.layer === 'IDENTIFICACAO'); expect(T.map(i => i.s).join(' ').replace(/ - /g, ' ')).toBe(todo); expect(itens.filter(i => i.layer === 'AZIMUTES')).toEqual([]); expect(itens.filter(i => i.layer === 'COTAS').length).toBe(p.vertices.length); T.forEach(i => expect(dentro(p.vertices, i.x!, i.y!)).toBe(true)); }
  expect(cena(d, p, r, { ...CONFIG, ident: false }).items.some(i => i.layer === 'IDENTIFICACAO')).toBe(false);
  expect(cena(d, p, r, { ...CONFIG, azimutes: true }).items.some(i => i.layer === 'AZIMUTES')).toBe(true);
  const c = Cad.centro(Geo.densify(p.vertices)); expect(dentro(p.vertices, c.e, c.n)).toBe(true);
  const kml = String((await gerar('kml', { doc: d, p, res: r, cfg: CONFIG })).dado); expect(kml).toContain('<name>Lote 12 (Quadra 05) - Matrícula 12.345</name>');
  expect(textoMemorial(d, [{ p, res: r }]).campos).toContainEqual(['Lote', '12']); expect((await gerar('dxf', { doc: d, p, res: r, cfg: CONFIG })).msg).toContain('idênticos');
});
test('o original volta ao documento reaberto sem perder correções nem decisões', () => {
  const novo = () => { const d = lote(CASOS[0][1]), a = d.texto.search(/\d+°/), w = d.texto.slice(a).split(/\s/)[0]; d.ocr = { paginas: 1, conf: 80, imagens: [new Blob(['x'])], soltas: [], palavras: [{ a, b: a + w.length, t: w, alt: '9°', p: 0, box: [0, 0, 9, 9], conf: 80 }] }; return d; };
  const d = novo(), p = poligono(d)!; expect(abertas(d).length).toBe(1); editar(d, 'Ana', p.vertices[1], 'conf', 'RUA NOVA');
  const semDecidir = restaurar(resumir(d, CONFIG)).doc; expect(semDecidir.ocr).toBeNull(); expect(juntarOriginal(semDecidir, novo())).toBe(true); expect(semDecidir.arquivos).toEqual([]); expect(abertas(semDecidir).length).toBe(1); expect(poligono(semDecidir)!.vertices[1].conf).toBe('RUA NOVA');
  const q = abertas(d)[0]; conferi(d, 'Ana', q.v, q.q); const decidido = restaurar(resumir(d, CONFIG)).doc; expect(juntarOriginal(decidido, novo())).toBe(true); expect(abertas(decidido)).toEqual([]);
  expect(juntarOriginal(restaurar(resumir(d, CONFIG)).doc, lote(CASOS[3][1]))).toBe(false);
});
test('proprietário nas redações mais comuns de cartório', () => {
  const nome = (t: string) => lerDados(t).proprietario;
  for (const t of ['PROPRIETÁRIOS - FULANO DE TAL e sua esposa BELTRANA DE TAL, brasileiros', 'PROPRIETÁRIO FULANO DE TAL, brasileiro', 'VENDEU o imóvel objeto da presente matrícula, pelo preço de R$ 10.000,00, a FULANO DE TAL, brasileiro', 'VENDEU o imóvel situado à RUA DAS FLORES, pelo preço certo, a FULANO DE TAL, brasileiro', 'o imóvel foi vendido a FULANO DE TAL, brasileiro', 'tendo como outorgado comprador, FULANO DE TAL, brasileiro', 'ADQUIRENTES – FULANO DE TAL, brasileiro', 'COMPRADOR(A)(ES): FULANO DE TAL, brasileiro', 'imóvel de propriedade de FULANO DE TAL, brasileiro', 'vendeu ao Sr. FULANO DE TAL, brasileiro', 'PROPRIETÁRIO: SICRANO SILVA. R-1: VENDEU o imóvel a FULANO DE TAL, brasileiro. Confrontante: imóvel de propriedade de BELTRANO SILVA, brasileiro']) expect(nome(t), t).toBe('FULANO DE TAL');
  for (const t of ['confronta com a propriedade de SICRANO DE TAL, brasileiro', 'O PROPRIETÁRIO DEVERÁ APRESENTAR O DOCUMENTO', 'Requerente: FULANO DE TAL']) expect(nome(t), t).toBeFalsy();
});

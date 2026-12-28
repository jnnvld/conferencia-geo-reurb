import { expect, test } from 'vitest';
import { achar, termos, type FolhaLida, type Indicador } from '../src/lib/achar';
import type { Palavra } from '../src/lib/duvidas';

const P1 = 'REGISTRO DE IMÓVEIS. Matrícula nº 12.345. IMÓVEL: LOTE de terreno próprio nº 12 da QUADRA 05, situado na Rua das Palmei-\nras, nº 120. Medindo 12,00 m.', P2 = 'R.01 na matrícula 12.346. Confronta com a R. João da Silva e com a Av. Dr. Fulano Exemplo. Lotes 13 e 14.', TXT = P1 + '\n' + P2;
const F: FolhaLida[] = [{ f: 0, n: 1, total: 2, a: 0, b: P1.length, p: -1 }, { f: 0, n: 2, total: 2, a: P1.length + 1, b: TXT.length, p: -1 }], T = termos(TXT);
const ver = (q: string, k: Indicador = 'tudo', w: Palavra[] = []) => { const r = achar(TXT, T, F, q, k, w); return { l: r.achados.map(o => [o.meio, F[o.folha].n, o.modo]), semRotulo: r.semRotulo }; };

test('matrícula com ou sem ponto, só o número inteiro', () => {
  for (const q of ['12345', '12.345', 'matrícula 12345', 'MATRICULA Nº 12.345']) expect(ver(q).l).toEqual([['12.345', 1, 'igual']]);
  expect(ver('1234').l).toEqual([]); expect(ver('12347').l).toEqual([]); expect(ver('12346', 'matricula').l).toEqual([['12.346', 2, 'igual']]);
});
test('indicador separa o lote 12 de outras medidas 12', () => {
  expect(ver('12').l).toHaveLength(2); expect(ver('12', 'lote').l).toEqual([['12', 1, 'igual']]); expect(achar(TXT, T, F, '12', 'lote').achados[0].antes).toContain('LOTE de terreno'); expect(ver('5', 'quadra').l).toEqual([['05', 1, 'igual']]);
  expect(ver('14', 'lote').l).toEqual([['14', 2, 'igual']]); expect(ver('120', 'quadra')).toEqual({ l: [['120', 1, 'igual']], semRotulo: true });
});
test('rua sem acento, abreviada, sem a preposição e partida no fim da linha', () => {
  expect(ver('rua palmeiras').l).toEqual([['Rua das Palmei- ras', 1, 'igual']]); expect(ver('Palmeiras', 'rua').l).toHaveLength(1); expect(ver('rua joao da silva').l).toEqual([['R. João da Silva', 2, 'igual']]); expect(ver('Avenida Doutor Fulano').l).toEqual([['Av. Dr. Fulano', 2, 'igual']]);
  expect(ver('rua joão', 'rua').l).toEqual([['R. João', 2, 'igual']]); expect(ver('palm').l).toHaveLength(1);
});
test('erro de letra é parecido; número errado nunca é', () => {
  expect(ver('palmeilas').l).toEqual([['Palmei- ras', 1, 'parecido']]); expect(ver('12344').l).toEqual([]); expect(ver('').l).toEqual([]); expect(ver('de').l).toEqual([]);
});
test('segunda leitura do OCR aparece como incerta', () => {
  const a = TXT.indexOf('12.346'); expect(ver('12848', 'matricula', [{ a, b: a + 6, t: '12.346', alt: '12.848', p: 0, box: [0, 0, 1, 1], conf: 50 }]).l).toEqual([['12.346', 2, 'outra']]);
});

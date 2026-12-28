import { expect, test } from 'vitest';
import { novoDoc } from '../src/lib/documento';
import { copiarTodos, copiarUm, documentoOk, identidades, indicios } from '../src/lib/indicios';

const A = 'PROTOCOLO Nº 87.001. Matrícula nº 12.345. Área de 1.200,50 m². PROPRIETÁRIO: FULANO DE TAL, CPF 529.982.247-25. Av. 7 de Setembro, CEP 48280-000.', B = 'R.01 - 12.345, em 14/11/2017, valor R$ 50.000,00. AV-2: hipoteca em favor do Banco Exemplo, CNPJ 11.222.333/0001-81. Área de 1.200,50 m². CPF 529.982.247-26. 3 de março de 2020. ART nº BA2020001234.';
const doc = () => { const d = novoDoc({ arquivo: 'a.pdf', texto: A + '\n' + B, arquivos: [new File(['x'], 'a.pdf')] }); d.folhas = [{ f: 0, n: 1, total: 2, a: 0, b: A.length, p: -1 }, { f: 0, n: 2, total: 2, a: A.length + 1, b: A.length + 1 + B.length, p: -1 }]; return d; };
const achados = (d = doc()) => Object.fromEntries(indicios(d.texto, d.folhas!).map(g => [g.k, g.achados.map(o => o.meio)]));

test('acha os indicadores sem confundir rua com averbação', () => {
  expect(achados()).toEqual({ matriculas: ['12.345'], registros: ['R.01 - 12.345', 'AV-2'], onus: ['hipoteca'], pessoas: ['529.982.247-25', '11.222.333/0001-81', '529.982.247-26'], areas: ['1.200,50 m²', '1.200,50 m²'], valores: ['R$ 50.000,00'], datas: ['14/11/2017', '3 de março de 2020'], tecnicos: ['ART nº BA2020001234'], ceps: ['48280-000'] });
});
test('CPF com dígito errado fica como leitura a conferir', () => {
  expect([documentoOk('529.982.247-25'), documentoOk('529.982.247-26'), documentoOk('11.222.333/0001-81'), documentoOk('111.111.111-11')]).toEqual([true, false, true, false]);
  const d = doc(); expect(indicios(d.texto, d.folhas!).find(g => g.k === 'pessoas')!.achados.map(o => o.modo)).toEqual(['igual', 'igual', 'outra']);
});
test('cópia leva o nome e o número do documento', () => {
  const d = doc(), ids = identidades(d), g = indicios(d.texto, d.folhas!); expect(ids).toEqual(['a.pdf · Matrícula 12345 · Protocolo 87.001']);
  const areas = g.find(q => q.k === 'areas')!.achados; expect(copiarTodos(d, ids, 'Áreas', areas, true)).toBe('a.pdf · Matrícula 12345 · Protocolo 87.001\nÁreas\n- 1.200,50 m² (pág. 1, 2)');
  const um = copiarUm(d, ids, 'Áreas', areas[1]).split('\n'); expect(um[0]).toBe('Áreas: 1.200,50 m²'); expect(um[2]).toBe('a.pdf · Matrícula 12345 · Protocolo 87.001 · Página 2');
});
test('com dois arquivos, cada trecho vai com o seu', () => {
  const d = doc(); d.arquivos = [new File(['x'], 'a.pdf'), new File(['x'], 'b.pdf')]; d.folhas![1] = { ...d.folhas![1], f: 1, n: 1, total: 1 }; const ids = identidades(d);
  const t = copiarTodos(d, ids, 'Áreas', indicios(d.texto, d.folhas!).find(q => q.k === 'areas')!.achados, true); expect(t.split('\n\n')).toHaveLength(2); expect(t.split('\n\n')[1]).toContain('b.pdf'); expect(ids[0]).toContain('87.001'); expect(ids[1]).not.toContain('87.001');
});
test('m² lido como m? sai certo na cópia', () => {
  const t = 'Área total de 95.725,58m? do terreno.', d = novoDoc({ arquivo: 'c.pdf', texto: t }); d.folhas = [{ f: 0, n: 1, total: 1, a: 0, b: t.length, p: -1 }]; expect(copiarTodos(d, identidades(d), 'Áreas', indicios(t, d.folhas)[0].achados, true)).toBe('c.pdf\nÁreas\n- 95.725,58m² (pág. 1)');
});

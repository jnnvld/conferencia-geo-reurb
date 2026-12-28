import { expect, test } from 'vitest';
import { ler, novoDoc } from '../src/lib/documento';
import { analisarDocumento, dividir, escolher, partesDe, realcar } from '../src/lib/ocorrencias';
import contrato from './contrato.json';

const PAG = (l: string[], arquivo = 'certidao_matricula_12345.pdf') => { const d = novoDoc({ arquivo, texto: l.join('\n') }); let a = 0; d.folhas = l.map((s, i) => { const z = { f: 0, n: i + 1, total: l.length, a, b: a + s.length, p: -1 }; a += s.length + 1; return z; }); ler(d); return d; };
const [A, B] = contrato.ocorrencias, semPontos = (s: string) => s.replace(/^\.+|\.+$/g, '');
const LIVRO = PAG(['MATRÍCULA nº 12.345. IMÓVEL: loteamento fictício, com a Alameda do Sol e a Rua da Lua.', 'Lote 10 da Quadra A, situado na Rua da Lua, Bairro Jardins, confrontando ao norte com o Lote 09 e ao sul com o Lote 11.', '', '', '', semPontos(A.trecho_original) + '.', 'Lote 13 da Quadra C, situado na Rua da Lua, confrontando ao norte com o Lote 12.', semPontos(B.trecho_original) + '.', 'Lote 05 da Quadra D, situado na Rua da Lua.', '', '', '', '', 'Encerramento.']);

test('o leitor devolve o contrato combinado: metadata, páginas, indicadores e campos ausentes', () => {
  const r = analisarDocumento(LIVRO, 'Alameda das Estrelas', new Date(contrato.metadata.data_processamento));
  expect(r.metadata).toEqual({ ...contrato.metadata, data_processamento: new Date(contrato.metadata.data_processamento).toISOString() });
  r.ocorrencias.forEach((o, i) => { const c = contrato.ocorrencias[i]; expect([o.id, o.pagina]).toEqual([c.id, c.pagina]); expect(o.indicadores).toEqual(c.indicadores); expect(o.campos_nao_identificados).toEqual(c.campos_nao_identificados); expect(o.texto_encontrado).toBe(c.texto_encontrado); expect(o.trecho_original).toContain(semPontos(c.trecho_original)); });
});
test('lote e quadra trazem o próprio lote, não os vizinhos que o citam', () => {
  const q = (t: string) => analisarDocumento(LIVRO, t).ocorrencias.map(o => o.indicadores.numero_lote + '' + o.indicadores.quadra);
  expect(q('Lote 12')).toEqual(['12C']); expect(q('lote 12 da quadra c')).toEqual(['12C']); expect(q('Quadra D')).toEqual(['04D', '05D']); expect(q('Quadra D, Rua da Lua')).toEqual(['05D']); expect(q('rua da lua')).toEqual(['nullnull', '10A', '13C', '05D']); expect(q('Rua Inexistente')).toEqual([]);
  expect(partesDe('Alameda das Estrelas, Lote 12, Quadra C').map(p => p.k ?? 'texto')).toEqual(['texto', 'lote', 'quadra']);
});
test('título de quadra vale para os lotes abaixo', () => {
  const t = 'QUADRA C - Com 2 lotes, localizados entre a Alameda das Estrelas, a Rua do Sol e a Quarta Etapa, com as seguintes áreas: lote 01 - 200,00m2; lote 02 - 210,00m2; QUADRA D - Com 1 lote, na Rua da Lua: lote 01 - 180,00m2.', o = analisarDocumento(PAG([t]), 'Alameda das Estrelas').ocorrencias;
  expect(o).toHaveLength(1); expect(o[0]).toMatchObject({ nLotes: 2, indicadores: { numero_lote: null, quadra: 'C', logradouro: null, confrontantes: { descricao_literal: 'localizados entre a Alameda das Estrelas, a Rua do Sol e a Quarta Etapa' } } }); expect(o[0].ficha.sugestoes!.logradouro!.v).toBe('Alameda das Estrelas');
  const l = analisarDocumento(PAG([t]), 'Alameda das Estrelas, Lote 02').ocorrencias; expect(l.map(q => [q.indicadores.numero_lote, q.indicadores.quadra])).toEqual([['02', 'C']]);
});
test('certidão de um imóvel só é lida inteira, mesmo com o termo em um ponto', () => {
  const r = analisarDocumento(PAG(['MATRÍCULA nº 777. IMÓVEL: Lote 8 da Quadra B, situado na Rua do Mar, nº 5, Bairro Centro.', 'R.01 na matrícula 777: FULANO DE TAL VENDEU a CICRANA DE TAL, brasileira, o Lote 8.']), 'rua do mar').ocorrencias;
  expect(r).toHaveLength(1); expect(r[0].dados).toMatchObject({ lote: '8', quadra: 'B', matricula: '777', proprietario: 'CICRANA DE TAL', logradouro: 'Rua do Mar, nº 5' });
});
test('sem termo, o documento inteiro; matrículas diferentes são seções', () => {
  const d = PAG(['MATRÍCULA nº 100. IMÓVEL: Lote 1 da Quadra A, Rua Um. PROPRIETÁRIO: FULANO DE TAL.', 'MATRÍCULA nº 200. IMÓVEL: Lote 1 da Quadra A, Rua Dois. PROPRIETÁRIO: BELTRANO DE TAL.']);
  expect(dividir(d.texto, d.folhas!)).toHaveLength(2); expect(analisarDocumento(d, '').ocorrencias).toHaveLength(1); const o = analisarDocumento(d, 'rua dois').ocorrencias[0]; expect(o.dados).toMatchObject({ matricula: '200', proprietario: 'BELTRANO DE TAL' }); expect(o.pagina).toBe(2);
});
test('escolher troca os dados em conferência e mantém a revisão de cada um', () => {
  const d = LIVRO; d.analise = analisarDocumento(d, 'Alameda das Estrelas'); escolher(d, 1); d.dados.cep = '48280-000'; escolher(d, 0); expect(d.dados.lote).toBe('12'); escolher(d, 1); expect(d.dados).toMatchObject({ lote: '04', cep: '48280-000' });
});
test('destaque do termo no trecho', () => {
  expect(realcar('na ALAMEDA das Estrelas, Lote 12', 'alameda estrelas').filter(p => p.m).map(p => p.s)).toEqual(['ALAMEDA das Estrelas']); expect(realcar('nada', 'x')).toEqual([{ s: 'nada', m: false }]);
});

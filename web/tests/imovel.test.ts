import { expect, test } from 'vitest';
import { ler, novoDoc } from '../src/lib/documento';
import { analisar, cepOk, confirmar, linhasConferidas, linhasDe, preencher } from '../src/lib/imovel';
import { resumir } from '../src/lib/historico';
import { avaliar, CONFIG, poligono } from '../src/lib/documento';
import { kmlConferencia } from '../src/lib/earth';
import { fichaPdf } from '../src/lib/ficha';
import { Sample } from '../src/motor/amostra.js';

const doc = (texto: string) => { const d = novoDoc({ arquivo: 'ficticio.pdf', texto }); ler(d); return d; };
const ver = (t: string) => { const f = analisar(doc(t)); return { ...Object.fromEntries(Object.entries(f.campos).map(([k, a]) => [k, a!.v])), lados: Object.fromEntries(f.confrontantes.map(c => [c.lado, c.v])) } as Record<string, string> & { lados: Record<string, string> }; };

const CERTIDAO = `CARTÓRIO DO REGISTRO DE IMÓVEIS DE CIDADE EXEMPLO. Avenida do Cartório, nº 10, Bairro Sede, CEP 40.000-111
MATRÍCULA nº 12.345. IMÓVEL: LOTE de terreno próprio nº 12 da QUADRA 05 do Loteamento Exemplo, situado na Rua das
Palmeiras, nº 120, Bairro Praia Exemplo, CEP 48.280-000, medindo 10,00 m de frente com a Rua das Palmeiras; 20,00 m pelo lado direito com o LOTE 13; 20,00 m pelo lado esquerdo, com o LOTE 11; e 10,00 m de fundos, limitando-se com o LOTE 25.
PROPRIETÁRIO: FULANO DE TAL, brasileiro, residente e domiciliado na Rua do Dono, nº 99, Bairro Longe, CEP 41.000-222.`;
test('certidão com frente e fundos: não confunde o endereço do cartório nem o do dono', () => {
  expect(ver(CERTIDAO)).toEqual({ logradouro: 'Rua das Palmeiras, nº 120', bairro: 'Praia Exemplo', cep: '48280-000', lote: '12', quadra: '05', proprietario: 'FULANO DE TAL', matricula: '12345', lados: { Frente: 'Rua das Palmeiras (10,00m)', 'Lado direito': 'LOTE 13', 'Lado esquerdo': 'LOTE 11', Fundos: 'LOTE 25' } });
});
test('papel timbrado do cartório e sede de empresa não viram o endereço do imóvel', () => {
  const v = ver('Rua do Cartório, nº 548, Centro, Cidade Exemplo - BA CEP: 40000-111 Contatos: (71) 3000-0000. IMÓVEL: gleba de terra. PROPRIETÁRIA: EMPRESA EXEMPLO LTDA, sediada à Rua da Empresa, nº 273, Jardim Longe, inscrita no CNPJ. VENDEU o imóvel a FULANO DE TAL, brasileiro.');
  expect(v).toEqual({ lados: {} }); // dois donos em sequência: fica para a pessoa conferir
  const f = analisar(doc('PROPRIETÁRIA: EMPRESA EXEMPLO LTDA, inscrita no CNPJ. VENDEU o imóvel a FULANO DE TAL, brasileiro.')); expect(f.sugestoes!.proprietario!.v).toBe('FULANO DE TAL'); expect(f.avisos!.join()).toContain('2 proprietários');
});
test('escritura em maiúsculas, com pontos cardeais', () => {
  expect(ver('UM TERRENO SITUADO À AVENIDA BEIRA RIO, S/N, NO BAIRRO DO CENTRO, NESTA CIDADE, LIMITANDO-SE AO NORTE, COM O LOTE 13, MEDINDO 20,00 M; AO SUL, COM A TRAVESSA DO PORTO, MEDINDO 20,00 M; AO LESTE, COM HERDEIROS DE SICRANO DE TAL; E AO OESTE COM TERRAS DA FAZENDA EXEMPLO.')).toMatchObject({ logradouro: 'AVENIDA BEIRA RIO, S/N', bairro: 'CENTRO', lados: { Norte: 'LOTE 13', Sul: 'TRAVESSA DO PORTO', Leste: 'HERDEIROS DE SICRANO DE TAL', Oeste: 'TERRAS DA FAZENDA EXEMPLO' } });
});
test('ficha com rótulos, uma informação por linha', () => {
  expect(ver('Logradouro: Rua Dr. João Exemplo, 45\nBairro: Vila Nova\nCEP: 48280-000\nLote: 07\nQuadra: B\nProprietário: Maria de Tal\nNorte: Lote 08\nSul: Lote 06\nNascente: Rua Dr. João Exemplo\nPoente: Lote 20\nÁrea: 200,00 m²')).toMatchObject({ logradouro: 'Rua Dr. João Exemplo, 45', bairro: 'Vila Nova', cep: '48280-000', lote: '07', quadra: 'B', proprietario: 'Maria de Tal', lados: { Norte: 'Lote 08', Sul: 'Lote 06', Leste: 'Rua Dr. João Exemplo', Oeste: 'Lote 20' } });
});
test('nome antes do lado: "com o Lote 13 ao norte"', () => {
  expect(ver('O imóvel confronta com o Lote 13 ao norte, com a Rua A ao sul, com o Lote 11 ao leste e com o Lote 9 ao oeste.').lados).toEqual({ Norte: 'Lote 13', Sul: 'Rua A', Leste: 'Lote 11', Oeste: 'Lote 9' });
});
test('o que não existe no documento não é inventado', () => {
  const v = ver('CONTRATO. FULANO DE TAL, residente na Rua do Dono, 5, Bairro Longe, CEP 41000-222, vende um terreno no Rio Grande do Norte. Fundo de Investimento Exemplo. Hemisfério Sul.');
  expect(v).toEqual({ lados: {} }); const d = doc('Texto sem nada.'); preencher(d, analisar(d)); expect(linhasDe(d.ficha!)).toEqual(['Frente', 'Norte', 'Sul', 'Leste', 'Oeste', 'Fundos'].map(lado => ({ lado, texto: '' })));
});
test('memorial: lado calculado pela posição e rua deduzida', () => {
  const pts = [[0, 0], [10, 0], [10, 20], [0, 20]], nomes = ['Rua Projetada A', 'Lote 02', 'Lote 15', 'Lote 04'], texto = Sample.memorial(pts.map((p, i) => ({ name: 'V' + i, e: 576000 + p[0], n: 8614000 + p[1], conf: nomes[i] })), Sample.CRS24, 3);
  const d = doc(texto), f = analisar(d); expect(f.confrontantes).toEqual([]); expect(Object.fromEntries(f.sugeridos!.map(c => [c.lado, c.v]))).toEqual({ Sul: 'Rua Projetada A', Leste: 'Lote 02', Norte: 'Lote 15', Oeste: 'Lote 04' });
  expect(f.campos.logradouro).toBeUndefined(); expect(f.sugestoes!.logradouro!.v).toBe('Rua Projetada A'); preencher(d, f); expect(d.dados.logradouro).toBe(''); expect(d.dados.confrontantes!.every(c => !c.texto)).toBe(true);
});
test('palavra incerta do OCR vira dúvida', () => {
  const d = doc(CERTIDAO), a = d.texto.indexOf('48.280-000'); d.ocr = { paginas: 1, conf: 80, imagens: [], soltas: [], palavras: [{ a, b: a + 10, t: '48.280-000', p: 0, box: [0, 0, 9, 9], conf: 41 }] };
  const f = analisar(d); expect(f.campos.cep!.modo).toBe('duvida'); expect(f.campos.lote!.modo).toBe('lido'); expect(f.campos.logradouro!.trecho).toContain('situado na Rua das Palmeiras');
});
test('confirmar guarda a origem, e o servidor não recebe CPF nem trecho literal', () => {
  const d = doc(Sample.memorial(Sample.LOTE, Sample.CRS24, 3)); preencher(d, analisar(d)); d.dados.cep = '48280-000'; d.dados.proprietario = 'FULANO DE TAL, CPF 123.456.789-09'; d.dados.literal = 'frase do documento'; confirmar(d, 'Ana');
  const l = linhasConferidas(d.dados); expect(l.find(x => x[0] === 'CEP')).toEqual(['CEP', '48280-000', 'Preenchido na conferência']); expect(l.find(x => x[0] === 'Bairro')).toEqual(['Bairro', 'Não identificado', 'Não identificado']); expect(d.dados.endereco).toContain('CEP 48280-000');
  const g = JSON.stringify(resumir(d, CONFIG)); expect(g).not.toContain('123.456.789'); expect(g).not.toContain('frase do documento'); expect(g).toContain('48280-000');
  expect(cepOk('48.280-000')).toBe(true); expect(cepOk('4828')).toBe(false);
});
test('dados confirmados saem no KMZ e na ficha em PDF', () => {
  const d = doc(Sample.memorial(Sample.LOTE, Sample.CRS24, 3)); preencher(d, analisar(d)); d.dados.logradouro = 'Rua Exemplo, 10'; d.dados.confrontantes![0].texto = 'Vizinho Exemplo'; confirmar(d, 'Ana');
  const p = poligono(d)!, k = kmlConferencia([{ doc: d, titulo: 'T', polys: [{ p, res: avaliar(d, p, CONFIG) }] }], { passo: null }); expect(k).toContain('Rua Exemplo, 10'); expect(k).toContain('Vizinho Exemplo');
  const f = new TextDecoder('latin1').decode(fichaPdf(d)); expect(f.startsWith('%PDF-')).toBe(true); expect(f).toContain('%%EOF');
});
test('vizinhos em texto corrido ficam na descrição literal', () => {
  const f = analisar(doc('IMÓVEL: área de terra. Partindo do ponto P0 situado no limite com o Empreendimento Exemplo, segue pela linha de limite com a Fazenda Exemplo até o ponto P1. Outra frase.'));
  expect(f.confrontantes).toEqual([]); expect(f.literal).toContain('limite com o Empreendimento Exemplo'); expect(f.literal).not.toContain('Outra frase');
});

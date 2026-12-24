import { describe, expect, test } from 'vitest';
import { Sample } from '../src/motor/amostra.js';
import { abrirZip, decodificar, zip } from '../src/lib/arquivos';
import { comparar } from '../src/lib/comparar';
import { aplicar, avaliar, CONFIG, editar, excluir, incluir, ler, lerDados, novoDoc, poligono, travas, trocarSistema } from '../src/lib/documento';
import { montarLote, situacoes, type ItemLote } from '../src/lib/lote';

const texto = Sample.memorial(Sample.LOTE, Sample.CRS24, 3);
const abrir = (t = texto) => { const d = novoDoc({ texto: t }); expect(ler(d)).toBeNull(); return d; };
const item = (id: number, t = texto, x = {}): ItemLote => { const doc = abrir(t); Object.assign(doc.dados, { matricula: '12345', imovel: 'Sítio Bom Jesus' }, x); return { id, file: new File([t], 'doc' + id + '.TXT'), estado: 'lido', msg: '', doc }; };

describe('travas de exportação', () => {
  test('sai com a revisão da tabela e a confirmação do sistema', () => {
    const d = abrir(), r = avaliar(d, poligono(d)!, CONFIG); expect(travas(d, r, true)).toHaveLength(2);
    d.leitura!.review.table = true; expect(travas(d, r, true)).toHaveLength(1); d.leitura!.review.crs = true; expect(travas(d, r, true)).toHaveLength(0);
  });
  test('corrigir um valor desfaz a revisão e registra lido, corrigido, quem e trecho', () => {
    const d = abrir(), v = poligono(d)!.vertices[1], lido = v.e; d.leitura!.review.table = true;
    expect(editar(d, 'Fulano', v, 'e', '576.099,999')).toBeNull(); const l = d.leitura!.review.log[0];
    expect(v.e).toBe(576099.999); expect(d.leitura!.review.table).toBe(false); expect(v.read!.e).toBe(lido); expect(l).toMatchObject({ who: 'Fulano', field: 'E', value: '576.099,999' }); expect(l.source.length).toBeGreaterThan(5);
  });
  test('valor inválido não altera nada', () => { const d = abrir(), v = poligono(d)!.vertices[0], e = v.e; expect(editar(d, 'x', v, 'e', 'abc')).toMatch(/inválido/); expect(editar(d, 'x', v, 'n', '')).toMatch(/inválido/); expect(v.e).toBe(e); expect(d.leitura!.review.log).toHaveLength(0); });
  test('trocar o sistema desfaz a confirmação', () => { const d = abrir(); d.leitura!.review.crs = true; trocarSistema(d, { datum: 'SAD69' }); expect(d.leitura!.review.crs).toBe(false); });
  test('incluir e excluir ficam registrados; mínimo de 3 vértices', () => { const d = abrir(), v = poligono(d)!.vertices, n = v.length; incluir(d, 'x'); expect(v).toHaveLength(n + 1); while (v.length > 3) expect(excluir(d, 'x', 0)).toBeNull(); expect(excluir(d, 'x', 0)).toMatch(/3 vértices/); expect(d.leitura!.review.log).toHaveLength(n - 1); });
  test('sugestão aceita volta o vértice errado ao lugar', () => {
    const d = abrir(), p = poligono(d)!, v = p.vertices[1], e = v.e; editar(d, 'x', v, 'e', String((e + 30).toFixed(3)).replace('.', ',')); const f = avaliar(d, p, CONFIG).findings.find(x => x.fix?.type === 'coord'); expect(f).toBeTruthy(); aplicar(d, 'x', f!.fix!); expect(Math.abs(v.e - e)).toBeLessThan(0.02);
  });
});
test('comparação aceita outro ponto inicial e sentido inverso', () => {
  const d = abrir(), p = poligono(d)!, r = avaliar(d, p, CONFIG), inv = 'vertice;E;N\n' + [...p.vertices].reverse().map(v => [v.name, v.e.toFixed(3).replace('.', ','), v.n.toFixed(3).replace('.', ',')].join(';')).join('\n');
  const c = comparar(d, r, inv); expect(c.igual).toBe(true); expect(c.texto).toMatch(/inverso/);
});
test('matrícula do confrontante não é confundida com a do imóvel', () => { expect(lerDados('Confrontando com a matrícula 999. Imóvel: Sítio Alegre; matrícula nº 12.345').matricula).toBe('12345'); });
describe('lote', () => {
  test('só o revisado entra, com nomes sem repetição', async () => {
    const it = [item(1), item(2), item(3)]; it.slice(0, 2).forEach(i => Object.assign(i.doc.leitura!.review, { table: true, crs: true, who: 'x' }));
    const s = situacoes(it, CONFIG); expect(s.map(x => x.status)).toEqual(['pronto', 'pronto', 'revisar']); expect(s[0].nome).toBe('MAT-12345_Sitio-Bom-Jesus_SIRGAS2000-24S'); expect(s[1].nome).toBe(s[0].nome + '_2');
    const f = await montarLote(s, CONFIG, { original: true, planta: true }), n = f.map(x => x.name); expect(n).toHaveLength(15); expect(n.filter(x => x.startsWith(s[0].nome + '/')).map(x => x.slice(s[0].nome.length * 2 + 1))).toEqual(['.dxf', '.kml', '_planta.pdf', '_relatorio.pdf', '_relatorio.docx', '_relatorio.xlsx', '_original.txt']); expect(String(f[0].data)).toMatch(/sem revisão do usuário/);
  });
  test('pendência só sai marcada e se o usuário quiser', () => {
    const i = item(1), v = poligono(i.doc)!.vertices[1]; editar(i.doc, 'x', v, 'dist', '1,00'); Object.assign(i.doc.leitura!.review, { table: true, crs: true }); expect(situacoes([i], CONFIG)[0]).toMatchObject({ status: 'pendente', vai: true }); expect(situacoes([i], CONFIG)[0].nome).toMatch(/^MAT-12345_/);
  });
});
test('KMZ gerado é relido', async () => { expect(decodificar(await abrirZip(await zip([{ name: 'doc.kml', data: '<kml>é</kml>' }]).arrayBuffer())[0].ler())).toBe('<kml>é</kml>'); });

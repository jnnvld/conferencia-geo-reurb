import { afterEach, describe, expect, test, vi } from 'vitest';
import { Sample } from '../src/motor/amostra.js';
import { Cad } from '../src/motor/cad.js';
import { abrirZip, zip } from '../src/lib/arquivos';
import { aceitarComoEsta, avaliar, cena, CONFIG, editar, ler, novoDoc, poligono, sistema, travas, type Doc } from '../src/lib/documento';
import { FORMATOS, gerar, podeGerar, type Formato } from '../src/lib/exportar';
import { FORA, restaurar, resumir, semCpf, situacao, type Guardado } from '../src/lib/historico';
import { montarLote, situacoes } from '../src/lib/lote';
import { montarRelatorio, relatorioDocx, relatorioPdf, relatorioXlsx, separar } from '../src/lib/relatorio';

const MEM = Sample.memorial(Sample.LOTE, Sample.CRS24, 3);
const abrir = (t = MEM) => { const d = novoDoc({ texto: t, arquivo: 'certidão <1> & "2".pdf', titulo: 'LOTE' }); expect(ler(d)).toBeNull(); return d; };
const caso = (d: Doc) => { const p = poligono(d)!; return { doc: d, p, res: avaliar(d, p, CONFIG), cfg: CONFIG }; };
const bytes = async (x: BlobPart) => new Uint8Array(await new Blob([x]).arrayBuffer());
const TODOS = Object.keys(FORMATOS) as Formato[];
/** Nenhum formato pode falhar em um documento com inconsistência. */
async function saiTudo(d: Doc) {
  const c = caso(d); aceitarComoEsta(d, 'Fulano'); expect(travas(d, c.res, !!cena(d, c.p, c.res, CONFIG))).toEqual([]);
  const fs = TODOS.filter(f => podeGerar(f, sistema(d))); for (const f of fs) { const a = await gerar(f, c); expect((await bytes(a.dado)).length, f).toBeGreaterThan(100); expect(a.msg, f).not.toMatch(/Não saiu/); } return fs;
}

describe('gerar como está', () => {
  test('sem revisar nada, um clique libera e a escolha fica registrada', () => {
    const d = abrir(), { res } = caso(d); expect(travas(d, res, true)).toHaveLength(2); aceitarComoEsta(d, ' Fulano '); expect(travas(d, res, true)).toEqual([]);
    expect(montarRelatorio(d, [caso(d)]).campos).toContainEqual(['Leitura', 'Gerado como está, sem revisão dos valores lidos com o original']); expect(d.leitura!.review.who).toBe('Fulano'); expect(d.leitura!.review.table).toBe(false);
    ler(d); expect(d.leitura!.review.comoEsta).toBeFalsy(); // documento lido de novo pede nova decisão
  });
  test('área, lado e perímetro divergentes', async () => { const d = abrir(); editar(d, 'x', poligono(d)!.vertices[1], 'dist', '99,00'); poligono(d)!.area = 5000; expect(separar([caso(d).res]).inc.length).toBeGreaterThan(1); expect(await saiTudo(d)).toHaveLength(TODOS.length); });
  test('lados que se cruzam', async () => { const d = abrir(), v = poligono(d)!.vertices; [v[1], v[2]] = [v[2], v[1]]; expect(separar([caso(d).res]).inc[0].sev).toBe('Grave'); await saiTudo(d); });
  test('vértice repetido', async () => { const d = abrir(), v = poligono(d)!.vertices; v[2].e = v[1].e; v[2].n = v[1].n; await saiTudo(d); });
  test('sem datum e fuso saem os arquivos sem posição, sem inventar sistema', async () => {
    const d = abrir(Sample.memorial(Sample.LOTE, '', 3)), fs = await saiTudo(d); expect(fs).not.toContain('kml'); expect(fs).not.toContain('kmz'); expect(fs).toContain('plantapdf');
    const t = new TextDecoder('latin1').decode(await bytes((await gerar('dxf', caso(d))).dado)); expect(t).toMatch(/Datum e fuso/); expect(t).not.toMatch(/ARBITR/); expect(t).not.toMatch(/SIRGAS/);
    const s = Cad.readDXF((await bytes((await gerar('dxf', caso(d))).dado)).buffer).shapes.find((x: { layer: string }) => x.layer === 'PERIMETRO')!; expect(s.pts[0][0]).toBeCloseTo(Sample.LOTE[0].e, 3);
  });
  test('E e N trocados saem como no documento, sem mapa', async () => { const d = abrir(MEM.replace(/N ([\d.,]+)m e E ([\d.,]+)m/g, 'E $1m e N $2m')), fs = await saiTudo(d); expect(fs).not.toContain('kml'); expect(poligono(d)!.vertices[0].e).toBe(8614700); });
  test('só vértice sem coordenada continua sem desenho, e o relatório sai', async () => {
    const d = abrir(); poligono(d)!.vertices[2].e = NaN; const c = caso(d); expect(c.res.check).toBeNull(); aceitarComoEsta(d, 'x'); expect(travas(d, c.res, false)[0]).toMatch(/completar a coordenada/);
    for (const f of ['relpdf', 'reldocx', 'relxlsx'] as const) expect((await bytes((await gerar(f, c)).dado)).length).toBeGreaterThan(500);
  });
  test('lote: aceitar inclui no ZIP com o relatório de cada um', async () => {
    const doc = abrir(); editar(doc, 'x', poligono(doc)!.vertices[1], 'dist', '1,00'); const it = { id: 1, file: new File([MEM], 'a.txt'), estado: 'lido' as const, msg: '', doc }; expect(situacoes([it], CONFIG)[0]).toMatchObject({ status: 'revisar', vai: false });
    aceitarComoEsta(doc, 'x'); const s = situacoes([it], CONFIG); expect(s[0]).toMatchObject({ status: 'pendente', vai: true }); const f = await montarLote(s, CONFIG, { original: false, planta: true, outros: true }); expect(f.filter(x => /_relatorio\.(pdf|docx|xlsx)$/.test(x.name))).toHaveLength(3); expect(String(f[0].data)).toMatch(/INCLUÍDO COM INCONSISTÊNCIAS/); expect(f.some(x => /PENDENTE/.test(x.name))).toBe(false);
  });
});
describe('relatório', () => {
  test('toda inconsistência consta nos três formatos, da mais séria para a menos séria', async () => {
    const d = abrir(), v = poligono(d)!.vertices; [v[1], v[2]] = [v[2], v[1]]; const c = caso(d), r = montarRelatorio(d, [c]), inc = separar([c.res]).inc; expect(r.secoes[0].linhas).toHaveLength(inc.length); expect(r.secoes[0].linhas[0][3]).toBe('Grave');
    const ab = async (e: ReturnType<typeof relatorioDocx>, n: string) => new TextDecoder().decode(await abrirZip(await zip(e).arrayBuffer()).find(x => x.name === n)!.ler()), w = await ab(relatorioDocx(r), 'word/document.xml'), x = await ab(relatorioXlsx(r), 'xl/worksheets/sheet2.xml');
    inc.forEach(f => { const t = f.what.replace(/&/g, '&amp;').replace(/"/g, '&quot;'); expect(w).toContain(t); expect(x).toContain(t); }); expect(w).toContain('certidão &lt;1&gt; &amp;');
    const pdf = new TextDecoder('latin1').decode(relatorioPdf(r)); inc.forEach(f => expect(pdf).toContain(f.what.split(' ').slice(0, 3).join(' ').replace(/–/g, '-')));
  });
  test('PDF longo pagina sem perder linhas', () => {
    const d = abrir(), v = poligono(d)!.vertices, n = 300, b = v[0]; v.length = 0; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; v.push({ ...b, read: undefined, name: 'Q' + i + 'Z', e: 576000 + 500 * Math.sin(a), n: 8614000 + 500 * Math.cos(a), lat: null, lon: null, az: 1, dist: 1, conf: 'Espólio'.repeat(i % 7) }); }
    const pdf = new TextDecoder('latin1').decode(relatorioPdf(montarRelatorio(d, [caso(d)]))); for (let i = 0; i < n; i++) expect(pdf).toContain('(Q' + i + 'Z)'); expect(+/\/Count (\d+)/.exec(pdf)![1]).toBeGreaterThan(10);
    [...pdf.matchAll(/ ([\d.-]+) ([\d.-]+) Tm/g)].forEach(m => { expect(+m[2]).toBeGreaterThan(20); expect(+m[2]).toBeLessThan(595); });
  });
});
describe('histórico', () => {
  afterEach(() => { vi.useRealTimers(); });
  test('CPF não sai', () => { expect(semCpf('João, CPF 123.456.789-09; CPF nº 12345678909')).toBe('João, CPF ***; CPF nº ***'); expect(semCpf('E 576.050,123 e N 8.614.700,250')).toBe('E 576.050,123 e N 8.614.700,250'); });
  test('o texto do documento não é guardado e os arquivos saem idênticos', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
    const d = abrir(MEM + '\nSEGREDO DO TEXTO, CPF 123.456.789-09'), v = poligono(d)!.vertices[1]; editar(d, 'Fulano', v, 'conf', 'Beltrano, CPF 123.456.789-09'); aceitarComoEsta(d, 'Fulano'); const c = caso(d), g = JSON.parse(JSON.stringify(resumir(d, CONFIG))) as Guardado, j = JSON.stringify(g);
    expect(j).not.toMatch(/SEGREDO|123\.456\.789|Inicia-se|"pos"|legPos/); expect(j).toContain(FORA); expect(d.texto).toContain('SEGREDO'); expect(d.leitura!.review.log[0].source).not.toBe(FORA); expect(situacao(d, c.res)).toMatch(/^Como está/);
    v.conf = semCpf(v.conf); const r = restaurar(g), c2 = { ...caso(r.doc), cfg: r.cfg }; expect(travas(r.doc, c2.res, true)).toEqual([]);
    for (const f of ['dxf', 'kml', 'landxml', 'geojson', 'vertices', 'plantapdf', 'plantadxf', 'shapefile', 'memorial', 'kmz'] as const) expect(Buffer.from(await bytes((await gerar(f, c2)).dado)).equals(Buffer.from(await bytes((await gerar(f, c)).dado))), f).toBe(true);
  });
});

import { afterEach, expect, test } from 'vitest';
import { Sample } from '../src/motor/amostra.js';
import { TOPO } from '../src/motor/marca.js';
import { abrirZip, zip, type Entrada } from '../src/lib/arquivos';
import { avaliar, CONFIG, ler, novoDoc, poligono } from '../src/lib/documento';
import { memorialDocx } from '../src/lib/memorial';
import { lerJpeg, logoDoResponsavel, usarLogo } from '../src/lib/papel';
import { montarRelatorio, relatorioDocx, relatorioPdf } from '../src/lib/relatorio';

const URL_ = 'data:image/jpeg;base64,' + TOPO.jpg, caso = () => { const d = novoDoc({ texto: Sample.memorial(Sample.LOTE, Sample.CRS24, 3), arquivo: 'a.pdf', titulo: 'LOTE' }); ler(d); const p = poligono(d)!; return { d, q: [{ p, res: avaliar(d, p, CONFIG) }] }; };
const abrir = async (e: Entrada[]) => { const z = abrirZip(await zip(e).arrayBuffer()), t: Record<string, string> = {}; for (const x of z) t[x.name] = new TextDecoder().decode(await x.ler()); return t; };
afterEach(() => usarLogo());

test('lê o tamanho do JPEG e recusa o que não é', () => {
  expect(lerJpeg(URL_)).toMatchObject({ w: 599, h: 192 }); for (const x of ['', 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,/9j/AAAA', 'https://x/y.jpg']) expect(lerJpeg(x)).toBeNull();
});
test('memorial: logomarca do responsável no cabeçalho, site só no rodapé', async () => {
  const { d, q } = caso(); d.dados.responsavel = 'Ana & Teste'; usarLogo(URL_); const com = await abrir(memorialDocx(d, q)); expect(com['word/header1.xml']).toContain('Ana &amp; Teste'); expect(com['word/header1.xml']).toContain('r:embed="rId1"'); expect(com['word/_rels/header1.xml.rels']).toContain('media/logomarca.jpg'); expect(com['word/media/logomarca.jpg']).toBeDefined();
  expect(com['word/header1.xml']).not.toContain('Geo REURB'); expect(com['word/footer1.xml']).toContain('Gerado no Conferência Geo REURB');
  usarLogo(); expect(logoDoResponsavel()).toBeNull(); const sem = await abrir(memorialDocx(d, q)); expect(sem['word/header1.xml']).not.toContain('a:blip'); expect(sem['word/media/logomarca.jpg']).toBeUndefined(); expect(sem['word/header1.xml']).toContain('Ana &amp; Teste');
});
test('relatório: marca do site em todas as páginas, mesmo com logomarca na conta', async () => {
  const { d, q } = caso(); usarLogo('data:image/jpeg;base64,/9j/'); const r = montarRelatorio(d, q), pdf = new TextDecoder('latin1').decode(relatorioPdf(r)), n = +/\/Count (\d+)/.exec(pdf)![1]; expect(pdf.match(/\/Im1 Do/g)).toHaveLength(n); expect(pdf).toContain('Página ' + n + ' de ' + n);
  const w = await abrir(relatorioDocx(r)); expect(w['word/media/logomarca.jpg']).toBeDefined(); expect(w['word/footer1.xml']).toContain('jnnvld.github.io/conferencia-geo-reurb');
});

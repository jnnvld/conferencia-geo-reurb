/* Tela "Converter arquivos": qualquer desenho ou tabela de vértices para DXF, KML, KMZ, LandXML, Shapefile, GeoJSON e CSV, com troca de sistema. */
import { useEffect, useMemo, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Parser } from '../motor/parser.js';
import type { Crs, FormaCad } from '../motor/tipos';
import { baixar, erro, nomeArquivo, zip } from '../lib/arquivos';
import { numero } from '../lib/documento';
import { garantirGrade } from '../lib/grades';
import { lerArquivos } from '../lib/leitor';
import { formasDe, geojson, landxml, tabela, zipShapefile } from '../lib/saidas';
import { ehAnexo, ehVetor, lerVetor, type Vetor } from '../lib/vetores';
import { Desenho, formas, naAreia, type Forma } from './Desenho';
import { Mapa, type DadosMapa } from './Mapa';
import { Baixar, Entrada, Marca, Sistema, Soltar, Status, VETORES, type Msg } from './pecas';

const F = Geo.fmt, NADA: Msg = { t: '' }, SEM: Crs = { datum: '', zone: 0, south: true }, AUX = ['TABELA', 'CARIMBO', 'MALHA', 'TEXTO_MALHA', 'COTAS', 'AZIMUTES', 'FOLHA'];
interface Arq extends Vetor { nome: string; arquivos: File[] }
const emUtm = (s: FormaCad) => s.pts.every(p => p[0] >= 1e5 && p[0] <= 9e5 && p[1] >= 0 && p[1] <= 1e7);

interface Analise { problema: string; nota: string; alerta: boolean; /** Formas no sistema de saída. */ boas: FormaCad[]; local: boolean; mapa: DadosMapa | null }
function analisar(a: Arq, ativas: FormaCad[], ent: Crs, sai: Crs): Analise {
  const r: Analise = { problema: '', nota: '', alerta: true, boas: [], local: false, mapa: null }, nao = (t: string) => ({ ...r, problema: t, nota: t });
  if (!ativas.length) return nao('Selecione ao menos uma camada.');
  if (!ent.datum || !(a.geo || Geo.isReady(ent))) return nao(a.geo ? 'Escolha o datum do arquivo.' : 'Escolha o datum e o fuso.');
  if (!a.geo && ent.datum === 'LOCAL') return { ...r, boas: ativas, local: true, nota: 'Coordenadas locais não têm posição no mapa. Saem só os formatos sem localização: DXF, LandXML, Shapefile e CSV.' };
  if (!sai.datum || !Geo.isReady(sai) || Geo.isLocal(sai)) return nao('Escolha o sistema dos arquivos de saída.');
  if (!a.geo && ativas.filter(s => s.pts.every(p => p[0] >= 1e6 && p[1] < 1e6)).length > ativas.length / 2) return nao('E e N parecem trocados neste arquivo. Corrija antes de converter.');
  if (!a.geo && !ativas.some(emUtm)) return nao('As coordenadas não são UTM em metros. O desenho pode estar em outra unidade ou em sistema local.');
  try {
    const usar = a.geo ? ativas : ativas.filter(emUtm); r.boas = Cad.projetar(usar, a.geo ? { geo: true, datum: ent.datum } : ent, sai); const g = r.boas.map(s => ({ s, w: s.pts.map(p => Geo.toWGS84(p[0], p[1], sai)) }));
    const w = g.flatMap(x => x.w), lat = w.reduce((t, p) => t + p.lat, 0) / w.length, lon = w.reduce((t, p) => t + p.lon, 0) / w.length, dentro = Geo.inMata({ lat, lon }), fora = ativas.length - usar.length;
    r.nota = 'Centro do desenho: latitude ' + lat.toFixed(6) + ', longitude ' + lon.toFixed(6) + '. ' + (dentro ? 'Dentro de Mata de São João.' : 'FORA de Mata de São João; confira o datum e o fuso.') + (fora ? ' ' + fora + ' objeto(s) fora da faixa UTM não serão convertidos.' : '');
    r.alerta = !dentro || fora > 0; r.mapa = { linhas: g.filter(x => x.s.kind === 'path').map(x => ({ pts: x.w.map(p => [p.lat, p.lon]), fechada: !!x.s.closed })) }; return r;
  } catch (e) { return nao(erro(e)); }
}
/** Tabela ou texto com vértices: usa a mesma leitura da conferência. */
async function daTabela(files: File[], aviso: (t: string) => void): Promise<Vetor> {
  const t = (await lerArquivos(files, { pages: '', forceOcr: false }, (_, m) => aviso(m + '…'))).text, r = Parser.parse(t); if (!r.polygons.length) throw new Error('Nenhum perímetro reconhecido em ' + files[0].name + '. Para tabelas, use uma linha de cabeçalho com Vértice, E e N.');
  const c: Crs = { datum: r.crs.datum || '', zone: r.crs.zone || 0, south: r.crs.south }, sis: Crs = c.datum && c.zone ? c : { datum: c.datum || 'SIRGAS2000', zone: c.zone || 24, south: c.south }, avisos = r.notes.filter(n => !/Escolha qual conferir/.test(n));
  r.polygons.forEach(p => { if (r.geographic) Geo.applyGeographic(p.vertices, sis); Geo.recomputeDerived(p.vertices); if (p.vertices.some(v => v.e == null || !isFinite(v.e))) throw new Error('Há vértice sem coordenada. Use a aba Conferir documento para completar a tabela.'); });
  if (r.geographic) avisos.push('Latitude e longitude foram projetadas em ' + Geo.describe(sis) + (c.datum ? '.' : '; o arquivo não informa o datum.'));
  return { tipo: 'tabela', formas: r.polygons.flatMap((p, k) => formasDe([p], p.nome ?? (r.polygons.length > 1 ? 'Perímetro ' + (k + 1) : ''))), crs: r.noCoords ? { ...SEM, datum: 'LOCAL' } : r.geographic ? sis : c, geo: false, anotado: false, avisos };
}

export function Conversor({ mapa, ligarMapa, visivel }: { mapa: boolean; ligarMapa: () => void; visivel: boolean }) {
  const [arq, setArq] = useState<Arq | null>(null), [ent, setEnt] = useState<Crs>(SEM), [outro, setOutro] = useState(false), [saiu, setSaiu] = useState<Crs>(SEM), [off, setOff] = useState<Set<string>>(new Set()), [ok, setOk] = useState(false), [st, setSt] = useState<Msg>(NADA), [out, setOut] = useState<Msg>(NADA);
  const [dev, setDev] = useState('0,01'), [tol, setTol] = useState('0,01'), [unir, setUnir] = useState(false), [encher, setEncher] = useState(true), [grade, setGrade] = useState(0);
  const sai = arq?.geo || outro ? saiu : ent;
  useEffect(() => { [ent.datum, sai.datum].forEach(d => { if (d && d !== 'LOCAL') garantirGrade(d).then(v => { if (v) { setOk(false); setGrade(g => g + 1); } }); }); }, [ent.datum, sai.datum]);

  async function receber(files: File[]) {
    try {
      const f = files.find(x => !ehAnexo(x)) ?? files[0], n = f.name; if (files.filter(x => !ehAnexo(x)).length > 1) throw new Error('Aqui é um arquivo por vez. Para vários imóveis de uma vez, use a aba Vários arquivos.'); if (/\.dwg$/i.test(n)) throw new Error('Este arquivo é um DWG. Abra no CAD, use "Salvar como" e escolha DXF; depois envie o DXF aqui.');
      if (/\.pdf$/i.test(n) || (f.type.startsWith('image/') && !ehVetor(f))) throw new Error('Certidões e memoriais em PDF ou imagem são convertidos na aba Conferir documento, porque os números lidos precisam ser conferidos antes.');
      setSt({ t: 'Lendo ' + n + '…' }); const v = ehVetor(f) || ehAnexo(f) ? await lerVetor(files, { dev: numero(dev) || 0.01 }) : await daTabela([f], t => setSt({ t }));
      const c = v.crs ?? SEM, moderno = c.datum === 'WGS84' || c.datum === 'SIRGAS2000'; setArq({ ...v, nome: n, arquivos: files }); setEnt(v.geo && !c.datum ? { ...c, datum: '' } : c); setOutro(false); setSaiu(v.geo ? { datum: moderno ? 'SIRGAS2000' : c.datum, zone: c.zone, south: c.south } : { ...SEM, ...c, datum: 'SIRGAS2000' });
      setOff(v.anotado ? new Set(AUX) : new Set()); setUnir(false); setOk(false); setOut(NADA); setSt({ t: n + ': ' + v.formas.length + ' objetos (' + v.tipo + ').' + (v.avisos.length ? ' ' + v.avisos.join(' ') : '') });
    } catch (e) { setArq(null); setSt({ t: erro(e), ruim: true }); }
  }
  function desvio(s: string) { if (!numero(s)) return false; setDev(s); if (arq?.tipo === 'DXF') lerVetor(arq.arquivos, { dev: numero(s)! }).then(v => { setArq({ ...arq, formas: v.formas }); setOk(false); }, e => setSt({ t: erro(e), ruim: true })); }

  const J = useMemo(() => { const a = arq?.formas.filter(s => !off.has(s.layer)) ?? []; return arq && !arq.geo && unir ? Cad.joinLines(a, numero(tol) || 0.01) : { shapes: a, joined: 0, maxGap: 0 }; }, [arq, off, unir, tol]);
  const A = useMemo(() => (arq ? analisar(arq, J.shapes, ent, sai) : null), [arq, J, ent, sai, grade]);
  const des = useMemo<Forma[] | null>(() => {
    if (!arq || !J.shapes.length) return null; if (arq.geo) { if (!A?.boas.length) return null; const c = Cad.shapesToScene(A.boas); return formas(c.items, c.layers); }
    const S = A?.boas.length ? A.boas : J.shapes, b = Cad.bbox(S.flatMap(s => s.pts.map(p => ({ e: p[0], n: p[1] })))), h = Math.max(b.y1 - b.y0, b.x1 - b.x0) / 90 || 1;
    return S.flatMap((s): Forma[] => { const cor = naAreia(s.color ?? '1f5a36'), [x, y] = s.pts[0]; return s.kind === 'path' ? [{ cor, pts: s.pts, fechada: s.closed, w: s.closed ? 2 : 1 }] : s.kind === 'point' ? [{ cor, x, y, r: h / 3 }, ...(s.name ? [{ cor, x: x + h / 2, y: y + h / 2, h, texto: s.name }] : [])] : [{ cor, x, y, h: s.h || h, texto: s.name }]; });
  }, [arq, J, A]);
  const camadas = useMemo(() => [...new Set(arq?.formas.map(s => s.layer))].sort(), [arq]), base = arq ? nomeArquivo(arq.nome.replace(/\.[^.]+$/, '')) : '', local = !!A?.local, crsS: Crs = local ? { ...SEM, datum: 'LOCAL' } : sai;
  const tipo = (c: Crs) => (c.datum && c.datum !== 'LOCAL' && (arq?.geo || Geo.isReady(c)) ? Geo.transformKind(c.datum) : ''), piora = [tipo(ent), tipo(sai)], muda = !!arq && !local && (arq.geo ? ent.datum : ent.datum + ent.zone + ent.south) !== (arq.geo ? sai.datum : sai.datum + sai.zone + sai.south);
  const aviso = piora.includes('sem-grade') ? ' Este datum exige a grade NTv2.' : piora.includes('parametros') ? ' Sem a grade NTv2, a conversão usa parâmetros, com precisão da ordem de metros.' : piora.includes('grade') ? ' Conversão pela grade NTv2 do IBGE.' : '';
  const titulo = () => arq!.nome + (local ? '' : ' (' + Geo.describe(crsS) + (piora.includes('parametros') ? ', convertido por parâmetros, precisão da ordem de metros' : '') + ')'), kml = () => Cad.kmlFromShapes(A!.boas, crsS, { title: titulo(), fill: encher });
  const rodar = (n: string, dado: () => BlobPart, mime: string) => () => { try { baixar(dado(), base + n, mime); setOut({ t: base + n + ' gerado com ' + A!.boas.length + ' objetos' + (local ? '' : /\.(kml|kmz|geojson)$/.test(n) ? ' em WGS 84' : ' em ' + Geo.describe(crsS)) + '.' }); return true; } catch (e) { setOut({ t: erro(e), ruim: true }); return false; } }, pode = ok && !!A && !A.problema, dxf = arq?.tipo === 'DXF';
  const mudar = (f: typeof setEnt, c: Crs) => (x: Partial<Crs>) => { f({ ...c, ...x }); setOk(false); };

  return <div className="work"><div className="flow">
    <section className="block"><h2>Arquivo</h2><Soltar varios aceita={VETORES + ',.dwg,.csv,.txt,.xlsx,.ods,.docx,.odt'} titulo="Escolha ou solte o arquivo" ajuda="DXF, KML, KMZ, LandXML, GML, GPX, GeoJSON, Shapefile, planilha ou CSV. Sai em qualquer um dos formatos de desenho." receber={receber} /><Status m={st} /></section>
    {arq && A && <>
      <section className="block"><h2>Sistema de coordenadas</h2>
        <h3>Do arquivo</h3>
        {arq.geo ? <><p className="hint">O arquivo está em latitude e longitude{ent.datum ? ', em ' + Geo.DATUMS[ent.datum].label : ' e não informa o datum'}.</p>{ent.datum !== 'WGS84' && <label className="field">Datum<select value={ent.datum} onChange={e => mudar(setEnt, ent)({ datum: e.target.value })}><option value="">Escolha o datum</option>{Object.entries(Geo.DATUMS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select></label>}</>
          : <><p className="hint">{arq.crs?.datum && arq.crs.zone ? (arq.anotado ? 'O DXF traz esta anotação, feita por este site. Confirme se está certa.' : 'Identificado no arquivo. Confirme se está certo.') : 'O arquivo não informa o sistema completo. Escolha o datum e o fuso em que ele foi feito.'}</p><Sistema crs={ent} mudar={mudar(setEnt, ent)} /></>}
        {!local && <><h3>Dos arquivos de saída</h3>
          {!arq.geo && <Marca v={outro} set={v => { setOutro(v); setOk(false); }}>Converter para outro datum ou fuso</Marca>}
          {(arq.geo || outro) && <Sistema crs={sai} mudar={mudar(setSaiu, sai)} />}
          <p className="hint">{Geo.isReady(sai) && !Geo.isLocal(sai) && sai.datum ? Geo.describe(sai) + '.' : ''}{muda || aviso ? aviso : ''} KML, KMZ e GeoJSON saem sempre em WGS 84.</p></>}
      </section>
      <section className="block"><h2>Camadas</h2>
        <div id="layers">{camadas.map(l => { const q = arq.formas.filter(s => s.layer === l); return <label key={l} className="check"><input type="checkbox" checked={!off.has(l)} onChange={() => { const o = new Set(off); if (!o.delete(l)) o.add(l); setOff(o); setOk(false); }} /><i style={{ background: naAreia(q[0].color ?? '1f5a36') }} />{l}<small>{q.length}</small></label>; })}</div>
        <div className="row">{dxf && <label className="field">Desvio máximo das curvas (m) <Entrada valor={dev} size={7} inputMode="decimal" gravar={desvio} /></label>}{!arq.geo && <label className="field">Tolerância para unir (m) <Entrada valor={tol} size={7} inputMode="decimal" gravar={s => { if (!numero(s)) return false; setTol(s); setOk(false); }} /></label>}</div>
        {!arq.geo && <Marca v={unir} set={v => { setUnir(v); setOk(false); }}>Unir linhas soltas em polígonos</Marca>}<Marca v={encher} set={setEncher}>Preencher polígonos fechados no KML</Marca>
        {unir && <Status m={{ t: J.joined ? J.joined + ' polígono(s) formado(s) com linhas soltas; maior folga unida de ' + F(J.maxGap, 4) + ' m. Confira no desenho.' : 'Nenhum contorno fechado dentro da tolerância.' }} />}
      </section>
      <section className="block depois"><h2>Confirmar e baixar</h2>
        <p className={'hint' + (A.alerta ? ' need' : '')}>{A.nota}</p>
        <Marca v={ok && !A.problema} disabled={!!A.problema} set={setOk}><strong>Confirmo o sistema e a posição</strong></Marca>
        <div className="row">
          <Baixar primary={!dxf} disabled={!pode} fn={rodar('.dxf', () => Cad.writeDXF(Cad.shapesToScene(A.boas), crsS), 'application/dxf')}>Baixar DXF</Baixar>
          <Baixar primary={dxf} disabled={!pode || local} fn={rodar('.kml', kml, 'application/vnd.google-earth.kml+xml')}>Baixar KML</Baixar>
          <Baixar disabled={!pode || local} fn={rodar('.kmz', () => zip([{ name: 'doc.kml', data: kml() }]), 'application/vnd.google-earth.kmz')}>Baixar KMZ</Baixar>
          <Baixar disabled={!pode} fn={rodar('.xml', () => landxml(A.boas, crsS, arq.nome), 'application/xml')}>Baixar LandXML</Baixar>
          <Baixar disabled={!pode} fn={rodar('_shapefile.zip', () => zipShapefile(A.boas, crsS, base), 'application/zip')}>Baixar Shapefile</Baixar>
          <Baixar disabled={!pode || local} fn={rodar('.geojson', () => geojson(A.boas, crsS, arq.nome), 'application/geo+json')}>Baixar GeoJSON</Baixar>
          <Baixar disabled={!pode} fn={rodar('_vertices.csv', () => tabela(A.boas, crsS), 'text/csv')}>Baixar CSV</Baixar></div>
        <Status aviso m={out} /><p className="hint">SIRGAS 2000 e WGS 84 são tratados como equivalentes para visualização. As curvas saem como arco no DXF, no LandXML e no CSV, e em segmentos nos outros formatos.</p>
      </section>
    </>}
  </div><aside className="side"><Desenho itens={des} vazio={A?.problema || 'O conteúdo do arquivo aparece aqui.'} /><Mapa dados={A?.mapa ?? null} ligado={mapa} ligar={ligarMapa} visivel={visivel} /></aside></div>;
}

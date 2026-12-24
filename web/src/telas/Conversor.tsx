/* Tela "DXF e KML": DXF para KML/KMZ e KML/KMZ para DXF. */
import { useEffect, useMemo, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import type { Cena, Crs, FormaCad } from '../motor/tipos';
import { baixar, erro, kmlDoKmz, nomeArquivo, zip } from '../lib/arquivos';
import { numero } from '../lib/documento';
import { garantirGrade } from '../lib/grades';
import { Desenho, formas, naAreia, type Forma } from './Desenho';
import { Mapa, type DadosMapa } from './Mapa';
import { Baixar, Entrada, Marca, Sistema, Soltar, Status, type Msg } from './pecas';

const F = Geo.fmt, NADA: Msg = { t: '' }, AUX = ['TABELA', 'CARIMBO', 'MALHA', 'TEXTO_MALHA', 'COTAS', 'AZIMUTES', 'FOLHA'];
interface Arq { tipo: 'dxf' | 'kml'; nome: string; buf: ArrayBuffer; formas: FormaCad[]; anotado: boolean }
const emUtm = (s: FormaCad) => s.pts.every(p => p[0] >= 1e5 && p[0] <= 9e5 && p[1] >= 0 && p[1] <= 1e7);

interface Analise { problema: string; nota: string; alerta: boolean; boas: FormaCad[]; cena: Cena | null; mapa: DadosMapa | null }
function analisar(a: Arq, ativas: FormaCad[], crs: Crs): Analise {
  const r: Analise = { problema: '', nota: '', alerta: true, boas: [], cena: null, mapa: null }, dxf = a.tipo === 'dxf', nao = (t: string) => ({ ...r, problema: t, nota: t });
  if (!ativas.length) return nao('Selecione ao menos uma camada.');
  if (!crs.datum || !Geo.isReady(crs)) return nao('Escolha o datum e o fuso.');
  if (crs.datum === 'LOCAL') return nao('Coordenadas locais não têm posição no mapa. Escolha datum e fuso.');
  if (dxf && ativas.filter(s => s.pts.every(p => p[0] >= 1e6 && p[1] < 1e6)).length > ativas.length / 2) return nao('E e N parecem trocados neste DXF. Corrija no CAD antes de converter.');
  if (dxf && !ativas.some(emUtm)) return nao('As coordenadas não são UTM em metros. O desenho pode estar em outra unidade ou em sistema local.');
  try {
    r.boas = dxf ? ativas.filter(emUtm) : ativas; const g = r.boas.map(s => ({ s, w: s.pts.map(p => (dxf ? Geo.toWGS84(p[0], p[1], crs) : { lat: p[1], lon: p[0] })) })); if (!dxf) r.cena = Cad.kmlToScene(ativas, crs);
    const w = g.flatMap(x => x.w), lat = w.reduce((t, p) => t + p.lat, 0) / w.length, lon = w.reduce((t, p) => t + p.lon, 0) / w.length, dentro = Geo.inMata({ lat, lon }), fora = ativas.length - r.boas.length;
    r.nota = 'Centro do desenho: latitude ' + lat.toFixed(6) + ', longitude ' + lon.toFixed(6) + '. ' + (dentro ? 'Dentro de Mata de São João.' : 'FORA de Mata de São João; confira o datum e o fuso.') + (fora ? ' ' + fora + ' objeto(s) fora da faixa UTM não serão convertidos.' : '');
    r.alerta = !dentro || fora > 0; r.mapa = { linhas: g.filter(x => x.s.kind === 'path').map(x => ({ pts: x.w.map(p => [p.lat, p.lon]), fechada: !!x.s.closed })) }; return r;
  } catch (e) { return nao(erro(e)); }
}

export function Conversor({ mapa, ligarMapa, visivel }: { mapa: boolean; ligarMapa: () => void; visivel: boolean }) {
  const [arq, setArq] = useState<Arq | null>(null), [crs, setCrs] = useState<Crs>({ datum: '', zone: 0, south: true }), [off, setOff] = useState<Set<string>>(new Set()), [ok, setOk] = useState(false), [st, setSt] = useState<Msg>(NADA), [out, setOut] = useState<Msg>(NADA);
  const [dev, setDev] = useState('0,01'), [tol, setTol] = useState('0,01'), [unir, setUnir] = useState(false), [encher, setEncher] = useState(true), [grade, setGrade] = useState(0);
  const muda = (c: Partial<Crs>) => { setCrs({ ...crs, ...c }); setOk(false); };
  useEffect(() => { if (crs.datum && crs.datum !== 'LOCAL') garantirGrade(crs.datum).then(v => { if (v) { setOk(false); setGrade(g => g + 1); } }); }, [crs.datum]);

  async function receber([f]: File[]) {
    try {
      if (/\.dwg$/i.test(f.name)) throw new Error('Este arquivo é um DWG. Abra no CAD, use "Salvar como" e escolha DXF; depois envie o DXF aqui.');
      setSt({ t: 'Lendo ' + f.name + '…' }); const buf = await f.arrayBuffer(), kml = /\.km[lz]$/i.test(f.name); let formasLidas: FormaCad[], c: Crs = { datum: '', zone: 0, south: true }, desl = new Set<string>(), anotado = false, msg: string;
      if (kml) { formasLidas = Cad.readKML(/z$/i.test(f.name) ? await kmlDoKmz(buf) : new TextDecoder().decode(buf)); const p = formasLidas[0]?.pts[0]; if (p) c = { datum: '', zone: Geo.zoneFromLon(p[0]), south: p[1] < 0 }; msg = f.name + ': ' + formasLidas.length + ' objetos.'; }
      else { const d = Cad.readDXF(buf, { dev: numero(dev) || 0.01 }), sk = Object.entries(d.skipped).map(([k, n]) => n + ' ' + k).join(', '); formasLidas = d.shapes; if (d.crs) { c = { ...c, ...d.crs }; anotado = true; desl = new Set(AUX); } msg = f.name + ': ' + d.shapes.length + ' objetos.' + (sk ? ' Entidades ignoradas: ' + sk + '.' : ' Nenhuma entidade ignorada.'); }
      if (!formasLidas.length) throw new Error('Nenhum objeto reconhecido no arquivo.');
      setArq({ tipo: kml ? 'kml' : 'dxf', nome: f.name, buf, formas: formasLidas, anotado }); setCrs(c); setOff(desl); setOk(false); setOut(NADA); setSt({ t: msg });
    } catch (e) { setArq(null); setSt({ t: erro(e), ruim: true }); }
  }
  function desvio(s: string) { if (!numero(s)) return false; setDev(s); if (arq?.tipo === 'dxf') { setArq({ ...arq, formas: Cad.readDXF(arq.buf, { dev: numero(s)! }).shapes }); setOk(false); } }

  const J = useMemo(() => { const a = arq?.formas.filter(s => !off.has(s.layer)) ?? []; return arq?.tipo === 'dxf' && unir ? Cad.joinLines(a, numero(tol) || 0.01) : { shapes: a, joined: 0, maxGap: 0 }; }, [arq, off, unir, tol]);
  const A = useMemo(() => (arq ? analisar(arq, J.shapes, crs) : null), [arq, J, crs, grade]);
  const des = useMemo<Forma[] | null>(() => {
    if (!arq || !J.shapes.length) return null; if (arq.tipo === 'kml') return A?.cena ? formas(A.cena.items, A.cena.layers) : null;
    const b = Cad.bbox(J.shapes.flatMap(s => s.pts.map(p => ({ e: p[0], n: p[1] })))), h = (b.y1 - b.y0) / 90 || 1;
    return J.shapes.map(s => { const cor = naAreia(s.color ?? '1f5a36'), [x, y] = s.pts[0]; return s.kind === 'path' ? { cor, pts: s.pts, fechada: s.closed, w: s.closed ? 2 : 1 } : s.kind === 'point' ? { cor, x, y, r: h / 3 } : { cor, x, y, h, texto: s.name }; });
  }, [arq, J, A]);
  const camadas = useMemo(() => [...new Set(arq?.formas.map(s => s.layer))].sort(), [arq]), kml = arq?.tipo === 'kml', base = arq ? nomeArquivo(arq.nome.replace(/\.[^.]+$/, '')) : '';
  const tipo = crs.datum && crs.datum !== 'LOCAL' && Geo.isReady(crs) ? Geo.transformKind(crs.datum) : '';
  const texto = () => Cad.kmlFromShapes(A!.boas, crs, { title: arq!.nome + ' (' + Geo.describe(crs) + (tipo === 'parametros' ? ', convertido por parâmetros, precisão da ordem de metros' : '') + ')', fill: encher });
  const rodar = (fn: () => string) => { try { setOut({ t: fn() }); return true; } catch (e) { setOut({ t: erro(e), ruim: true }); return false; } }, pode = ok && !!A && !A.problema;

  return <div className="work"><div className="flow">
    <section className="block"><h2>Arquivo</h2><Soltar aceita=".dxf,.kml,.kmz,.dwg" titulo="Escolha ou solte um DXF, KML ou KMZ" ajuda="DXF vira KML ou KMZ. KML e KMZ viram DXF." receber={receber} /><Status m={st} /></section>
    {arq && A && <>
      <section className="block"><h2>{kml ? 'Sistema do DXF de saída' : 'Sistema de origem do DXF'}</h2>
        <p className="hint">{kml ? 'O KML está em WGS 84. Escolha o datum em que o DXF deve sair.' : arq.anotado ? 'O DXF traz esta anotação, feita por este site. Confirme se está certa.' : 'O DXF não informa o sistema. Escolha o datum e o fuso em que ele foi desenhado.'}</p>
        <Sistema crs={crs} mudar={muda} />
        {tipo && <p className="hint">{Geo.describe(crs)}.{{ parametros: ' Sem a grade NTv2, a conversão usa parâmetros, com precisão da ordem de metros.', 'sem-grade': ' Este datum exige a grade NTv2.', grade: ' Conversão pela grade NTv2 do IBGE.', exato: '' }[tipo]}</p>}
      </section>
      <section className="block"><h2>Camadas</h2>
        <div id="layers">{camadas.map(l => { const q = arq.formas.filter(s => s.layer === l); return <label key={l} className="check"><input type="checkbox" checked={!off.has(l)} onChange={() => { const o = new Set(off); if (!o.delete(l)) o.add(l); setOff(o); setOk(false); }} /><i style={{ background: naAreia(q[0].color ?? '1f5a36') }} />{l}<small>{q.length}</small></label>; })}</div>
        {!kml && <><div className="row"><label className="field">Desvio máximo das curvas (m) <Entrada valor={dev} size={7} inputMode="decimal" gravar={desvio} /></label><label className="field">Tolerância para unir (m) <Entrada valor={tol} size={7} inputMode="decimal" gravar={s => { if (!numero(s)) return false; setTol(s); setOk(false); }} /></label></div>
          <Marca v={unir} set={v => { setUnir(v); setOk(false); }}>Unir linhas soltas em polígonos</Marca><Marca v={encher} set={setEncher}>Preencher polígonos fechados</Marca>
          {unir && <Status m={{ t: J.joined ? J.joined + ' polígono(s) formado(s) com linhas soltas; maior folga unida de ' + F(J.maxGap, 4) + ' m. Confira no desenho.' : 'Nenhum contorno fechado dentro da tolerância.' }} />}</>}
      </section>
      <section className="block depois"><h2>Confirmar e baixar</h2>
        <p className={'hint' + (A.alerta ? ' need' : '')}>{A.nota}</p>
        <Marca v={ok && !A.problema} disabled={!!A.problema} set={setOk}><strong>Confirmo o sistema e a posição</strong></Marca>
        <div className="row">{kml
          ? <Baixar primary disabled={!pode} fn={() => rodar(() => { baixar(Cad.writeDXF(A.cena!, crs), base + '.dxf', 'application/dxf'); return base + '.dxf gerado em ' + Geo.describe(crs) + '.'; })}>Baixar DXF</Baixar>
          : <><Baixar primary disabled={!pode} fn={() => rodar(() => { baixar(texto(), base + '.kml', 'application/vnd.google-earth.kml+xml'); return base + '.kml gerado com ' + A.boas.length + ' objetos.'; })}>Baixar KML</Baixar><Baixar disabled={!pode} fn={() => rodar(() => { baixar(zip([{ name: 'doc.kml', data: texto() }]), base + '.kmz', 'application/vnd.google-earth.kmz'); return base + '.kmz gerado.'; })}>Baixar KMZ</Baixar></>}</div>
        <Status aviso m={out} /><p className="hint">SIRGAS 2000 e WGS 84 são tratados como equivalentes para visualização.</p>
      </section>
    </>}
  </div><aside className="side"><Desenho itens={des} vazio={A?.problema || 'O conteúdo do arquivo aparece aqui.'} /><Mapa dados={A?.mapa ?? null} ligado={mapa} ligar={ligarMapa} visivel={visivel} /></aside></div>;
}

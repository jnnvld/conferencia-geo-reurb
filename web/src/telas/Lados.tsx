/* Etapa 2: lados em curva e lados sem pontos intermediários no documento. */
import { useEffect, useState } from 'react';
import { Geo } from '../motor/geo.js';
import type { Poligono } from '../motor/tipos';
import { erro } from '../lib/arquivos';
import { completar, curvar, ladoDaCurva, lerPontos, type Doc } from '../lib/documento';
import { ehVetor, lerVetor } from '../lib/vetores';
import { Cad } from '../motor/cad.js';
import { Status, type Msg } from './pecas';
const F = Geo.fmt, NADA: Msg = { t: '' };

export function Lados({ doc, p, quem, pode, tocar, ver }: { doc: Doc; p: Poligono; quem: string; pode: () => boolean; tocar: () => void; ver: (i: number) => void }) {
  const v = p.vertices, nome = (i: number) => v[i].name + '–' + v[(i + 1) % v.length].name, curvas = v.flatMap((x, i) => (x.arco ? [i] : [])), irr = v.flatMap((x, i) => (x.irregular ? [i] : [])), falta = curvas.filter(i => v[i].arco!.esq == null).length + irr.length;
  const [lado, setLado] = useState(0), [raio, setRaio] = useState(''), [dist, setDist] = useState(''), [esq, setEsq] = useState(''), [mc, setMc] = useState<Msg>(NADA), [trecho, setTrecho] = useState(irr[0] ?? 0), [pts, setPts] = useState(''), [mi, setMi] = useState<Msg>(NADA), [aberto, setAberto] = useState(falta > 0);
  useEffect(() => { setLado(0); setTrecho(irr[0] ?? 0); setMc(NADA); setMi(NADA); setAberto(falta > 0); }, [p]); // eslint-disable-line
  const L = Math.min(lado, v.length - 1), T = Math.min(trecho, v.length - 1), lados = v.map((_, i) => <option key={i} value={i}>{nome(i)}</option>), sentido = (s: string) => (s === 'e' ? true : s === 'd' ? false : null);
  function aplicar() { if (!pode()) return; if (!esq) { setMc({ t: 'Escolha para que lado a curva vai, para quem caminha de ' + v[L].name + ' para ' + v[(L + 1) % v.length].name + '.', ruim: true }); return; } const e = curvar(doc, quem, L, { raio, dist, esq: sentido(esq) }); setMc(e ? { t: e, ruim: true } : { t: 'Curva aplicada no lado ' + nome(L) + '.' }); if (!e) { setRaio(''); setDist(''); tocar(); } }
  function incluir(l: { name: string; e: number; n: number }[]) { try { setMi({ t: completar(doc, quem, T, l) }); setPts(''); tocar(); } catch (e) { setMi({ t: erro(e), ruim: true }); } }
  function digitados() { if (!pode()) return; try { incluir(lerPontos(pts)); } catch (e) { setMi({ t: erro(e), ruim: true }); } }
  async function arquivo(f: File[]) {
    if (!f.length || !pode()) return;
    try {
      if (!f.some(ehVetor)) { incluir(lerPontos(await f[0].text())); return; }
      const x = await lerVetor(f); let S = x.formas; if (x.geo) { if (Geo.isLocal(doc.crs) || !Geo.isReady(doc.crs)) throw new Error('Confirme antes o datum e o fuso do documento, na etapa 3.'); S = Cad.projetar(S, { geo: true, datum: x.crs?.datum || 'WGS84' }, doc.crs); } else if (x.crs && x.crs.zone && Geo.isReady(doc.crs) && !Geo.isLocal(doc.crs) && !Geo.isLocal(x.crs)) S = Cad.projetar(S, x.crs, doc.crs);
      const linhas = S.filter(s => s.kind === 'path' && !s.closed).sort((a, b) => b.pts.length - a.pts.length), soltos = S.filter(s => s.kind === 'point'), l = linhas[0]; if (!l && !soltos.length) throw new Error('O arquivo não traz linha aberta nem pontos para este trecho.');
      incluir(l ? l.pts.map(q => ({ name: '', e: q[0], n: q[1] })) : soltos.map(s => ({ name: s.name, e: s.pts[0][0], n: s.pts[0][1] })));
    } catch (e) { setMi({ t: erro(e), ruim: true }); }
  }
  return <details className="lados" open={aberto} onToggle={e => setAberto(e.currentTarget.open)}><summary>Lados em curva e lados irregulares{curvas.length + irr.length ? ' (' + (curvas.length + irr.length) + ')' : ''}{falta ? <b className="falta"> {falta} para completar</b> : null}</summary>
    <h3>Lados em curva</h3>
    {curvas.length > 0 ? <ul className="curvas">{curvas.map(i => { const a = v[i].arco!, g = Geo.arcOf(v, i); return <li key={i}><button className="link" onClick={() => ver(i)}>{nome(i)}</button><span>raio {F(a.raio, 2)} m{g ? ', desenvolvimento ' + F(g.len, 2) + ' m, corda ' + F(g.chord, 2) + ' m' : ', raio menor que o possível para este lado'}{a.inferido ? ' (lado deduzido pela área)' : ''}</span>
      <select aria-label={'Lado da curva ' + nome(i)} className={a.esq == null ? 'bad' : ''} value={a.esq == null ? '' : a.esq ? 'e' : 'd'} onChange={e => { if (pode()) { ladoDaCurva(doc, quem, i, sentido(e.target.value)); tocar(); } }}><option value="">Escolha o lado</option><option value="e">À esquerda</option><option value="d">À direita</option></select>
      <button onClick={() => { if (pode()) { curvar(doc, quem, i, null); tocar(); } }}>Tornar reta</button></li>; })}</ul> : <p className="hint">Nenhuma curva lida neste perímetro.</p>}
    <p className="hint">Esquerda e direita são de quem caminha no sentido da descrição.</p>
    <div className="row"><label className="field">Lado <select value={L} onChange={e => setLado(+e.target.value)}>{lados}</select></label>
      <label className="field">Raio (m) <input size={8} inputMode="decimal" value={raio} onChange={e => setRaio(e.target.value)} /></label>
      <label className="field">Desenvolvimento (m) <input size={8} inputMode="decimal" placeholder="opcional" value={dist} onChange={e => setDist(e.target.value)} /></label>
      <label className="field">Para que lado <select value={esq} onChange={e => setEsq(e.target.value)}><option value="">Escolha</option><option value="e">À esquerda</option><option value="d">À direita</option></select></label>
      <button onClick={aplicar}>Aplicar curva</button></div><Status m={mc} />
    <h3>Lado irregular</h3>
    <p className="hint">{irr.length ? 'Sem pontos no documento: ' + irr.map(i => nome(i) + ' (' + F(v[i].irregular, 2) + ' m)').join('; ') + '. ' : ''}Cole os pontos do trecho, um por linha (E; N), ou envie um arquivo com a linha. Os extremos podem vir juntos.</p>
    <div className="row"><label className="field">Lado <select value={T} onChange={e => setTrecho(+e.target.value)}>{lados}</select></label><input type="file" accept=".csv,.txt,.dxf,.kml,.kmz,.gpx,.geojson,.json,.xml,.gml" aria-label="Arquivo com os pontos do trecho" onChange={e => { arquivo([...(e.target.files ?? [])]); e.target.value = ''; }} /></div>
    <textarea className="short" spellCheck={false} aria-label="Pontos do trecho" placeholder={'576.050,123; 8.614.700,250\n576.061,480; 8.614.712,900'} value={pts} onChange={e => setPts(e.target.value)} /><button disabled={!pts.trim()} onClick={digitados}>Incluir pontos</button><Status m={mi} />
  </details>;
}

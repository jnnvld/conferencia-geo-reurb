/* Dúvidas do OCR: o recorte da imagem original ao lado do valor lido. */
import { useEffect, useRef } from 'react';
import { conferi, duvidas, mostrar, outras, palavrasDe, ROTULO, type Doc, type Duvida } from '../lib/documento';
import { suja, type Palavra } from '../lib/duvidas';
import type { Poligono, Vertice } from '../motor/tipos';

/** Trecho da página com as palavras pedidas; as duvidosas ficam contornadas. */
export function Recorte({ imagem, palavras, alvo }: { imagem?: Blob; palavras: Palavra[]; alvo: string }) {
  const ref = useRef<HTMLCanvasElement>(null), chave = palavras.map(w => w.box.join()).join('|');
  useEffect(() => {
    let vivo = true; if (!imagem || !palavras.length) return;
    createImageBitmap(imagem).then(bm => {
      const c = ref.current; if (!vivo || !c) { bm.close(); return; }
      const b = palavras.map(w => w.box), alt = Math.max(...b.map(q => q[3] - q[1])), mx = alt * 5, my = alt * 0.7;
      const x0 = Math.max(0, Math.min(...b.map(q => q[0])) - mx), y0 = Math.max(0, Math.min(...b.map(q => q[1])) - my), x1 = Math.min(bm.width, Math.max(...b.map(q => q[2])) + mx), y1 = Math.min(bm.height, Math.max(...b.map(q => q[3])) + my);
      c.width = Math.max(1, x1 - x0); c.height = Math.max(1, y1 - y0); const x = c.getContext('2d')!; x.drawImage(bm, -x0, -y0); bm.close();
      x.strokeStyle = '#a4281b'; x.lineWidth = Math.max(2, alt / 14); b.forEach(q => x.strokeRect(q[0] - x0 - 4, q[1] - y0 - 4, q[2] - q[0] + 8, q[3] - q[1] + 8));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [imagem, chave]); // eslint-disable-line
  return <canvas ref={ref} className="recorte" role="img" aria-label={'Trecho do original: ' + alvo} />;
}
const pct = (w: Palavra) => Math.round(w.conf) + '%';

export function Duvidas({ doc, p, quem, pode, tocar, ver }: { pode: () => boolean; doc: Doc; p: Poligono; quem: string; tocar: () => void; ver: (i: number) => void }) {
  if (!doc.ocr) return null; const o = doc.ocr;
  const l = p.vertices.flatMap((v, i) => duvidas(doc, v).map(q => ({ v, i, q }))).sort((a, b) => +b.q.diverge - +a.q.diverge), n = l.filter(x => x.q.diverge).length, fora = outras(doc);
  const linha = (v: Vertice, i: number, q: Duvida) => <li key={q.w.a}>
    <Recorte imagem={o.imagens[q.w.p]} palavras={[q.w]} alvo={v.name + ', ' + ROTULO[q.campo]} />
    <p><strong>{v.name}, {ROTULO[q.campo]}</strong><br />{q.w.alt != null ? <>1ª leitura: <b>{q.w.t}</b><br />2ª leitura: <b>{q.w.alt}</b></> : <>Lido: <b>{q.w.t}</b>{q.w.partida ? ', número partido em dois' : suja(q.w.t) ? ', com caractere estranho no meio' : ', confiança de ' + pct(q.w)}</>}<br />Na tabela: <b>{mostrar(v, q.campo) || 'vazio'}</b></p>
    <div className="row"><button onClick={() => { if (!pode()) return; conferi(doc, quem, v, q); tocar(); }}>A tabela está certa</button><button className="link" onClick={() => ver(i)}>Corrigir na tabela</button></div>
  </li>;
  return <div className="duvidas">
    <h3>Dúvidas da leitura</h3>
    <p className={'hint' + (n ? ' need' : '')}>{l.length ? (n ? n + ' número(s) com divergência entre as leituras, partidos, com caractere estranho ou quase ilegíveis; decida cada um antes de marcar a revisão. ' : '') + (l.length > n ? l.length - n + ' com baixa confiança.' : '') : 'Nenhuma dúvida em aberto nos vértices. As duas leituras podem errar igual: compare a tabela com o documento.'}</p>
    {l.length > 0 && <ul>{l.slice(0, 30).map(x => linha(x.v, x.i, x.q))}</ul>}
    {l.length > 30 && <p className="hint">Mostrando 30 de {l.length}. As demais aparecem conforme você decide estas.</p>}
    {fora.length + o.soltas.length > 0 && <details><summary>Outros números com dúvida no documento ({fora.length + o.soltas.length})</summary>
      <ul>{fora.slice(0, 30).map(w => <li key={w.a}><Recorte imagem={o.imagens[w.p]} palavras={[w]} alvo={w.t} /><p>{w.alt != null ? <>1ª leitura: <b>{w.t}</b>, 2ª leitura: <b>{w.alt}</b></> : <>Lido: <b>{w.t}</b>, confiança de {pct(w)}</>}</p></li>)}</ul>
      {o.soltas.length > 0 && <p className="hint">Só apareceram em uma das leituras, e não entraram no texto: {o.soltas.slice(0, 30).join(', ')}.</p>}
    </details>}
  </div>;
}
/** Recortes do vértice selecionado, uma imagem por linha do documento. */
export function TrechoVertice({ doc, v }: { doc: Doc; v?: Vertice }) {
  if (!doc.ocr || !v) return null; const g: Palavra[][] = [];
  palavrasDe(doc, v).forEach(w => { const u = g[g.length - 1], z = u?.[u.length - 1]; if (z && z.p === w.p && Math.abs(z.box[1] - w.box[1]) < (z.box[3] - z.box[1])) u.push(w); else g.push([w]); });
  if (!g.length) return null;
  return <div className="duvidas"><h3>Trecho do original: {v.name}</h3>{g.map(l => <Recorte key={l[0].a} imagem={doc.ocr!.imagens[l[0].p]} palavras={l} alvo={v.name} />)}</div>;
}

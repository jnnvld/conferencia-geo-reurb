/* Alta precisão por página: mostra o original e a imagem que o OCR vai ler, deixa ajustar e recortar, e troca a leitura da página. Usada nas abas Dados do imóvel e Conferir. */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { erro } from '../lib/arquivos';
import type { Doc } from '../lib/documento';
import { nota, type Caixa, type Lida, type Palavra } from '../lib/duvidas';
import { ALTA, bancada, type Bancada } from '../lib/leitor';
import { mesclar, trocar, type Leitura } from '../lib/paginas';
import { Status, type Msg } from './pecas';

const media = (l: { conf: number }[]) => (l.length ? Math.round(l.reduce((s, w) => s + w.conf, 0) / l.length) : 0);
const comLinha = (l: Palavra[], t: string): Lida[] => { let n = 0; return l.map((w, i) => { if (i && t.slice(l[i - 1].b, w.a).includes('\n')) n++; return { t: w.t, conf: w.conf, box: w.box, linha: n }; }); };
const inteiro = (d: Doc): Leitura => ({ text: d.texto, ocrPages: d.ocr?.paginas ?? 0, conf: d.ocr?.conf ?? 0, palavras: d.ocr?.palavras ?? [], imagens: d.ocr?.imagens ?? [], soltas: d.ocr?.soltas ?? [], outras: d.ocr?.outras ?? [], folhas: d.folhas ?? [] });
/** Só há o que reler quando o texto ainda é o que saiu do arquivo e o arquivo está aqui. */
export const podeReler = (d: Doc) => !!d.folhas?.length && d.texto === d.extraido && d.arquivos.some(f => /\.(pdf|png|jpe?g|webp|bmp)$/i.test(f.name));

export function AltaPrecisao({ doc, folha, setFolha, aplicar }: { doc: Doc; folha: number; setFolha: (i: number) => void; /** Recebe o documento com a página trocada. Devolve false se a pessoa desistiu. */ aplicar: (l: Leitura) => boolean }) {
  const [aberto, setAberto] = useState(false), [b, setB] = useState<Bancada | null>(null), [rigor, setRigor] = useState(ALTA.rigor), [contraste, setContraste] = useState(ALTA.contraste), [tratada, setTratada] = useState(''), [r, setR] = useState<Caixa | null>(null), [m, setM] = useState<Msg>({ t: '' }), [prog, setProg] = useState<number | null>(null);
  const folhas = doc.folhas ?? [], z = folhas[folha], ini = useRef<[number, number] | null>(null), parar = useRef<AbortController | null>(null), temOcr = !!z && z.p >= 0;
  useEffect(() => {
    if (!aberto || !z) return; let vivo = true, x: Bancada | null = null; setB(null); setR(null); setTratada(''); setM(v => (v.t && !v.ruim ? v : { t: 'Preparando a página…' }));
    const f = doc.arquivos[z.f]; (f ? bancada(f, z.n, z.p >= 0 ? doc.ocr?.imagens[z.p] : undefined) : Promise.reject(new Error('o arquivo original não está neste aparelho'))).then(q => { x = q; if (!vivo) { q.fechar(); return; } setB(q); setM(v => (v.t.startsWith('Preparando') ? { t: '' } : v)); }).catch(e => { if (vivo) setM({ t: 'Não foi possível preparar a página: ' + erro(e) + '.', ruim: true }); });
    return () => { vivo = false; parar.current?.abort(); x?.fechar(); };
  }, [aberto, doc, folha]); // eslint-disable-line
  useEffect(() => { if (!b) return; const t = setTimeout(() => setTratada(b.tratada({ rigor, contraste })), 200); return () => clearTimeout(t); }, [b, rigor, contraste]);
  const onde = (e: PointerEvent<HTMLElement>): [number, number] => { const q = e.currentTarget.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))]; };
  const arrasta = (e: PointerEvent<HTMLElement>) => { if (!ini.current) return; const [x, y] = onde(e), [a, c] = ini.current; setR([Math.min(a, x), Math.min(c, y), Math.max(a, x), Math.max(c, y)]); }, solta = () => { ini.current = null; setR(q => (q && q[2] - q[0] > .03 && q[3] - q[1] > .015 ? q : null)); };
  /** Setas movem o recorte; com Shift, mudam o tamanho. */
  function tecla(e: KeyboardEvent) { const d = ({ ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, -.02], ArrowDown: [0, .02] } as Record<string, number[]>)[e.key]; if (!d || !temOcr) return; e.preventDefault(); setR(q => { const c = q ?? [.1, .1, .9, .3] as Caixa, L = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)); if (!q) return c; if (e.shiftKey) return [c[0], c[1], L(c[2] + d[0], c[0] + .05, 1), L(c[3] + d[1], c[1] + .03, 1)]; const x = L(d[0], -c[0], 1 - c[2]), y = L(d[1], -c[1], 1 - c[3]); return [c[0] + x, c[1] + y, c[2] + x, c[3] + y]; }); }
  async function reler() {
    if (!b || !z) return; const ac = parar.current = new AbortController(); setProg(0); setM({ t: '' });
    try {
      const q = await b.ler({ rigor, contraste, recorte: r && temOcr ? r : undefined }, ac.signal, p => setProg(p)), antes = temOcr ? doc.ocr!.palavras.filter(w => w.p === z.p) : [], tudo = inteiro(doc); let nova = q;
      if (!q.palavras.length) { setM({ t: 'Nada legível ' + (r ? 'neste recorte' : 'nesta página') + '. Ajuste a sensibilidade ou o contraste.', ruim: true }); return; }
      if (r && temOcr) { const x = mesclar(antes.map(w => ({ ...w, a: w.a - z.a, b: w.b - z.a })), doc.texto.slice(z.a, z.b), comLinha(q.palavras, q.text), [r[0] * b.w, r[1] * b.h, r[2] * b.w, r[3] * b.h]); nova = { ...q, text: x.text, palavras: x.palavras, imagens: [], outras: [...tudo.outras.filter(w => w.p === z.p), ...q.outras.map(w => ({ ...w, linha: w.linha + 1e6 }))] }; }
      else if (temOcr) nova = { ...q, outras: [...tudo.outras.filter(w => w.p === z.p), ...q.outras.map(w => ({ ...w, linha: w.linha + 1e6 }))] };
      if (!(r && temOcr) && antes.length && nota(q.palavras.map(w => ({ ...w, linha: 0 }))) <= nota(antes.map(w => ({ ...w, linha: 0 })))) { setM({ t: 'A nova leitura não ficou melhor (' + media(q.palavras) + '%, contra ' + media(antes) + '%). A anterior foi mantida. Tente outro ajuste ou recorte só o trecho difícil.' }); return; }
      if (aplicar(trocar(tudo, folha, nova))) setM({ t: (r ? 'Recorte lido' : 'Página lida') + ' com confiança de ' + media(q.palavras) + '%' + (antes.length && !r ? ', antes ' + media(antes) + '%' : '') + '.' });
    } catch (e) { setM({ t: erro(e), ruim: !ac.signal.aborted }); } finally { setProg(null); }
  }
  if (!z) return null;
  return <details className="alta" open={aberto} onToggle={e => setAberto(e.currentTarget.open)}><summary>Alta precisão nesta página</summary>{aberto && <div>
    <p className="hint">Para trecho manchado, claro ou borrado. {temOcr ? 'Arraste sobre o original para ler só um pedaço, ou releia a página inteira.' : 'Esta página tem texto digital. Reler substitui esse texto pelo OCR.'}</p>
    <div className="row"><label className="field">Página<select value={folha} disabled={prog != null} onChange={e => { setM({ t: '' }); setFolha(+e.target.value); }}>{folhas.map((f, i) => <option key={i} value={i}>{doc.arquivos.length > 1 ? 'Arquivo ' + (f.f + 1) + ', página ' + f.n : f.n}</option>)}</select></label>
      <label className="field grow">Sensibilidade à tinta fraca<input type="range" min={-.34} max={-.04} step={.02} value={-rigor} onChange={e => setRigor(-+e.target.value)} /></label><label className="field grow">Contraste<input type="range" min={1} max={3} step={.1} value={contraste} onChange={e => setContraste(+e.target.value)} /></label></div>
    {b && <div className="bancada"><figure><figcaption>Original</figcaption><div className="recortar" tabIndex={temOcr ? 0 : -1} role="group" aria-label="Área do recorte. Setas movem, Shift e setas mudam o tamanho." onKeyDown={tecla} onPointerDown={e => { if (!temOcr || prog != null) return; e.currentTarget.setPointerCapture(e.pointerId); ini.current = onde(e); setR(null); }} onPointerMove={arrasta} onPointerUp={solta} onPointerCancel={solta}><img src={b.original} alt="Página original" draggable={false} />{r && <span style={{ left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: (r[2] - r[0]) * 100 + '%', height: (r[3] - r[1]) * 100 + '%' }} />}</div></figure><figure><figcaption>Imagem tratada</figcaption><div className="recortar">{tratada && <img src={tratada} alt="Página tratada para o OCR" />}</div></figure></div>}
    {prog != null ? <div className="lendo"><progress max={1} value={prog} aria-label="Andamento da leitura" /><button type="button" onClick={() => parar.current?.abort()}>Cancelar</button></div> : <div className="row"><button type="button" className="primary" disabled={!b} onClick={() => void reler()}>{r ? 'Ler o recorte' : 'Reler a página'}</button>{r && <button type="button" onClick={() => setR(null)}>Limpar recorte</button>}</div>}
    <Status m={m} /></div>}</details>;
}

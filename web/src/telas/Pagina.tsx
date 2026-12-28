/* Uma página do documento original com marcas sobre o texto: usada na análise e na busca. Só desenha a página pedida, para documento longo abrir na hora. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { erro } from '../lib/arquivos';
import type { Doc } from '../lib/documento';
import type { Caixa } from '../lib/duvidas';
import { abrirPdf } from '../lib/leitor';
import { Status, type Msg } from './pecas';

export interface Marcado { a: number; b: number; atual: boolean }
interface Aberta { folha: number; url: string; caixas: (a: number, b: number) => Caixa[] }
const NADA: Msg = { t: '' };
/** Palavras seguidas da mesma linha viram uma marca só. */
const unir = (l: Caixa[]) => l.reduce<Caixa[]>((o, b) => { const u = o.at(-1), h = b[3] - b[1]; if (u && Math.min(u[3], b[3]) - Math.max(u[1], b[1]) > h * .4 && b[0] >= u[0] && b[0] - u[2] < h * 1.5) o[o.length - 1] = [u[0], Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])]; else o.push(b); return o; }, []);

export function Pagina({ doc, folha, setFolha, marcas }: { doc: Doc; folha: number; setFolha: (i: number) => void; marcas: Marcado[] }) {
  const [pag, setPag] = useState<Aberta | null>(null), [tam, setTam] = useState<[number, number] | null>(null), [perto, setPerto] = useState(false), [m, setM] = useState<Msg>(NADA);
  const folhas = doc.folhas ?? [], z = folhas[folha], pdfs = useRef(new Map<number, ReturnType<typeof abrirPdf>>()), quadro = useRef<HTMLDivElement>(null);
  useEffect(() => { const l = pdfs.current; return () => { l.forEach(p => void p.then(x => x.fechar()).catch(() => {})); l.clear(); }; }, []);
  useEffect(() => {
    if (!z) return; let vivo = true, url = ''; setTam(null); setPag(null); setM({ t: 'Abrindo a página…' });
    (async () => {
      let img: Blob | undefined, caixas: Aberta['caixas'];
      if (z.p >= 0) { img = doc.ocr?.imagens[z.p]; caixas = (a, b) => doc.ocr!.palavras.filter(w => w.p === z.p && w.b > a && w.a < b).map(w => w.box); }
      else { const arquivo = doc.arquivos[z.f]; if (!arquivo) throw new Error('o arquivo original não está neste aparelho. Envie o documento de novo'); let p = pdfs.current.get(z.f); if (!p) pdfs.current.set(z.f, p = abrirPdf(arquivo)); const g = await (await p).pagina(z.n); img = g.img; caixas = (a, b) => g.caixas(a - z.a, b - z.a); }
      if (!vivo) return; if (!img) throw new Error('a imagem da página não está neste aparelho. Envie o documento de novo'); url = URL.createObjectURL(img); setPag({ folha, url, caixas }); setM(NADA);
    })().catch(e => { if (vivo) setM({ t: 'Não foi possível mostrar a página: ' + erro(e) + '.', ruim: true }); });
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [doc, folha]);
  const pronta = pag && tam && pag.folha === folha, caixas = useMemo(() => (pronta ? marcas.filter(o => o.b > z.a && o.a < z.b).flatMap(o => unir(pag.caixas(o.a, o.b)).map(b => ({ b, atual: o.atual }))) : []), [pronta, pag, marcas]);
  useEffect(() => { // traz a marca para o meio do quadro, sem mexer na rolagem da página do site
    const c = quadro.current, a = c?.querySelector<HTMLElement>('.marcada.atual'); if (!c || !a) return; const k = c.getBoundingClientRect(), b = a.getBoundingClientRect();
    c.scrollTo({ top: c.scrollTop + b.top - k.top - c.clientHeight / 2 + b.height / 2, left: c.scrollLeft + b.left - k.left - c.clientWidth / 2 + b.width / 2, behavior: 'smooth' });
  }, [caixas, perto]);
  if (!z) return null;
  return <div className="pagina">
    <div className="barra-pagina"><button aria-label="Página anterior" disabled={!folha} onClick={() => setFolha(folha - 1)}>‹</button><span>Página {z.n} de {z.total}{doc.arquivos.length > 1 && <small>{doc.arquivos[z.f]?.name}</small>}</span><button aria-label="Próxima página" disabled={folha >= folhas.length - 1} onClick={() => setFolha(folha + 1)}>›</button><button aria-pressed={perto} onClick={() => setPerto(!perto)}>{perto ? 'Ajustar à largura' : 'Ampliar'}</button></div>
    {m.t && <Status m={m} />}
    <div className={'original' + (perto ? ' perto' : '')} ref={quadro} tabIndex={0} aria-label={'Página ' + z.n + ' do documento'}>{pag && pag.folha === folha && <div className="papel"><img src={pag.url} alt={'Página ' + z.n} onLoad={e => setTam([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />{caixas.map(({ b, atual }, i) => <span key={i} className={'marcada' + (atual ? ' atual' : '')} style={{ left: b[0] / tam![0] * 100 + '%', top: b[1] / tam![1] * 100 + '%', width: (b[2] - b[0]) / tam![0] * 100 + '%', height: (b[3] - b[1]) / tam![1] * 100 + '%' }} />)}</div>}</div>
  </div>;
}

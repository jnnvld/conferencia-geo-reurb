/* Localizar no documento: a pessoa indica rua, matrícula, lote, quadra ou nome, e o site abre a página com o trecho marcado. */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { achar, INDICADORES, termos, type Indicador } from '../lib/achar';
import { copiarTexto, erro } from '../lib/arquivos';
import type { Doc } from '../lib/documento';
import type { Caixa } from '../lib/duvidas';
import { copiarTodos, copiarUm, GRUPOS, identidades, indicios, type Grupo } from '../lib/indicios';
import { abrirPdf } from '../lib/leitor';
import { Icone, Status, type Msg } from './pecas';

const EXEMPLO: Record<Indicador, string> = { tudo: 'Rua, matrícula, nome…', rua: 'Rua das Palmeiras', matricula: '12.345', lote: '12', quadra: '05', nome: 'Nome da pessoa ou empresa' }, NADA: Msg = { t: '' }, MAX = 200;
interface Aberta { folha: number; url: string; caixas: (a: number, b: number) => Caixa[] }

/** Palavras seguidas da mesma linha viram uma marca só. */
const unir = (l: Caixa[]) => l.reduce<Caixa[]>((o, b) => { const u = o.at(-1), h = b[3] - b[1]; if (u && Math.min(u[3], b[3]) - Math.max(u[1], b[1]) > h * .4 && b[0] >= u[0] && b[0] - u[2] < h * 1.5) o[o.length - 1] = [u[0], Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])]; else o.push(b); return o; }, []);

export function Localizar({ doc }: { doc: Doc }) {
  const [ind, setInd] = useState<Indicador>('tudo'), [q, setQ] = useState(''), [sel, setSel] = useState(0), [folha, setFolha] = useState(0), [pag, setPag] = useState<Aberta | null>(null), [tam, setTam] = useState<[number, number] | null>(null), [perto, setPerto] = useState(false), [m, setM] = useState<Msg>(NADA), [grupo, setGrupo] = useState<Grupo | null>(null), [copiado, setCopiado] = useState<{ i: number; ok: boolean } | null>(null);
  const folhas = doc.folhas ?? [], T = useMemo(() => termos(doc.texto), [doc]), busca = useDeferredValue(q.trim()), grupos = useMemo(() => indicios(doc.texto, folhas), [doc]), r = useMemo(() => (grupo ? { achados: grupos.find(g => g.k === grupo)!.achados, semRotulo: false } : achar(doc.texto, T, folhas, busca, ind, doc.ocr?.palavras)), [doc, T, busca, ind, grupo, grupos]);
  const pdfs = useRef(new Map<number, ReturnType<typeof abrirPdf>>()), quadro = useRef<HTMLDivElement>(null), z = folhas[folha], arquivo = z && doc.arquivos[z.f];
  const ir = (i: number) => { const n = r.achados.length; if (!n) return; const k = (i + n) % n; setSel(k); setFolha(r.achados[k].folha); };
  useEffect(() => { if (!copiado) return; const t = setTimeout(() => setCopiado(null), 2000); return () => clearTimeout(t); }, [copiado]);
  /** -1: todos em um texto só. Quem busca copia os trechos; nos indicadores, os valores. */
  async function copiar(i: number) { const ids = identidades(doc), t = grupo ? GRUPOS[grupo] : ind === 'tudo' ? '' : INDICADORES[ind]; setCopiado({ i, ok: await copiarTexto(i < 0 ? copiarTodos(doc, ids, grupo ? t : 'Busca: ' + (t && t + ' ') + busca, r.achados, !!grupo) : copiarUm(doc, ids, t, r.achados[i])) }); }
  useEffect(() => { setSel(0); if (r.achados[0]) setFolha(r.achados[0].folha); }, [r]);
  useEffect(() => { const l = pdfs.current; return () => { l.forEach(p => void p.then(x => x.fechar()).catch(() => {})); l.clear(); }; }, []);
  // só a página pedida é desenhada: documento longo abre na hora
  useEffect(() => {
    if (!z) return; let vivo = true, url = ''; setTam(null); setPag(null); setM({ t: 'Abrindo a página…' });
    (async () => {
      let img: Blob | undefined, caixas: Aberta['caixas'];
      if (z.p >= 0) { img = doc.ocr?.imagens[z.p]; caixas = (a, b) => doc.ocr!.palavras.filter(w => w.p === z.p && w.b > a && w.a < b).map(w => w.box); }
      else { if (!arquivo) throw new Error('o arquivo original não está neste aparelho. Envie o documento de novo'); let p = pdfs.current.get(z.f); if (!p) pdfs.current.set(z.f, p = abrirPdf(arquivo)); const g = await (await p).pagina(z.n); img = g.img; caixas = (a, b) => g.caixas(a - z.a, b - z.a); }
      if (!vivo) return; if (!img) throw new Error('a imagem da página não está neste aparelho. Envie o documento de novo'); url = URL.createObjectURL(img); setPag({ folha, url, caixas }); setM(NADA);
    })().catch(e => { if (vivo) setM({ t: 'Não foi possível mostrar a página: ' + erro(e) + '.', ruim: true }); });
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [doc, folha]);
  useEffect(() => { // traz a marca para o meio do quadro, sem mexer na rolagem da página do site
    const c = quadro.current, a = c?.querySelector<HTMLElement>('.marcada.atual'); if (!c || !a) return; const k = c.getBoundingClientRect(), b = a.getBoundingClientRect();
    c.scrollTo({ top: c.scrollTop + b.top - k.top - c.clientHeight / 2 + b.height / 2, left: c.scrollLeft + b.left - k.left - c.clientWidth / 2 + b.width / 2, behavior: 'smooth' });
  }, [pag, tam, sel, perto]);
  const marcas = pag && tam && pag.folha === folha ? r.achados.flatMap((o, i) => (o.folha === folha ? unir(pag.caixas(o.a, o.b)).map((b, j) => ({ b, i, j })) : [])) : [], n = r.achados.length, paginas = new Set(r.achados.map(o => o.folha)).size;
  const nome = (i: number) => { const f = folhas[i]; return (doc.arquivos.length > 1 ? (doc.arquivos[f.f]?.name ?? 'Arquivo ' + (f.f + 1)) + ', página ' : 'Página ') + f.n; }, resumo = !busca && !grupo ? 'Digite o que quer achar. Não precisa de acento nem de ponto no número.' : !n ? 'Nada encontrado para "' + busca + '".' : (grupo ? GRUPOS[grupo] + ': ' : '') + n + (n === 1 ? ' ocorrência' : ' ocorrências') + ' em ' + paginas + (paginas === 1 ? ' página.' : ' páginas.');
  if (!folhas.length) return <p className="hint need">Este documento foi guardado sem as páginas. Envie o arquivo de novo para localizar nele.</p>;
  return <section className="localizar">
    <div className="procura">
      <div className="row"><label className="field">Indicador<select value={ind} onChange={e => { setInd(e.target.value as Indicador); setGrupo(null); }}>{(Object.keys(INDICADORES) as Indicador[]).map(k => <option key={k} value={k}>{INDICADORES[k]}</option>)}</select></label>
        <label className="field grow">Localizar<input type="search" value={q} placeholder={EXEMPLO[ind]} autoComplete="off" enterKeyHint="search" onChange={e => { setQ(e.target.value); setGrupo(null); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ir(sel + (e.shiftKey ? -1 : 1)); } }} /></label></div>
      {grupos.length > 0 && <details className="indicios"><summary>Indicadores encontrados no documento</summary><div className="fichas">{grupos.map(g => <button key={g.k} aria-pressed={grupo === g.k} onClick={() => { setGrupo(grupo === g.k ? null : g.k); setQ(''); }}>{GRUPOS[g.k]} <small>{g.achados.length}</small></button>)}</div>{grupo === 'onus' && <p className="hint">Mostra onde a palavra aparece. Confira no documento se a restrição existe e se já foi cancelada.</p>}</details>}
      <div className="conta-achados"><p className={'hint' + (busca && !n ? ' need' : '')} role="status" aria-live="polite">{resumo}</p>{n > 1 && <div><button aria-label="Ocorrência anterior" onClick={() => ir(sel - 1)}>‹</button><b>{sel + 1} de {n}</b><button aria-label="Próxima ocorrência" onClick={() => ir(sel + 1)}>›</button></div>}</div>
      {r.semRotulo && <p className="hint">{ind === 'rua' ? 'Achado no texto, mas não junto da palavra rua, avenida ou parecida.' : 'O número aparece no documento, mas não junto da palavra ' + (ind === 'tudo' ? 'digitada' : INDICADORES[ind].toLowerCase()) + '. Confira cada ponto.'}</p>}
      {busca && !grupo && !n && <p className="hint">{doc.ocr ? 'Este documento foi lido por OCR e pode ter erro de leitura. Tente só uma parte do nome ou outro dado, e confira a página.' : 'Tente só uma parte do nome ou outro indicador.'}</p>}
    </div>
    <div className="pagina">
      <div className="barra-pagina"><button aria-label="Página anterior" disabled={!folha} onClick={() => setFolha(folha - 1)}>‹</button><span>Página {z.n} de {z.total}{doc.arquivos.length > 1 && <small>{doc.arquivos[z.f]?.name}</small>}</span><button aria-label="Próxima página" disabled={folha >= folhas.length - 1} onClick={() => setFolha(folha + 1)}>›</button><button aria-pressed={perto} onClick={() => setPerto(!perto)}>{perto ? 'Ajustar à largura' : 'Ampliar'}</button></div>
      {m.t && <Status m={m} />}
      <div className={'original' + (perto ? ' perto' : '')} ref={quadro} tabIndex={0} aria-label={nome(folha) + ' do documento'}>{pag && pag.folha === folha && <div className="papel"><img src={pag.url} alt={nome(folha)} onLoad={e => setTam([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />{marcas.map(({ b, i, j }) => <span key={i + '-' + j} className={'marcada' + (i === sel ? ' atual' : '')} style={{ left: b[0] / tam![0] * 100 + '%', top: b[1] / tam![1] * 100 + '%', width: (b[2] - b[0]) / tam![0] * 100 + '%', height: (b[3] - b[1]) / tam![1] * 100 + '%' }} />)}</div>}</div>
    </div>
    {n > 0 && <div className="lista"><button className="link" onClick={() => void copiar(-1)}><Icone d={copiado?.i === -1 && copiado.ok ? 'certo' : 'copiar'} />{copiado?.i === -1 ? (copiado.ok ? 'Copiado' : 'Não foi possível copiar') : n > 1 ? 'Copiar todos' : 'Copiar com o nome do documento'}</button><span className="sr" role="status">{copiado ? (copiado.ok ? 'Copiado' : 'Não foi possível copiar') : ''}</span><ol className="achados">{r.achados.slice(0, MAX).map((o, i) => <li key={o.a}><button aria-current={i === sel || undefined} onClick={() => ir(i)}><small>{nome(o.folha)}{o.modo === 'parecido' && <span className="etiqueta al">Escrita parecida</span>}{o.modo === 'outra' && <span className="etiqueta al">Leitura incerta</span>}</small><span>…{o.antes}<mark>{o.meio}</mark>{o.depois}…</span></button><button className="copiar" title="Copiar este trecho" aria-label={'Copiar ' + o.meio + ', ' + nome(o.folha)} onClick={() => void copiar(i)}><Icone d={copiado?.i === i && copiado.ok ? 'certo' : 'copiar'} /></button></li>)}{n > MAX && <li className="hint">Mostrando as primeiras {MAX}. Digite mais para reduzir.</li>}</ol></div>}
  </section>;
}

/* Localizar no documento: a pessoa indica rua, matrícula, lote, quadra ou nome, e o site abre a página com o trecho marcado. */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { achar, INDICADORES, termos, type Indicador } from '../lib/achar';
import { copiarTexto } from '../lib/arquivos';
import type { Doc } from '../lib/documento';
import { copiarTodos, copiarUm, GRUPOS, identidades, indicios, type Grupo } from '../lib/indicios';
import { Pagina } from './Pagina';
import { Icone } from './pecas';

const EXEMPLO: Record<Indicador, string> = { tudo: 'Rua, matrícula, nome…', rua: 'Rua das Palmeiras', matricula: '12.345', lote: '12', quadra: '05', nome: 'Nome da pessoa ou empresa' }, MAX = 200;
export function Localizar({ doc, termo }: { doc: Doc; termo: string }) {
  const [ind, setInd] = useState<Indicador>('tudo'), [q, setQ] = useState(termo), [sel, setSel] = useState(0), [folha, setFolha] = useState(0), [grupo, setGrupo] = useState<Grupo | null>(null), [copiado, setCopiado] = useState<{ i: number; ok: boolean } | null>(null);
  const folhas = doc.folhas ?? [], T = useMemo(() => termos(doc.texto), [doc]), busca = useDeferredValue(q.trim()), grupos = useMemo(() => indicios(doc.texto, folhas), [doc]), r = useMemo(() => (grupo ? { achados: grupos.find(g => g.k === grupo)!.achados, semRotulo: false } : achar(doc.texto, T, folhas, busca, ind, doc.ocr?.palavras, doc.ocr?.outras)), [doc, T, busca, ind, grupo, grupos]);
  const ir = (i: number) => { const n = r.achados.length; if (!n) return; const k = (i + n) % n; setSel(k); setFolha(r.achados[k].folha); };
  useEffect(() => { if (!copiado) return; const t = setTimeout(() => setCopiado(null), 2000); return () => clearTimeout(t); }, [copiado]);
  /** -1: todos em um texto só. Quem busca copia os trechos; nos indicadores, os valores. */
  async function copiar(i: number) { const ids = identidades(doc), t = grupo ? GRUPOS[grupo] : ind === 'tudo' ? '' : INDICADORES[ind]; setCopiado({ i, ok: await copiarTexto(i < 0 ? copiarTodos(doc, ids, grupo ? t : 'Busca: ' + (t && t + ' ') + busca, r.achados, !!grupo) : copiarUm(doc, ids, t, r.achados[i])) }); }
  useEffect(() => { setSel(0); if (r.achados[0]) setFolha(r.achados[0].folha); }, [r]);
  const marcas = useMemo(() => r.achados.map((o, i) => ({ a: o.a, b: o.b, atual: i === sel })), [r, sel]), n = r.achados.length, paginas = new Set(r.achados.map(o => o.folha)).size;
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
    <Pagina doc={doc} folha={folha} setFolha={setFolha} marcas={marcas} />
    {n > 0 && <div className="lista"><button className="link" onClick={() => void copiar(-1)}><Icone d={copiado?.i === -1 && copiado.ok ? 'certo' : 'copiar'} />{copiado?.i === -1 ? (copiado.ok ? 'Copiado' : 'Não foi possível copiar') : n > 1 ? 'Copiar todos' : 'Copiar com o nome do documento'}</button><span className="sr" role="status">{copiado ? (copiado.ok ? 'Copiado' : 'Não foi possível copiar') : ''}</span><ol className="achados">{r.achados.slice(0, MAX).map((o, i) => <li key={o.a}><button aria-current={i === sel || undefined} onClick={() => ir(i)}><small>{nome(o.folha)}{o.modo === 'parecido' && <span className="etiqueta al">Escrita parecida</span>}{o.modo === 'outra' && <span className="etiqueta al">Leitura incerta</span>}</small><span>…{o.antes}<mark>{o.meio}</mark>{o.depois}…</span></button><button className="copiar" title="Copiar este trecho" aria-label={'Copiar ' + o.meio + ', ' + nome(o.folha)} onClick={() => void copiar(i)}><Icone d={copiado?.i === i && copiado.ok ? 'certo' : 'copiar'} /></button></li>)}{n > MAX && <li className="hint">Mostrando as primeiras {MAX}. Digite mais para reduzir.</li>}</ol></div>}
  </section>;
}

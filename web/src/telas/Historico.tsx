/* Histórico: documentos de cada usuário, com as ações feitas e os arquivos para baixar de novo. */
import { useCallback, useEffect, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { baixar, erro } from '../lib/arquivos';
import { avaliar, poligono, sistema, travas, type Config, type Doc } from '../lib/documento';
import { CONVERSOES, converter, FORMATOS, gerar, podeGerar, type Arquivo, type Formato, type FormatoConv } from '../lib/exportar';
import { garantirGrade } from '../lib/grades';
import { anotar, anotarConv, anotarDoc, aoMudarFila, ligar, restaurar, type Dados } from '../lib/historico';
import { excluirNoServidor, listar, type Perfil } from '../lib/nuvem';
import { carregarZonas } from '../lib/zonas';
import { MinhaSenha } from './Usuarios';
import { Baixar, Status, type Msg } from './pecas';

interface Conf { id: string; usuario: string; tipo: 'conferencia' | 'conversao'; arquivo: string; titulo: string; matricula: string; imovel: string; sistema: string; area: number | null; vertices: number | null; situacao: string; criado_em: string; atualizado_em: string; perfis: { nome: string } | null }
interface Ev { id: string; acao: string; formato: string | null; detalhe: string; em: string; versao: string | null; conferencia: string | null; perfis: { nome: string } | null }
const quando = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), N = 30, F = Geo.fmt;
const TODOS = { ...CONVERSOES, ...FORMATOS } as Record<string, { t: string }>, chaveDe = (rotulo: string | null, tipo: string) => Object.entries(tipo === 'conversao' ? CONVERSOES : FORMATOS).find(([, x]) => x.t === rotulo)?.[0] ?? null;
const versoes = new Map<string, Dados>();
async function abrirVersao(id: string): Promise<Dados> { let d = versoes.get(id); if (!d) { const r = await listar<{ dados: Dados }>('versoes', 'select=dados&id=eq.' + id); if (!r.l[0]) throw new Error('Esta versão não está mais no histórico.'); d = r.l[0].dados; versoes.set(id, d); if (versoes.size > 20) versoes.delete(versoes.keys().next().value!); } return structuredClone(d); }

export function Historico({ eu, reabrir }: { eu: Perfil; reabrir: (d: Doc, c: Config) => void }) {
  const admin = eu.papel === 'admin', [modo, setModo] = useState<'docs' | 'acoes'>('docs'), [busca, setBusca] = useState(''), [quem, setQuem] = useState(''), [gente, setGente] = useState<Perfil[]>([]);
  const [l, setL] = useState<(Conf | Ev)[] | null>(null), [total, setTotal] = useState(0), [m, setM] = useState<Msg>({ t: '' }), [vez, setVez] = useState(0);
  useEffect(() => { if (admin) listar<Perfil>('perfis', 'select=id,nome&order=nome', 0, 500).then(r => setGente(r.l), () => {}); }, [admin]);
  const q = useCallback(() => {
    const t = busca.trim().replace(/[^\p{L}\p{N} ._-]/gu, ' ').trim(), alvo = t && encodeURIComponent('*' + t.replace(/\s+/g, '*') + '*'), dono = quem ? '&usuario=eq.' + quem : '';
    return modo === 'docs' ? 'select=*,perfis(nome)&order=atualizado_em.desc,id' + dono + (alvo ? '&or=(' + ['titulo', 'arquivo', 'matricula', 'imovel'].map(c => c + '.ilike.' + alvo).join(',') + ')' : '') : 'select=*,perfis(nome)&order=em.desc,id' + dono + (alvo ? '&or=(' + ['acao', 'detalhe', 'formato'].map(c => c + '.ilike.' + alvo).join(',') + ')' : '');
  }, [busca, quem, modo]);
  useEffect(() => { let vivo = true; const t = setTimeout(async () => { try { const r = await listar<Conf | Ev>(modo === 'docs' ? 'conferencias' : 'eventos', q(), 0, N); if (vivo) { setL(r.l); setTotal(r.total); setM({ t: '' }); } } catch (e) { if (vivo) { setL([]); setTotal(0); setM({ t: erro(e), ruim: true }); } } }, busca ? 350 : 0); return () => { vivo = false; clearTimeout(t); }; }, [q, vez]); // eslint-disable-line
  useEffect(() => aoMudarFila(n => { if (!n) setVez(v => v + 1); }), []);
  async function mais() { try { const r = await listar<Conf | Ev>(modo === 'docs' ? 'conferencias' : 'eventos', q(), l!.length, N); setL(a => [...a!, ...r.l.filter(x => !a!.some(y => y.id === x.id))]); setTotal(r.total); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  const trocar = (x: typeof modo) => { setL(null); setModo(x); };
  return <>
    <h2>Histórico</h2>
    <div className="row"><div className="seg" role="group" aria-label="O que listar"><button aria-pressed={modo === 'docs'} onClick={() => trocar('docs')}>Documentos</button><button aria-pressed={modo === 'acoes'} onClick={() => trocar('acoes')}>Todas as ações</button></div>
      <label className="field grow">Buscar <input type="search" value={busca} placeholder={modo === 'docs' ? 'matrícula, imóvel ou arquivo' : 'ação, formato ou arquivo'} onChange={e => setBusca(e.target.value)} /></label>
      {admin && <label className="field">Usuário <select value={quem} onChange={e => setQuem(e.target.value)}><option value="">Todos</option>{gente.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}</div>
    <Status m={m} />
    {!l ? <p className="hint">Carregando…</p> : !l.length ? !m.ruim && <p className="hint">{busca || quem ? 'Nada encontrado com esse filtro.' : 'Ainda não há registros. Os documentos que você conferir ou converter aparecem aqui.'}</p>
      : modo === 'docs' ? <ul className="historico">{(l as Conf[]).map(c => <Documento key={c.id} c={c} eu={eu} reabrir={reabrir} mudou={() => setVez(v => v + 1)} />)}</ul>
        : <div className="table-wrap"><table><thead><tr>{['Quando', ...(admin ? ['Usuário'] : []), 'Ação', 'Formato', 'Detalhe'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{(l as Ev[]).map(e => <tr key={e.id}><td className="txt">{quando(e.em)}</td>{admin && <td className="txt">{e.perfis?.nome}</td>}<td className="txt">{e.acao}</td><td className="txt">{e.formato}</td><td className="txt wrap">{e.detalhe}</td></tr>)}</tbody></table></div>}
    {l && l.length < total && <div className="row"><button onClick={mais}>Carregar mais ({total - l.length})</button></div>}
    <MinhaSenha />
  </>;
}

function Documento({ c, eu, reabrir, mudou }: { c: Conf; eu: Perfil; reabrir: (d: Doc, cfg: Config) => void; mudou: () => void }) {
  const admin = eu.papel === 'admin', meu = c.usuario === eu.id, [aberto, setAberto] = useState(false), [ev, setEv] = useState<Ev[] | null>(null), [m, setM] = useState<Msg>({ t: '' }), ultima = ev?.find(e => e.versao)?.versao ?? null;
  useEffect(() => { if (!aberto) return; let vivo = true; listar<Ev>('eventos', 'select=*&order=em.desc&conferencia=eq.' + c.id, 0, 200).then(r => { if (vivo) setEv(r.l); }, e => { if (vivo) setM({ t: erro(e), ruim: true }); }); return () => { vivo = false; }; }, [aberto, c.id, c.atualizado_em]);
  /** Gera o arquivo com os dados guardados naquela versão. */
  async function sai(versao: string, f: string): Promise<boolean> {
    try {
      setM({ t: 'Gerando…' }); const d = await abrirVersao(versao), rot = TODOS[f].t; let a: Arquivo;
      if (d.tipo === 'conversao') a = converter(f as FormatoConv, d.conv);
      else { const { doc, cfg } = restaurar(d), p = poligono(doc)!; await Promise.all([doc.crs.datum && doc.crs.datum !== 'LOCAL' ? garantirGrade(doc.crs.datum) : null, carregarZonas()]); const res = avaliar(doc, p, cfg); const falta = f.startsWith('rel') ? [] : travas(doc, res, true); if (falta.length) throw new Error('Falta ' + falta.join('; ') + '. Abra na conferência, ou escolha lá Gerar como está.'); a = await gerar(f as Formato, { doc, p, res, cfg }); if (meu) { ligar(doc, c.id); anotarDoc('Baixou de novo', doc, cfg, a.nome, rot); } }
      baixar(a.dado, a.nome, a.mime); setM({ t: a.msg }); if (d.tipo === 'conversao' && meu) { ligar(d, c.id); anotarConv('Baixou de novo', d, d.conv, a.nome, rot); } if (!meu) anotar('Baixou do histórico de outro usuário', (c.perfis?.nome ?? '') + ': ' + a.nome, rot); return true;
    } catch (e) { setM({ t: erro(e), ruim: true }); return false; }
  }
  async function abrir() { try { const d = await abrirVersao(ultima!); if (d.tipo !== 'conferencia') return; const { doc, cfg } = restaurar(d); if (meu) ligar(doc, c.id); reabrir(doc, cfg); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  async function excluir() { if (!confirm('Excluir do histórico "' + (c.titulo || c.arquivo) + '", com todas as versões e ações? Não há como desfazer.')) return; try { await excluirNoServidor(c.id); anotar('Excluiu do histórico', (c.matricula ? 'Matrícula ' + c.matricula : 'Documento') + ' de ' + (c.perfis?.nome ?? '')); mudou(); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  const fs = Object.entries(c.tipo === 'conversao' ? CONVERSOES : FORMATOS) as [Formato, { t: string }][], [mapa, setMapa] = useState(true); useEffect(() => { if (ultima) abrirVersao(ultima).then(d => setMapa(podeGerar('kml', d.tipo === 'conversao' ? d.conv.crs : sistema(restaurar(d).doc))), () => {}); }, [ultima]);
  return <li><details onToggle={e => setAberto(e.currentTarget.open)}><summary><strong>{c.imovel || c.titulo || c.arquivo}</strong>{c.matricula && ' · Matrícula ' + c.matricula}<small>{[admin && c.perfis?.nome, quando(c.atualizado_em), c.arquivo, c.area != null && F(c.area, 2) + ' m²', c.sistema].filter(Boolean).join(' · ')}</small><span className={'selo' + (['Conferida', 'Convertida', 'Como está'].includes(c.situacao) ? ' ok' : '')}>{c.situacao}</span></summary>
    {aberto && !ev && !m.ruim && <p className="hint">Carregando…</p>}
    {ultima && <><h3>Baixar de novo</h3>{c.situacao === 'Falta revisar' && <p className="hint">Por enquanto só há o relatório. Para os outros arquivos, abra na conferência e revise a tabela, ou escolha Gerar como está.</p>}<div className="row">{fs.filter(([f]) => (c.situacao !== 'Falta revisar' || f.startsWith('rel')) && (mapa || podeGerarSemMapa(f))).map(([f, x]) => <Baixar key={f} fn={() => sai(ultima, f)}>Baixar {x.t}</Baixar>)}</div></>}
    <div className="row">{ultima && c.tipo === 'conferencia' && <button className="primary" onClick={abrir}>Abrir na conferência</button>}{admin && ev && <button onClick={excluir}>Excluir do histórico</button>}</div><Status m={m} />
    {ev && <><h3>O que foi feito</h3><ul className="acoes">{ev.map(e => { const k = chaveDe(e.formato, c.tipo); return <li key={e.id}><time dateTime={e.em}>{quando(e.em)}</time><span>{e.acao}{e.formato && ': ' + e.formato}{e.detalhe && <small>{e.detalhe}</small>}</span>{e.versao && k && e.versao !== ultima && <button className="link" onClick={() => void sai(e.versao!, k)}>Baixar esta versão</button>}</li>; })}</ul></>}
  </details></li>;
}
const podeGerarSemMapa = (f: string) => !(TODOS[f] as { mapa?: boolean }).mapa;

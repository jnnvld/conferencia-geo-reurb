/* Histórico: documentos de cada usuário, com as ações feitas e os arquivos para baixar de novo. */
import { useCallback, useEffect, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { baixar, erro, nomeArquivo, zip, type Entrada } from '../lib/arquivos';
import { avaliar, completarDados, poligono, sistema, travas, type Config, type Doc } from '../lib/documento';
import { CONVERSOES, converter, FORMATOS, gerar, podeGerar, type Arquivo, type Formato, type FormatoConv } from '../lib/exportar';
import { limparOcr } from '../lib/cacheOcr';
import { buscar, esquecerTudo, ocupado } from '../lib/guarda';
import { garantirGrade } from '../lib/grades';
import { anotar, anotarConv, anotarDoc, aoExcluir, aoMudarFila, enviar, expira, ligar, MESES, reabrirDoc, restaurar, type Dados } from '../lib/historico';
import { arquivarNoServidor, excluirNoServidor, listar, type Perfil } from '../lib/nuvem';
import { ATIVOS, consulta, FILTROS, type Filtro } from '../lib/painel';
import { carregarZonas } from '../lib/zonas';
import { MinhaSenha } from './Usuarios';
import { Baixar, Icone, Status, type Msg } from './pecas';

interface Conf { id: string; usuario: string; tipo: 'conferencia' | 'conversao'; arquivo: string; titulo: string; matricula: string; imovel: string; sistema: string; area: number | null; vertices: number | null; situacao: string; criado_em: string; atualizado_em: string; arquivado_em: string | null; perfis: { nome: string } | null }
interface Ev { id: string; acao: string; formato: string | null; detalhe: string; em: string; versao: string | null; conferencia: string | null; perfis: { nome: string } | null }
const quando = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), N = 30, F = Geo.fmt;
const TODOS = { ...CONVERSOES, ...FORMATOS } as Record<string, { t: string }>, chaveDe = (rotulo: string | null, tipo: string) => Object.entries(tipo === 'conversao' ? CONVERSOES : FORMATOS).find(([, x]) => x.t === rotulo)?.[0] ?? null;
const bytes = async (x: BlobPart) => new Uint8Array(await new Blob([x]).arrayBuffer());
/** Junta vários arquivos em um ZIP. Se algum formato falhar, os outros saem e a mensagem diz qual faltou. */
async function juntar(nome: string, l: [string, () => Arquivo | Promise<Arquivo>][]): Promise<Arquivo> {
  const fs: Entrada[] = [], falhas: string[] = []; for (const [t, f] of l) try { const a = await f(); fs.push({ name: a.nome, data: await bytes(a.dado) }); } catch (e) { falhas.push(t + ' (' + erro(e) + ')'); }
  if (!fs.length) throw new Error('Nenhum arquivo pôde ser gerado: ' + falhas.join('; ') + '.');
  const n = nomeArquivo(nome) + '_completo.zip'; return { dado: zip(fs), nome: n, mime: 'application/zip', msg: n + ' gerado com ' + fs.length + ' arquivos.' + (falhas.length ? ' Não saiu: ' + falhas.join('; ') + '.' : '') };
}
const versoes = new Map<string, Dados>();
async function abrirVersao(id: string): Promise<Dados> { let d = versoes.get(id); if (!d) { const r = await listar<{ dados: Dados }>('versoes', 'select=dados&id=eq.' + id); if (!r.l[0]) throw new Error('Esta versão não está mais no histórico.'); d = r.l[0].dados; versoes.set(id, d); if (versoes.size > 20) versoes.delete(versoes.keys().next().value!); } return structuredClone(d); }

/** Última versão de uma conferência, pronta para abrir na tela; null quando é uma conversão. */
export async function abrirUltima(id: string): Promise<{ doc: Doc; cfg: Config } | null> {
  const v = (await listar<{ id: string; dados: Dados }>('versoes', 'select=id,dados&order=criado_em.desc&conferencia=eq.' + id, 0, 1)).l[0], d = v?.dados; if (!d) throw new Error('Este documento não está mais no histórico.');
  if (d.tipo !== 'conferencia') return null; return reabrirDoc(id, v.id, d, true);
}
/** Como o histórico abre quando a pessoa vem da tela inicial. */
export interface Inicial { filtro?: Filtro; foco?: string }
export function Historico({ eu, reabrir, inicial }: { eu: Perfil; reabrir: (d: Doc, c: Config) => void; inicial?: Inicial | null }) {
  const admin = eu.papel === 'admin', [modo, setModo] = useState<'docs' | 'acoes'>('docs'), [busca, setBusca] = useState(''), [quem, setQuem] = useState(inicial?.filtro && eu.papel === 'admin' ? eu.id : ''), [filtro, setFiltro] = useState<Filtro | ''>(inicial?.filtro ?? ''), [foco, setFoco] = useState(inicial?.foco ?? ''), [gente, setGente] = useState<Perfil[]>([]);
  const [l, setL] = useState<(Conf | Ev)[] | null>(null), [total, setTotal] = useState(0), [m, setM] = useState<Msg>({ t: '' }), [vez, setVez] = useState(0);
  useEffect(() => { if (admin) listar<Perfil>('perfis', 'select=id,nome&order=nome', 0, 500).then(r => setGente(r.l), () => {}); }, [admin]);
  const q = useCallback(() => {
    const t = busca.trim().replace(/[^\p{L}\p{N} ._-]/gu, ' ').trim(), alvo = t && encodeURIComponent('*' + t.replace(/\s+/g, '*') + '*'), dono = quem ? '&usuario=eq.' + quem : '';
    if (foco && modo === 'docs') return 'select=*,perfis(nome)&id=eq.' + foco;
    return modo === 'docs' ? 'select=*,perfis(nome)&order=atualizado_em.desc,id' + dono + (filtro ? consulta(filtro) : alvo ? '' : ATIVOS) + (alvo ? '&or=(' + ['titulo', 'arquivo', 'matricula', 'imovel'].map(c => c + '.ilike.' + alvo).join(',') + ')' : '') : 'select=*,perfis(nome)&order=em.desc,id' + dono + (alvo ? '&or=(' + ['acao', 'detalhe', 'formato'].map(c => c + '.ilike.' + alvo).join(',') + ')' : '');
  }, [busca, quem, modo, filtro, foco]);
  useEffect(() => { let vivo = true; const t = setTimeout(async () => { try { const r = await listar<Conf | Ev>(modo === 'docs' ? 'conferencias' : 'eventos', q(), 0, N); if (vivo) { setL(r.l); setTotal(r.total); setM({ t: '' }); } } catch (e) { if (vivo) { setL([]); setTotal(0); setM({ t: erro(e), ruim: true }); } } }, busca ? 350 : 0); return () => { vivo = false; clearTimeout(t); }; }, [q, vez]); // eslint-disable-line
  useEffect(() => aoMudarFila(n => { if (!n) setVez(v => v + 1); }), []);
  async function mais() { try { const r = await listar<Conf | Ev>(modo === 'docs' ? 'conferencias' : 'eventos', q(), l!.length, N); setL(a => [...a!, ...r.l.filter(x => !a!.some(y => y.id === x.id))]); setTotal(r.total); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  const trocar = (x: typeof modo) => { setL(null); setFoco(''); setModo(x); };
  return <>
    <h2>Histórico</h2>
    <div className="row"><div className="seg" role="group" aria-label="O que listar"><button aria-pressed={modo === 'docs'} onClick={() => trocar('docs')}>Documentos</button><button aria-pressed={modo === 'acoes'} onClick={() => trocar('acoes')}>Todas as ações</button></div>
      <label className="field grow">Buscar <input type="search" value={busca} placeholder={modo === 'docs' ? 'matrícula, imóvel ou arquivo' : 'ação, formato ou arquivo'} onChange={e => { setFoco(''); setBusca(e.target.value); }} /></label>
      {modo === 'docs' && <label className="field">Mostrar <select value={filtro} onChange={e => { setFoco(''); setFiltro(e.target.value as Filtro | ''); }}><option value="">Todos, menos arquivados</option>{Object.entries(FILTROS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>}
      {admin && <label className="field">Usuário <select value={quem} onChange={e => { setFoco(''); setQuem(e.target.value); }}><option value="">Todos</option>{gente.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}</div>
    {modo === 'docs' && <p className="hint">Cada documento fica no histórico por {MESES} meses depois do último uso. Baixar de novo renova o prazo. Para guardar por mais tempo, salve no Google Drive. Abra um documento para arquivar ou excluir; o arquivado sai desta lista, continua em Arquivados e mantém o mesmo prazo.</p>}
    {foco && <div className="row"><button onClick={() => { setL(null); setFoco(''); }}>Ver todo o histórico</button></div>}
    <Status m={m} />
    {!l ? <p className="hint">Carregando…</p> : !l.length ? !m.ruim && <p className="hint">{busca || quem || filtro || foco ? 'Nada encontrado com esse filtro.' : 'Ainda não há registros. Os documentos que você conferir ou converter aparecem aqui.'}</p>
      : modo === 'docs' ? <ul className="historico">{(l as Conf[]).map(c => <Documento key={c.id} c={c} jaAberto={c.id === foco} eu={eu} reabrir={reabrir} mudou={() => setVez(v => v + 1)} />)}</ul>
        : <div className="table-wrap"><table><thead><tr>{['Quando', ...(admin ? ['Usuário'] : []), 'Ação', 'Formato', 'Detalhe'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{(l as Ev[]).map(e => <tr key={e.id}><td className="txt">{quando(e.em)}</td>{admin && <td className="txt">{e.perfis?.nome}</td>}<td className="txt">{e.acao}</td><td className="txt">{e.formato}</td><td className="txt wrap">{e.detalhe}</td></tr>)}</tbody></table></div>}
    {l && l.length < total && <div className="row"><button onClick={mais}>Carregar mais ({total - l.length})</button></div>}
    <NesteAparelho eu={eu} />
    <MinhaSenha />
  </>;
}

/** Originais guardados só neste aparelho, com a opção de apagar. */
function NesteAparelho({ eu }: { eu: Perfil }) {
  const [o, setO] = useState<{ n: number; bytes: number } | null>(null), ver = () => void ocupado(eu.id).then(setO); useEffect(ver, [eu.id]);
  if (!o) return null;
  return <details><summary>Originais guardados neste aparelho ({o.n})</summary><p className="hint">O arquivo enviado, o texto e os recortes ficam só neste navegador, para o documento reabrir completo. Não vão para o servidor nem para outros aparelhos. Em computador compartilhado, apague ao terminar; os dados conferidos continuam no histórico.</p>
    {o.n > 0 && <div className="row"><button onClick={async () => { if (!confirm('Apagar deste aparelho ' + (o.n === 1 ? 'o original guardado' : 'os ' + o.n + ' originais guardados') + '? Os dados conferidos continuam no histórico.')) return; await esquecerTudo(eu.id); await limparOcr(true); ver(); }}>Apagar originais deste aparelho ({F(o.bytes / 1048576, 1)} MB)</button></div>}</details>;
}

function Documento({ c, eu, reabrir, mudou, jaAberto }: { c: Conf; jaAberto?: boolean; eu: Perfil; reabrir: (d: Doc, cfg: Config) => void; mudou: () => void }) {
  const admin = eu.papel === 'admin', meu = c.usuario === eu.id, [aberto, setAberto] = useState(!!jaAberto), [ev, setEv] = useState<Ev[] | null>(null), [m, setM] = useState<Msg>({ t: '' }), [drive, setDrive] = useState(''), ultima = ev?.find(e => e.versao)?.versao ?? null;
  useEffect(() => { if (!aberto) return; let vivo = true; listar<Ev>('eventos', 'select=*&order=em.desc&conferencia=eq.' + c.id, 0, 200).then(r => { if (vivo) setEv(r.l); }, e => { if (vivo) setM({ t: erro(e), ruim: true }); }); return () => { vivo = false; }; }, [aberto, c.id, c.atualizado_em]);
  /** Gera o arquivo com os dados guardados naquela versão. */
  async function sai(versao: string, f: string, paraDrive = false): Promise<boolean> {
    try {
      setM({ t: 'Gerando…' }); setDrive(''); const d = await abrirVersao(versao), rot = TODOS[f].t; let a: Arquivo;
      if (d.tipo === 'conversao') a = f === 'tudo' ? await juntar(d.conv.nome.replace(/\.[^.]+$/, ''), (Object.keys(CONVERSOES) as FormatoConv[]).filter(k => podeGerar(k, d.conv.crs)).map(k => [CONVERSOES[k].t, () => converter(k, d.conv)])) : converter(f as FormatoConv, d.conv);
      else { const { doc, cfg } = restaurar(d), p = poligono(doc)!; if (meu) { const cp = await buscar(eu.id, c.id); if (cp) completarDados(doc, cp.doc.texto); } await Promise.all([doc.crs.datum && doc.crs.datum !== 'LOCAL' ? garantirGrade(doc.crs.datum) : null, carregarZonas()]); const res = avaliar(doc, p, cfg); const so = f === 'tudo' && c.situacao === 'Falta revisar', falta = so || f.startsWith('rel') ? [] : travas(doc, res, true); if (falta.length) throw new Error('Falta ' + falta.join('; ') + '. Abra na conferência, ou escolha lá Gerar como está.'); a = so ? await juntar(doc.titulo, (['relpdf', 'reldocx', 'relxlsx'] as Formato[]).map(k => [FORMATOS[k].t, () => gerar(k, { doc, p, res, cfg })])) : await gerar(f as Formato, { doc, p, res, cfg }); if (meu) { ligar(doc, c.id); anotarDoc('Baixou de novo', doc, cfg, a.nome, rot); } }
      baixar(a.dado, a.nome, a.mime); setM({ t: a.msg }); if (paraDrive) setDrive(a.nome); if (d.tipo === 'conversao' && meu) { ligar(d, c.id); anotarConv('Baixou de novo', d, d.conv, a.nome, rot); } if (!meu) anotar('Baixou do histórico de outro usuário', (c.perfis?.nome ?? '') + ': ' + a.nome, rot); return true;
    } catch (e) { setM({ t: erro(e), ruim: true }); return false; }
  }
  async function abrir() { try { const d = await abrirVersao(ultima!); if (d.tipo !== 'conferencia') return; const { doc, cfg } = await reabrirDoc(c.id, ultima!, d, meu); reabrir(doc, cfg); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  const [vai, setVai] = useState(false), nome = c.imovel || c.titulo || c.arquivo;
  async function fazer(f: () => Promise<void>) { setVai(true); try { await f(); mudou(); } catch (e) { setM({ t: erro(e), ruim: true }); } finally { setVai(false); } }
  const excluir = () => { if (confirm('Excluir "' + nome + '" do histórico, com todas as versões e ações' + (meu ? ' e o original guardado neste aparelho' : ' (documento de ' + (c.perfis?.nome ?? 'outro usuário') + ')') + '? Não há como desfazer.')) void fazer(async () => { await enviar(); await excluirNoServidor(c.id); aoExcluir(c.id); anotar('Excluiu do histórico', (c.matricula ? 'Matrícula ' + c.matricula : 'Documento') + (meu ? '' : ' de ' + (c.perfis?.nome ?? ''))); }); };
  const arquivar = () => void fazer(async () => { await arquivarNoServidor(c.id, !c.arquivado_em); });
  const fs = Object.entries(c.tipo === 'conversao' ? CONVERSOES : FORMATOS) as [Formato, { t: string }][], [mapa, setMapa] = useState(true); useEffect(() => { if (ultima) abrirVersao(ultima).then(d => setMapa(podeGerar('kml', d.tipo === 'conversao' ? d.conv.crs : sistema(restaurar(d).doc))), () => {}); }, [ultima]);
  return <li><details open={aberto} onToggle={e => setAberto(e.currentTarget.open)}><summary><strong>{c.imovel || c.titulo || c.arquivo}</strong>{c.matricula && ' · Matrícula ' + c.matricula}<small>{[admin && c.perfis?.nome, quando(c.atualizado_em), c.arquivo, c.area != null && F(c.area, 2) + ' m²', c.sistema].filter(Boolean).join(' · ')}</small><Prazo uso={c.atualizado_em} arquivado={!!c.arquivado_em} /><span className={'selo' + (['Conferida', 'Convertida', 'Como está'].includes(c.situacao) ? ' ok' : '')}>{c.situacao}</span></summary>
    {aberto && !ev && !m.ruim && <p className="hint">Carregando…</p>}
    {ultima && <><h3>Baixar de novo</h3>{c.situacao === 'Falta revisar' && <p className="hint">Por enquanto só há o relatório. Para os outros arquivos, abra na conferência e revise a tabela, ou escolha Gerar como está.</p>}<div className="row">{fs.filter(([f]) => (c.situacao !== 'Falta revisar' || f.startsWith('rel')) && (mapa || podeGerarSemMapa(f))).map(([f, x]) => <Baixar key={f} fn={() => sai(ultima, f)}>Baixar {x.t}</Baixar>)}</div>
      <div className="row"><Baixar fn={() => sai(ultima, 'tudo', true)}>Salvar no Google Drive</Baixar></div>
      {drive && <p className="hint" role="status">O arquivo <strong>{drive}</strong> foi baixado neste aparelho. Para guardar no Drive: <a href="https://drive.google.com/drive/my-drive" target="_blank" rel="noopener noreferrer">abra o Google Drive</a>, escolha <strong>Novo</strong>, depois <strong>Upload de arquivo</strong>, e selecione esse arquivo.</p>}</>}
    <div className="row">{ultima && c.tipo === 'conferencia' && <button className="primary" onClick={abrir}>Abrir na conferência</button>}{meu && <button disabled={vai} onClick={arquivar}>{c.arquivado_em ? 'Desarquivar' : 'Arquivar'}</button>}{(meu || admin) && <button className="perigo" disabled={vai} onClick={excluir}>Excluir</button>}</div><Status m={m} />
    {ev && <><h3>O que foi feito</h3><ul className="acoes">{ev.map(e => { const k = chaveDe(e.formato, c.tipo); return <li key={e.id}><time dateTime={e.em}>{quando(e.em)}</time><span>{e.acao}{e.formato && ': ' + e.formato}{e.detalhe && <small>{e.detalhe}</small>}</span>{e.versao && k && e.versao !== ultima && <button className="link" onClick={() => void sai(e.versao!, k)}>Baixar esta versão</button>}</li>; })}</ul></>}
  </details></li>;
}
/** Reloginho com a data em que o documento sai do histórico; muda de cor no último mês. */
function Prazo({ uso, arquivado }: { uso: string; arquivado: boolean }) {
  const { data, dias } = expira(uso), d = data.toLocaleDateString('pt-BR'), perto = dias <= 30;
  return <span className={'prazo' + (perto ? ' perto' : '')}><Icone d="relogio" />{arquivado && 'Arquivado. '}{dias <= 0 ? 'Expira hoje' : perto ? 'Expira em ' + dias + (dias === 1 ? ' dia' : ' dias') + ' (' + d + ')' : 'Expira em ' + d}</span>;
}
const podeGerarSemMapa = (f: string) => !(TODOS[f] as { mapa?: boolean }).mapa;

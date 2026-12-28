/* Tela inicial: o que falta fazer, os últimos documentos e, para o administrador, quem trabalhou hoje. Tudo sai do histórico. */
import { useEffect, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { erro } from '../lib/arquivos';
import type { Config, Doc } from '../lib/documento';
import { aoMudarFila, expira } from '../lib/historico';
import { listar, type Perfil } from '../lib/nuvem';
import { FILTROS, quandoCurto, vale, type Filtro, type Resumo } from '../lib/painel';
import { abrirUltima, type Inicial } from './Historico';
import { Avatar } from './MeusDados';
import { DOCS, Icone, Soltar, Status, type Msg } from './pecas';

const LIMITE = 1000, CARTOES: [Filtro, 'certo' | 'conferir' | 'alerta' | 'relogio', string][] = [['mes', 'certo', ''], ['revisar', 'conferir', 'aguardando a sua conferência'], ['inconsistencia', 'alerta', 'guardados no histórico'], ['expirar', 'relogio', 'saem do histórico em até 30 dias']];
const nome = (c: Resumo) => c.imovel || c.titulo || c.arquivo, tom = (s: string) => s === 'Convertida' ? '' : s === 'Conferida' || s === 'Como está' ? ' ok' : ' al';
interface Alguem { id: string; nome: string; foto?: string; docs: number; em: string }

export function Inicio({ eu, receber, irPara, verHistorico, reabrir }: { eu: Perfil; receber: (f: File[]) => void; irPara: (a: 'dados' | 'lote' | 'kml') => void; verHistorico: (i: Inicial) => void; reabrir: (d: Doc, c: Config) => void }) {
  const [l, setL] = useState<Resumo[] | null>(null), [mais, setMais] = useState(false), [equipe, setEquipe] = useState<Alguem[] | null>(null), [m, setM] = useState<Msg>({ t: '' }), [vez, setVez] = useState(0), admin = eu.papel === 'admin';
  useEffect(() => aoMudarFila(n => { if (!n) setVez(v => v + 1); }), []);
  useEffect(() => {
    let vivo = true;
    listar<Resumo>('conferencias', 'select=id,tipo,arquivo,titulo,matricula,imovel,area,situacao,criado_em,atualizado_em,arquivado_em&usuario=eq.' + eu.id + '&order=atualizado_em.desc,id', 0, LIMITE).then(r => { if (vivo) { setL(r.l); setMais(r.total > r.l.length); setM({ t: '' }); } }, e => { if (vivo) setM({ t: erro(e), ruim: true }); });
    if (admin) (async () => {
      const h = new Date(); h.setHours(0, 0, 0, 0); const ev = (await listar<{ usuario: string; conferencia: string | null; em: string }>('eventos', 'select=usuario,conferencia,em&em=gte.' + h.toISOString() + '&usuario=neq.' + eu.id + '&order=em.desc', 0, LIMITE)).l, por = new Map<string, { em: string; docs: Set<string> }>();
      ev.forEach(e => { const x = por.get(e.usuario) ?? { em: e.em, docs: new Set<string>() }; if (e.conferencia) x.docs.add(e.conferencia); por.set(e.usuario, x); });
      const p = por.size ? (await listar<Perfil>('perfis', 'select=id,nome,foto&id=in.(' + [...por.keys()].join(',') + ')', 0, LIMITE)).l : []; if (vivo) setEquipe(p.map(x => ({ id: x.id, nome: x.nome, foto: x.foto, docs: por.get(x.id)!.docs.size, em: por.get(x.id)!.em })).sort((a, b) => b.em.localeCompare(a.em)));
    })().catch(() => { /* o resto da tela não depende disto */ });
    return () => { vivo = false; };
  }, [eu.id, admin, vez]);
  const n = (f: Filtro) => l!.filter(c => vale(f, c)), falta = l ? n('revisar').length : 0, some = l ? n('expirar').sort((a, b) => a.atualizado_em.localeCompare(b.atualizado_em)) : [];
  async function abrir(c: Resumo) { try { setM({ t: 'Abrindo…' }); const a = await abrirUltima(c.id); setM({ t: '' }); if (a) reabrir(a.doc, a.cfg); else verHistorico({ foco: c.id }); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  return <div className="inicio">
    <div className="ola"><div><h2>Olá, {eu.nome.trim().split(/\s+/)[0]}</h2><p>{!l ? 'Escolha um documento para começar.' : !l.length ? 'Este é o seu espaço de trabalho. Comece pelo primeiro documento.' : falta ? 'Você tem ' + falta + (falta === 1 ? ' documento para terminar.' : ' documentos para terminar.') : 'Tudo em dia. Nenhum documento esperando revisão.'}</p></div>
      <div className="botoes"><button onClick={() => irPara('dados')}><Icone d="ficha" />Ler dados do imóvel</button><button onClick={() => irPara('lote')}><Icone d="lote" />Vários arquivos</button><button onClick={() => irPara('kml')}><Icone d="converter" />Converter</button></div></div>
    <Soltar titulo="Conferir um novo documento" ajuda="Escolha ou solte aqui a certidão ou o memorial: PDF, foto, Word, planilha, KML ou DXF." aceita={DOCS} varios receber={receber} />
    <Status m={m} />
    {l && !l.length && <section className="bloco"><h3>Como funciona</h3><ol className="passos"><li><strong>Envie a certidão ou o memorial.</strong> A leitura é feita no seu aparelho.</li><li><strong>Revise a tabela e o sistema de coordenadas.</strong> O site aponta as inconsistências.</li><li><strong>Baixe os arquivos.</strong> O documento aparece aqui para você continuar ou baixar de novo.</li></ol></section>}
    {l && l.length > 0 && <><div className="numeros">{CARTOES.map(([f, i, t]) => { const k = n(f).length; return <button key={f} className={'numero ' + (k ? f : '')} onClick={() => verHistorico({ filtro: f })}><span><Icone d={i} />{FILTROS[f]}</span><b>{k}{mais && '+'}</b><small>{f === 'mes' ? n('mes').filter(c => tom(c.situacao) === ' ok').length + ' sem inconsistências' : t}</small></button>; })}</div>
      <div className="colunas"><section className="bloco recentes"><h3>Documentos recentes<button className="link" onClick={() => verHistorico({})}>Ver histórico</button></h3><ul>{l.filter(c => !c.arquivado_em).slice(0, 5).map(c => <li key={c.id}><div><strong>{nome(c)}</strong><small>{[c.matricula && 'Matrícula ' + c.matricula, quandoCurto(c.atualizado_em), c.area != null && Geo.fmt(c.area, 2) + ' m²'].filter(Boolean).join(' · ')}</small></div><span className={'etiqueta' + tom(c.situacao)}>{c.situacao}</span>
        {c.tipo === 'conversao' ? <button aria-label={'Baixar ' + nome(c)} onClick={() => verHistorico({ foco: c.id })}>Baixar</button> : <button aria-label={(vale('revisar', c) ? 'Continuar ' : 'Abrir ') + nome(c)} onClick={() => void abrir(c)}>{vale('revisar', c) ? 'Continuar' : 'Abrir'}</button>}</li>)}</ul></section>
      {(some.length > 0 || !!equipe?.length) && <div className="lado">{some.length > 0 && <section className="bloco"><h3>Perto de expirar{some.length > 3 && <button className="link" onClick={() => verHistorico({ filtro: 'expirar' })}>Ver todos</button>}</h3><ul>{some.slice(0, 3).map(c => { const { data, dias } = expira(c.atualizado_em); return <li key={c.id}><div><strong>{nome(c)}</strong><small>Expira em {data.toLocaleDateString('pt-BR')}</small></div><span className="dias">{dias <= 0 ? 'hoje' : dias === 1 ? '1 dia' : dias + ' dias'}</span><button aria-label={'Salvar ' + nome(c)} onClick={() => verHistorico({ foco: c.id })}>Salvar</button></li>; })}</ul></section>}<Equipe l={equipe} /></div>}</div></>}
    {l && !l.length && <Equipe l={equipe} />}
  </div>;
}
const Equipe = ({ l }: { l: Alguem[] | null }) => !l?.length ? null : <section className="bloco"><h3>Equipe hoje<small>Só administradores veem</small></h3><ul>{l.slice(0, 8).map(p => <li key={p.id}><Avatar nome={p.nome} foto={p.foto} /><div><strong>{p.nome}</strong><small>{p.docs ? p.docs + (p.docs === 1 ? ' documento' : ' documentos') + ' · ' : ''}última ação às {new Date(p.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></div></li>)}</ul></section>;

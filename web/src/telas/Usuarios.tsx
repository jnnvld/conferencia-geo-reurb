/* Contas: só o administrador vê esta tela, e o servidor confere isso de novo a cada pedido. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { erro } from '../lib/arquivos';
import { contas, listar, trocarSenha, type Perfil } from '../lib/nuvem';
import { ACEITE, VERSAO_TERMOS } from '../lib/termos';
import { LerTermos } from './Termos';
import { Senha, Status, type Msg } from './pecas';

export function Usuarios({ eu }: { eu: Perfil }) {
  const [l, setL] = useState<Perfil[] | null>(null), [m, setM] = useState<Msg>({ t: '' }), [vai, setVai] = useState(false), [nome, setNome] = useState(''), [email, setEmail] = useState(''), [papel, setPapel] = useState('usuario'), [senha, setSenha] = useState<{ nome: string; email: string; s: string } | null>(null), [copiou, setCopiou] = useState(false), [aceites, setAceites] = useState<Record<string, string>>({});
  const carregar = useCallback(async () => { try { setL((await listar<Perfil>('perfis', 'select=id,nome,email,papel,ativo,trocar_senha,criado_em&order=nome', 0, 500)).l); setAceites(Object.fromEntries((await listar<{ usuario: string; recebido_em: string }>('eventos', 'select=usuario,recebido_em&acao=eq.' + encodeURIComponent(ACEITE) + '&detalhe=eq.' + encodeURIComponent('versão ' + VERSAO_TERMOS) + '&order=recebido_em.desc', 0, 1000)).l.map(x => [x.usuario, x.recebido_em]))); } catch (e) { setM({ t: erro(e), ruim: true }); } }, []); useEffect(() => { void carregar(); }, [carregar]);
  const fazer = async (f: () => Promise<string>) => { if (vai) return; setVai(true); setM({ t: 'Aguarde…' }); try { setM({ t: await f() }); } catch (e) { setM({ t: erro(e), ruim: true }); } finally { setVai(false); await carregar(); } };
  const mostrar = (n: string, e: string, s?: string) => { setCopiou(false); setSenha(s ? { nome: n, email: e, s } : null); };
  const criar = (ev: FormEvent) => { ev.preventDefault(); void fazer(async () => { const r = await contas('criar', { nome, email, papel }); mostrar(nome.trim(), email.trim().toLowerCase(), r.senha); setNome(''); setEmail(''); setPapel('usuario'); return 'Conta criada.'; }); };
  return <>
    <h2>Usuários</h2>
    <form onSubmit={criar}><h3>Cadastrar</h3><div className="row"><label className="field grow">Nome <input required value={nome} autoComplete="off" onChange={e => setNome(e.target.value)} /></label><label className="field grow">E-mail <input type="email" required value={email} autoComplete="off" autoCapitalize="none" onChange={e => setEmail(e.target.value)} /></label>
      <label className="field">Acesso <select value={papel} onChange={e => setPapel(e.target.value)}><option value="usuario">Usuário: vê o próprio histórico</option><option value="admin">Administrador: vê tudo e cria contas</option></select></label><button className="primary" type="submit" disabled={vai}>Cadastrar</button></div></form>
    <Status m={m} />
    {senha && <div className="provisoria" role="alert"><p>Senha provisória de <strong>{senha.nome}</strong> ({senha.email}). Ela aparece só agora; no primeiro acesso a pessoa escolhe outra.</p><p><code>{senha.s}</code></p><div className="row"><button onClick={() => navigator.clipboard.writeText(senha.s).then(() => setCopiou(true), () => setM({ t: 'Não foi possível copiar. Selecione a senha e copie.', ruim: true }))}>{copiou ? 'Copiada' : 'Copiar senha'}</button><button onClick={() => setSenha(null)}>Já anotei</button></div></div>}
    {!l ? <p className="hint">Carregando…</p> : <div className="table-wrap"><table><thead><tr>{['Nome', 'E-mail', 'Acesso', 'Situação', 'Termos', 'Ações'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{l.map(u => <tr key={u.id}>
      <td className="txt wrap">{u.nome}</td><td className="txt wrap">{u.email}</td><td className="txt">{u.papel === 'admin' ? 'Administrador' : 'Usuário'}</td><td className={'txt ' + (u.ativo ? 'ok' : 'fail')}>{!u.ativo ? 'Bloqueado' : u.trocar_senha ? 'Aguardando primeiro acesso' : 'Ativo'}</td><td className="txt">{aceites[u.id] ? 'Aceitou em ' + new Date(aceites[u.id]).toLocaleDateString('pt-BR') : 'Não aceitou'}</td>
      <td>{u.id === eu.id ? 'Sua conta' : <div className="botoes"><button disabled={vai} onClick={() => confirm('Gerar uma senha nova para ' + u.nome + '? A atual deixa de valer.') && fazer(async () => { mostrar(u.nome, u.email, (await contas('senha', { id: u.id })).senha); return 'Senha provisória gerada.'; })}>Gerar nova senha</button><button disabled={vai} onClick={() => (!u.ativo || confirm('Bloquear ' + u.nome + '? O histórico é mantido.')) && fazer(async () => { await contas('situacao', { id: u.id, ativo: !u.ativo }); return u.nome + (u.ativo ? ' não entra mais no site.' : ' voltou a ter acesso.'); })}>{u.ativo ? 'Bloquear' : 'Liberar'}</button></div>}</td></tr>)}</tbody></table></div>}
  </>;
}
export function MinhaSenha() {
  const [a, setA] = useState(''), [n, setN] = useState(''), [r, setR] = useState(''), [m, setM] = useState<Msg>({ t: '' }), [vai, setVai] = useState(false);
  return <details><summary>Minha senha e termos de uso</summary><form onSubmit={async e => { e.preventDefault(); if (n !== r) { setM({ t: 'As duas senhas novas estão diferentes.', ruim: true }); return; } setVai(true); setM({ t: 'Aguarde…' }); try { await trocarSenha(a, n); setA(''); setN(''); setR(''); setM({ t: 'Senha trocada.' }); } catch (x) { setM({ t: erro(x), ruim: true }); } finally { setVai(false); } }}><div className="row"><Senha rotulo="Senha atual" v={a} set={setA} /><Senha nova rotulo="Senha nova" v={n} set={setN} /><Senha nova rotulo="Repita a senha nova" v={r} set={setR} /><button type="submit" disabled={vai}>Trocar senha</button></div></form><Status m={m} /><LerTermos /></details>;
}

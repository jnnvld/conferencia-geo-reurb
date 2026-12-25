/* Dados de uma conta: a própria pessoa edita os seus; o administrador edita os de todos. O servidor confere a permissão de novo. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { erro } from '../lib/arquivos';
import { reduzirFoto, reduzirLogo } from '../lib/foto';
import { salvarDados, type Perfil } from '../lib/nuvem';
import { Senha, Status, type Msg } from './pecas';

const iniciais = (n: string) => n.trim().split(/\s+/).filter((_, i, a) => !i || i === a.length - 1).map(x => x[0]?.toUpperCase()).join('');
/** Foto da pessoa ou, sem foto, as iniciais do nome. */
export const Avatar = ({ nome, foto, grande }: { nome: string; foto?: string; grande?: boolean }) => <span className={'avatar' + (grande ? ' grande' : '')} aria-hidden="true">{foto ? <img src={foto} alt="" /> : iniciais(nome)}</span>;

const CAMPOS = ['nome', 'email', 'telefone', 'endereco', 'matricula', 'foto', 'logo'] as const;
export function MeusDados({ de, eu, fechar, salvou }: { de: Perfil; eu: Perfil; fechar: () => void; salvou?: () => void }) {
  const meu = de.id === eu.id, antes = Object.fromEntries(CAMPOS.map(k => [k, de[k] ?? ''])) as Record<(typeof CAMPOS)[number], string>, [d, setD] = useState(antes), [atual, setAtual] = useState(''), [m, setM] = useState<Msg>({ t: '' }), [vai, setVai] = useState(false), janela = useRef<HTMLDialogElement>(null);
  useEffect(() => { janela.current?.showModal(); }, []);
  const c = (k: (typeof CAMPOS)[number]) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) }), novoEmail = d.email.trim().toLowerCase() !== antes.email;
  const escolher = async (f?: File) => { if (!f) return; setM({ t: 'Preparando a foto…' }); try { const foto = await reduzirFoto(f); setD(x => ({ ...x, foto })); setM({ t: 'Foto pronta. Toque em Salvar para guardar.' }); } catch (e) { setM({ t: erro(e), ruim: true }); } };
  const escolherLogo = async (f?: File) => { if (!f) return; setM({ t: 'Preparando a logomarca…' }); try { const logo = await reduzirLogo(f); setD(x => ({ ...x, logo })); setM({ t: 'Logomarca pronta. Toque em Salvar para guardar.' }); } catch (e) { setM({ t: erro(e), ruim: true }); } };
  const salvar = async (e: FormEvent) => {
    e.preventDefault(); if (vai) return; const mudou = Object.fromEntries(CAMPOS.filter(k => d[k].trim() !== antes[k]).map(k => [k, d[k].trim()])); if (!Object.keys(mudou).length) { fechar(); return; }
    setVai(true); setM({ t: 'Salvando…' }); try { await salvarDados(meu ? null : de.id, mudou, novoEmail && meu ? atual : undefined); salvou?.(); fechar(); } catch (x) { setM({ t: erro(x), ruim: true }); setVai(false); }
  };
  return <dialog ref={janela} className="dados-janela" aria-label={meu ? 'Meus dados' : 'Dados de ' + de.nome} onClose={fechar}><form onSubmit={salvar}>
    <h2>{meu ? 'Meus dados' : 'Dados de ' + de.nome}</h2>
    <div className="foto"><Avatar grande nome={d.nome || de.nome} foto={d.foto} /><div className="botoes"><label className="botao">{d.foto ? 'Trocar foto' : 'Colocar foto'}<input type="file" accept="image/*" aria-label="Foto" onChange={e => { void escolher(e.target.files?.[0]); e.target.value = ''; }} /></label>{d.foto && <button type="button" onClick={() => setD({ ...d, foto: '' })}>Tirar foto</button>}</div></div>
    <label className="field">Nome<input required minLength={2} maxLength={120} autoComplete={meu ? 'name' : 'off'} {...c('nome')} /></label>
    <label className="field">E-mail (usado para entrar)<input type="email" required maxLength={200} autoCapitalize="none" autoComplete={meu ? 'email' : 'off'} {...c('email')} /></label>
    {novoEmail && meu && <Senha rotulo="Senha atual, para trocar o e-mail" v={atual} set={setAtual} />}{novoEmail && !meu && <p className="hint">Avise a pessoa: ela passa a entrar com o e-mail novo.</p>}
    <div className="dois"><label className="field">Telefone<input type="tel" maxLength={30} placeholder="(71) 90000-0000" autoComplete={meu ? 'tel' : 'off'} {...c('telefone')} /></label>
      <label className="field">Matrícula funcional<input maxLength={40} autoComplete="off" {...c('matricula')} /></label></div>
    <label className="field">Endereço<input maxLength={300} placeholder="Rua, número, bairro, cidade" autoComplete={meu ? 'street-address' : 'off'} {...c('endereco')} /></label>
    <div className="timbre"><strong>Logomarca para o memorial</strong>{d.logo && <img src={d.logo} alt="Logomarca escolhida" />}<div className="botoes"><label className="botao">{d.logo ? 'Trocar logomarca' : 'Colocar logomarca'}<input type="file" accept="image/*" aria-label="Logomarca" onChange={e => { void escolherLogo(e.target.files?.[0]); e.target.value = ''; }} /></label>{d.logo && <button type="button" onClick={() => setD({ ...d, logo: '' })}>Tirar logomarca</button>}</div>
      <p className="hint">Sai no alto dos memoriais gerados {meu ? 'nesta conta' : 'na conta desta pessoa'}. Use a do responsável técnico ou do órgão. Sem ela, sai só o nome do responsável.</p></div>
    <p className="hint">Telefone, matrícula, endereço, foto e logomarca são opcionais. {meu ? 'Só você e os administradores veem.' : 'Só a própria pessoa e os administradores veem.'}</p>
    <Status m={m} /><div className="row"><button className="primary" type="submit" disabled={vai}>Salvar</button><button type="button" onClick={fechar}>Cancelar</button></div></form></dialog>;
}

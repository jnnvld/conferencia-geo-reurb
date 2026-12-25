/* Entrada: login, troca da senha provisória e ativação do primeiro administrador (endereço com #ativar). */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { erro } from '../lib/arquivos';
import { anotar } from '../lib/historico';
import { contas, entrar, sair, trocarSenha, type Perfil } from '../lib/nuvem';
import { FundoEntrada, Logo, MapaEntrada } from './Marca';
import { Aceite, LerTermos, Suporte } from './Termos';
import { Cookies } from './Avisos';
import { Icone, Senha, Status, type Msg } from './pecas';

const REGRA = 'Use pelo menos 10 caracteres.';
export function Entrar({ eu, motivo }: { eu: Perfil | null; motivo: string }) {
  const [ativar, setAtivar] = useState(location.hash === '#ativar'); useEffect(() => { const f = () => setAtivar(location.hash === '#ativar'); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const aceitar = !!eu && !eu.trocar_senha;
  return <main className="entrada"><FundoEntrada /><div className="quadro"><div className="lado-mapa"><MapaEntrada /></div><div className="lado-conta"><h1><Logo /></h1><div className={'cartao' + (aceitar ? ' largo' : '')}>{!aceitar && <p className="chamada">Conferência técnica de certidões e memoriais descritivos</p>}
    {aceitar ? <Aceite eu={eu} /> : eu ? <Trocar eu={eu} /> : ativar ? <Ativar /> : <Login motivo={motivo} />}
    {!aceitar && <details className="aviso"><summary><Icone d="escudo" /><span><strong>Privacidade:</strong> o PDF e o texto da certidão permanecem no seu dispositivo. <u>Saiba mais</u></span></summary><p>No histórico são registrados os dados lidos, as correções realizadas e os arquivos gerados. Somente o próprio usuário e os administradores têm acesso a essas informações.</p><p>O sistema oculta os números de CPF que reconhece. Revise os dados antes de prosseguir.</p></details>}
    </div><div className="formatos">Realize a leitura de certidões e memoriais descritivos e baixe os arquivos em DXF, KML, KMZ, LandXML, PDF, Word e Excel.{!aceitar && <><br /><LerTermos /></>}</div></div></div><Cookies /></main>;
}
function Formulario({ titulo, botao, enviar, inicial = '', children }: { titulo: string; botao: string; enviar: () => Promise<void>; inicial?: string; children: ReactNode }) {
  const [m, setM] = useState<Msg>({ t: inicial, ruim: !!inicial }), [vai, setVai] = useState(false); useEffect(() => { if (inicial) setM({ t: inicial, ruim: true }); }, [inicial]);
  const mandar = async (e: FormEvent) => { e.preventDefault(); if (vai) return; setVai(true); setM({ t: 'Aguarde…' }); try { await enviar(); setM({ t: '' }); } catch (x) { setM({ t: erro(x), ruim: true }); } finally { setVai(false); } };
  return <form onSubmit={mandar}><h2 className={titulo === 'Entrar' ? 'oculto' : undefined}>{titulo}</h2>{children}<button className="primary" type="submit" disabled={vai}>{botao}<Icone d="seta" /></button><Status m={m} /></form>;
}
function Login({ motivo }: { motivo: string }) {
  const [email, setEmail] = useState(''), [senha, setSenha] = useState('');
  return <><Formulario titulo="Entrar" botao="Entrar" inicial={motivo} enviar={async () => { const p = await entrar(email, senha); if (!p.trocar_senha) anotar('Entrou'); }}>
    <label className="field">E-mail<span className="com-icone"><Icone d="carta" /><input type="email" aria-label="E-mail" required value={email} placeholder="seu@email.com.br" autoComplete="username" autoCapitalize="none" onChange={e => setEmail(e.target.value)} /></span></label><Senha rotulo="Senha" v={senha} set={setSenha} />
    </Formulario><p className="ajuda">Precisa de acesso ou esqueceu a senha?<br /><Suporte /></p></>;
}
function Trocar({ eu }: { eu: Perfil }) {
  const [a, setA] = useState(''), [n, setN] = useState(''), [r, setR] = useState('');
  return <><Formulario titulo="Escolha a sua senha" botao="Salvar e entrar" enviar={async () => { if (n !== r) throw new Error('As duas senhas novas estão diferentes.'); await trocarSenha(a, n); anotar('Entrou', 'primeiro acesso com a senha própria'); }}>
    <p>{eu.nome}, a senha que você recebeu é provisória. {REGRA}</p><input type="email" hidden readOnly value={eu.email} autoComplete="username" /><Senha rotulo="Senha provisória" v={a} set={setA} /><Senha nova rotulo="Senha nova" v={n} set={setN} /><Senha nova rotulo="Repita a senha nova" v={r} set={setR} /></Formulario><button className="link" onClick={() => sair()}>Entrar com outra conta</button></>;
}
function Ativar() {
  const [d, setD] = useState({ codigo: '', nome: '', email: '', senha: '' }), [r, setR] = useState(''), m = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  return <><Formulario titulo="Criar a conta de administrador" botao="Criar conta e entrar" enviar={async () => { if (d.senha !== r) throw new Error('As duas senhas estão diferentes.'); await contas('ativar', d); history.replaceState(null, '', location.pathname); await entrar(d.email, d.senha); anotar('Entrou', 'conta de administrador criada'); }}>
    <p className="hint">Só funciona uma vez, com o código de ativação. Depois, as outras contas são criadas na aba Usuários.</p>
    <label className="field">Código de ativação<input required value={d.codigo} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={m('codigo')} /></label><label className="field">Nome<input required value={d.nome} autoComplete="name" onChange={m('nome')} /></label><label className="field">E-mail<input type="email" required value={d.email} autoComplete="username" autoCapitalize="none" onChange={m('email')} /></label>
    <Senha nova rotulo="Senha" v={d.senha} set={senha => setD({ ...d, senha })} /><Senha nova rotulo="Repita a senha" v={r} set={setR} /><p className="hint">{REGRA}</p></Formulario><a href="#">Já tenho conta</a></>;
}

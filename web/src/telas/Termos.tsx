/* Termos de uso e privacidade: leitura livre e aceite obrigatório no primeiro acesso. */
import { useRef, useState } from 'react';
import { erro } from '../lib/arquivos';
import { aceitarTermos, sair, type Perfil } from '../lib/nuvem';
import { DATA_TERMOS, RESUMO, SUPORTE, TERMOS, VERSAO_TERMOS } from '../lib/termos';
import { Icone, Status, type Msg } from './pecas';

const Texto = () => <>{TERMOS.map(([t, ps]) => <section key={t}><h3>{t}</h3>{ps.map(p => <p key={p}>{p}</p>)}</section>)}<p className="hint">Versão {VERSAO_TERMOS}, de {DATA_TERMOS}.</p></>;
export const Suporte = () => SUPORTE ? <a href={SUPORTE} target="_blank" rel="noopener noreferrer">Fale com o suporte</a> : <strong>Fale com o suporte.</strong>;
/** Link que abre o texto completo em uma janela. */
export function LerTermos() {
  const d = useRef<HTMLDialogElement>(null);
  return <><button type="button" className="link" onClick={() => d.current?.showModal()}>Termos de uso e privacidade</button><dialog ref={d} className="termos-janela" aria-label="Termos de uso e privacidade"><h2>Termos de uso e privacidade</h2><div className="termos-texto" tabIndex={0} role="region" aria-label="Texto dos termos"><Texto /></div><button className="primary" onClick={() => d.current?.close()}>Fechar</button></dialog></>;
}
export function Aceite({ eu }: { eu: Perfil }) {
  const [a, setA] = useState(false), [b, setB] = useState(false), [m, setM] = useState<Msg>({ t: '' }), [vai, setVai] = useState(false);
  return <form className="aceite" onSubmit={async e => { e.preventDefault(); if (vai) return; setVai(true); setM({ t: 'Aguarde…' }); try { await aceitarTermos(); } catch (x) { setM({ t: erro(x), ruim: true }); setVai(false); } }}>
    <h2>Termos de uso e privacidade</h2><p>{eu.nome}, antes de continuar, leia e aceite as regras do site.</p>
    <ul>{RESUMO.map(r => <li key={r}><Icone d="certo" />{r}</li>)}</ul>
    <div className="termos-texto" tabIndex={0} role="region" aria-label="Texto dos termos"><Texto /></div>
    <label className="marca"><input type="checkbox" required checked={a} onChange={e => setA(e.target.checked)} /><span>Li e aceito os termos de uso e estou ciente de como meus dados são tratados (LGPD).</span></label>
    <label className="marca"><input type="checkbox" required checked={b} onChange={e => setB(e.target.checked)} /><span>Sou responsável pelos dados que envio e pela conferência dos arquivos gerados.</span></label>
    <button className="primary" type="submit" disabled={vai || !a || !b}>Aceitar e continuar<Icone d="seta" /></button><Status m={m} /><button type="button" className="link" onClick={() => sair()}>Não aceito, sair</button></form>;
}

/* Avisos que aparecem por cima da tela: arquivo pronto e uso de cookies. */
import { useEffect, useRef, useState } from 'react';
import { aoBaixar } from '../lib/arquivos';
import { Icone } from './pecas';

const TEMPO = 7000;
/** Avisa quando um arquivo fica pronto. Os que saem juntos aparecem no mesmo aviso. */
export function ArquivoPronto() {
  const [l, setL] = useState<string[]>([]), t = useRef(0), parar = () => clearTimeout(t.current), contar = () => { parar(); t.current = window.setTimeout(() => setL([]), TEMPO); };
  useEffect(() => { const sai = aoBaixar(n => { setL(a => [...a.filter(x => x !== n), n]); contar(); }); return () => { sai(); parar(); }; }, []); // eslint-disable-line
  return <div className="avisos" role="status">{l.length > 0 && <div className="pronto" onMouseEnter={parar} onMouseLeave={contar}><span className="bola"><Icone d="certo" /></span>
    <div><strong>{l.length === 1 ? 'Arquivo pronto' : l.length + ' arquivos prontos'}</strong><ul>{l.slice(-3).map(n => <li key={n}>{n}</li>)}</ul><small>{l.length > 3 && 'E mais ' + (l.length - 3) + '. '}Procure na pasta Downloads do aparelho.</small></div>
    <button className="fechar" aria-label="Fechar aviso" onClick={() => { parar(); setL([]); }}>×</button></div>}</div>;
}

const CHAVE = 'geo-reurb-cookies', visto = () => { try { return !!localStorage.getItem(CHAVE); } catch { return false; } };
/** O site não usa cookies próprios: informa o que grava no aparelho. O mapa, que pode usar cookies do Google, só liga por escolha da pessoa. */
export function Cookies() {
  const [ok, setOk] = useState(visto); if (ok) return null;
  return <section className="cookies" aria-label="Cookies e dados no aparelho"><p><strong>Cookies e dados no aparelho.</strong> O site grava somente o necessário para funcionar, como a sua sessão e o tema. Não usa cookies de publicidade nem de rastreamento. O Google Maps pode usar cookies próprios e só é carregado se você ligar o mapa. Os detalhes estão nos termos de uso.</p>
    <button className="primary" onClick={() => { try { localStorage.setItem(CHAVE, new Date().toISOString()); } catch { /* sem armazenamento: o aviso volta na próxima visita */ } setOk(true); }}>Entendi</button></section>;
}

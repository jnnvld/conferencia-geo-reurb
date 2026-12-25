/* Avisos que aparecem por cima da tela: arquivo pronto e uso de cookies. */
import { useEffect, useRef, useState } from 'react';
import { aoBaixar } from '../lib/arquivos';
import { MarcaTopo } from './Marca';

const TEMPO = 5000;
/** Avisa quando um arquivo fica pronto. Os que saem juntos aparecem no mesmo aviso. */
export function ArquivoPronto() {
  const [l, setL] = useState<string[]>([]), t = useRef(0), parar = () => clearTimeout(t.current), contar = () => { parar(); t.current = window.setTimeout(() => setL([]), TEMPO); };
  useEffect(() => { const sai = aoBaixar(n => { setL(a => [...a.filter(x => x !== n), n]); contar(); }); return () => { sai(); parar(); }; }, []); // eslint-disable-line
  const nome = l.findLast(n => !/_relatorio\.\w+$/.test(n)) ?? l.at(-1) ?? '', corte = Math.max(nome.lastIndexOf('.'), 0); // o relatório sai junto: o nome mostrado é o do arquivo pedido
  return <div className="avisos" role="status">{l.length > 0 && <div className="pronto" onMouseEnter={parar} onMouseLeave={contar}><MarcaTopo />
    <div><strong title={nome}><span>{nome.slice(0, corte)}</span>{nome.slice(corte)}</strong><small>{l.length === 1 ? '1 arquivo gerado' : l.length + ' arquivos gerados'}</small></div>
    <button className="fechar" aria-label="Fechar aviso" onClick={() => { parar(); setL([]); }}>×</button></div>}</div>;
}

const CHAVE = 'geo-reurb-cookies', visto = () => { try { return !!localStorage.getItem(CHAVE); } catch { return false; } };
/** O site não usa cookies próprios: informa o que grava no aparelho. O mapa, que pode usar cookies do Google, só liga por escolha da pessoa. */
export function Cookies() {
  const [ok, setOk] = useState(visto); if (ok) return null;
  return <section className="cookies" aria-label="Cookies e dados no aparelho"><p><strong>Cookies e dados no aparelho.</strong> O site grava somente o necessário para funcionar, como a sua sessão, o tema e uma cópia dos documentos que você abrir, que não sai deste aparelho. Não usa cookies de publicidade nem de rastreamento. O Google Maps pode usar cookies próprios e só é carregado se você ligar o mapa. Os detalhes estão nos termos de uso.</p>
    <button className="primary" onClick={() => { try { localStorage.setItem(CHAVE, new Date().toISOString()); } catch { /* sem armazenamento: o aviso volta na próxima visita */ } setOk(true); }}>Entendi</button></section>;
}

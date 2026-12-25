/* Avisos que aparecem por cima da tela: arquivo pronto e uso de cookies. */
import { useEffect, useRef, useState } from 'react';
import { aoBaixar } from '../lib/arquivos';
import { MUDANCA, VERSAO_TERMOS } from '../lib/termos';
import { MarcaTopo } from './Marca';
import { LerTermos } from './Termos';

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

const CHAVE_TERMOS = 'geo-reurb-termos-visto', termosVisto = () => { try { return localStorage.getItem(CHAVE_TERMOS) === VERSAO_TERMOS; } catch { return false; } };
/** Mudança pequena nos termos: só avisa, uma vez por aparelho. O aceite que a pessoa já deu continua valendo. */
export function TermosNovos({ aceito }: { aceito?: string }) {
  const [ok, setOk] = useState(termosVisto); if (ok || aceito === VERSAO_TERMOS) return null;
  return <section className="cookies acima" aria-label="Termos atualizados"><p><strong>Os termos de uso foram atualizados.</strong> {MUDANCA} O seu aceite continua valendo. <LerTermos /></p>
    <button className="primary" onClick={() => { try { localStorage.setItem(CHAVE_TERMOS, VERSAO_TERMOS); } catch { /* sem armazenamento: o aviso volta na próxima visita */ } setOk(true); }}>Entendi</button></section>;
}

const CHAVE = 'geo-reurb-cookies', visto = () => { try { return !!localStorage.getItem(CHAVE); } catch { return false; } };
/** O site não usa cookies próprios: informa o que grava no aparelho. O mapa, que pode usar cookies do Google, só liga por escolha da pessoa. */
export function Cookies() {
  const [ok, setOk] = useState(visto); if (ok) return null;
  return <section className="cookies" aria-label="Cookies e dados no aparelho"><p><strong>Cookies e dados no aparelho.</strong> O site grava somente o necessário para funcionar, como a sua sessão, o tema e uma cópia dos documentos que você abrir, que não sai deste aparelho. Não usa cookies de publicidade nem de rastreamento. O Google Maps pode usar cookies próprios e só é carregado se você ligar o mapa. Os detalhes estão nos termos de uso.</p>
    <button className="primary" onClick={() => { try { localStorage.setItem(CHAVE, new Date().toISOString()); } catch { /* sem armazenamento: o aviso volta na próxima visita */ } setOk(true); }}>Entendi</button></section>;
}

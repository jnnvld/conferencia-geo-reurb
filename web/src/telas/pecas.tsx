/* Peças usadas pelas três telas. */
import { Component, useEffect, useState, type ReactNode } from 'react';
import { Geo } from '../motor/geo.js';
import type { Crs } from '../motor/tipos';

export interface Msg { t: string; ruim?: boolean }
/** Com "aviso", a mensagem acompanha a rolagem por alguns segundos e depois fica parada no lugar dela. */
export function Status({ m, aviso }: { m: Msg; aviso?: boolean }) {
  const [quieto, setQuieto] = useState(false);
  useEffect(() => { setQuieto(false); if (!aviso || !m.t) return; const t = setTimeout(() => setQuieto(true), 7000); return () => clearTimeout(t); }, [m, aviso]);
  return <div className={'status' + (aviso ? ' aviso' : '') + (quieto ? ' quieto' : '') + (m.ruim ? ' error' : '')} role="status" aria-live="polite">{m.t}</div>;
}
export const Marca = ({ v, set, children, disabled }: { v: boolean; set: (v: boolean) => void; children: ReactNode; disabled?: boolean }) =>
  <label className="check"><input type="checkbox" checked={v} disabled={disabled} onChange={e => set(e.target.checked)} /> {children}</label>;

const DES = { copiar: 'M9 8.500h10.500V20H9zM15 8.500V4H4.500v11.500H9', ficha: 'M6 3.500h8.500L19 8v12.500H6zM14 3.500V8.500h5M9 12h7M9 15h7M9 18h4', casa: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6', alerta: 'M12 4L2.5 20h19L12 4zM12 10v4.5M12 17.2v.1', relogio: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5V12l3 2', baixar: 'M12 4v11M7 10.5l5 5 5-5M5 20h14', certo: 'M5 12.5l4.5 4.5L19 7.5', enviar: 'M12 16V5M7.5 9L12 4.5 16.5 9M5 15v3a2 2 0 002 2h10a2 2 0 002-2v-3', sol: 'M12 8a4 4 0 100 8 4 4 0 000-8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4', lua: 'M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z', carta: 'M4 6h16v12H4zM4.5 6.5L12 13l7.5-6.5', cadeado: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', olho: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12M12 9a3 3 0 100 6 3 3 0 000-6', semolho: 'M4 4l16 16M9.5 5.9A9 9 0 0112 5.5c6 0 9.500 6.500 9.500 6.500a16 16 0 01-3 3.700M6.300 7.500A15.500 15.500 0 002.500 12S6 18.500 12 18.500a9 9 0 004.300-1.100M10 10a3 3 0 004 4', escudo: 'M12 3l7.500 2.800v5.700c0 4.500-3 7.900-7.500 9.500-4.500-1.600-7.500-5-7.500-9.500V5.800zM8.800 12l2.300 2.300 4.200-4.400', seta: 'M5 12h14M13 6l6 6-6 6', conferir: 'M13.5 3H6v18h12V7.5zM13.5 3v4.500H18M9 14l2 2 4-4', lote: 'M8 3h11v13H8zM5 7v14h11', converter: 'M4 8h14M14.500 4.500L18 8l-3.500 3.500M20 16H6M9.500 12.500L6 16l3.500 3.500', historico: 'M4 12a8 8 0 108-8 8.500 8.500 0 00-6.500 3.200M5 3.500v4h4M12 8v4.500l3 1.800', usuarios: 'M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7M2.500 20c0-3.500 2.800-6 6.500-6s6.500 2.500 6.500 6M16 4.300a3.500 3.500 0 010 6.400M18 14.500c2.200.8 3.500 2.900 3.500 5.500', sair: 'M14 4H5v16h9M10 12h11M17.500 8.500L21 12l-3.500 3.500' };
export const Icone = ({ d, className = '' }: { d: keyof typeof DES; className?: string }) => <svg className={'ico ' + className} viewBox="0 0 24 24" aria-hidden="true"><path d={DES[d]} /></svg>;
/** Botão de baixar: a seta vira um visto quando o arquivo sai. "fn" devolve se deu certo. */
export function Baixar({ fn, primary, disabled, children }: { fn: () => boolean | Promise<boolean>; primary?: boolean; disabled?: boolean; children: ReactNode }) {
  const [ok, setOk] = useState(0);
  useEffect(() => { if (!ok) return; const t = setTimeout(() => setOk(0), 2000); return () => clearTimeout(t); }, [ok]);
  return <button className={'baixar' + (primary ? ' primary' : '')} disabled={disabled} onClick={async () => { if (await fn()) setOk(n => n + 1); }}>{ok ? <Icone key={ok} d="certo" className="certo" /> : <Icone d="baixar" className="seta" />}{children}</button>;
}
/** Uma falha inesperada em uma tela não apaga o site inteiro. */
export class Protecao extends Component<{ children: ReactNode }, { e: string }> {
  state = { e: '' };
  static getDerivedStateFromError(e: unknown) { return { e: e instanceof Error ? e.message : String(e) }; }
  render() { return this.state.e ? <div className="falhou" role="alert"><h2>Esta tela parou por um erro</h2><p>As outras abas continuam funcionando. Tente mostrar a tela de novo; se o erro voltar, recarregue a página e envie o documento outra vez.</p><p className="hint">Detalhe: {this.state.e}</p><button className="primary" onClick={() => this.setState({ e: '' })}>Mostrar de novo</button></div> : this.props.children; }
}

/** Campo de texto que só vale ao sair dele ou teclar Enter. "gravar" devolve false para valor recusado. */
export function Entrada({ valor, gravar, className = '', ...p }: { valor: string; gravar: (s: string) => boolean | void; className?: string; id?: string; title?: string; placeholder?: string; size?: number; disabled?: boolean; inputMode?: 'decimal' | 'numeric'; autoComplete?: string; onFocus?: () => void; 'aria-label'?: string }) {
  const [d, setD] = useState(valor), [ruim, setRuim] = useState(false);
  useEffect(() => { setD(valor); setRuim(false); }, [valor]);
  const fim = () => { const s = d.trim(); if (s === valor) { setD(valor); setRuim(false); return; } if (gravar(s) === false) setRuim(true); else { setD(valor); setRuim(false); } };
  return <input {...p} className={className + (ruim ? ' bad' : '')} aria-invalid={ruim || undefined} value={d} onChange={e => setD(e.target.value)} onBlur={fim} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
export function Soltar({ titulo, ajuda, aceita, varios, receber }: { titulo: string; ajuda: string; aceita: string; varios?: boolean; receber: (f: File[]) => void }) {
  const [sobre, setSobre] = useState(false);
  return <label className={'drop' + (sobre ? ' over' : '')} onDragEnter={e => { e.preventDefault(); setSobre(true); }} onDragOver={e => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)}
    onDrop={e => { e.preventDefault(); setSobre(false); const f = [...e.dataTransfer.files]; if (f.length) receber(f); }}>
    <input type="file" multiple={varios} accept={aceita} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) receber(f); }} />
    <Icone d="enviar" /><span><strong>{titulo}</strong><span>{ajuda}</span></span>
  </label>;
}
/** Senha com opção de mostrar. */
export function Senha({ rotulo, v, set, nova }: { rotulo: string; v: string; set: (s: string) => void; nova?: boolean }) {
  const [ver, setVer] = useState(false);
  return <label className="field">{rotulo}<span className="com-icone"><Icone d="cadeado" /><input type={ver ? 'text' : 'password'} aria-label={rotulo} required value={v} autoComplete={nova ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} onChange={e => set(e.target.value)} /><button type="button" aria-label={(ver ? 'Ocultar ' : 'Mostrar ') + rotulo.toLowerCase()} aria-pressed={ver} onClick={() => setVer(!ver)}><Icone d={ver ? 'semolho' : 'olho'} /></button></span></label>;
}
export const VETORES = '.dxf,.kml,.kmz,.xml,.gml,.gpx,.geojson,.json,.shp,.dbf,.prj,.shx,.cpg,.zip';
export const DOCS = '.pdf,.png,.jpg,.jpeg,.webp,.bmp,.txt,.csv,.docx,.xlsx,.odt,.ods,' + VETORES;
export const FUSOS = [18, 19, 20, 21, 22, 23, 24, 25];
export const OpcoesDatum = () => <><option value="">Escolha o datum</option>{Object.entries(Geo.DATUMS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}<option value="LOCAL">Local / arbitrário</option></>;
export function Sistema({ crs, mudar }: { crs: Crs; mudar: (c: Partial<Crs>) => void }) {
  const local = crs.datum === 'LOCAL';
  return <div className="grid3">
    <label className="field">Datum<select value={crs.datum || ''} onChange={e => mudar({ datum: e.target.value })}><OpcoesDatum /></select></label>
    <label className="field">Fuso UTM<select value={crs.zone || 0} disabled={local} onChange={e => mudar({ zone: +e.target.value })}><option value={0}>Escolha o fuso</option>{FUSOS.map(z => <option key={z} value={z}>{z} (MC {-Geo.centralMeridian(z)}°W)</option>)}</select></label>
    <label className="field">Hemisfério<select value={crs.south ? 'S' : 'N'} disabled={local} onChange={e => mudar({ south: e.target.value === 'S' })}><option value="S">Sul</option><option value="N">Norte</option></select></label>
  </div>;
}
export const OpcoesMalha = () => <><option value="cross">Cruzes</option><option value="lines">Linhas</option><option value="none">Sem malha</option></>;

/** O que a pessoa pode fazer enquanto uma leitura longa corre. */
export const Espera = () => <p className="hint espera">{matchMedia('(pointer:coarse)').matches ? 'Deixe esta tela aberta até terminar: celular e tablet pausam o navegador em segundo plano. Se pausar, a leitura continua quando você voltar.' : 'Você pode usar outra aba ou bloquear a tela. Se o computador suspender (modo de sono), a leitura pausa e continua quando ele voltar.'}</p>;

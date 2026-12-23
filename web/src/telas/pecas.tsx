/* Peças usadas pelas três telas. */
import { useEffect, useState, type ReactNode } from 'react';
import { Geo } from '../motor/geo.js';
import type { Crs } from '../motor/tipos';

export interface Msg { t: string; ruim?: boolean }
export const Status = ({ m }: { m: Msg }) => <div className={'status' + (m.ruim ? ' error' : '')} role="status" aria-live="polite">{m.t}</div>;
export const Marca = ({ v, set, children, disabled }: { v: boolean; set: (v: boolean) => void; children: ReactNode; disabled?: boolean }) =>
  <label className="check"><input type="checkbox" checked={v} disabled={disabled} onChange={e => set(e.target.checked)} /> {children}</label>;

/** Campo de texto que só vale ao sair dele ou teclar Enter. "gravar" devolve false para valor recusado. */
export function Entrada({ valor, gravar, className = '', ...p }: { valor: string; gravar: (s: string) => boolean | void; className?: string; title?: string; placeholder?: string; size?: number; disabled?: boolean; inputMode?: 'decimal' | 'numeric'; autoComplete?: string; onFocus?: () => void; 'aria-label'?: string }) {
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
    <strong>{titulo}</strong><span>{ajuda}</span>
  </label>;
}
export const DOCS = '.pdf,.png,.jpg,.jpeg,.webp,.bmp,.txt,.csv';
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

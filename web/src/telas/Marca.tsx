/* Identidade: logotipo e o mapa da tela de entrada. */
import { useId } from 'react';
import { ALVO, CURVAS, FUNDO, FUNDO_MESTRAS, LADOS, LETRAS, LIMITE, LOTES, MESTRAS, PINO, PINO_CURVAS, PINO_LOTES, PINO_MEIO, PINO_VISTO, RED, RED_LOTES, RED_VISTO } from './arte';

const Tom = ({ id }: { id: string }) => <linearGradient id={id} x1="0" y1="1" x2=".6" y2="0"><stop offset="0" style={{ stopColor: 'var(--marca)' }} /><stop offset="1" style={{ stopColor: 'var(--marca-v)' }} /></linearGradient>;
/** Pino completo com letreiro, para a entrada. */
export function Logo() {
  const g = useId();
  return <svg className="logo" viewBox="0 -5 494 133" role="img" aria-label="Conferência Geo REURB, regularização fundiária urbana"><defs><Tom id={g} /></defs>
    <path d={PINO} fill={`url(#${g})`} fillRule="evenodd" /><path d={PINO_CURVAS} fill="none" stroke="var(--marca-v)" strokeWidth=".9" /><path d={PINO_MEIO} fill={`url(#${g})`} fillRule="evenodd" /><path d={PINO_LOTES} fill="var(--marca-v)" opacity=".55" /><path d={PINO_VISTO} fill="var(--marca)" />
    <g transform="translate(114 0)" fill="var(--marca)">{LETRAS.map(([d, x], i) => <path key={i} d={d} transform={`translate(${x} ${[47, 90, 111][i]})`} />)}</g></svg>;
}
/** Versão reduzida: lê bem a partir de 16 pixels. */
export const Pino = () => { const g = useId(); return <svg viewBox="0 0 100 126" aria-hidden="true"><defs><Tom id={g} /></defs><path d={RED} fill={`url(#${g})`} fillRule="evenodd" /><path d={RED_LOTES} fill="var(--marca-v)" /><path d={RED_VISTO} fill="var(--marca)" /></svg>; };
/** Curvas de nível que viram lotes; um deles com vértices e medidas, como na planta. */
export const MapaEntrada = () => <svg className="mapa-entrada" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="800" height="1000" fill="var(--mata)" /><g fill="none" stroke="var(--curva)"><path d={CURVAS} strokeWidth="1" /><path d={MESTRAS} strokeWidth="2" /></g><path d={LIMITE} fill="var(--urbano)" /><path d={LOTES} fill="none" stroke="var(--lote)" strokeWidth="1.3" strokeLinejoin="round" />
  <path className="alvo" pathLength="1" d={'M' + ALVO.map(p => p.join(' ')).join('L') + 'Z'} />
  <g className="alvo-dados">{LADOS.map(([x, y, r, az, d]) => <text key={az} transform={`translate(${x} ${y}) rotate(${r})`} textAnchor="middle"><tspan x="0" dy="-2">{az}</tspan><tspan x="0" dy="12.5">{d}</tspan></text>)}{ALVO.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="5" /><text className="v" x={x + [-14, 0, 14, 0][i]} y={y + [4, -11, 4, 20][i]} textAnchor="middle">{'V' + (i + 1)}</text></g>)}</g></svg>;
export const FundoEntrada = () => <svg className="fundo-entrada" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d={FUNDO} strokeWidth="1" /><path d={FUNDO_MESTRAS} strokeWidth="1.8" /></svg>;

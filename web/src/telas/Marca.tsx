/* Identidade: logotipo e o mapa da tela de entrada. */
import { useId } from 'react';
import { ALVO, ANEL, BRASIL, CURVAS, FUNDO, FUNDO_MESTRAS, LADOS, LIMITE, LOTES, MESTRAS } from './arte';

/** Marca completa: a imagem (clara ou escura) vem do estilo, para carregar só a do tema em uso. */
export const Logo = () => <span className="logo" role="img" aria-label="Conferência Geo REURB, regularização fundiária urbana" />;
/** Símbolo reduzido: só o contorno e o Brasil, para ler bem em tamanho pequeno. */
export const Pino = () => { const g = useId(); return <svg viewBox="0 0 99 126" aria-hidden="true"><defs><linearGradient id={g}><stop offset="0" style={{ stopColor: 'var(--marca)' }} /><stop offset="1" style={{ stopColor: 'var(--marca-v)' }} /></linearGradient></defs><path d={ANEL} fill={`url(#${g})`} /><path d={BRASIL} fill="var(--marca-v)" /></svg>; };
/** Curvas de nível que viram lotes; um deles com vértices e medidas, como na planta. */
export const MapaEntrada = () => <svg className="mapa-entrada" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="800" height="1000" fill="var(--mata)" /><g fill="none" stroke="var(--curva)"><path d={CURVAS} strokeWidth="1" /><path d={MESTRAS} strokeWidth="2" /></g><path d={LIMITE} fill="var(--urbano)" /><path d={LOTES} fill="none" stroke="var(--lote)" strokeWidth="1.3" strokeLinejoin="round" />
  <path className="alvo" pathLength="1" d={'M' + ALVO.map(p => p.join(' ')).join('L') + 'Z'} />
  <g className="alvo-dados">{LADOS.map(([x, y, r, az, d]) => <text key={az} transform={`translate(${x} ${y}) rotate(${r})`} textAnchor="middle"><tspan x="0" dy="-2">{az}</tspan><tspan x="0" dy="12.5">{d}</tspan></text>)}{ALVO.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="5" /><text className="v" x={x + [-14, 0, 14, 0][i]} y={y + [4, -11, 4, 20][i]} textAnchor="middle">{'V' + (i + 1)}</text></g>)}</g></svg>;
export const FundoEntrada = () => <svg className="fundo-entrada" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d={FUNDO} strokeWidth="1" /><path d={FUNDO_MESTRAS} strokeWidth="1.8" /></svg>;

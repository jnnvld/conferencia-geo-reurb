/* Desenho em SVG com aproximar, arrastar e enquadrar. */
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Cad } from '../motor/cad.js';
import { semMovimento } from '../lib/movimento';
import { Geo } from '../motor/geo.js';
import { MARCA } from '../motor/marca.js';
import type { Item } from '../motor/tipos';

export interface Forma { cor: string; fora?: boolean; pts?: [number, number][]; fechada?: boolean; w?: number; x?: number; y?: number; r?: number; i?: number; texto?: string; h?: number; rot?: number; ha?: number; va?: number; fundo?: string; negrito?: boolean; lw?: number; lh?: number }
export function naAreia(hex: string) { // escurece cores claras do CAD para o fundo branco
  const c = [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16)), lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; if (Math.min(...c) > 200) return '#2b3a2e';
  const k = lum > 0.42 ? 0.42 / lum : 1; return 'rgb(' + c.map(x => Math.round(x * k)).join(',') + ')';
}
export function formas(items: Item[], layers: Record<string, number | string>, tudo = false): Forma[] {
  return items.filter(i => i.so !== 'cad').map(i => {
    const o = { fora: !tudo && i.layer === 'TABELA', cor: i.color ? '#' + i.color.replace('#', '') : Cad.THEME[i.layer] ?? naAreia(Cad.aci(layers[i.layer] || 7)) };
    if (i.t === 'text') return { ...o, texto: i.s, x: i.x, y: i.y, h: i.h, rot: i.rot, ha: i.ha, va: i.va, negrito: i.b };
    if (i.t === 'img') return { ...o, x: i.x, y: i.y, lw: i.lw, lh: i.lh };
    if (i.fundo) return { ...o, pts: i.pts, fechada: true, fundo: '#' + i.fundo };
    if (i.t === 'circle' || i.t === 'point') return { ...o, x: i.x, y: i.y, r: i.r || 0.3, i: i.i };
    return { ...o, pts: i.t === 'line' ? [[i.x1!, i.y1!], [i.x2!, i.y2!]] : Geo.flatten(i.pts!, i.bul, i.closed), fechada: i.closed, w: (i.layer === 'PERIMETRO' ? 2.5 : 1) * (tudo ? 0.55 : 1) };
  });
}
type Vista = [number, number, number, number];
const ANCORA = ['start', 'middle', 'end'] as const;

export function Desenho({ itens, vazio, sel = -1, escolher, papel, children }: { children?: ReactNode; papel?: boolean; itens: Forma[] | null; vazio: string; sel?: number; escolher?: (i: number) => void }) {
  const svg = useRef<SVGSVGElement>(null), pega = useRef<[number, number] | null>(null), dedos = useRef(new Map<number, [number, number]>()), pick = useRef(escolher); pick.current = escolher;
  const lim = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const ext = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    itens?.forEach(s => { if (s.fora) return; if (s.pts) s.pts.forEach(p => ext(p[0], p[1])); else ext(s.x!, s.y!); });
    const W = Math.max(x1 - x0, 1e-3), H = Math.max(y1 - y0, 1e-3), pad = Math.max(W, H) * 0.05; return { x0, y0, toda: [-pad, -H - pad, W + 2 * pad, H + 2 * pad] as Vista };
  }, [itens]);
  const chave = [lim.x0, lim.y0, ...lim.toda].join(), [vb, setVb] = useState<Vista>(lim.toda); // só reenquadra quando a extensão muda
  useEffect(() => { para(); setVb(lim.toda); }, [chave]); // eslint-disable-line
  const em = (x: number, y: number): [number, number] => { const p = new DOMPoint(x, y).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return [p.x, p.y]; };
  const zoom = (k: number, c?: [number, number]) => setVb(v => { const q = c ?? [v[0] + v[2] / 2, v[1] + v[3] / 2]; return [q[0] - (q[0] - v[0]) * k, q[1] - (q[1] - v[1]) * k, v[2] * k, v[3] * k]; });
  /** Vai até a vista pedida em passos curtos; mexer no desenho interrompe. */
  const anda = useRef(0), atual = useRef(vb); atual.current = vb; const para = () => cancelAnimationFrame(anda.current); useEffect(() => para, []);
  const ir = (b: Vista) => {
    para(); if (semMovimento()) { setVb(b); return; } const a = atual.current, t0 = performance.now();
    const passo = (t: number) => { const u = Math.min(1, Math.max(0, (t - t0) / 260)), k = 1 - (1 - u) ** 3; setVb(u === 1 ? b : b.map((q, i) => a[i] + (q - a[i]) * k) as Vista); if (u < 1) anda.current = requestAnimationFrame(passo); }; anda.current = requestAnimationFrame(passo);
  };
  const perto = (k: number) => { const v = atual.current; ir([v[0] + v[2] * (1 - k) / 2, v[1] + v[3] * (1 - k) / 2, v[2] * k, v[3] * k]); };
  const tem = !!itens?.length;
  useEffect(() => { const s = svg.current; if (!s) return; const f = (e: WheelEvent) => { e.preventDefault(); para(); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, em(e.clientX, e.clientY)); }; s.addEventListener('wheel', f, { passive: false }); return () => s.removeEventListener('wheel', f); }, [tem]);
  const corpo = useMemo(() => {
    const X = (x: number) => +(x - lim.x0).toFixed(5), Y = (y: number) => +(lim.y0 - y).toFixed(5);
    return itens?.map((s, k) => {
      if (s.fora) return null; // o quadro de vértices sai no DXF e na planta; aqui ele ficaria cortado
      if (s.lw) return <image key={k} href={'data:image/jpeg;base64,' + MARCA.jpg} x={X(s.x!)} y={Y(s.y! + s.lh!)} width={s.lw} height={s.lh} />;
      if (s.fundo) return <polygon key={k} points={s.pts!.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')} fill={s.fundo} stroke="none" />;
      if (s.pts) { const P = s.pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' '), a = { points: P, fill: 'none', stroke: s.cor, strokeWidth: s.w || 1, vectorEffect: 'non-scaling-stroke' as const }; return s.fechada ? <polygon key={k} {...a} /> : <polyline key={k} {...a} />; }
      if (s.texto != null) return <text key={k} transform={`translate(${X(s.x!)} ${Y(s.y!)}) rotate(${-(s.rot || 0)})`} fill={s.cor} fontSize={s.h! * 1.35} fontFamily="Arial, sans-serif" fontWeight={s.negrito ? 700 : undefined} textAnchor={ANCORA[s.ha || 0]} y={s.va === 2 ? s.h! / 2 : s.va === 3 ? s.h : 0}>{s.texto}</text>;
      return s.i != null ? <circle key={k} data-i={s.i} className={s.i === sel ? 'on' : ''} cx={X(s.x!)} cy={Y(s.y!)} r={s.r} fill={s.cor} stroke="transparent" strokeWidth={14} vectorEffect="non-scaling-stroke" pointerEvents="all" style={{ cursor: 'pointer' }} onClick={() => pick.current?.(s.i!)} /> : <circle key={k} cx={X(s.x!)} cy={Y(s.y!)} r={s.r} fill={s.cor} />;
    });
  }, [itens, lim, sel]);
  if (!tem) return <>{children && <div className="barra">{children}</div>}<div className="cad"><p className="empty"><span>{vazio}</span></p></div></>;
  const desce = (e: PointerEvent<SVGSVGElement>) => { para(); dedos.current.set(e.pointerId, [e.clientX, e.clientY]); pega.current = dedos.current.size > 1 ? null : em(e.clientX, e.clientY); if (e.target === e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId); }, solta = (e: PointerEvent<SVGSVGElement>) => { dedos.current.delete(e.pointerId); pega.current = null; };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const eu = dedos.current.get(e.pointerId), outro = eu && [...dedos.current].find(([k]) => k !== e.pointerId)?.[1];
    if (eu && outro) { const d = (p: [number, number]) => Math.hypot(p[0] - outro[0], p[1] - outro[1]), novo: [number, number] = [e.clientX, e.clientY]; const de = em((eu[0] + outro[0]) / 2, (eu[1] + outro[1]) / 2), ate = em((novo[0] + outro[0]) / 2, (novo[1] + outro[1]) / 2); if (d(eu) > 10 && d(novo) > 10) { zoom(d(eu) / d(novo), ate); setVb(v => [v[0] + de[0] - ate[0], v[1] + de[1] - ate[1], v[2], v[3]]); } dedos.current.set(e.pointerId, novo); return; }
    const a = pega.current; if (!a || !e.buttons) return; const p = em(e.clientX, e.clientY); setVb(v => [v[0] - p[0] + a[0], v[1] - p[1] + a[1], v[2], v[3]]); };
  return <><div className="barra">{children}<div className="tools"><button aria-label="Aproximar" onClick={() => perto(1 / 1.4)}>+</button><button aria-label="Afastar" onClick={() => perto(1.4)}>−</button><button onClick={() => ir(lim.toda)}>Enquadrar</button></div></div>
  <div className={'cad cheio' + (papel ? ' papel' : '')}>
    <svg ref={svg} role="img" aria-label="Desenho do perímetro" viewBox={vb.join(' ')} onPointerDown={desce} onPointerMove={move} onPointerUp={solta} onPointerCancel={solta}>{corpo}</svg>
  </div></>;
}

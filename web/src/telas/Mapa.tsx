/* Mapa de fundo: desligado até o usuário ligar. */
import { useEffect, useRef, useState } from 'react';
import type { Map as LMap } from 'leaflet';
import type { Zona } from '../lib/zonas';
export interface DadosMapa { linhas: { pts: [number, number][]; fechada: boolean }[]; pontos?: { lat: number; lon: number; nome: string }[]; zonas?: Zona[]; /** Identificação no centro do imóvel. */ rotulo?: { lat: number; lon: number; linhas: string[]; /** Os mesmos dados em menos linhas, para lote estreito. */ juntas: string[] } }

export type QualMapa = '' | 'google' | 'osm';
const CHAVE = 'geo-reurb-mapa';
export const mapaGuardado = (): QualMapa => { try { const m = localStorage.getItem(CHAVE); return m === 'google' || m === 'osm' ? m : ''; } catch { return ''; } };
export const guardarMapa = (m: QualMapa) => { try { if (m) localStorage.setItem(CHAVE, m); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: vale só para esta visita */ } };

/** Até onde o Google aproxima sem trocar a escala pedida: 20 foi medido em vários pontos do município; fora dele, um limite mais folgado. */
const tetoGoogle = (la: number, lo: number) => (la > -12.75 && la < -12.25 && lo > -38.45 && lo < -37.85 ? 20 : 18);
const area = (q: number[][]) => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
/** Google Maps parado no lugar, com o contorno desenhado por cima. O endereço incorporado não aceita desenho, então a posição e a aproximação ficam por conta do site. */
function Google({ d }: { d: DadosMapa }) {
  const box = useRef<HTMLDivElement>(null), [tam, setTam] = useState<[number, number] | null>(null), [mais, setMais] = useState(0), [solto, setSolto] = useState(false);
  useEffect(() => { const e = box.current; if (!e) return; const f = () => setTam([e.clientWidth, e.clientHeight]), o = new ResizeObserver(f); f(); o.observe(e); return () => o.disconnect(); }, []);
  const mx = (lo: number) => (lo + 180) / 360 * 256, my = (la: number) => { const s = Math.sin(la * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256; }; // Mercator na aproximação zero
  const P = d.linhas.flatMap(l => l.pts), la = P.map(p => p[0]), lo = P.map(p => p[1]), cla = +((Math.min(...la) + Math.max(...la)) / 2).toFixed(7), clo = +((Math.min(...lo) + Math.max(...lo)) / 2).toFixed(7);
  const larg = mx(Math.max(...lo)) - mx(Math.min(...lo)), alt = my(Math.min(...la)) - my(Math.max(...la)), teto = tetoGoogle(cla, clo);
  const base = tam ? Math.max(3, Math.min(teto, Math.floor(Math.log2(Math.min((tam[0] - 70) / Math.max(larg, 1e-9), (tam[1] - 90) / Math.max(alt, 1e-9)))))) : 0, z = Math.max(3, Math.min(teto, base + mais)), k = 2 ** z, X = (g: number) => +((mx(g) - mx(clo)) * k).toFixed(2), Y = (g: number) => +((my(g) - my(cla)) * k).toFixed(2);
  const grande = Math.max(larg, alt) * k > 90, r = d.rotulo, meio = r && [X(r.lon), Y(r.lat)];
  /* identificação dentro do perímetro: em lote estreito, o texto gira com o lado maior e diminui até caber */
  const placa = (() => {
    if (!r?.linhas.length || !grande) return null; const Q = d.linhas[0].pts.map(p => [X(p[1]), Y(p[0])]); let giro = 0, m = 0; Q.forEach((a, i) => { const b = Q[(i + 1) % Q.length], h = Math.hypot(b[0] - a[0], b[1] - a[1]); if (h > m) { m = h; giro = Math.atan2(b[1] - a[1], b[0] - a[0]); } });
    if (giro > Math.PI / 2 + 0.001) giro -= Math.PI; else if (giro < -Math.PI / 2 + 0.001) giro += Math.PI;
    const op = [0, giro].flatMap(g => { const u = Q.map(q => q[0] * Math.cos(g) + q[1] * Math.sin(g)), v = Q.map(q => q[1] * Math.cos(g) - q[0] * Math.sin(g)), cheio = g ? 0.94 : area(Q) / Math.max(1, (Math.max(...u) - Math.min(...u)) * (Math.max(...v) - Math.min(...v))), w = (Math.max(...u) - Math.min(...u)) * cheio, h = (Math.max(...v) - Math.min(...v)) * cheio; return [r.juntas, r.linhas].filter(l => l.length).map(l => ({ g, l, t: Math.min(10, w * 0.84 / (Math.max(...l.map(s => s.length)) * 0.57), h * 0.75 / (l.length * 1.15)) })); });
    const o = op.reduce((a, b) => (b.t > a.t + 0.5 ? b : a)); return { ...o, t: Math.max(7, o.t) };
  })();
  return <>
    <div className="leaf google" ref={box}>
      {tam && <iframe key={String(solto)} title="Google Maps" className={solto ? '' : 'parado'} tabIndex={solto ? 0 : -1} src={'https://www.google.com/maps?ll=' + cla + ',' + clo + '&z=' + z + '&t=k&hl=pt-BR&output=embed'} referrerPolicy="no-referrer" allowFullScreen />}
      {tam && !solto && <svg role="img" aria-label={'Contorno do imóvel sobre o Google Maps' + (r?.linhas.length ? ': ' + r.linhas.join(', ') : '')}>
        {d.linhas.map((l, i) => <path key={i} className="contorno" d={'M' + l.pts.map(p => X(p[1]) + ' ' + Y(p[0])).join('L') + (l.fechada ? 'Z' : '')} />)}
        {(d.pontos?.length ?? 0) <= 60 && d.pontos?.map((p, i) => { const x = X(p.lon), y = Y(p.lat), dx = x - (meio?.[0] ?? 0), dy = y - (meio?.[1] ?? 0), h = Math.hypot(dx, dy) || 1; return <g key={i}><circle cx={x} cy={y} r={3} />{grande && <text className="vertice" x={x + dx / h * 14} y={y + dy / h * 14}>{p.nome}</text>}</g>; })}
        {placa && meio && <g className="nome" fontSize={placa.t} transform={'translate(' + meio + ') rotate(' + placa.g * 180 / Math.PI + ')'}>{placa.l.map((t, i) => <text key={i} y={(i - (placa.l.length - 1) / 2) * placa.t * 1.15}>{t}</text>)}</g>}
      </svg>}
      {!solto && <div className="aproximar"><button aria-label="Aproximar o mapa" title="Aproximar" disabled={z >= teto} onClick={() => setMais(z + 1 - base)}>+</button><button aria-label="Afastar o mapa" title="Afastar" disabled={z <= 3} onClick={() => setMais(z - 1 - base)}>−</button></div>}
    </div>
    <p className="hint">{solto ? 'Mapa livre: arraste e aproxime à vontade. O contorno volta ao fixar o mapa.' : 'Contorno do imóvel sobre a imagem do Google. A imagem tem erro próprio de posição; use para localizar, não para medir divisas.'} <button className="link" onClick={() => { setSolto(!solto); setMais(0); }}>{solto ? 'Fixar com o contorno' : 'Mover livremente'}</button></p>
  </>;
}

export function Mapa({ dados, qual, ligar, visivel, escolher }: { dados: DadosMapa | null; qual: QualMapa; ligar: (m: QualMapa) => void; visivel: boolean; escolher?: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null), pick = useRef(escolher), [falha, setFalha] = useState(''); pick.current = escolher;
  const chave = dados ? JSON.stringify([dados.linhas, dados.pontos, dados.zonas?.map(z => z.area + z.zona + z.m2), dados.rotulo]) : ''; // só refaz o mapa quando as posições mudam
  useEffect(() => {
    if (!dados?.linhas.length || qual !== 'osm' || !visivel || !box.current) return; let m: LMap | null = null, vivo = true;
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
      if (!vivo || !box.current) return; const L = mod.default ?? mod;
      m = L.map(box.current); m.fitBounds(L.latLngBounds(dados.linhas.flatMap(p => p.pts)), { padding: [20, 20], maxZoom: 19 }); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 22, attribution: '© OpenStreetMap' }).addTo(m);
      dados.zonas?.forEach(z => { const t = document.createElement('span'); t.textContent = z.zona + ' (' + z.area + ')'; L.polygon(z.aneis.map(a => a.map(([lo, la]): [number, number] => [la, lo])), { color: '#8a4b22', weight: 2, dashArray: '6 5', fillOpacity: 0.06 }).bindTooltip(t, { sticky: true }).addTo(m!); });
      const st = { color: '#1f5a36', weight: 3, fillOpacity: 0.15 }; dados.linhas.forEach(p => (p.fechada ? L.polygon(p.pts, st) : L.polyline(p.pts, st)).addTo(m!));
      dados.pontos?.forEach((k, i) => { const t = document.createElement('span'); t.textContent = k.nome; L.circleMarker([k.lat, k.lon], { radius: 5, color: '#a13a1c', fillOpacity: 1 }).bindTooltip(t).on('click', () => pick.current?.(i)).addTo(m!); });
      if (dados.rotulo?.linhas.length) { const t = document.createElement('div'); dados.rotulo.linhas.forEach(q => { const e = document.createElement('div'); e.textContent = q; t.append(e); }); L.tooltip({ permanent: true, direction: 'center', className: 'placa', interactive: false }).setLatLng([dados.rotulo.lat, dados.rotulo.lon]).setContent(t).addTo(m); }
    }).catch(e => setFalha('O mapa não carregou: ' + (e?.message || e)));
    return () => { vivo = false; m?.remove(); };
  }, [chave, qual, visivel]); // eslint-disable-line
  if (!dados?.linhas.length) return null;
  return <div className="map"><div className="barra"><div className="seg" role="group" aria-label="Mapa"><button aria-pressed={qual === 'google'} onClick={() => ligar('google')}>Google Maps</button><button aria-pressed={qual === 'osm'} onClick={() => ligar('osm')}>Mapa com o perímetro</button></div>{qual && <div className="tools"><button onClick={() => ligar('')}>Desligar mapa</button></div>}</div>
    {!qual ? <p className="hint">Escolha um mapa para ver o local. O serviço escolhido (Google ou OpenStreetMap) fica sabendo a posição consultada e o seu IP. O documento e os dados pessoais não são enviados.</p>
    : qual === 'google' ? visivel && <Google key={chave} d={dados} />
    : falha ? <p className="status error">{falha}</p> : <div className="leaf" ref={box} />}</div>;
}

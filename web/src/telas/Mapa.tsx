/* Mapa de fundo: desligado até o usuário ligar. */
import { useEffect, useRef, useState } from 'react';
import type { Map as LMap } from 'leaflet';
import type { Zona } from '../lib/zonas';
export interface DadosMapa { linhas: { pts: [number, number][]; fechada: boolean }[]; pontos?: { lat: number; lon: number; nome: string }[]; zonas?: Zona[] }

export type QualMapa = '' | 'google' | 'osm';
const CHAVE = 'geo-reurb-mapa';
export const mapaGuardado = (): QualMapa => { try { const m = localStorage.getItem(CHAVE); return m === 'google' || m === 'osm' ? m : ''; } catch { return ''; } };
export const guardarMapa = (m: QualMapa) => { try { if (m) localStorage.setItem(CHAVE, m); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: vale só para esta visita */ } };

/** Google Maps no centro do perímetro. O endereço incorporado não aceita desenhar o contorno. */
function google(d: DadosMapa) {
  const p = d.linhas.flatMap(l => l.pts), la = p.map(q => q[0]), lo = p.map(q => q[1]), [a, b, c, e] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)], z = Math.max(3, Math.min(19, Math.floor(Math.log2(360 * 300 / 256 / Math.max(b - a, e - c, 1e-6)))));
  return 'https://www.google.com/maps?q=' + ((a + b) / 2).toFixed(6) + ',' + ((c + e) / 2).toFixed(6) + '&z=' + z + '&t=k&hl=pt-BR&output=embed';
}

export function Mapa({ dados, qual, ligar, visivel, escolher }: { dados: DadosMapa | null; qual: QualMapa; ligar: (m: QualMapa) => void; visivel: boolean; escolher?: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null), pick = useRef(escolher), [falha, setFalha] = useState(''); pick.current = escolher;
  const chave = dados ? JSON.stringify([dados.linhas, dados.pontos, dados.zonas?.map(z => z.area + z.zona + z.m2)]) : ''; // só refaz o mapa quando as posições mudam
  useEffect(() => {
    if (!dados?.linhas.length || qual !== 'osm' || !visivel || !box.current) return; let m: LMap | null = null, vivo = true;
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
      if (!vivo || !box.current) return; const L = mod.default ?? mod;
      m = L.map(box.current); m.fitBounds(L.latLngBounds(dados.linhas.flatMap(p => p.pts)), { padding: [20, 20], maxZoom: 19 }); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 22, attribution: '© OpenStreetMap' }).addTo(m);
      dados.zonas?.forEach(z => { const t = document.createElement('span'); t.textContent = z.zona + ' (' + z.area + ')'; L.polygon(z.aneis.map(a => a.map(([lo, la]): [number, number] => [la, lo])), { color: '#8a4b22', weight: 2, dashArray: '6 5', fillOpacity: 0.06 }).bindTooltip(t, { sticky: true }).addTo(m!); });
      const st = { color: '#1f5a36', weight: 3, fillOpacity: 0.15 }; dados.linhas.forEach(p => (p.fechada ? L.polygon(p.pts, st) : L.polyline(p.pts, st)).addTo(m!));
      dados.pontos?.forEach((k, i) => { const t = document.createElement('span'); t.textContent = k.nome; L.circleMarker([k.lat, k.lon], { radius: 5, color: '#a13a1c', fillOpacity: 1 }).bindTooltip(t).on('click', () => pick.current?.(i)).addTo(m!); });
    }).catch(e => setFalha('O mapa não carregou: ' + (e?.message || e)));
    return () => { vivo = false; m?.remove(); };
  }, [chave, qual, visivel]); // eslint-disable-line
  if (!dados?.linhas.length) return null;
  return <div className="map"><div className="barra"><div className="seg" role="group" aria-label="Mapa"><button aria-pressed={qual === 'google'} onClick={() => ligar('google')}>Google Maps</button><button aria-pressed={qual === 'osm'} onClick={() => ligar('osm')}>Mapa com o perímetro</button></div>{qual && <div className="tools"><button onClick={() => ligar('')}>Desligar mapa</button></div>}</div>
    {!qual ? <p className="hint">Escolha um mapa para ver o local. O serviço escolhido (Google ou OpenStreetMap) fica sabendo a posição consultada e o seu IP. O documento e os dados pessoais não são enviados.</p>
    : qual === 'google' ? visivel && <><iframe className="leaf" title="Google Maps" src={google(dados)} loading="lazy" referrerPolicy="no-referrer" allowFullScreen /><p className="hint">O pino marca o centro. O contorno aparece em "Mapa com o perímetro".</p></>
    : falha ? <p className="status error">{falha}</p> : <div className="leaf" ref={box} />}</div>;
}

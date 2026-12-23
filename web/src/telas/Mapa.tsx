/* Mapa de fundo: desligado até o usuário ligar. */
import { useEffect, useRef, useState } from 'react';
import type { Map as LMap } from 'leaflet';
import type { Zona } from '../lib/zonas';
export interface DadosMapa { linhas: { pts: [number, number][]; fechada: boolean }[]; pontos?: { lat: number; lon: number; nome: string }[]; zonas?: Zona[] }

export function Mapa({ dados, ligado, ligar, visivel, escolher }: { dados: DadosMapa | null; ligado: boolean; ligar: () => void; visivel: boolean; escolher?: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null), pick = useRef(escolher), [falha, setFalha] = useState(''); pick.current = escolher;
  const chave = dados ? JSON.stringify([dados.linhas, dados.pontos, dados.zonas?.map(z => z.area + z.zona + z.m2)]) : ''; // só refaz o mapa quando as posições mudam
  useEffect(() => {
    if (!dados?.linhas.length || !ligado || !visivel || !box.current) return; let m: LMap | null = null, vivo = true;
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([mod]) => {
      if (!vivo || !box.current) return; const L = mod.default ?? mod;
      m = L.map(box.current); m.fitBounds(L.latLngBounds(dados.linhas.flatMap(p => p.pts)), { padding: [20, 20], maxZoom: 19 }); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 22, attribution: '© OpenStreetMap' }).addTo(m);
      dados.zonas?.forEach(z => { const t = document.createElement('span'); t.textContent = z.zona + ' (' + z.area + ')'; L.polygon(z.aneis.map(a => a.map(([lo, la]): [number, number] => [la, lo])), { color: '#8a4b22', weight: 2, dashArray: '6 5', fillOpacity: 0.06 }).bindTooltip(t, { sticky: true }).addTo(m!); });
      const st = { color: '#1f5a36', weight: 3, fillOpacity: 0.15 }; dados.linhas.forEach(p => (p.fechada ? L.polygon(p.pts, st) : L.polyline(p.pts, st)).addTo(m!));
      dados.pontos?.forEach((k, i) => { const t = document.createElement('span'); t.textContent = k.nome; L.circleMarker([k.lat, k.lon], { radius: 5, color: '#a13a1c', fillOpacity: 1 }).bindTooltip(t).on('click', () => pick.current?.(i)).addTo(m!); });
    }).catch(e => setFalha('O mapa não carregou: ' + (e?.message || e)));
    return () => { vivo = false; m?.remove(); };
  }, [chave, ligado, visivel]); // eslint-disable-line
  if (!dados?.linhas.length) return null;
  return <div className="map">{!ligado
    ? <><p className="hint">O mapa de fundo vem do OpenStreetMap. Ao ligar, esse serviço fica sabendo a região consultada. O documento e os dados pessoais não são enviados.</p><button onClick={ligar}>Ligar mapa de fundo</button></>
    : falha ? <p className="status error">{falha}</p> : <div className="leaf" ref={box} />}</div>;
}

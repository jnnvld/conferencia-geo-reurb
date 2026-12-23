// KML do zoneamento (Prefeitura, Lei 935/2023) -> lista compacta de zonas, sem os polígonos repetidos do arquivo original.
import fs from 'node:fs';
import path from 'node:path';

export function lerZonas(pasta) {
  const out = [];
  for (const [arq, area] of [['sede.kml', 'Sede'], ['orla.kml', 'Orla']]) {
    const t = fs.readFileSync(path.join(pasta, arq), 'utf8'), vistos = new Set();
    for (const [, p] of t.matchAll(/<Placemark[^>]*>([\s\S]*?)<\/Placemark>/g)) {
      const campo = k => (new RegExp('<SimpleData name="' + k + '">([^<]*)<').exec(p)?.[1] ?? '').replace(/\s+/g, ' ').trim();
      const aneis = [...p.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/g)].map(m => m[1].trim().split(/\s+/).map(c => c.split(',').slice(0, 2).map(x => +Number(x).toFixed(7))));
      const chave = JSON.stringify(aneis); if (vistos.has(chave)) continue; vistos.add(chave);
      const zona = campo('Zona') || campo('ZONAS'); if (!zona || !aneis.length || aneis.flat(2).some(x => !isFinite(x))) throw new Error('Zona inválida em ' + arq);
      out.push({ zona, nome: campo('ZONAS_1'), area, m2: Number(campo('Shape_Area')), aneis });
    }
  }
  return out;
}

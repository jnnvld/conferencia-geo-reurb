import { beforeAll, expect, test } from 'vitest';
import fs from 'node:fs';
import { Geo } from '../src/motor/geo.js';
import { Sample } from '../src/motor/amostra.js';
import { montarPlanta } from '../src/motor/planta.js';
import { localizar, usarEnderecos } from '../src/lib/endereco';
import type { Crs, Vertice } from '../src/motor/tipos';

const C: Crs = { datum: 'SIRGAS2000', zone: 24, south: true }, base = JSON.parse(fs.readFileSync('../dados/enderecos/enderecos.json', 'utf8'));
const quadra = (lat: number, lon: number, m = 10) => { const c = (Geo as unknown as { toUTM(a: number, b: number, c: Crs): { e: number; n: number } }).toUTM(lat, lon, C); return [[0, 0], [m, 0], [m, m], [0, m]].map(([x, y], i) => ({ name: 'V' + i, e: c.e + x - m / 2, n: c.n + y - m / 2, conf: '' })) as Vertice[]; };
const ponto = (local: string) => { const r = base.ruas.filter((q: number[]) => base.locais[q[1]] === local).sort((a: number[][], b: number[][]) => b[4].length - a[4].length)[0]; return { rua: r[0] as string, lat: r[4][0] / 1e5, lon: r[4][1] / 1e5 }; };
beforeAll(() => usarEnderecos(base));

for (const local of ['Açuzinho', 'Praia do Forte', 'Imbassaí', 'Centro', 'Amado Bahia']) test('Endereço em ' + local, () => {
  const p = ponto(local), e = localizar(quadra(p.lat, p.lon), C)!; expect(e.dist).toBe(0); expect(e.local).toBe(local); expect([e.rua, ...e.outras]).toContain(p.rua); expect(e.cep).toMatch(/^4828\d-\d{3}$/); expect(e.texto).toContain('Mata de São João - BA, CEP ' + e.cep);
});
test('Endereço: fora do município, sem sistema e coordenadas locais', () => {
  expect(localizar(quadra(-12.97, -38.5), C)!.fora).toBe(true); expect(localizar(Sample.LOTE as Vertice[], { datum: 'LOCAL', zone: 0, south: true } as Crs)).toBeNull(); expect(localizar([], C)).toBeNull();
});
test('Endereço: longe de rua cadastrada não inventa a rua', () => { let longe = 0; for (let i = 0; i < 40; i++) { const e = localizar(quadra(-12.45 - i * 0.003, -38.15 - i * 0.004), C)!; if (e.fora) continue; if (e.dist > 100) { longe++; expect(e.rua).toBe(''); expect(e.local || e.distrito).not.toBe(''); } } expect(longe).toBeGreaterThan(3); });
test('Cadastro sem dados pessoais: só rua, localidade, distrito, CEP e pontos', () => { expect(Object.keys(base).sort()).toEqual(['ceps', 'distritos', 'fonte', 'locais', 'ruas']); base.ruas.forEach((r: unknown[]) => expect(r.length).toBe(5)); });
for (const folha of ['A4', 'A3']) test('Planta ' + folha + ' com endereço comprido no carimbo', () => {
  const v = Sample.LOTE as Vertice[], k = Geo.verify(v, C, 'plano', { dist: 0.01, az: null }), p = montarPlanta(v, C, { folha, title: 'LOTE EXEMPLO', grid: 'cross', area: k.area, perimeter: k.perimeter, rows: k.rows, mode: 'plano', origin: 'identificado no documento e confirmado pelo usuário', who: 'T', date: '25/12/2026', dados: { imovel: 'Lote 03 da Quadra B, Loteamento Exemplo', endereco: 'Travessa Primeira da Rua Direta de Açu da Torre, Açuzinho, distrito de Açu da Torre, Mata de São João - BA, CEP 48280-000', matricula: '1', municipio: 'M', responsavel: 'R', art: 'A' } } as never);
  const t = p.items.filter(i => i.t === 'text').map(i => i.s); expect(t).toContain('Endereço'); expect(t.some(s => s!.includes('48280-000'))).toBe(true);
});

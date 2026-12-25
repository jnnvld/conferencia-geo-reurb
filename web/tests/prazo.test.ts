import { expect, test } from 'vitest';
import { expira } from '../src/lib/historico';
const d = (a: number, m: number, x: number) => new Date(a, m - 1, x, 12), e = (u: Date, agora: Date) => { const r = expira(u.toISOString(), agora); return [r.data.toLocaleDateString('pt-BR'), r.dias]; };
test('prazo de seis meses a partir do último uso', () => {
  expect(e(d(2026, 12, 25), d(2026, 12, 25))).toEqual(['25/06/2027', 182]);
  expect(e(d(2026, 12, 25), d(2027, 6, 24))).toEqual(['25/06/2027', 1]);
  expect(e(d(2026, 12, 25), d(2027, 6, 25))[1]).toBe(0);
  expect(e(d(2026, 8, 31), d(2026, 9, 1))[0]).toBe('28/02/2027'); // mês mais curto
});

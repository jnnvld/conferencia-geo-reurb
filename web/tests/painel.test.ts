import { expect, test } from 'vitest';
import { expira } from '../src/lib/historico';
import { consulta, corte, quandoCurto, vale, type Resumo } from '../src/lib/painel';
const h = new Date(2026, 11, 25, 12), c = (o: Partial<Resumo>): Resumo => ({ id: 'a', tipo: 'conferencia', arquivo: 'a.pdf', titulo: '', matricula: '', imovel: '', area: null, situacao: 'Conferida', criado_em: h.toISOString(), atualizado_em: h.toISOString(), ...o });
test('contagens da tela inicial', () => {
  expect(vale('mes', c({}), h)).toBe(true); expect(vale('mes', c({ criado_em: new Date(2026, 10, 30, 23).toISOString() }), h)).toBe(false);
  expect(vale('mes', c({ situacao: 'Falta revisar' }), h)).toBe(false); expect(vale('mes', c({ tipo: 'conversao', situacao: 'Convertida' }), h)).toBe(false);
  expect(vale('revisar', c({ situacao: 'Falta revisar' }), h)).toBe(true); expect(vale('inconsistencia', c({ situacao: 'Como está, com inconsistências' }), h)).toBe(true); expect(vale('inconsistencia', c({ situacao: 'Como está' }), h)).toBe(false);
});
test('perto de expirar combina com a data do reloginho', () => {
  for (let d = 100; d < 185; d++) { const u = new Date(2026, 11, 25 - d, 9).toISOString(), { dias } = expira(u, h); if (Math.abs(dias - 30) > 2) expect(vale('expirar', c({ atualizado_em: u }), h)).toBe(dias <= 30); }
  expect(consulta('expirar', h)).toBe('&atualizado_em=lt.' + corte(h).toISOString()); expect(decodeURIComponent(consulta('inconsistencia'))).toBe('&situacao=in.("Com inconsistências","Como está, com inconsistências")');
});
test('data curta', () => { expect(quandoCurto(new Date(2026, 11, 25, 9, 5).toISOString(), h)).toBe('hoje, 09:05'); expect(quandoCurto(new Date(2026, 11, 24, 23, 59).toISOString(), h)).toBe('ontem, 23:59'); expect(quandoCurto(new Date(2026, 11, 20).toISOString(), h)).toBe('20/12'); });

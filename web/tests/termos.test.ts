import { expect, test } from 'vitest';
import { ACEITE_DESDE, aceiteVale, maiorAceite, VERSAO_TERMOS } from '../src/lib/termos';
test('aceite anterior continua valendo quando a mudança é pequena', () => {
  expect(aceiteVale(VERSAO_TERMOS)).toBe(true); expect(aceiteVale(ACEITE_DESDE)).toBe(true); expect(aceiteVale('1.10')).toBe(true);
  for (const v of ['1.3', '0.9', '', undefined, 'x']) expect(aceiteVale(v)).toBe(false);
  expect(maiorAceite(['versão 1.1', 'versão 1.10', 'versão 1.4'])).toBe('1.10'); expect(maiorAceite(['versão 1.2'])).toBeUndefined();
});

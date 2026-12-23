import { Geo } from '../motor/geo.js';
const ARQ: Record<string, string> = { SAD69: 'SAD69_003.GSB', SAD6996: 'SAD96_003.GSB', CORREGO: 'CA7072_003.GSB', CORREGO61: 'CA61_003.GSB' };
const pedidas: Record<string, Promise<boolean>> = {};
/** Carrega a grade oficial do IBGE hospedada com o site; devolve true quando ela está valendo. */
export function garantirGrade(datum: string): Promise<boolean> {
  if (!ARQ[datum] || Geo.GRIDS[datum]) return Promise.resolve(false);
  return pedidas[datum] ??= fetch('grades/' + ARQ[datum]).then(async r => { if (!r.ok) return false; const g = Geo.readNTv2(await r.arrayBuffer()); Geo.GRIDS[datum] ??= g; return true; }).catch(() => false);
}

import type { Avaliacao, Crs, Leitura, Poligono, Revisao } from './tipos';
export const Conf: {
  NOTICE: string; newReview(): Revisao; crsOrigin(p: Leitura, c: Crs): string; csv(r: unknown[][]): string;
  evaluate(p: Poligono, c: Crs, l: Leitura, o: { mode: string; tol: { dist: number; az: number | null } }): Avaliacao;
};

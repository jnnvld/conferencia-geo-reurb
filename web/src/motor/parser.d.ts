import type { Leitura } from './tipos';
export const Parser: { parse(t: string): Leitura; parseGrau(s: string): number | null; coluna(s: string): string | null; crsDe(t: string): { datum: string | null; zone: number | null; south: boolean }; parseNum(s: string, hint: 'dist' | 'coord', comma: boolean): number; parseAngle(s: string): number | null };

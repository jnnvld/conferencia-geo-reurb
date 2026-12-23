import type { Leitura } from './tipos';
export const Parser: { parse(t: string): Leitura; parseNum(s: string, hint: 'dist' | 'coord', comma: boolean): number; parseAngle(s: string): number | null };

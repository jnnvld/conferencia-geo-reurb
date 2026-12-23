import type { Crs, Vertice } from './tipos';
export const Geo: {
  DATUMS: Record<string, { label: string }>; GRIDS: Record<string, unknown>;
  readNTv2(b: ArrayBuffer): unknown; transformKind(d: string): 'exato' | 'grade' | 'parametros' | 'sem-grade';
  epsg(c: Crs): number | null; crsFromEpsg(n: number): (Crs & { geographic?: boolean }) | null; inMata(p: { lat: number; lon: number }): boolean;
  match(a: { e: number; n: number }[], b: { e: number; n: number }[], tol: number): { pairs: { j: number; d: number }[]; start: number; reversed: boolean; equal: boolean };
  centralMeridian(z: number): number; zoneFromLon(l: number): number; isLocal(c: Crs): boolean; isReady(c: Crs): boolean;
  toWGS84(e: number, n: number, c: Crs): { lat: number; lon: number }; reproject(e: number, n: number, a: Crs, b: Crs): { e: number; n: number };
  recomputeDerived(v: Vertice[]): void; applyGeographic(v: Vertice[], c: Crs): void;
  dms(a: number, dec?: number): string; fmt(x: number | null | undefined, dec: number): string; describe(c: Crs): string;
};

import type { Cena, Crs, FormaCad, Lado, Vertice } from './tipos';
export interface OpcoesCena { scale?: number | null; gridStep?: number | null; grid?: string; geoGrid?: boolean; labels?: boolean; /** Azimute escrito junto de cada lado; o raio das curvas sai sempre. */ azimutes?: boolean; conf?: boolean; table?: boolean; title: string; area: number; perimeter: number; mode: string; rows: Lado[]; origin: string; /** Identificação do imóvel, um dado por item; o desenho escolhe as linhas. */ centro?: string[] }
export const Cad: {
  THEME: Record<string, string>; aci(c: number | string): string; bbox(p: { e: number; n: number }[]): { x0: number; x1: number; y0: number; y1: number };
  centro(v: { e: number; n: number }[]): { e: number; n: number };
  buildScene(v: Vertice[], c: Crs, o: OpcoesCena): Cena; writeDXF(s: Pick<Cena, 'items' | 'layers'>, c: Crs): Uint8Array<ArrayBuffer>; checkDXF(b: Uint8Array, v: Vertice[]): number;
  readDXF(b: ArrayBuffer, o?: { dev?: number }): { shapes: FormaCad[]; skipped: Record<string, number>; crs: Crs | null };
  joinLines(s: FormaCad[], tol: number): { shapes: FormaCad[]; joined: number; maxGap: number };
  curvas(v: [number, number, number][], fechada: boolean): [number, number][];
  readKML(t: string): FormaCad[]; furosDe(l: FormaCad[], s: FormaCad): FormaCad[]; shapesToScene(s: FormaCad[]): Cena; projetar(s: FormaCad[], de: { datum: string; zone?: number; south?: boolean; geo?: boolean }, para: Crs): FormaCad[]; kmlToScene(s: FormaCad[], c: Crs): Cena;
  kmlFromVertices(v: Vertice[], c: Crs, o: { title: string; area: number; perimeter: number; origin: string; placa?: { nome: string; linhas: string[] } | null }): string; kmlFromShapes(s: FormaCad[], c: Crs, o: { title: string; fill: boolean }): string;
};

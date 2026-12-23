export interface Crs { datum: string; zone: number; south: boolean }
export interface Vertice { name: string; e: number; n: number; lat?: number | null; lon?: number | null; h?: number | null; az: number | null; dist: number | null; conf: string; derived?: boolean; autoName?: boolean; pos?: [number, number] | null; read?: Partial<Vertice> }
export interface Poligono { vertices: Vertice[]; area: number | null; areaRes?: number | null; perimeter: number | null }
export interface Correcao { when: string; who: string; vertex: string; field: string; read: string; value: string; source: string }
export interface Revisao { table: boolean; crs: boolean; who: string; log: Correcao[] }
export interface Leitura { polygons: Poligono[]; crs: Crs & { evidence: { datum?: string; zone?: string }; notes: string[] }; notes: string[]; noCoords: boolean; geographic: boolean; north: string | null; counts: { pairs: number; legs: number }; review: Revisao }
export interface Lado { az: number; dist: number; dDist: number | null; status: 'ok' | 'fail' | 'none' }
export interface Calculo { rows: Lado[]; area: number; perimeter: number; mode: 'plano' | 'sgl'; tolDist: number; tolArea: number; tolPer: number; terrain?: boolean }
export type Ajuste = { type: 'coord'; i: number; e: number; n: number; label: string } | { type: 'swap'; label: string };
export interface Achado { what: string; basis: string; sev: 'Impeditiva' | 'Saneável' | 'Formal' | 'Verificar'; action: string; info?: boolean; fix?: Ajuste; at?: number }
export interface Avaliacao { check: Calculo | null; findings: Achado[]; blocked: boolean; topo: { clockwise: boolean } | null }
export interface Item { t: 'line' | 'poly' | 'text' | 'circle' | 'point'; layer: string; color?: string; w?: number; pts?: [number, number][]; closed?: boolean; x1?: number; y1?: number; x2?: number; y2?: number; x?: number; y?: number; r?: number; i?: number; s?: string; h?: number; rot?: number; ha?: number; va?: number }
export interface Cena { items: Item[]; scale: number; step: number; omitted: number; layers: Record<string, number | string> }
export interface Folha { w: number; h: number; items: Item[]; ox: number; oy: number; m: number }
export interface FormaCad { kind: 'path' | 'point' | 'text'; layer: string; name: string; pts: [number, number][]; closed?: boolean; color?: string }

import type { OpcoesCena } from './cad';
import type { Cena, Crs, Folha, Vertice } from './tipos';
export interface DadosPlanta { imovel: string; endereco?: string; matricula: string; lote?: string; quadra?: string; proprietario?: string; /** A pessoa já alterou a identificação. */ editado?: boolean; municipio: string; responsavel: string; art: string }
export const FOLHAS: Record<string, [number, number, number]>;
export function montarPlanta(v: Vertice[], c: Crs, o: OpcoesCena & { folha: string; dados: DadosPlanta; who: string; date: string }): Cena & { sheets: Folha[] };

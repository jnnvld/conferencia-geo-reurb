import type { OpcoesCena } from './cad';
import type { Cena, Crs, Folha, Vertice } from './tipos';
export type Origem = 'lido' | 'deduzido' | 'manual' | 'ausente';
export interface Confrontante { lado: string; texto: string; origem?: Origem }
export interface DadosPlanta { imovel: string; endereco?: string; matricula: string; lote?: string; quadra?: string; proprietario?: string; /** A pessoa já alterou a identificação. */ editado?: boolean; /** Do módulo Dados do imóvel. */ logradouro?: string; bairro?: string; cep?: string; confrontantes?: Confrontante[]; /** Confrontações como estão no documento; não vai para o servidor. */ literal?: string; conferido?: { quem: string; em: string; origem: Record<string, Origem> }; municipio: string; responsavel: string; art: string }
export const FOLHAS: Record<string, [number, number, number]>;
export function montarPlanta(v: Vertice[], c: Crs, o: OpcoesCena & { folha: string; dados: DadosPlanta; who: string; date: string }): Cena & { sheets: Folha[] };

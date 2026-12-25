/* Números da tela inicial e filtros do histórico: a mesma regra vale nos dois lugares. */
import { MESES } from './historico';

export interface Resumo { id: string; tipo: 'conferencia' | 'conversao'; arquivo: string; titulo: string; matricula: string; imovel: string; area: number | null; situacao: string; criado_em: string; atualizado_em: string }
export type Filtro = 'mes' | 'revisar' | 'inconsistencia' | 'expirar';
export const FILTROS: Record<Filtro, string> = { mes: 'Conferidos no mês', revisar: 'Falta revisar', inconsistencia: 'Com inconsistências', expirar: 'Perto de expirar' };
const INC = ['Com inconsistências', 'Como está, com inconsistências'], FALTA = 'Falta revisar';
const mes = (h: Date) => new Date(h.getFullYear(), h.getMonth(), 1);
/** Quem foi usado antes deste momento sai do histórico em até 30 dias. */
export function corte(h: Date) { const d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + 31), dia = d.getDate(); d.setMonth(d.getMonth() - MESES); if (d.getDate() !== dia) d.setDate(0); return d; }
export const vale = (f: Filtro, c: Resumo, h = new Date()) => f === 'mes' ? c.tipo === 'conferencia' && c.situacao !== FALTA && new Date(c.criado_em) >= mes(h) : f === 'revisar' ? c.situacao === FALTA : f === 'inconsistencia' ? INC.includes(c.situacao) : new Date(c.atualizado_em) < corte(h);
const q = encodeURIComponent;
/** O mesmo filtro, na forma que o servidor entende. */
export const consulta = (f: Filtro, h = new Date()) => f === 'mes' ? '&tipo=eq.conferencia&situacao=neq.' + q(FALTA) + '&criado_em=gte.' + mes(h).toISOString() : f === 'revisar' ? '&situacao=eq.' + q(FALTA) : f === 'inconsistencia' ? '&situacao=in.' + q('(' + INC.map(x => '"' + x + '"').join(',') + ')') : '&atualizado_em=lt.' + corte(h).toISOString();
export function quandoCurto(s: string, h = new Date()) {
  const d = new Date(s), z = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()), n = Math.round((z(h) - z(d)) / 864e5), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return n === 0 ? 'hoje, ' + hora : n === 1 ? 'ontem, ' + hora : d.toLocaleDateString('pt-BR', d.getFullYear() === h.getFullYear() ? { day: '2-digit', month: '2-digit' } : {});
}

/* Medição da extração contra um gabarito conferido à mão. Valor errado pesa mais que campo vazio.
   Para medir com certidões anonimizadas, guarde os arquivos .json FORA do repositório, no formato de avaliacao/exemplos.json, e rode: AVALIACAO=/caminho/da/pasta npm run avaliar */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { ler, novoDoc } from '../src/lib/documento';
import { analisarDocumento } from '../src/lib/ocorrencias';

interface Caso { nome: string; termo: string; paginas: string[]; esperado: Record<string, string | null>[] }
type Conta = { certo: number; errado: number; vazio: number };
const igual = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();
export function medir(casos: Caso[]) {
  const por: Record<string, Conta> = {}, falhas: string[] = []; let achadas = 0, previstas = 0, sobras = 0;
  casos.forEach(c => {
    const d = novoDoc({ arquivo: c.nome, texto: c.paginas.join('\n') }); let a = 0; d.folhas = c.paginas.map((s, i) => { const z = { f: 0, n: i + 1, total: c.paginas.length, a, b: a + s.length, p: -1 }; a += s.length + 1; return z; }); ler(d);
    const l = analisarDocumento(d, c.termo).ocorrencias; previstas += c.esperado.length; achadas += Math.min(l.length, c.esperado.length); sobras += Math.max(0, l.length - c.esperado.length);
    c.esperado.forEach((e, i) => { const q = l[i]?.indicadores; Object.entries(e).forEach(([k, v]) => { const { confrontantes, ...r } = q ?? {}, x = ({ ...r, ...confrontantes } as Record<string, string | null>)[k] ?? null, n = por[k] ??= { certo: 0, errado: 0, vazio: 0 }; if (x === null ? v === null : v !== null && igual(x, v)) n.certo++; else { if (x === null) n.vazio++; else n.errado++; falhas.push(c.nome + ' #' + (i + 1) + ' ' + k + ': esperado ' + v + ', lido ' + x); } }); });
  });
  return { por, falhas, achadas, previstas, sobras };
}
const pasta = process.env.AVALIACAO, casos: Caso[] = pasta ? fs.readdirSync(pasta).filter(f => f.endsWith('.json')).flatMap(f => JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8'))) : JSON.parse(fs.readFileSync(new URL('../avaliacao/exemplos.json', import.meta.url), 'utf8'));
test('extração contra o gabarito', () => {
  const r = medir(casos); if (pasta || process.env.VER) { console.table(r.por); console.log('Ocorrências achadas: ' + r.achadas + ' de ' + r.previstas + '; a mais: ' + r.sobras + '\n' + r.falhas.join('\n')); }
  if (!pasta) { expect(r.falhas).toEqual([]); expect([r.achadas, r.sobras]).toEqual([r.previstas, 0]); }
});

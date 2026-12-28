/* Indicadores que o site acha sozinho no documento (CPF, área, registros, ônus…) e o texto para copiar com a identificação da certidão. Sem interface.
   Só aponta onde está escrito: achar a palavra "penhora" não quer dizer que ela vale hoje. */
import { recortar, type FolhaLida, type Ocorrencia } from './achar';
import { lerDados, type Doc } from './documento';

const MES = 'janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
/** Com grupo de captura, vale só a parte capturada. */
const REGRAS = {
  matriculas: { t: 'Matrículas', re: /matr[íi]culas?[^\d\n;,]{0,25}(\d{1,3}(?:\.\d{3})+|\d{2,7})(?![\d.]*\d)/gi },
  registros: { t: 'Registros e averbações', re: /(?<![A-Za-zÀ-ú.])(?:R|AV)\s?[.\-–]{1,2}\s?\d{1,3}(?!\d|[.,]\d|\s+(?:DE|de)\b|\s*,)(?:\s?[-–\/]\s?(?:M[-.\s]{0,2})?\d[\d.]*\d)?/g },
  onus: { t: 'Ônus e restrições', re: /\b(?:hipoteca\w*|aliena[çc][ãa]o fiduci[áa]ria|penhora\w*|usufruto\w*|indisponibilidade|servid(?:[ãa]o|[õo]es)|arrest(?:o|ad[oa])|sequestro|inalienabilidade|impenhorabilidade|incomunicabilidade|cau[çc][ãa]o)(?![\wà-ú])/gi },
  pessoas: { t: 'CPF e CNPJ', re: /(?<![\d.])(?:\d{2}\.?\d{3}\.?\d{3}\s?\/\s?\d{4}\s?-\s?\d{2}|\d{3}\.\d{3}\.\d{3}\s?[-–.]\s?\d{2}|\d{9}-\d{2})(?!\d)/g },
  areas: { t: 'Áreas', re: /(?<![\d.,])\d[\d.]*(?:,\d+)?\s?(?:m²|m2(?!\d)|m\?|ha\b|hectares?\b|metros quadrados)/gi },
  valores: { t: 'Valores', re: /R\$\s?\d[\d.]*(?:,\d{2})?/g },
  datas: { t: 'Datas', re: new RegExp('(?<![\\d./])\\d{1,2}[/.]\\d{1,2}[/.](?:19|20)\\d{2}(?!\\d)|(?<!\\d)\\d{1,2}º?\\s+de\\s+(?:' + MES + ')\\s+de\\s+(?:19|20)\\d{2}', 'gi') },
  inscricoes: { t: 'Inscrição municipal', re: /(?:inscri[çc][ãa]o\s+(?:municipal|imobili[áa]ria|cadastral)|IPTU)[^\d\n;]{0,25}(\d[\d.\-\/]{3,}\d)/gi },
  tecnicos: { t: 'ART, RRT, CREA e CAU', re: /\b(?:ART|RRT|TRT|CREA|CAU)\b(?:[-\/\s]?[A-Z]{2}\b)?[^\d\n;,]{0,12}\d[\d.\-\/]{3,}\d/g },
  ceps: { t: 'CEP', re: /(?<![\d.])\d{2}\.?\d{3}-\d{3}(?![\d-])/g },
};
export type Grupo = keyof typeof REGRAS;
export const GRUPOS = Object.fromEntries(Object.entries(REGRAS).map(([k, r]) => [k, r.t])) as Record<Grupo, string>;

/** Dígitos verificadores de CPF e CNPJ: quando não fecham, a leitura (ou o documento) está errada. */
export function documentoOk(s: string): boolean {
  const d = s.replace(/\D/g, ''), dig = (n: number, max: number) => { let p = 2, t = 0; for (let i = n - 1; i >= 0; i--) { t += +d[i] * p; p = p === max ? 2 : p + 1; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
  return !/^(\d)\1*$/.test(d) && (d.length === 11 ? dig(9, 99) === +d[9] && dig(10, 99) === +d[10] : d.length === 14 && dig(12, 9) === +d[12] && dig(13, 9) === +d[13]);
}
export function indicios(texto: string, folhas: FolhaLida[]): { k: Grupo; achados: Ocorrencia[] }[] {
  return (Object.keys(REGRAS) as Grupo[]).map(k => ({ k, achados: [...texto.matchAll(REGRAS[k].re)].map(m => { const v = m[1] ?? m[0], a = m.index + m[0].lastIndexOf(v); return recortar(texto, folhas, a, a + v.length, k === 'pessoas' && !documentoOk(v) ? 'outra' as const : 'igual' as const); }) })).filter(g => g.achados.length);
}

/** Como o documento anexado se identifica: arquivo, matrícula e número da certidão ou do protocolo. Com vários arquivos, cada um tem o seu. */
export function identidades(d: Doc): string[] {
  const F = d.folhas ?? [], um = d.arquivos.length < 2;
  return (d.arquivos.length ? d.arquivos.map(f => f.name) : [d.arquivo]).map((nome, i) => {
    const l = F.filter(z => z.f === i), t = um || !l.length ? d.texto : d.texto.slice(l[0].a, l.at(-1)!.b), mat = (um && d.dados.matricula?.trim()) || lerDados(t).matricula, c = /\b(certid[ãa]o|protocolo)\s*(?:de\s+\S+\s*)?(?:n[º°o.]{1,2}|n[úu]mero|:)\s*:?\s*(\d[\d.\/-]*\d)/i.exec(t);
    return [nome, mat && 'Matrícula ' + mat, c && (/^p/i.test(c[1]) ? 'Protocolo ' : 'Certidão ') + c[2]].filter(Boolean).join(' · ');
  });
}
/** O OCR costuma ler "m²" como "m?". */
const valor = (o: Ocorrencia) => o.meio.replace(/(\d\s?m)\?$/, '$1²');
const pag = (d: Doc, o: Ocorrencia) => d.folhas![o.folha].n, trecho = (o: Ocorrencia) => ('…' + o.antes + o.meio + o.depois + '…').replace(/\s+/g, ' '), aviso = (o: Ocorrencia) => (o.modo === 'igual' ? '' : ' [conferir a leitura]');
export const copiarUm = (d: Doc, ids: string[], rotulo: string, o: Ocorrencia) => (rotulo ? rotulo + ': ' : '') + valor(o) + aviso(o) + '\n' + trecho(o) + '\n' + ids[d.folhas![o.folha].f] + ' · Página ' + pag(d, o);
/** Tudo em um texto só, por documento. "valores": lista cada valor uma vez, com as páginas; senão, os trechos. */
export function copiarTodos(d: Doc, ids: string[], titulo: string, l: Ocorrencia[], valores: boolean): string {
  return ids.map((id, i) => {
    const q = l.filter(o => d.folhas![o.folha].f === i); if (!q.length) return ''; const m = new Map<string, { v: string; p: Set<number> }>();
    q.forEach(o => { const v = valor(o) + aviso(o), k = v.toLowerCase(), x = m.get(k) ?? { v, p: new Set<number>() }; x.p.add(pag(d, o)); m.set(k, x); });
    return id + '\n' + titulo + '\n' + (valores ? [...m.values()].map(x => '- ' + x.v + ' (pág. ' + [...x.p].sort((a, b) => a - b).join(', ') + ')') : [...q].sort((a, b) => a.a - b.a).map(o => '- pág. ' + pag(d, o) + ': ' + trecho(o) + aviso(o))).join('\n');
  }).filter(Boolean).join('\n\n');
}

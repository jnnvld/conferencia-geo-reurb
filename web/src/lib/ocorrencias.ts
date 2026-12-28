/* Leitura filtrada: a pessoa informa um termo ("Alameda das Estrelas", "Lote 12, Quadra C") e só as descrições em que ele aparece viram dados.
   A saída segue o contrato combinado para o módulo (metadata + ocorrencias). Sem interface: a tela só desenha o que sai daqui. */
import type { DadosPlanta } from '../motor/planta.js';
import { achar, termos, type FolhaLida, type Termo } from './achar';
import type { Doc } from './documento';
import { CONF_MIN } from './duvidas';
import { comoNumero, EXTENSO, porExtenso, RE_CONFUSO, RE_SO_LETRAS, semConfusao } from './extenso';
import { analisar, linhasDe, preencher, type CampoImovel, type Ficha } from './imovel';

export interface Confrontantes { frente: string | null; norte: string | null; sul: string | null; leste: string | null; oeste: string | null; fundos: string | null; /** Só quando o documento descreve assim. */ lado_direito?: string | null; lado_esquerdo?: string | null; descricao_literal: string | null }
export interface Indicadores { logradouro: string | null; numero_lote: string | null; quadra: string | null; bairro: string | null; cep: string | null; nome_proprietario: string | null; confrontantes: Confrontantes }
export interface OcorrenciaLida { id: string; pagina: number; confianca_leitura: number; /** Como o termo está no documento, inclusive com erro de leitura; a primeira citação. */ texto_encontrado: string; trecho_original: string; indicadores: Indicadores; campos_nao_identificados: string[] }
export interface Metadata { arquivo: string; data_processamento: string; total_paginas: number; termo_buscado: string; total_ocorrencias: number }
/** O contrato e o que a conferência precisa: posição no texto, origem de cada campo e os dados em revisão. */
export interface Ocorrencia extends OcorrenciaLida { a: number; b: number; folha: number; marcas: [number, number][]; /** Nenhuma citação é exata: o OCR trocou letra ou só uma das leituras a trouxe. */ aproximada: boolean; ficha: Ficha; dados: DadosPlanta; /** Perímetro descrito neste trecho; -1 quando não há. */ ring: number; /** Lido da camada de OCR que já vinha no PDF. */ camada: boolean; /** Cartão da quadra inteira: quantos lotes ela lista. */ nLotes?: number }
export interface Analise { metadata: Metadata; ocorrencias: Ocorrencia[]; sel: number; /** Quantos lotes o documento descreve ao todo. */ lotes: number; /** Citações do termo e páginas em que aparecem: o que um Ctrl+F contaria. */ citacoes: number; paginas: number; /** Descrições que só citam o lote ou a quadra buscada, como vizinho. */ omitidas: number }
export const MAXIMO = 200;

const CONTRATO: [CampoImovel, keyof Omit<Indicadores, 'confrontantes'>][] = [['logradouro', 'logradouro'], ['lote', 'numero_lote'], ['quadra', 'quadra'], ['bairro', 'bairro'], ['cep', 'cep'], ['proprietario', 'nome_proprietario']];
const LADO = { Frente: 'frente', Norte: 'norte', Sul: 'sul', Leste: 'leste', Oeste: 'oeste', Fundos: 'fundos', 'Lado direito': 'lado_direito', 'Lado esquerdo': 'lado_esquerdo' } as const;
export function indicadoresDe(f: Ficha): { indicadores: Indicadores; faltam: string[] } {
  const l = linhasDe(f), base = { frente: null, norte: null, sul: null, leste: null, oeste: null, fundos: null }, c = { ...base, ...Object.fromEntries(l.filter(q => q.lado in LADO).map(q => [LADO[q.lado as keyof typeof LADO], q.texto || null])), descricao_literal: f.literal || null } as Confrontantes;
  const indicadores = { ...Object.fromEntries(CONTRATO.map(([k, n]) => [n, f.campos[k]?.v || null])), confrontantes: c } as Indicadores, lados = l.filter(q => q.lado in LADO), vazios = lados.filter(q => !f.confrontantes.some(z => z.lado === q.lado)).map(q => 'confrontantes.' + LADO[q.lado as keyof typeof LADO]);
  return { indicadores, faltam: [...CONTRATO.filter(([k]) => !f.campos[k]?.v).map(([, n]) => n), ...vazios, ...(f.literal ? [] : ['confrontantes.descricao_literal'])] };
}

/* ---------- divisão do documento em descrições ---------- */
interface Unidade { a: number; b: number; lote: string; quadra: string; quadraDe?: [number, number]; loteDe?: [number, number]; /** Título de quadra acima dos lotes: vale para todos eles. */ cab?: [number, number]; /** Seção com um imóvel só. */ inteira: boolean; /** Descrição da quadra: quantos lotes ela lista. */ nLotes?: number }
const RE_LOTE = /\b(?:lotes?|LOTES?|Lotes?|[Ll]ts?\.?(?=\s*(?:n[º°oª.]{1,2}\s*)?[\dlIO]))(?![A-Za-zÀ-ú])(?:[^\d\n;:.,]{0,32}?)(?:n[º°oª.]{1,2}\s*|N[º°Oª.]{1,2}\s*)?["“]?(O[lI](?![A-Za-z])|[lIO]{1,2}\d{1,3}(?![A-Za-z])|\d{1,3}[lIO]\d{0,2}(?![A-Za-z])|\d{1,4}(?:-?[A-Z]\b)?|[A-Z](?=["”,;.]|\s+d[ae]\b|\s*$))(?![\d.,]*\d|\s*m\b|\s*m²)/g, RE_QUADRA = /\b(?:quadra|QUADRA|Quadra|QD|Qd)\b\.?\s*(?:n[º°oª.]{1,2}\s*|N[º°Oª.]{1,2}\s*|letra\s+)?[:–-]?\s*["“]?((?!(?:DE|DA|DO|EM|NA|NO|E|A|O)\b(?=\s+[a-zA-Z]{3}))(?:\d{1,4}(?:-?[A-Z]\b)?|[A-Z]{1,2}(?:-?\d{1,3})?))\b/g;
const PREP = /(?:\b(?:com|e|ou|ao|aos|pelos?|d[oe]s?|nos?|para|entre|at[ée]|n[ºo°]?)\s+(?:os?\s+)?(?:parte\s+d[eo]\s+)?|\b(?:norte|sul|leste|oeste|nascente|poente|frente|fundos?|direit[oa]|esquerd[oa]|confrontantes?)\s*[:,–-]?\s*(?:com\s+)?(?:os?\s+)?)$/i, SER = /constitu[íi]d|compost|designad|identificad|denominad|objeto|correspond|descri[çc]/i;
const LOTE_EXT = new RegExp('\\blotes?\\s+(?:n[º°oª.]{1,2}\\s*|n[úu]mero\\s+)?(' + EXTENSO + ')', 'gi'), QUADRA_EXT = new RegExp('\\b(?:quadra|qd\\.?)\\s+(?:n[º°oª.]{1,2}\\s*|n[úu]mero\\s+)?(' + EXTENSO + ')', 'gi');
const norma = (s: string) => semConfusao(s).toUpperCase().replace(/^0+(?=\d)/, '').replace(/-/g, '');
const vizinho = (x: string, i: number) => { const s = x.slice(Math.max(0, i - 45), i); return PREP.test(s) && !SER.test(s); };

export function dividir(texto: string, folhas: FolhaLida[]): Unidade[] {
  const x = texto.replace(/[\n\r\t|]/g, ' '), cortes = [0]; let mat = '';
  for (const m of x.matchAll(/\bmatr[íi]cula\b(?:\s+(?:n[º°oª.]{1,2}|n[úu]mero))?\s*:?\s*(\d[\d.]*\d)/gi)) {
    const antes = x.slice(Math.max(0, m.index - 24), m.index), n = m[1].replace(/\D/g, ''); if (/(?:\b(?:d[ae]|n[ae]|n?est[ae]|dest[ae]|sob|[ae]|anterior|presente|referida|mesma|cuja|respectiva)\W*)$/i.test(antes) || !/im[óo]vel|terreno|lote|[áa]rea/i.test(x.slice(m.index, m.index + 320))) continue;
    if (mat && n !== mat) cortes.push(m.index); mat = n;
  }
  folhas.forEach((z, i) => { if (i && z.f !== folhas[i - 1].f) cortes.push(z.a); }); cortes.sort((a, b) => a - b);
  const extenso = (re: RegExp) => [...x.matchAll(re)].map(m => ({ a: m.index, b: m.index + m[0].length, v: String(porExtenso(m[1]) ?? ''), t: m[1] })).filter(m => m.v), lotesX = [...[...x.matchAll(RE_LOTE)].map(m => ({ a: m.index, b: m.index + m[0].length, v: RE_SO_LETRAS.test(m[1]) ? comoNumero(m[1]) : semConfusao(m[1]), t: m[1] })), ...extenso(LOTE_EXT)].sort((m, n) => m.a - n.a);
  const quadras = [...[...x.matchAll(RE_QUADRA)].map(m => ({ a: m.index, b: m.index + m[0].length, v: /^O\d/.test(m[1]) ? semConfusao(m[1]) : m[1], t: m[1] })), ...extenso(QUADRA_EXT)].sort((m, n) => m.a - n.a).filter((m, i, l) => !i || m.a >= l[i - 1].b).map(m => ({ ...m, viz: vizinho(x, m.a), /** "QUADRA X - com 5 lotes numerados de 1 a 5": título, mesmo que o OCR tenha comido a pontuação antes. */ tit: /^[\s"”–—,-]*(?:com|c\/)\s+\S{1,12}\s+(?:\([^)]{1,30}\)\s*)?\S{0,2}otes?\b/i.test(x.slice(m.b, m.b + 60)) })), out: Unidade[] = [];
  cortes.forEach((a, i) => {
    const b = cortes[i + 1] ?? texto.length; if (b - a < 3) return; const ini: { a: number; v: string; pos: [number, number]; q?: typeof quadras[0] }[] = [];
    for (const m of lotesX) {
      const p = m.a, f = m.b, v = m.v; if (p < a || p >= b || vizinho(x, p)) continue; if (/numerad|de\s+n[úu]mero/i.test(x.slice(p, f))) continue; const q = quadras.find(k => !k.tit && k.a >= f && k.a - f < 60 && !/\blotes?\b|[.;]\s/i.test(x.slice(f, k.a))), u = ini.at(-1);
      if (u && norma(u.v) === norma(v) && (!q || !u.q || norma(q.v) === norma(u.q.v))) { u.q ??= q; continue; } ini.push({ a: p, v, pos: [f - m.t.length, f], q });
    }
    const chaves = new Set(ini.map(l => norma(l.v) + '|' + norma(l.q?.v ?? ''))); if (chaves.size < 2) { const l = ini[0]; out.push({ a, b, lote: l?.v ?? '', quadra: l?.q?.v ?? '', loteDe: l?.pos, quadraDe: l?.q && [l.q.b - l.q.t.length, l.q.b], inteira: true }); return; }
    // "QUADRA C - Alameda das Estrelas" sozinha, antes dos lotes, é título
    const usadas = new Set(ini.map(l => l.q)), titulos = quadras.filter(q => q.a >= a && q.b <= b && !usadas.has(q) && (q.tit || !q.viz && !/\blotes?\b[^.;]*(?:[.,]\d[^.;]*)*$/i.test(x.slice(Math.max(a, q.a - 60), q.a))));
    if (ini[0].a - a > 20) out.push({ a, b: ini[0].a, lote: '', quadra: '', inteira: false });
    ini.forEach((l, k) => {
      const fim0 = ini[k + 1]?.a ?? b, corta = titulos.find(q => q.a > l.a && q.a < fim0), t = titulos.filter(q => q.a < l.a).at(-1), prim = t && ini.find(z => z.a > t.a), fim1 = corta?.a ?? fim0, longe = fim1 - l.a > 6000 ? x.slice(l.a + 3000, fim1).search(/[.;]\s/) : -1, fim = longe >= 0 ? l.a + 3001 + longe : fim1;
      if (longe >= 0) out.push({ a: fim, b: fim1, lote: '', quadra: '', inteira: false }); // lista de lotes acabou e o documento continua com outros atos
      out.push({ a: l.a, b: fim, lote: l.v, quadra: l.q?.v ?? t?.v ?? '', loteDe: l.pos, quadraDe: l.q ? [l.q.b - l.q.t.length, l.q.b] : t && [t.b - t.t.length, t.b], cab: t && prim ? [t.a, prim.a] : undefined, inteira: false });
    });
    // quadra citada sem listar os lotes: fica com a própria descrição
    titulos.forEach((q, k) => { const lote = ini.find(l => l.a > q.a)?.a ?? b, prox = titulos[k + 1]?.a ?? b; if (q.a > ini[0].a && prox <= lote) out.push({ a: q.a, b: prox, lote: '', quadra: q.v, quadraDe: [q.b - q.t.length, q.b], inteira: false }); });
    out.sort((p, q) => p.a - q.a);
  });
  return out;
}

/* ---------- busca ---------- */
interface Parte { s: string; k?: 'lote' | 'quadra'; v?: string }
/** "Lote 12 da Quadra C, Alameda das Estrelas" são três condições. */
export const partesDe = (termo: string): Parte[] => termo.split(/[,;]|\s+(?:d[ae]\s+|e\s+)?(?=(?:lote|quadra|qd)\b)/i).map(s => s.trim()).filter(s => termos(s).length).map(s => { const m = /^(lote|lt|quadra|qd)\.?\s*(?:n[º°oª.]{1,2}\s*)?["“]?([A-Za-z]{0,2}-?\d{0,4}-?[A-Za-z]?)["”]?$/i.exec(s); return m && m[2] ? { s, k: /^l/i.test(m[1]) ? 'lote' as const : 'quadra' as const, v: norma(m[2]) } : { s }; });

/** Lê só o trecho [a, b), devolvendo as posições no texto completo. */
function lerTrecho(d: Doc, a: number, b: number, ring: number): Ficha {
  const f = analisar({ ...d, texto: d.texto.slice(a, b), ring: Math.max(0, ring), leitura: ring < 0 ? null : d.leitura, ocr: d.ocr && { ...d.ocr, palavras: d.ocr.palavras.filter(w => w.b > a && w.a < b).map(w => ({ ...w, a: w.a - a, b: w.b - a })) } }), mais = <T extends { pos?: [number, number] }>(q: T): T => (q.pos ? { ...q, pos: [q.pos[0] + a, q.pos[1] + a] } : q);
  return { ...f, campos: Object.fromEntries(Object.entries(f.campos).map(([k, v]) => [k, mais(v!)])), confrontantes: f.confrontantes.map(mais) };
}
const junto = (s: string) => s.replace(/[|\s]+/g, ' ').trim();
/** Do começo de uma frase ao fim de outra, em volta do que foi achado. */
function recorte(t: string, a: number, b: number, h0: number, h1: number): [number, number] {
  let i = a, f = b; if (h0 - a > 500) { const s = t.slice(h0 - 450, h0), k = s.search(/[.;]\s+(?=[A-ZÀ-Ú])/); i = h0 - 450 + (k >= 0 ? k + 2 : s.indexOf(' ') + 1); }
  if (b - h1 > 750) { const s = t.slice(h1 + 350, h1 + 700), k = s.search(/[.;](?=\s)/); f = h1 + 350 + (k >= 0 ? k + 1 : s.lastIndexOf(' ')); } return [i, f];
}
const confianca = (d: Doc, a: number, b: number) => { const l = d.ocr?.palavras.filter(w => w.b > a && w.a < b) ?? []; return l.length ? Math.round(l.reduce((s, w) => s + w.conf, 0) / l.length) / 100 : 1; };
const ehVia = (s: string) => /^(?:rua|avenida|travessa|alameda|pra[çc]a|rodovia|estrada|ladeira|viela|beco|largo|caminho|via|r\.|av\.?|al\.?|trav\.?|tv\.?|rod\.?)\s/i.test(s);
/** "Lote 12 (treze)": o algarismo e o extenso não batem. */
function conflitos(t: string): string[] {
  return [...t.matchAll(new RegExp('\\b(lote|quadra)\\s+(?:n[º°oª.]{1,2}\\s*)?(\\d{1,3})\\s*\\(\\s*(' + EXTENSO + ')\\s*\\)', 'gi'))].filter(m => porExtenso(m[3]) !== +m[2]).map(m => 'O documento escreve "' + junto(m[0]) + '": o algarismo e o extenso não coincidem.');
}
/** Trecho em volta de uma das citações, para a tela percorrer todas elas. */
export function trechoDe(d: Doc, o: Pick<Ocorrencia, 'a' | 'b'>, m: [number, number]): string { if (m[0] < o.a || m[0] >= o.b) return ''; const [a, b] = recorte(d.texto, o.a, o.b, m[0], m[1]); return '…' + arrumar(d.texto.slice(a, b)) + '…'; }
const arrumar = (s: string) => junto(s).replace(/[;,]?\s*[a-z]\)$/, '').replace(/[.…]+$/, '');
/** "todas" inclui as descrições que só citam o lote buscado como vizinho. */
export function analisarDocumento(d: Doc, termo: string, quando = new Date(), todas = false): Analise {
  const t = d.texto, F = d.folhas ?? [], U = dividir(t, F), T: Termo[] = termos(t), partes = partesDe(termo), aneis = (d.leitura?.polygons ?? []).map(p => p.vertices.flatMap(v => { const q = (v as { pos?: [number, number] }).pos; return q ? [q[0] + d.base] : []; })), lotes = U.filter(u => u.lote).length;
  const anel = (u: Unidade) => (!aneis.length ? -1 : U.length === 1 ? d.ring : aneis.findIndex(l => l.length > 2 && l.filter(p => p >= u.a && p < u.b).length > l.length / 2));
  let L: { u: Unidade; marcas: [number, number][] }[], omitidas = 0; const incertas = new Set<string>(), lidos = new Map<string, string>();
  if (!partes.length) L = [{ u: { a: 0, b: t.length, lote: '', quadra: '', inteira: true }, marcas: [] }];
  else {
    const por = partes.map(p => achar(t, T, F, p.s, 'tudo', d.ocr?.palavras, d.ocr?.outras).achados); por.flat().forEach(o => { if (o.modo !== 'igual') incertas.add(o.a + '-' + o.b); if (o.modo === 'outra') lidos.set(o.a + '-' + o.b, o.meio); }); const dentro = (u: Unidade, i: number) => por[i].filter(o => (o.a >= u.a && o.a < u.b) || (u.cab && o.a >= u.cab[0] && o.a < u.cab[1])).map((o): [number, number] => [o.a, o.b]), seu = (u: Unidade, p: Parte) => !p.k || norma(u[p.k]) === p.v;
    const l = U.map(u => ({ u, m: partes.map((p, i) => { const h = dentro(u, i), q = p.k && seu(u, p) ? u[p.k === 'lote' ? 'loteDe' : 'quadraDe'] : undefined; return q && !h.some(z => z[0] <= q[0] && z[1] >= q[1]) ? [q, ...h] : h; }) })).filter(q => q.m.every(z => z.length));
    // "Lote 12" quer o lote 12, não os vizinhos que confrontam com ele
    const donos = l.filter(q => partes.every(p => seu(q.u, p))), bons = !todas && partes.some(p => p.k) && donos.length ? donos : l; omitidas = l.length - bons.length;
    // o termo está no título da quadra: um cartão para a quadra, não um para cada lote dela
    const soTitulo = (q: typeof l[0]) => !partes.some(p => p.k === 'lote') && !!q.u.cab && q.m.flat().every(z => z[0] >= q.u.cab![0] && z[0] < q.u.cab![1]), quadras = new Map<number, typeof l[0]>();
    bons.filter(soTitulo).forEach(q => { const k = q.u.cab![0], g = quadras.get(k), irmas = U.filter(u => u.cab?.[0] === k); if (!g) quadras.set(k, { u: { a: k, b: Math.max(...irmas.map(u => u.b)), lote: '', quadra: q.u.quadra, quadraDe: q.u.quadraDe, inteira: false, nLotes: irmas.length }, m: q.m }); });
    const cabs = [...quadras.values()].map(q => q.u).concat(bons.map(q => q.u)).flatMap(u => (u.cab ? [u.cab] : u.nLotes ? [[u.a, u.b]] : []));
    const juntos = [...bons.filter(q => !soTitulo(q) && (q.u.lote || !q.m.flat().every(z => cabs.some(c => z[0] >= c[0] && z[0] < c[1])))), ...quadras.values()].sort((p, q) => p.u.a - q.u.a); L = juntos.map(q => ({ u: q.u, marcas: q.m.flat().sort((a, b) => a[0] - b[0]) }));
  }
  const todasMarcas = [...new Map(L.flatMap(q => q.marcas).map(m => [m.join('-'), m])).values()];
  const total = L.length, ocorrencias = L.slice(0, MAXIMO).map(({ u, marcas }, i): Ocorrencia => {
    const ring = partes.length ? anel(u) : aneis.length ? d.ring : -1, f = lerTrecho(d, u.a, u.b, ring), certo = (k: 'lote' | 'quadra', v: string, pos?: [number, number]) => { if (v && !u.inteira) f.campos[k] = { v, modo: f.campos[k]?.modo ?? 'lido', trecho: '', pos }; else if (!u.inteira) delete f.campos[k]; };
    certo('lote', u.lote, u.loteDe); certo('quadra', u.quadra, u.quadraDe);
    if (u.inteira) (['lote', 'quadra'] as const).forEach(k => { const pos = k === 'lote' ? u.loteDe : u.quadraDe; if (u[k] && pos && !f.campos[k]) f.campos[k] = { v: u[k], modo: 'lido', trecho: '', pos }; });
    (['lote', 'quadra'] as const).forEach(k => { const c = f.campos[k]; if (c?.pos && RE_CONFUSO.test(t.slice(...c.pos))) c.modo = 'duvida'; }); f.avisos = [...(f.avisos ?? []), ...conflitos(t.slice(u.a, u.b))];
    if (!f.campos.logradouro) { const h = marcas.find(m => ehVia(t.slice(m[0], m[1]))); if (h && h[0] < u.a && !/\bentre\s[^;:.]{0,160}$/i.test(t.slice(Math.max(0, h[0] - 170), h[0]))) f.campos.logradouro = { v: junto(t.slice(h[0], h[1])), modo: 'lido', trecho: 'Título da quadra.', pos: h }; else if (h) f.sugestoes = { logradouro: { v: junto(t.slice(h[0], h[1])), modo: 'deduzido', trecho: 'Rua do termo buscado.', pos: h }, ...f.sugestoes }; }
    const m0 = marcas.find(m => m[0] >= u.a) ?? marcas[0] ?? [u.a, u.a], ancora = m0[0] >= u.a ? m0 : [u.a, u.a], [a, b] = partes.length ? recorte(t, u.a, u.b, ancora[0], ancora[1]) : [0, 0], cab = u.cab && marcas.some(m => m[0] < u.a) ? junto(t.slice(...u.cab)) + ' … ' : '', folha = Math.max(0, F.findIndex(z => ancora[0] < z.b));
    const g = { ...d, dados: { ...d.dados } }; preencher(g, f); const { indicadores, faltam } = indicadoresDe(f);
    return { id: 'occ_' + String(i + 1).padStart(2, '0'), pagina: F[folha]?.n ?? 1, confianca_leitura: partes.length ? confianca(d, a, b) : confianca(d, u.a, u.b), texto_encontrado: marcas.length ? lidos.get(m0.join('-')) ?? junto(t.slice(m0[0], m0[1])) : '', trecho_original: partes.length ? '…' + cab + arrumar(t.slice(a, b)) + '…' : '', aproximada: marcas.length > 0 && marcas.every(m => incertas.has(m.join('-'))), indicadores, campos_nao_identificados: faltam, a: u.a, b: u.b, folha, marcas, ficha: f, dados: g.dados, ring, nLotes: u.nLotes, camada: !!F[folha]?.camada };
  });
  return { metadata: { arquivo: d.arquivo, data_processamento: quando.toISOString(), total_paginas: F.length || 1, termo_buscado: termo.trim(), total_ocorrencias: total }, ocorrencias, sel: 0, lotes, omitidas, citacoes: todasMarcas.length, paginas: new Set(todasMarcas.map(m => F.findIndex(z => m[0] < z.b))).size };
}
/** A ocorrência escolhida passa a ser a que está em conferência. */
export function escolher(d: Doc, i: number) { const o = d.analise?.ocorrencias[i]; if (!o) return; d.analise!.sel = i; d.dados = o.dados; d.ficha = o.ficha; d.ring = Math.max(0, o.ring); }
/** Páginas lidas por OCR com pouca letra segura: a busca pode ter passado por cima de algo nelas. */
export const paginasFracas = (d: Doc): number[] => (!d.ocr ? [] : (d.folhas ?? []).flatMap((z, i) => { if (z.p < 0) return []; const l = d.ocr!.palavras.filter(w => w.p === z.p); return !l.length || l.reduce((s, w) => s + w.conf, 0) / l.length < CONF_MIN ? [i] : []; }));
/** Partes do trecho, com o termo separado para destaque. */
export function realcar(trecho: string, termo: string): { s: string; m: boolean }[] {
  const T = termos(trecho), l = partesDe(termo).flatMap(p => { return achar(trecho, T, [], p.s).achados.map(o => [o.a, o.b]); }).sort((a, b) => a[0] - b[0]), o: { s: string; m: boolean }[] = []; let i = 0;
  l.forEach(([a, b]) => { if (a < i) return; if (a > i) o.push({ s: trecho.slice(i, a), m: false }); o.push({ s: trecho.slice(a, b), m: true }); i = b; }); if (i < trecho.length) o.push({ s: trecho.slice(i), m: false }); return o;
}

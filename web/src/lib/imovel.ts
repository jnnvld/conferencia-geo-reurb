/* Dados do imóvel lidos de uma certidão, escritura, contrato ou memorial: endereço, lote, quadra, dono e confrontantes, cada um com o trecho de origem. Sem interface.
   É leitura por padrões de redação: serve de sugestão, e quem confere decide. O que não for achado fica vazio, nunca inventado. */
import { Geo } from '../motor/geo.js';
import type { Confrontante, DadosPlanta, Origem } from '../motor/planta.js';
import { lerDados, lerProprietarios, poligono, type Doc } from './documento';
import { CONF_MIN, type Palavra } from './duvidas';
import { letrasNoLugar } from './extenso';

export const CAMPOS = { logradouro: 'Logradouro / rua', lote: 'Número do lote', quadra: 'Quadra', bairro: 'Bairro', cep: 'CEP', proprietario: 'Nome do proprietário', matricula: 'Matrícula' } as const;
export type CampoImovel = keyof typeof CAMPOS;
/** "duvida": o OCR não teve certeza. "deduzido": não está escrito assim no documento; saiu de outro dado dele. */
export type Modo = 'lido' | 'duvida' | 'deduzido';
export interface Achado { v: string; modo: Modo; trecho: string; /** Posição no texto lido, para mostrar o recorte da imagem. */ pos?: [number, number] }
export interface Lados extends Achado { lado: string }
export interface Ficha { campos: Partial<Record<CampoImovel, Achado>>; confrontantes: Lados[]; literal: string; /** Conclusões do site, que o documento não escreve: a pessoa aceita ou não. Nunca entram sozinhas. */ sugestoes?: Partial<Record<CampoImovel, Achado>>; sugeridos?: Lados[]; /** Pontos que pedem consulta ao documento. */ avisos?: string[] }
export const CARDEAIS = ['Norte', 'Sul', 'Leste', 'Oeste'], FACES = ['Frente', 'Fundos', 'Lado direito', 'Lado esquerdo'], LADOS = [...CARDEAIS, 'Nordeste', 'Noroeste', 'Sudeste', 'Sudoeste', ...FACES, 'Outro'];

/** Trocas de mesmo tamanho: as posições continuam valendo no texto original. Rótulo no começo da linha ("Área:") encerra o campo anterior. */
const limpar = (t: string) => letrasNoLugar(t).replace(/\|/g, ' ').replace(/\n(?=[ \t]*[A-ZÀ-Ú][^\n:;,.]{1,32}:)/g, ';').replace(/[\n\r\t]/g, ' ');
const junto = (s: string) => s.replace(/[|\s]+/g, ' ').trim();
const cita = (t: string, a: number, b: number) => { const i = Math.max(0, a - 70), f = Math.min(t.length, b + 50); return (i ? '…' : '') + junto(t.slice(i, f)) + (f < t.length ? '…' : ''); };
const casos = (l: string[]) => '(?:' + l.flatMap(p => [p, p.toUpperCase(), p[0].toUpperCase() + p.slice(1)]).join('|') + ')';

/** 1: o texto logo antes fala do imóvel; -1: fala de pessoa, cartório ou vizinho; 0: não diz. */
function contexto(x: string, at: number): number {
  const s = x.slice(Math.max(0, at - 220), at).replace(/registros? de im[óo]veis|registro imobili[áa]rio/gi, 'cartório'), ultimo = (re: RegExp) => [...s.matchAll(re)].at(-1)?.index ?? -1;
  const sim = ultimo(/im[óo]vel|terreno|situad[oa]|localizad[oa]|\bsit[oa]\b|frente/gi), nao = ultimo(/resident|domicili|sediad|\bsede\b|inscrit|\bC\.?N\.?P\.?J|\bC\.?P\.?F\b|portador|contatos?\b|telefone|e-?mail|cart[óo]rio|tabeli|of[íi]cio|escrit[óo]rio|estabelecid|confront|limit|divis|dividindo|lindeir|fundos|\blado\b|\bnorte\b|\bsul\b|\bleste\b|\boeste\b|nascente|poente/gi);
  return nao > sim ? -1 : sim >= 0 ? 1 : 0;
}
type Pos = { v: string; a: number; b: number; /** Tem rótulo ("Bairro:"): vale mesmo sem falar do imóvel antes. */ rot?: boolean };
/** Telefone, e-mail ou site logo depois: é o papel timbrado do cartório ou de uma empresa. */
const timbre = (x: string, b: number) => /contatos?\b|telefone|\btel\b|\bfone|e-?mail|www\.|@|\(\d{2}\)\s*9?\s*\d{4}/i.test(x.slice(b, b + 90));
/** O melhor achado: primeiro os que falam do imóvel, na ordem do documento. */
const melhor = (x: string, l: Pos[]) => l.map(p => ({ p, c: contexto(x, p.a) })).filter(q => (q.c > 0 || (!q.c && q.p.rot)) && !timbre(x, q.p.b) && !/^(?:n[ãa]o (?:informad|consta)|s\/?i$|-+$)/i.test(q.p.v)).sort((m, n) => n.c - m.c || m.p.a - n.p.a)[0]?.p;
const todos = (x: string, re: RegExp): Pos[] => [...x.matchAll(re)].filter(m => m[1]).map(m => { const a = m.index + m[0].indexOf(m[1]); return { v: junto(m[1]).replace(/[\s,.;:–-]+$/, ''), a, b: a + m[1].length }; });

const PARE = '(?!' + casos(['com', 'medindo', 'medida', 'no', 'na', 'nesta', 'neste', 'desta', 'deste', 'em', 'bairro', 'loteamento', 'munic[íiÍI]pio', 'cidade', 'comarca', 'lote', 'quadra', 'cep', 'confront[a-zA-Z]*', 'pelo', 'pela', 'fundos?', 'frente', 'que', 'onde', 'estado', 'distrito', 'inscrit[oa]', 'área', 'medidas?', 'n[º°o.]', 'n[úu]mero']) + '(?![A-Za-zÀ-ú]))';
const PALAVRA = "(?:(?:Dr|Dra|Pres|Gov|Cel|Pe|Sta|Sto|Prof|Profa|Eng|Des|Sen|Dep|DR|DRA|PRES|GOV|CEL|PE|STA|STO|PROF|ENG|[A-ZÀ-Ú])\\.|" + "[A-ZÀ-Ú0-9][A-Za-zÀ-ú0-9ºª'’-]*(?![.,]?\\d)|d[aeo]s?\\b|D[AEO]S?\\b|e\\b)";
const NOME = PARE + PALAVRA + '(?:\\s+' + PARE + PALAVRA + '){0,7}', NUM = "(?:\\s*,?\\s*(?:[nN][º°ªoO.]{1,2}\\s*|n[úu]mero\\s+)\\d[\\d.]*(?:-?[A-Z]\\b)?|\\s*,?\\s*[sS]/[nN][º°]?|,\\s*\\d{1,5}(?=\\s*[,;.–-](?!\\d)))?";
const FORTE = casos(['rua', 'avenida', 'travessa', 'alameda', 'praça', 'rodovia', 'ladeira', 'viela', 'estrada']) + '|(?:Av|AV|Trav|TRAV|Tv|TV|Rod|ROD)\\.', FRACO = '(?:' + casos(['beco', 'largo', 'caminho', 'via']) + '|R\\.|Al\\.)';
const RUA = '(?:' + FORTE + '|(?<=(?:\\b[NnDd]?[aoAO]|à|À|:)\\s)' + FRACO + ')\\s+' + NOME;
const ehRua = (s: string) => new RegExp('^(?:' + FORTE + '|' + FRACO + ')\\s').test(s);
const semFim = (s: string) => s.replace(/(?:\s+(?:d[aeo]s?|e|com|para|ao?))+$/i, '');

function lerLogradouro(x: string): Pos | undefined {
  const rot = todos(x, /(?:logradouro|endere[çc]o(?:\s+do\s+im[óo]vel)?|localiza[çc][ãa]o)\s*(?:\/\s*rua)?\s*[:–]\s*([^;]{4,120}?)(?=\s*(?:[;(]|[,–-]?\s*(?:bairro|cep|munic[íi]pio|cidade|quadra|lote\b)|(?<!\b(?:Dr|Dra|Av|R|Prof|Cel|Eng|Pe|Sta|Sto|Pres|Gov|Trav))\.\s|$))/gi).filter(p => /[A-Za-zÀ-ú]{3}/.test(p.v));
  const m = melhor(x, [...rot.map(p => ({ ...p, rot: true })), ...todos(x, new RegExp('(?<![A-Za-zÀ-ú])((?:' + RUA + ')' + NUM + ')', 'g'))]); return m && { ...m, v: semFim(m.v) };
}
function lerBairro(x: string): (Pos & { deduzido?: boolean }) | undefined {
  const rot = todos(x, /\bbairro(?:\s*\/\s*\w+)?\s*[:–]\s*([A-Za-zÀ-ú0-9][^;,.()]{1,45}?)(?=\s*(?:[;,.()]|[–-]\s|\b(?:cep|munic[íi]pio|cidade)\b|$))/gi), solto = todos(x, new RegExp('(?:bairro|Bairro|BAIRRO)\\s+(?:(?:d[aeo]|D[AEO])\\s+)?["“]?(' + NOME + ')', 'g'));
  const local = todos(x, new RegExp(casos(['localidade', 'povoado', 'distrito']) + '\\s+(?:(?:d[aeo]|D[AEO])\\s+)?["“]?(' + NOME + ')', 'g')).filter(p => !/^(?:sede|industrial)$/i.test(p.v)), m = melhor(x, [...rot, ...solto].map(p => ({ ...p, rot: true }))) ?? melhor(x, local); if (m) return { ...m, v: semFim(m.v) };
  const lugar = todos(x, new RegExp('(?:[Ss]ituad|SITUAD|[Ll]ocalizad|LOCALIZAD)[oaOA]\\s+(?:em|EM)\\s+(' + NOME + ')', 'g')).find(p => !/^mata de s[ãa]o jo[ãa]o/i.test(p.v)); return lugar && { ...lugar, v: semFim(lugar.v), deduzido: true }; // "gleba situada em Praia Tal"
}
function lerCep(x: string): Pos | undefined {
  const m = melhor(x, [...todos(x, /\bC\.?E\.?P\.?\s*(?:n[º°o.]{1,2})?\s*[:–-]?\s*(\d{2}\s?\.?\s?\d{3}\s?[-–.]?\s?\d{3})(?!\d)/gi).map(p => ({ ...p, rot: /logradouro|endere[çc]o|bairro/i.test(x.slice(Math.max(0, p.a - 140), p.a)) })), ...todos(x, /(?<![\d.,/-])(\d{2}\.?\d{3}-\d{3})(?![\d/-])/g)]); return m && { ...m, v: m.v.replace(/\D/g, '').replace(/^(\d{5})/, '$1-') };
}

const NOMES: Record<string, string> = { nascente: 'Leste', poente: 'Oeste', fundo: 'Fundos', direito: 'Lado direito', direita: 'Lado direito', esquerdo: 'Lado esquerdo', esquerda: 'Lado esquerdo' };
const M_CARD = /(?:(?:^|[;:.,(]|\be)\s*(?:(?:ao|a|pelo|face|rumo|lado)\s+)?|\b(?:ao|pelo|face|rumo|lado|(?:ao|pelo|no|do|de)\s+lado(?:\s+d[eo])?)\s+)(norte|sul|leste|nascente|oeste|poente|nordeste|noroeste|sudeste|sudoeste)\b(?=\s*(?:[:,(–-]|com\b|confront|limit|divi|em\b|por\b|numa?\b|med|\d|onde|e\b|[oa]s?\b|[.;]|$))/gi;
const M_FACE = /\b(?:(?:de|pela|na|à|ao|a|sua)\s+)?(frente)\b|\b(?:(?:de|pelos?|aos?|nos?|seus?)\s+)?(fundos?)\b(?!\s+(?:de\s+(?:investimento|garantia)|imobili))|\b(?:(?:pelo|do|no|ao|de|o)\s+)?lado\s+(direito|esquerdo)\b|(?:\bpela|\bna|à)\s+(direita|esquerda)\b/gi;
const FIM = /;|(?<!\b(?:Dr|Dra|Sr|Sra|Av|Trav|Prof|Cel|Eng|Pe|Sta|Sto|Cia|Ltda|LTDA|n|nº|R|[A-Z]))\.(?=\s|$)/;
const CORTE = /[\s,(]*(?:\b(?:bairro|cep|sem|nest[ae] (?:cidade|munic[íi]pio)|medindo|mede|med|onde|numa?|seguindo|segue|da[íi]|perfazendo|totalizando|encerrando|fechando)\b|\bna extens|\b(?:em|por|com|e)\s+(?:uma?\s+)?(?:\d|extens|[áa]rea)|[,(]?\s*\d+[.,]\d+\s*m).*$/is;
const vizinho = (s: string) => { const v = junto(s).replace(CORTE, '').replace(/^(?:os?|as?|com|terras d[eao]s?)\s+(?=\S)/i, m => (/terras/i.test(m) ? m : '')).replace(/(?:[\s,.;:(–-]|\s(?:[eE]|ao?s?|AOS?|do|DO|de|DE|pelos?|PELOS?|pela|PELA|com|COM|sua|no))+$/, ''); return v.length > 2 && v.length < 160 ? v : ''; };
function depois(s: string): { v: string; i: number } | null {
  for (const re of [/(?:confront|limit|extrem|divi)[a-zà-ú]*(?:-se)?\s+(?:com|ao?s?)\s+(?!\d)/i, /^[\s,:–-]*(?:com|para)\s+(?!\d)/i, /\b(?:com|para)\s+(?!\s*\d|(?:uma?\s+)?(?:extens|[áa]rea))/i, /^\s*[:–-]\s*(?!\d+[.,]\d+)/]) { const m = re.exec(s), v = m && vizinho(s.slice(m.index + m[0].length)); if (m && v) return { v, i: m.index + m[0].length }; }
  return null;
}
type Lado = Pos & { lado: string };
/** "10,00 m de frente" ou "frente para a rua, medindo 10,00 m". */
const medidaDaFrente = (x: string, a: number, b: number) => (/(\d+(?:,\d+)?)\s*(m|metros)\s+(?:de|na)\s*$/i.exec(x.slice(Math.max(0, a - 30), a)) ?? /^[\s,]*(?:medindo|com|numa extens[ãa]o de)\s+(\d+(?:,\d+)?)\s*(m|metros)\b/i.exec(x.slice(b, b + 50)))?.[1];
/** Quem confronta de cada lado, por ponto cardeal e por posição no lote. */
function lerLados(x: string): Lado[] {
  const M = [M_CARD, M_FACE].flatMap(re => [...x.matchAll(re)]).sort((m, n) => m.index - n.index).map(m => { const k = m.slice(1).find(Boolean)!.toLowerCase(); return { a: m.index, b: m.index + m[0].length, lado: NOMES[k] ?? k[0].toUpperCase() + k.slice(1) }; }), o: Lado[] = []; let inv = false;
  for (let i = 0; i < M.length; i++) {
    const m = M[i], prox = M[i + 1]?.a ?? x.length; let s = x.slice(m.b, Math.min(prox, m.b + 300)); const f = FIM.exec(s); if (f) s = s.slice(0, f.index);
    // "com o Lote 13 ao norte, com a Rua A ao sul": o nome vem antes da marca
    const ini = M[i - 1]?.b ?? Math.max(0, m.a - 160), antes = x.slice(ini, m.a), inverso = /(?:confront|limit|divi)[^;.]*?\bcom\s+(?!\d|[áa]rea|uma?\s)([^;.]{3,120})$/i.exec(antes) ?? (inv ? /^[\s,]*(?:e\s+)?com\s+(?!\d)([^;.]{3,120})$/i.exec(antes) : null);
    if (inverso) { const v = vizinho(inverso[1]); if (v) { const a = m.a - inverso[1].length; inv = true; o.push({ lado: m.lado, v, a, b: a + v.length }); continue; } }
    inv = false; const d = depois(s); if (d) o.push({ lado: m.lado, v: d.v, a: m.b + d.i, b: m.b + d.i + d.v.length });
  }
  return o.filter((q, i) => o.findIndex(r => r.lado === q.lado) === i);
}
/** Lado do horizonte para onde cada divisa do perímetro está virada. */
function peloPerimetro(d: Doc): Lados[] {
  const v = poligono(d)?.vertices; if (!v || v.length < 3 || v.some(p => p.e == null || p.n == null) || !v.some(p => p.conf?.trim())) return [];
  const anti = Geo.signedArea(v) > 0, g = new Map<string, string[]>();
  v.forEach((a, i) => { const c = a.conf?.trim(); if (!c) return; const b = v[(i + 1) % v.length], fora = (Math.atan2(b.e - a.e, b.n - a.n) * 180 / Math.PI + (anti ? 90 : -90) + 720) % 360, k = ['Norte', 'Leste', 'Sul', 'Oeste'][Math.round(fora / 90) % 4], l = g.get(k) ?? []; if (!l.includes(c)) l.push(c); g.set(k, l); });
  return CARDEAIS.filter(k => g.has(k)).map(lado => ({ lado, v: g.get(lado)!.join('; '), modo: 'deduzido', trecho: 'Confrontantes escritos nos lados do memorial; o ponto cardeal foi calculado pela posição de cada lado.' }));
}
/** A frase das confrontações, como está no documento. */
function lerLiteral(t: string, x: string, l: Lado[], vertices: boolean): string {
  if (l.length === 1 && l[0].lado === 'Frente') return ''; // só a rua da frente não é descrição dos vizinhos
  const s = lerFrase(t, x, l, vertices), k = s.search(/\b(?:confront|limit|dividindo|extremando)[a-zà-ú]*/i); return k > 0 && /\b(?:norte|sul|leste|oeste|fundos|lado|frente|direita|esquerda)\b/i.test(s.slice(k)) && !/\b(?:norte|sul|leste|oeste|fundos|lado|direita|esquerda)\b/i.test(s.slice(0, k)) ? s.slice(k) : s;
}
function lerFrase(t: string, x: string, l: Lado[], vertices: boolean): string {
  if (l.length) { const a = Math.min(...l.map(q => q.a)), u = Math.max(...l.map(q => q.b)), b = u + (FIM.exec(x.slice(u, u + 200))?.index ?? 0), antes = x.slice(Math.max(0, a - 250), a), i = Math.max(antes.lastIndexOf(';'), antes.search(/\.\s+(?=[^.]*$)/) + 1); if (b - a < 1500) return junto(t.slice(Math.max(0, a - 250) + (i > 0 ? i + 1 : 0), b)).replace(/^\S*?\s/, m => (a > 250 && i <= 0 ? '' : m)); }
  if (vertices) return ''; // no memorial, os confrontantes já estão na tabela de vértices
  const entre = /\b(?:situad|localizad)[oa]s?\s+entre\s[^;:]{5,400}?(?=,?\s+com\s+as\s+seguintes|[;:]|\.\s|$)/i.exec(x); if (entre) return junto(t.slice(entre.index, entre.index + entre[0].length));
  return [...x.matchAll(/[^.;]*\b(?:confront|limita-se|limitando|dividindo|(?:divisa|limites?|linha divis[óo]ria) com)[^.;]*/gi)].slice(0, 4).map(m => junto(t.slice(m.index, m.index + m[0].length))).join('; ').slice(0, 900);
}

/** Onde está no texto um valor que outra leitura achou. */
function onde(t: string, k: CampoImovel, v: string): [number, number] | undefined {
  const e = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = k === 'matricula' ? new RegExp('matr[íi]cula\\D{0,12}(' + v.split('').join('[.:]?') + ')(?!\\d)', 'i') : k === 'lote' || k === 'quadra' ? new RegExp((k === 'lote' ? 'lote' : '(?:quadra|qd)') + '[^\\d;]{0,34}?(' + e(v) + ')(?![\\dA-Za-z])', 'i') : new RegExp('(' + v.split(/\s+/).map(e).join('[|\\s.,\'’]{1,5}') + ')', 'g');
  const m = k === 'proprietario' ? [...t.matchAll(re)].at(-1) : re.exec(t); if (!m) return; const a = m.index + m[0].lastIndexOf(m[1]); return [a, a + m[1].length];
}
export const palavrasEm = (d: Doc, p?: [number, number]): Palavra[] => (p && d.ocr?.palavras.filter(w => w.b > p[0] && w.a < p[1])) || [];

/** Lê o documento inteiro. O perímetro, se houver, só ajuda nos confrontantes. */
export function analisar(d: Doc): Ficha {
  const t = d.texto, x = limpar(t), base = lerDados(t), campos: Ficha['campos'] = {}, modo = (p?: [number, number]): Modo => (palavrasEm(d, p).some(w => w.conf < CONF_MIN || w.alt != null) ? 'duvida' : 'lido');
  const por = (k: CampoImovel, p?: Pos) => { if (p?.v) campos[k] = { v: p.v, modo: modo([p.a, p.b]), trecho: cita(t, p.a, p.b), pos: [p.a, p.b] }; };
  // "localizados entre a Rua A, a Rua B e a Etapa 4": são os limites da quadra, não o endereço
  const rua = lerLogradouro(x); if (!rua || !/\bentre\s[^;:.]{0,160}$/i.test(x.slice(Math.max(0, rua.a - 170), rua.a))) por('logradouro', rua); if (campos.logradouro && /\d/.test(t.slice(rua!.a, rua!.b).replace(/[,\s].*?\d+.*$/, ''))) campos.logradouro.modo = 'duvida'; const bairro = lerBairro(x); por('bairro', bairro); if (bairro?.deduzido) campos.bairro!.modo = 'deduzido'; por('cep', lerCep(x));
  for (const k of ['lote', 'quadra', 'proprietario', 'matricula'] as const) if (base[k]) { const p = onde(t, k, base[k]); campos[k] = { v: base[k], modo: modo(p), trecho: p ? cita(t, ...p) : '', pos: p }; }
  const l = lerLados(x), lados: Lados[] = l.length ? l.map(q => ({ lado: q.lado, v: q.v, modo: modo([q.a, q.b]), trecho: cita(t, q.a, q.b), pos: [q.a, q.b] })) : peloPerimetro(d);
  if (!campos.logradouro) { // a rua da frente é o endereço do lote
    const frente = l.find(q => q.lado === 'Frente' && ehRua(q.v)), ruas = [...new Set(lados.flatMap(q => q.v.split(/;\s*/)).filter(ehRua))], v = frente?.v ?? (ruas.length === 1 ? ruas[0] : '');
    if (v) campos.logradouro = { v, modo: 'deduzido', trecho: frente ? cita(t, frente.a, frente.b) : 'Única rua entre os confrontantes.', pos: frente && [frente.a, frente.b] };
  }
  // "para a referida alameda" é a rua do próprio imóvel; a medida da frente vai junto do nome
  const via = campos.logradouro?.v.replace(/,.*$/, ''), fr = lados.find(q => q.lado === 'Frente'), po = l.find(q => q.lado === 'Frente');
  if (fr && via && /^(?:referid|mesm|dit|citad|mencionad)[oa]\s/i.test(fr.v)) fr.v = via;
  if (fr && po) { const antes = x.slice(0, po.a), k = [...antes.matchAll(/\bfrente\b/gi)].at(-1), med = k && medidaDaFrente(x, k.index, po.b); if (med) fr.v += ' (' + med + 'm)'; }
  lados.forEach(q => { q.v = q.v[0].toUpperCase() + q.v.slice(1); });
  const sugestoes: Ficha['sugestoes'] = {}, avisos: string[] = [], donos = lerProprietarios(t), sup = lados.filter(q => q.modo === 'deduzido');
  if (donos.length > 1 && campos.proprietario) { sugestoes.proprietario = { ...campos.proprietario, modo: 'deduzido', trecho: 'Último adquirente citado.' }; delete campos.proprietario; avisos.push('O documento cita ' + donos.length + ' proprietários ou adquirentes em sequência. Confira os registros da matrícula antes de preencher o proprietário.'); }
  (Object.keys(campos) as CampoImovel[]).forEach(k => { if (campos[k]!.modo === 'deduzido') { sugestoes[k] = campos[k]; delete campos[k]; } });
  return { campos, confrontantes: lados.filter(q => q.modo !== 'deduzido'), literal: lerLiteral(t, x, l, !!poligono(d)?.vertices.some(v => v.conf?.trim())), sugestoes, sugeridos: sup, avisos };
}

/** Linhas de confrontantes para revisar: frente, fundos e o jeito que o documento usa (pontos cardeais, lados ou os dois). */
export function linhasDe(f: Ficha): Confrontante[] {
  const tem = [...new Set([...f.confrontantes, ...(f.sugeridos ?? [])].map(c => c.lado))], lateral = tem.some(k => /^Lado/.test(k)), cardeal = tem.some(k => CARDEAIS.includes(k)), fam = ['Frente', ...(cardeal || !lateral ? CARDEAIS : []), ...(lateral ? ['Lado direito', 'Lado esquerdo'] : []), 'Fundos'];
  return [...fam, ...tem.filter(k => !fam.includes(k))].map(lado => ({ lado, texto: f.confrontantes.find(c => c.lado === lado)?.v ?? '' }));
}
/** Passa a leitura para o documento. */
export function preencher(d: Doc, f: Ficha) { d.ficha = f; const x = d.dados; (Object.keys(CAMPOS) as CampoImovel[]).forEach(k => { x[k] = f.campos[k]?.v ?? ''; }); x.confrontantes = linhasDe(f); x.literal = f.literal; x.editado = true; x.conferido = undefined; }
export function origemDe(d: Doc, k: CampoImovel): Origem { const v = d.dados[k]?.trim(); return !v ? 'ausente' : d.ficha?.campos[k]?.v === v ? 'lido' : d.ficha?.sugestoes?.[k]?.v === v ? 'deduzido' : 'manual'; }
export const origemLado = (d: Doc, c: Confrontante): Origem => { const v = c.texto.trim(), tem = (l?: Lados[]) => l?.some(q => q.lado === c.lado && q.v === v); return !v ? 'ausente' : tem(d.ficha?.confrontantes) ? 'lido' : tem(d.ficha?.sugeridos) ? 'deduzido' : 'manual'; };
export const ORIGEM: Record<Origem, string> = { lido: 'Lido no documento', deduzido: 'Sugestão aceita', manual: 'Preenchido na conferência', ausente: 'Não identificado' };
export const enderecoDe = (x: DadosPlanta) => [x.logradouro, x.bairro, x.cep && 'CEP ' + x.cep].map(s => s?.trim()).filter(Boolean).join(', ');
export const cepOk = (s: string) => !s || /^\d{5}-?\d{3}$/.test(s.replace(/[.\s]/g, ''));
/** A pessoa revisou: guarda quem, quando e de onde veio cada dado. O endereço passa a sair na planta e no memorial. */
export function confirmar(d: Doc, quem: string) {
  const x = d.dados; x.confrontantes = (x.confrontantes ?? []).map(c => ({ lado: c.lado, texto: c.texto.trim(), origem: origemLado(d, c) }));
  x.conferido = { quem: quem.trim(), em: new Date().toISOString(), origem: Object.fromEntries((Object.keys(CAMPOS) as CampoImovel[]).map(k => [k, origemDe(d, k)])) }; x.endereco = enderecoDe(x); x.editado = true;
}
/** Dados confirmados, prontos para tabela: nome, valor e origem. Vazio se ninguém confirmou. */
export function linhasConferidas(x: DadosPlanta): [string, string, string][] {
  const c = x.conferido; if (!c) return []; const falta = ORIGEM.ausente;
  return [...(Object.keys(CAMPOS) as CampoImovel[]).map((k): [string, string, string] => { const v = x[k]?.trim(), o = c.origem[k]; return [CAMPOS[k], v || falta, v ? ORIGEM[o && o !== 'ausente' ? o : 'manual'] : falta]; }), ...(x.confrontantes ?? []).map((q): [string, string, string] => ['Confrontante: ' + q.lado, q.texto || falta, ORIGEM[q.texto ? q.origem ?? 'manual' : 'ausente']])];
}

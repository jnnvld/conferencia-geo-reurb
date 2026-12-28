/* Duas leituras da mesma página: monta o texto e marca os números em que elas divergem ou têm baixa confiança. */
export type Caixa = [number, number, number, number];
export interface Lida { t: string; conf: number; box: Caixa; linha: number }
/** Palavra no texto final: [a, b) são posições no texto; p é a página em "imagens". */
export interface Palavra { a: number; b: number; t: string; p: number; box: Caixa; conf: number; alt?: string; partida?: boolean; ok?: boolean }
export const CONF_MIN = 70, CONF_GRAVE = 30;
export const temNumero = (s: string) => /\d/.test(s);
/** Caractere estranho entre algarismos, como em 8.614.725,2)0: o valor lido pode estar truncado. */
export const suja = (s: string) => /\d[.,]\d*[^\d\s.,:;°º'"’”\/=mM²-]{1,2}\d/.test(s);
/** Dúvidas que impedem marcar a revisão até o usuário decidir. */
export const divergente = (w: Palavra) => w.alt != null || !!w.partida || suja(w.t) || w.conf < CONF_GRAVE;
export const duvidosa = (w: Palavra) => !w.ok && temNumero(w.t + (w.alt ?? '')) && (divergente(w) || w.conf < CONF_MIN);

const limpo = (s: string) => s.replace(/[º°˚*]/g, '°').replace(/[’‘´`′]/g, "'").replace(/[”“″]/g, '"').replace(/''/g, '"').replace(/\s/g, '').replace(/^[^0-9A-Za-zÀ-ú]+|[.,;:)\]|]+$/g, '').replace(/(\d)me?$/, '$1');
const sobre = (a: Caixa, b: Caixa) => { const x = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), y = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return x > 0.3 * Math.min(a[2] - a[0], b[2] - b[0]) && y > 0.4 * Math.min(a[3] - a[1], b[3] - b[1]); };
/** Quanto a leitura vale: letras lidas com segurança. A soma simples das confianças premiava leitura cheia de sujeira. */
export const nota = (l: Lida[]) => l.reduce((s, w) => s + (w.conf >= CONF_MIN ? w.t.length : 0) + w.conf / 1e6, 0);

export function juntar(A: Lida[], B: Lida[]): { text: string; palavras: Palavra[]; soltas: string[]; conf: number } {
  if (nota(B) > nota(A)) [A, B] = [B, A]; // a base é a leitura mais completa e segura; a outra só levanta dúvidas
  let text = ''; const palavras: Palavra[] = [], usadas = new Set<Lida>();
  A.forEach((w, i) => { if (i) text += w.linha !== A[i - 1].linha ? '\n' : ' '; palavras.push({ a: text.length, b: text.length + w.t.length, t: w.t, p: 0, box: w.box, conf: w.conf }); text += w.t; });
  A.forEach((w, i) => {
    const bs = B.filter(q => sobre(w.box, q.box)); bs.forEach(q => usadas.add(q)); if (!bs.length || bs.some(q => limpo(q.t) === limpo(w.t))) return;
    const viz = A.filter(q => bs.some(b => sobre(q.box, b.box))), igual = (q: Lida, l: Lida[]) => l.some(z => limpo(z.t) === limpo(q.t)), as = viz.filter(q => q === w || !igual(q, bs)), rs = bs.filter(q => !igual(q, viz)); if (!rs.length) return; // tira do grupo o que já coincide
    const ta = as.map(q => q.t).join(' '), tb = rs.map(q => q.t).join(' ');
    if (temNumero(w.t + (as.length === 1 ? tb : '')) && limpo(ta) !== limpo(tb)) palavras[i].alt = tb;
  });
  // "8.614.727 ,400": o número saiu em dois pedaços e a tabela pode ter ficado só com o primeiro
  palavras.forEach((w, i) => { const q = palavras[i + 1]; if (q && A[i].linha === A[i + 1].linha && /\d$/.test(w.t) && /^[.,]\d/.test(q.t)) w.partida = q.partida = true; });
  const soltas = B.filter(q => !usadas.has(q) && q.conf >= 50 && /\d{2}/.test(q.t)).map(q => q.t);
  return { text, palavras, soltas, conf: A.length ? A.reduce((s, w) => s + w.conf, 0) / A.length : 0 };
}
/** O usuário mexeu no texto: desloca as posições e abandona só as palavras tocadas. */
export function deslocar(l: Palavra[], antes: string, depois: string): Palavra[] {
  let i = 0; const n = Math.min(antes.length, depois.length); while (i < n && antes[i] === depois[i]) i++;
  let f = 0; while (f < n - i && antes[antes.length - 1 - f] === depois[depois.length - 1 - f]) f++;
  const d = depois.length - antes.length, fim = antes.length - f;
  return l.flatMap(w => (w.b <= i ? [w] : w.a >= fim ? [{ ...w, a: w.a + d, b: w.b + d }] : []));
}

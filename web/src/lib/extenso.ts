/* Número de lote ou quadra como o OCR e o cartório escrevem: "l2" por 12, "doze", "12 (doze)". Sem interface. */
const U: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const P = 'um|uma|dois|duas|tr[êeÊE]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cin[qQ][uüUÜ]enta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos';
/** Padrão de um número por extenso, para compor expressões com a opção "i". */
export const EXTENSO = `(?:${P})(?:\\s+e\\s+(?:${P}))*(?![A-Za-zÀ-ú])`;
export function porExtenso(s: string): number | null {
  const l = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+e\s+|\s+/).filter(Boolean); let n = 0; for (const p of l) { if (!U[p]) return null; n += U[p]; } return n || null;
}
/** Letras que o OCR põe no lugar de algarismos. Só troca quando já há algarismo no meio: "Quadra O" e "10o" continuam como estão. */
export const RE_CONFUSO = /^(?=[0-9lIO]*\d)(?=[0-9lIO]*[lIO])[0-9lIO]+$/;
/** "Rua IOI", "lote Ol": depois de rótulo, só letras que parecem algarismos, com ao menos um O. */
export const RE_SO_LETRAS = /^(?=[lIO]*O)(?=[lIO]*[lI])[lIO]{2,4}$/;
export const comoNumero = (s: string) => s.replace(/[lI]/g, '1').replace(/O/g, '0');
/** Algarismo no meio de palavra é letra mal lida ("A1ameda"). Mantém o tamanho, para as posições continuarem valendo. */
export const letrasNoLugar = (s: string) => s.replace(/(?<![\p{L}\p{N}])\p{L}[\p{L}0156]*[015][\p{L}015]*\p{L}(?![\p{L}\p{N}])/gu, w => ((w.match(/\p{L}/gu)?.length ?? 0) < 4 ? w : w.replace(/[015]/g, (c, i: number) => { const r = c === '1' ? 'l' : c === '0' ? 'o' : 's'; return /\p{Lu}/u.test(w[i + 1] ?? '') ? r.toUpperCase() : r; })));
export const semConfusao = (s: string) => (RE_CONFUSO.test(s) ? comoNumero(s) : s);

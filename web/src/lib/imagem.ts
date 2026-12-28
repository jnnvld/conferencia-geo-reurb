/* Limpeza da página antes do OCR. Contas sobre os pixels, sem interface: fundo, carimbos, inclinação e linhas. */
type Bytes = Uint8Array | Uint8ClampedArray;
const BL = 48;

/** Claridade do papel em cada bloco (percentil 90 do canal), para tirar sombra e amarelado. */
function fundo(d: Bytes, w: number, h: number, canal: number) {
  const nx = Math.ceil(w / BL), ny = Math.ceil(h / BL), g = new Float32Array(nx * ny), H = new Uint32Array(256);
  for (let by = 0; by < ny; by++) for (let bx = 0; bx < nx; bx++) {
    H.fill(0); let n = 0; const x1 = Math.min(w, (bx + 1) * BL), y1 = Math.min(h, (by + 1) * BL);
    for (let y = by * BL; y < y1; y += 2) for (let x = bx * BL; x < x1; x += 2) { H[d[(y * w + x) * 4 + canal]]++; n++; }
    let k = 255, s = H[255]; while (k > 0 && s < n * 0.1) s += H[--k]; g[by * nx + bx] = Math.max(90, k);
  }
  const m = new Float32Array(nx * ny); // o maior dos vizinhos: um bloco só de tinta não vira "papel"
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let v = 0; for (let j = Math.max(0, y - 1); j <= Math.min(ny - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(nx - 1, x + 1); i++) v = Math.max(v, g[j * nx + i]); m[y * nx + x] = v; }
  return { m, nx, ny };
}
/** Duas versões em cinza: "limpa" (sem sombra nem tinta colorida) e "simples" (só a luminosidade original). */
export function tratar(d: Bytes, w: number, h: number): { limpa: Uint8Array; simples: Uint8Array } {
  const limpa = new Uint8Array(w * h), simples = new Uint8Array(w * h), F = [0, 1, 2].map(c => fundo(d, w, h, c)), { nx, ny } = F[0], v = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(ny - 1, (y + 0.5) / BL - 0.5)), y0 = Math.floor(fy), y1 = Math.min(ny - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, fx = Math.max(0, Math.min(nx - 1, (x + 0.5) / BL - 0.5)), x0 = Math.floor(fx), x1 = Math.min(nx - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) { const m = F[c].m, a = m[y0 * nx + x0] * (1 - tx) + m[y0 * nx + x1] * tx, b = m[y1 * nx + x0] * (1 - tx) + m[y1 * nx + x1] * tx; v[c] = Math.min(255, d[i * 4 + c] / (a * (1 - ty) + b * ty) * 255); }
      const mx = Math.max(v[0], v[1], v[2]), mn = Math.min(v[0], v[1], v[2]);
      limpa[i] = mx - mn > 60 && mx > 140 ? 255 : 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2];
      simples[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    }
  }
  return { limpa, simples };
}
/** Inclinação das linhas de texto, em graus (positiva: descem para a direita). Zero quando não há certeza. */
export function inclinacao(g: Uint8Array, w: number, h: number): number {
  const px: number[] = [], py: number[] = [], total = g.reduce((s, v) => s + (v < 140 ? 1 : 0), 0), passo = Math.max(1, Math.floor(total / 60000)); let k = 0;
  for (let i = 0; i < g.length; i++) if (g[i] < 140 && k++ % passo === 0) { px.push(i % w); py.push((i / w) | 0); }
  if (px.length < 300) return 0; const H = new Float64Array(h + 2 * Math.ceil(w * 0.1) + 2), o = Math.ceil(w * 0.1);
  const nota = (gr: number) => { H.fill(0); const t = Math.tan(gr * Math.PI / 180); for (let i = 0; i < px.length; i++) H[Math.round(py[i] - px[i] * t) + o]++; let s = 0; for (let i = 1; i < H.length; i++) s += (H[i] - H[i - 1]) ** 2; return s; };
  let a = 0, m = nota(0); const zero = m; for (let t = -5; t <= 5.001; t += 0.25) { const s = nota(t); if (s > m) { m = s; a = t; } }
  const c = a; for (let t = c - 0.25; t <= c + 0.2501; t += 0.05) { const s = nota(t); if (s > m) { m = s; a = t; } }
  return Math.abs(a) >= 4.9 || Math.abs(a) < 0.1 || m < zero * 1.05 ? 0 : Math.round(a * 100) / 100;
}
/** Apaga traços longos (linhas de tabela e sublinhados); letras não têm traços desse comprimento. */
export function tirarLinhas(g: Uint8Array, w: number, h: number) {
  const apaga = new Uint8Array(g.length);
  const varre = (n: number, len: number, em: (i: number, j: number) => number, min: number) => { for (let i = 0; i < n; i++) { let ini = -1, fim = -1; for (let j = 0; j <= len; j++) { if (j < len && g[em(i, j)] < 150) { if (ini < 0) ini = j; fim = j; } else if (ini >= 0 && (j === len || j - fim > 2)) { if (fim - ini >= min) for (let q = ini; q <= fim; q++) apaga[em(i, q)] = 1; ini = -1; } } } };
  varre(h, w, (i, j) => i * w + j, Math.max(150, w * 0.06)); varre(w, h, (i, j) => j * w + i, Math.max(120, h * 0.035));
  const borda = (i: number) => { if (i >= 0 && i < g.length && !apaga[i] && g[i] >= 150) g[i] = 255; };
  for (let i = 0; i < g.length; i++) if (apaga[i]) { borda(i - w); borda(i + w); borda(i - 1); borda(i + 1); }
  for (let i = 0; i < g.length; i++) if (apaga[i]) g[i] = 255;
}
/** Limiar adaptativo de Sauvola: cada ponto é comparado com a vizinhança dele, para sombra forte e papel manchado. "rigor" maior apaga mais; "contraste" maior escurece a tinta fraca. */
export function adaptar(g: Uint8Array, w: number, h: number, { rigor = 0.12, contraste = 1, raio = Math.max(8, Math.round(Math.min(w, h) / 90)) } = {}): Uint8Array {
  const o = new Uint8Array(w * h), r = raio, S = new Float64Array(w), Q = new Float64Array(w); // somas por coluna: não guarda a página inteira de novo
  const v = (i: number) => { const x = (g[i] - 255) * contraste + 255; return x < 0 ? 0 : x; };
  const linha = (y: number, s: number) => { for (let x = 0, i = y * w; x < w; x++, i++) { const a = v(i); S[x] += s * a; Q[x] += s * a * a; } };
  for (let y = 0; y < Math.min(h, r); y++) linha(y, 1);
  for (let y = 0; y < h; y++) {
    if (y + r < h) linha(y + r, 1); if (y - r - 1 >= 0) linha(y - r - 1, -1); const ny = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1; let s = 0, q = 0;
    for (let x = 0; x < Math.min(w, r); x++) { s += S[x]; q += Q[x]; }
    for (let x = 0; x < w; x++) { if (x + r < w) { s += S[x + r]; q += Q[x + r]; } if (x - r - 1 >= 0) { s -= S[x - r - 1]; q -= Q[x - r - 1]; } const n = ny * (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1), m = s / n, d = Math.sqrt(Math.max(0, q / n - m * m)); o[y * w + x] = v(y * w + x) <= m * (1 + rigor * (d / 128 - 1)) ? 0 : 255; }
  }
  return o;
}

/** Recorta a foto em um quadrado e reduz, no aparelho: só a miniatura vai para o servidor, sem os dados de local da câmera. */
export async function reduzirFoto(f: File, lado = 256): Promise<string> {
  let b: ImageBitmap; try { b = await createImageBitmap(f); } catch { throw new Error('Não foi possível abrir esta imagem. Use uma foto em JPG, PNG ou WebP.'); }
  const m = Math.min(b.width, b.height), t = document.createElement('canvas'); t.width = t.height = lado; const x = t.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, lado, lado); x.imageSmoothingQuality = 'high'; x.drawImage(b, (b.width - m) / 2, (b.height - m) / 2, m, m, 0, 0, lado, lado); b.close();
  for (const q of [.86, .7, .5]) { const u = t.toDataURL('image/jpeg', q); if (u.length <= 80000) return u; } throw new Error('A foto ficou grande demais. Escolha outra.');
}
/** Logomarca inteira, sem recorte, sobre fundo branco, com as sobras brancas ou transparentes em volta aparadas. */
export async function reduzirLogo(f: File): Promise<string> {
  let b: ImageBitmap; try { b = await createImageBitmap(f); } catch { throw new Error('Não foi possível abrir esta imagem. Use a logomarca em PNG, JPG ou WebP.'); }
  const tela = (w: number, h: number) => { const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(w)); t.height = Math.max(1, Math.round(h)); const x = t.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.imageSmoothingQuality = 'high'; return { t, x }; };
  const k = Math.min(1, 1600 / Math.max(b.width, b.height)), { t: a, x } = tela(b.width * k, b.height * k); x.drawImage(b, 0, 0, a.width, a.height); b.close();
  const p = x.getImageData(0, 0, a.width, a.height).data; let x0 = a.width, y0 = a.height, x1 = -1, y1 = -1; for (let j = 0, i = 0; j < a.height; j++) for (let c = 0; c < a.width; c++, i += 4) if (Math.min(p[i], p[i + 1], p[i + 2]) < 245) { if (c < x0) x0 = c; if (c > x1) x1 = c; if (j < y0) y0 = j; y1 = j; }
  if (x1 < 0) throw new Error('A logomarca ficou toda branca. Use uma versão que apareça em papel branco.'); const w = x1 - x0 + 1, h = y1 - y0 + 1;
  for (const [m, q] of [[1, .9], [1, .75], [.7, .75], [.5, .7]]) { const e = Math.min(1, 720 / w, 260 / h) * m, { t, x: z } = tela(w * e, h * e); z.drawImage(a, x0, y0, w, h, 0, 0, t.width, t.height); const u = t.toDataURL('image/jpeg', q); if (u.length <= 80000) return u; } throw new Error('A logomarca ficou grande demais. Escolha outra imagem.');
}

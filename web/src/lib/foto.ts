/** Recorta a foto em um quadrado e reduz, no aparelho: só a miniatura vai para o servidor, sem os dados de local da câmera. */
export async function reduzirFoto(f: File, lado = 256): Promise<string> {
  let b: ImageBitmap; try { b = await createImageBitmap(f); } catch { throw new Error('Não foi possível abrir esta imagem. Use uma foto em JPG, PNG ou WebP.'); }
  const m = Math.min(b.width, b.height), t = document.createElement('canvas'); t.width = t.height = lado; const x = t.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, lado, lado); x.imageSmoothingQuality = 'high'; x.drawImage(b, (b.width - m) / 2, (b.height - m) / 2, m, m, 0, 0, lado, lado); b.close();
  for (const q of [.86, .7, .5]) { const u = t.toDataURL('image/jpeg', q); if (u.length <= 80000) return u; } throw new Error('A foto ficou grande demais. Escolha outra.');
}

/* Leitor mínimo de XML (KML, LandXML, GML, GPX, Office): sem DTD e sem entidades externas. */
export function parseXml(src) {
  const root = { name: '', children: [], text: '', nos: [] }, stack = [root], ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([^\s<>\/="'!?]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g;
  let m, at = 0;
  const bad = () => { throw new Error('O arquivo não é um XML válido.'); };
  src = src.replace(/^\ufeff/, '');
  while ((m = re.exec(src))) {
    if (m.index !== at) bad(); at = re.lastIndex; const top = stack[stack.length - 1];
    const t = m[1] !== undefined ? m[1] : m[6] !== undefined ? dec(m[6]) : null; if (t !== null) { top.text += t; if (top !== root) top.nos.push(t); }
    else if (m[3]) {
      const name = m[3].split(':').pop();
      if (m[2]) { if (stack.length < 2 || top.name !== name) bad(); stack.pop(); } else { const e = { name, attrs: {}, children: [], text: '', nos: [] }; for (const a of m[4].matchAll(/([^\s="']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.attrs[a[1].split(':').pop()] = dec(a[2] ?? a[3]); top.children.push(e); top.nos.push(e); if (!m[5]) stack.push(e); }
    }
  }
  if (at !== src.length || stack.length !== 1 || root.children.length !== 1) bad();
  return root.children[0];
}

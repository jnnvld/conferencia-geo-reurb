/* Conferência: transforma os cálculos em inconsistências e monta o relatório. Sem interface. */
import { Geo } from './geo.js';
const F = Geo.fmt;
const NOTICE = 'Documento de apoio. Não substitui a conferência do responsável técnico nem a ART/RRT/TRT.';

function crsOrigin(parsed, crs) {
  if (Geo.isLocal(crs)) return 'sistema local/arbitrário informado pelo usuário';
  const d = parsed.crs; if (d.datum === crs.datum && d.zone === crs.zone && d.south === crs.south) return 'identificado no documento e confirmado pelo usuário';
  return d.datum && d.zone ? 'sistema informado pelo usuário, diferente do que consta no documento' : 'sistema informado pelo usuário, não consta do documento';
}
const newReview = () => ({ table: false, crs: false, who: '', log: [] });

// Devolve { check, findings, blocked }. "blocked" impede exportar; "info" não conta como pendência.
function evaluate(p, crs, parsed, o) {
  const L = [], add = (what, basis, sev, action, x) => L.push(Object.assign({ what, basis, sev, action }, x));
  const v = p.vertices, out = { check: null, findings: L, blocked: false, topo: null };
  const stop = (...a) => { add(...a); out.blocked = true; return out; };
  parsed.notes.forEach(n => add(n, 'Leitura do documento', 'Verificar', 'Conferir no documento original.', { info: !parsed.crs.notes.includes(n) }));
  if (!Geo.isReady(crs) || !crs.datum) { add('Datum ou fuso não informado.', 'Sem o sistema, as coordenadas não têm posição definida.', 'Impeditiva', 'Escolher e confirmar o sistema de coordenadas.'); out.blocked = true; }
  Geo.applyGeographic(v, crs); Geo.recomputeDerived(v);
  if (v.some(x => x.e == null || x.n == null || !isFinite(x.e) || !isFinite(x.n))) { const q = v.findIndex(x => x.e == null || x.n == null || !isFinite(x.e) || !isFinite(x.n)), a = v[q - 1], c = q > 0 && v[q].derived && a.arco && a.az == null; return stop('Há vértice sem coordenada E/N calculada: ' + (v[q].name || 'linha ' + (q + 1)) + '.' + (c ? ' O lado anterior é uma curva sem azimute da corda, e só com raio e desenvolvimento não dá para saber a direção.' : ''), 'Leitura do documento', 'Impeditiva', parsed.geographic ? 'Escolher o datum e o fuso.' : c ? 'Informar o azimute da corda ou as coordenadas do vértice.' : 'Completar a tabela com base no documento.'); }
  if (!Geo.isLocal(crs) && v.filter(x => x.e >= 1e6 && x.n < 1e6).length > v.length / 2)
    return stop('E e N parecem trocados: os valores de E estão na casa dos milhões e os de N, não.', 'Ordem de grandeza das coordenadas UTM', 'Impeditiva', 'Conferir no documento e trocar as colunas, se for o caso.', { fix: { type: 'swap', label: 'Trocar E e N' } });

  const c = out.check = Geo.verify(v, Geo.isReady(crs) ? crs : { datum: 'LOCAL' }, o.mode, o.tol), T = out.topo = Geo.topology(v), nm = i => v[i % v.length].name, side = i => nm(i) + '–' + nm(i + 1);
  c.suggestions.forEach(s => {
    const t = ['E', 'N'].map(k => { const q = s['slip' + k]; return q ? 'em ' + k + ', o ' + q.pos + 'º algarismo ("' + q.from + '") pode ser "' + q.to + '"' : ''; }).filter(Boolean).join('; ');
    add('Vértice suspeito: ' + nm(s.i) + '. Os dois lados vizinhos falham e indicam E ' + F(s.e, 3) + ' e N ' + F(s.n, 3) + ' (a ' + F(s.move, 2) + ' m do valor lido)' + (t ? '. Possível erro de leitura: ' + t : '') + '.', 'Azimutes e distâncias dos lados vizinhos', 'Verificar', 'Conferir o número no documento antes de aceitar.', { fix: { type: 'coord', i: s.i, e: s.e, n: s.n, label: 'Aceitar valor' }, at: s.i });
  });
  c.rows.forEach((r, i) => {
    if (r.status !== 'fail') return; const m = [];
    if (!r.okD) m.push((v[i].arco ? 'desenvolvimento da curva de raio ' + F(v[i].arco.raio, 2) + ' m: ' : 'distância ') + F(v[i].dist, 3) + ' m no documento e ' + F(r.dist, 3) + ' m calculada');
    if (!r.okA) m.push('azimute ' + Geo.dms(v[i].az) + ' no documento e ' + Geo.dms(r.az) + ' calculado');
    add('Lado ' + side(i) + ': ' + m.join('; ') + '.', 'Cálculo pelas coordenadas; tolerância de ' + F(c.tolDist, 3) + ' m' + (r.tolAz ? ' e ' + F(r.tolAz, 0) + '"' : ''), 'Saneável', 'Conferir a leitura; se estiver correta, pedir esclarecimento ao responsável técnico.', { at: i });
  });
  v.forEach((x, i) => {
    if (x.arco) {
      const g = Geo.arcOf(v, i, c.rows[i].corda), t = 'O lado ' + side(i) + ' é uma curva de raio ' + F(x.arco.raio, 2) + ' m';
      if (!g) add(t + ', mas a distância entre os vértices (' + F(c.rows[i].corda, 2) + ' m) é maior que o diâmetro. Foi desenhado como reta.', 'Geometria do arco', 'Saneável', 'Conferir o raio e as coordenadas.', { at: i });
      else if (!g.s) add(t + ', e o documento não diz para que lado. Foi desenhado como reta.', 'Leitura do documento', 'Saneável', 'Escolher o lado em Lados em curva, na etapa 2.', { at: i });
      else add(t + ', à ' + (x.arco.esq ? 'esquerda' : 'direita') + ' de quem segue de ' + nm(i) + ' para ' + nm(i + 1) + ', com corda de ' + F(g.chord, 2) + ' m e desenvolvimento de ' + F(g.len, 2) + ' m. Está desenhado e calculado como arco.' + (x.arco.inferido ? ' O documento não diz o lado: ele foi deduzido porque só assim a área confere.' : ''), 'Leitura do documento', 'Verificar', 'Conferir o lado da curva no desenho.', { info: !x.arco.inferido, at: i });
    }
    if (x.irregular) add('O lado ' + side(i) + ' é uma linha irregular de ' + F(x.irregular, 2) + ' m sem pontos intermediários no documento. Está desenhado como reta de ' + F(c.rows[i].corda, 2) + ' m; a área e o perímetro calculados não têm como coincidir com os declarados.', 'Leitura do documento', 'Saneável', 'Completar os pontos em Lado irregular, na etapa 2, com a planta original ou um levantamento.', { at: i });
  });
  const closes = v.some(x => x.derived), last = v[v.length - 1], miss = v.filter((x, i) => ((x.az == null && !x.arco) || x.dist == null) && !(closes && i === v.length - 1)).length;
  out.semMedidas = !!parsed.table && !parsed.notes.some(t => /ileg[ií]vel/i.test(t)) && v.every(x => x.az == null && (x.dist == null || x.arco)); // desenho ou tabela só de coordenadas: não há o que confrontar
  if (out.semMedidas) add('O arquivo traz só as coordenadas, sem azimutes e distâncias declarados. As medidas foram calculadas e não há o que confrontar.', 'Leitura do documento', 'Verificar', 'Se houver certidão ou memorial, usar Comparar com outro documento.', { info: true });
  else if (miss) add(miss + ' de ' + v.length + ' lados sem azimute ou distância no documento; não foram conferidos.', 'Leitura do documento', 'Verificar', 'Conferir se os dados constam e completar.', { info: false });
  if (c.terrain) add('As distâncias aparentam ser de terreno, não UTM.', 'Só o plano topográfico local fecha com os valores declarados', 'Verificar', 'Confirmar com o responsável técnico o tipo de distância. Não é erro de medida.', { info: true });
  if (p.area) { const t = c.tolArea + (p.areaRes || 0), d = c.area - p.area; if (Math.abs(d) > t) add('Área: ' + F(p.area, 2) + ' m² no documento e ' + F(c.area, 2) + ' m² calculada (diferença de ' + F(d, 2) + ' m²).', 'Fórmula de Gauss; tolerância de ' + F(t, 2) + ' m²', 'Saneável', 'Conferir a área declarada e os vértices.'); }
  if (p.perimeter) { const d = c.perimeter - p.perimeter; if (Math.abs(d) > c.tolPer) add('Perímetro: ' + F(p.perimeter, 2) + ' m no documento e ' + F(c.perimeter, 2) + ' m calculado.', 'Soma dos lados; tolerância de ' + F(c.tolPer, 3) + ' m', 'Saneável', 'Conferir o perímetro declarado e os lados.'); }
  T.cross.forEach(x => add('Os lados ' + side(x[0]) + ' e ' + side(x[1]) + ' se cruzam.', 'Geometria do polígono', 'Impeditiva', 'Conferir a ordem e as coordenadas dos vértices.', { at: x[0] }));
  T.repeated.forEach(x => add('Os vértices ' + nm(x[0]) + ' e ' + nm(x[1]) + ' têm a mesma coordenada.', 'Geometria do polígono', 'Saneável', 'Excluir a repetição ou corrigir a coordenada.', { at: x[1] }));
  if (T.missing.length) add('Sequência de vértices incompleta: falta(m) ' + T.missing.slice(0, 8).join(', ') + (T.missing.length > 8 ? '...' : '') + '.', 'Numeração dos vértices', 'Verificar', 'Conferir se algum vértice deixou de ser lido.');
  if (c.area < 0.01) add('A área calculada é nula.', 'Fórmula de Gauss', 'Impeditiva', 'Conferir as coordenadas.');
  if (last.derived) {
    if (last.az != null && last.dist != null) { const e = Geo.polar(Geo.forward(last, last.az, Geo.reach(last)), v[0]).dist; out.closure = { linear: e, ratio: e > 0.0005 ? Math.round(c.perimeter / e) : null }; add('Fechamento por azimute e distância: erro linear de ' + F(e, 3) + ' m' + (out.closure.ratio ? ', relativo de 1:' + F(out.closure.ratio, 0) : '') + '. O erro não foi distribuído. O erro angular não foi calculado por falta de ângulos internos.', 'Caminhamento', 'Verificar', 'Avaliar se o erro é aceitável.', { info: true }); }
    else add('O caminhamento não volta ao ponto inicial: falta um lado de ' + F(Geo.polar(last, v[0]).dist, 2) + ' m entre ' + last.name + ' e ' + nm(0) + '.', 'Caminhamento', 'Impeditiva', 'Conferir se todos os lados foram lidos.');
    add('Referência de norte: ' + (parsed.north ? 'norte/azimute ' + parsed.north + '.' : 'não declarada no documento.'), 'Leitura do documento', 'Verificar', 'Azimutes magnéticos precisam da declinação da época.', { info: true });
  }
  if (Geo.isReady(crs) && !Geo.isLocal(crs)) {
    const range = v.some(x => x.e < 1e5 || x.e > 9e5 || x.n < 0 || x.n > 1e7);
    if (range) add('Há coordenadas fora da faixa UTM.', 'Limites da projeção UTM', 'Impeditiva', 'Conferir os números e o sistema.');
    else {
      const k = Geo.transformKind(crs.datum);
      if (k === 'parametros') add(Geo.DATUMS[crs.datum].label + ' será convertido por parâmetros, com precisão da ordem de metros. Isso afeta o KML e as latitudes/longitudes em SIRGAS 2000, não o DXF.', 'Grade NTv2 do IBGE não carregada', 'Verificar', 'Carregar a grade .gsb para melhor precisão.', { info: true });
      if (k === 'sem-grade') add(Geo.DATUMS[crs.datum].label + ' não pode ser convertido para KML sem a grade NTv2 do IBGE.', 'Não há transformação confiável sem a grade', 'Verificar', 'Carregar a grade .gsb.', { info: true });
      try { const w = Geo.toWGS84(v[0].e, v[0].n, crs); if (!Geo.inMata(w)) add('O perímetro cai fora de Mata de São João (latitude ' + w.lat.toFixed(5) + ', longitude ' + w.lon.toFixed(5) + ').', 'Malha municipal do IBGE (2025)', 'Verificar', 'Conferir o datum, o fuso e as coordenadas.', { info: true }); } catch (e) { if (k === 'grade') add(e.message, 'Grade NTv2', 'Verificar', 'Conferir a grade e as coordenadas.', { info: true }); }
    }
  }
  return out;
}

const csv = rows => '\ufeff' + rows.map(r => r.map(c => { let s = String(c == null ? '' : c); if (/^[=+@\t\r]|^-(?!\d)/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }).join(';')).join('\r\n') + '\r\n';
function report(o) { // { file, crs, parsed, polys: [{ p, res }] }
  const R = [['RELATÓRIO DE CONFERÊNCIA'], ['Arquivo de origem', o.file], ['Data', new Date().toLocaleString('pt-BR')], ['Sistema usado', Geo.describe(o.crs)], ['Origem do sistema', crsOrigin(o.parsed, o.crs)], ['Conferido por', o.parsed.review.who || 'não informado'], ['Aviso', NOTICE]]; (o.zonas || []).forEach((z, i) => R.push(['Zoneamento' + (o.zonas.length > 1 ? ', perímetro ' + (i + 1) : ''), z, o.notaZonas])); R.push([]);
  R.push(['Nº', 'Documento/folha', 'Inconsistência', 'Fundamento', 'Gravidade', 'Providência']); let k = 0;
  o.polys.forEach(q => q.res.findings.forEach(f => R.push([++k, o.file, f.what, f.basis, f.sev, f.action]))); if (!k) R.push(['', o.file, 'Nenhuma inconsistência encontrada', '', '', '']);
  R.push([], ['Correções manuais'], ['Data', 'Quem', 'Vértice', 'Campo', 'Valor lido', 'Valor corrigido', 'Trecho de origem']); o.parsed.review.log.forEach(l => R.push([l.when, l.who || 'não informado', l.vertex, l.field, l.read, l.value, l.source])); if (!o.parsed.review.log.length) R.push(['nenhuma']);
  R.push([], ['Perímetro', 'Vértice', 'E (m)', 'N (m)', 'Azimute no documento', 'Azimute calculado', 'Distância no documento', 'Distância calculada', 'Diferença (m)', 'Situação', 'Curva', 'Confrontante']);
  o.polys.forEach((q, i) => q.res.check && q.p.vertices.forEach((v, j) => { const r = q.res.check.rows[j]; R.push([i + 1, v.name, F(v.e, 3), F(v.n, 3), v.az == null ? '' : Geo.dms(v.az), Geo.dms(r.az), F(v.dist, 3), F(r.dist, 3), F(r.dDist, 3), { ok: 'Confere', fail: 'Não confere', none: 'Sem dados' }[r.status], v.arco ? 'raio ' + F(v.arco.raio, 2) + ' m' + (v.arco.esq == null ? '' : v.arco.esq ? ', à esquerda' : ', à direita') + '; corda ' + F(r.corda, 3) + ' m' : '', v.conf]); }));
  return csv(R);
}
export const Conf = { evaluate, report, csv, crsOrigin, newReview, NOTICE };

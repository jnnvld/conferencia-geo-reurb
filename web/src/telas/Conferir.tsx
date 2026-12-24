/* Tela "Conferir documento": enviar, revisar, confirmar o sistema, conferir e exportar. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { Sample } from '../motor/amostra.js';
import { writePDF } from '../motor/pdf.js';
import { FOLHAS } from '../motor/planta.js';
import type { Avaliacao, Cena, Folha, Poligono, Vertice } from '../motor/tipos';
import { baixar, erro, nomeArquivo } from '../lib/arquivos';
import { abertas as divergencias, mudarTexto, mudouTexto, TEXTO, aplicar, avaliar, duvidas, cena, editar, excluir, incluir, ler, lerDados, mostrar, novoDoc, numero, planta, poligono, ROTULO, temKml, travas, trocarSistema, type Campo, type Config, type Doc } from '../lib/documento';
import { comparar, type Comparacao } from '../lib/comparar';
import { AVISO_ZONAS, carregarZonas, enquadrar, FONTE_ZONAS, textoZonas, type Enquadramento } from '../lib/zonas';
import { Duvidas, TrechoVertice } from './Duvidas';
import { AVISO_EARTH, kmzConferencia } from '../lib/earth';
import { garantirGrade } from '../lib/grades';
import { formasDe, geojson, landxml, tabela, zipShapefile } from '../lib/saidas';
import { pendenciasMemorial, zipMemorial } from '../lib/memorial';
import { Lados } from './Lados';
import { ehVetor } from '../lib/vetores';
import { lerArquivos, verPdf } from '../lib/leitor';
import { Desenho, formas, type Forma } from './Desenho';
import { Mapa, type DadosMapa } from './Mapa';
import { Baixar, DOCS, Entrada, Icone, Marca, OpcoesMalha, Sistema, Soltar, Status, type Msg } from './pecas';

const F = Geo.fmt, NADA: Msg = { t: '' };
/** Só PDF e imagem têm o que mostrar; os demais aparecem no texto e no desenho. */
const temOriginal = (f: File) => /\.(pdf|png|jpe?g|webp|bmp)$/i.test(f.name) || f.type === 'application/pdf' || (f.type.startsWith('image/') && !ehVetor(f)); // o navegador chama DXF de imagem
const numeroOuVazio = (s: string) => !s || numero(s) != null;
let seq = 0; const ids = new WeakMap<object, number>(), idDe = (v: object) => { let i = ids.get(v); if (!i) ids.set(v, i = ++seq); return i; };
interface Props { doc: Doc; /** Muda a cada "tocar". */ versao: number; tocar: () => void; cfg: Config; setCfg: (c: Config) => void; novo: (d: Doc) => void; item: { nome: string; voltar: () => void } | null; mapa: boolean; ligarMapa: () => void; visivel: boolean }

export function Conferir({ doc, versao, tocar, cfg, setCfg, novo, item, mapa, ligarMapa, visivel }: Props) {
  const [st, setSt] = useState<Msg>(() => doc.ocr ? { t: 'Lido por OCR. Compare os números com o original.' } : NADA), [prog, setProg] = useState<number | null>(null), [pag, setPag] = useState(''), [ocr, setOcr] = useState(false);
  const [original, setOriginal] = useState(false), [sel, setSel] = useState(-1), [rev, setRev] = useState<Msg>(NADA), [exp, setExp] = useState<Msg>(NADA), [ver, setVer] = useState<'desenho' | 'planta'>('desenho');
  const txt = useRef<HTMLTextAreaElement>(null), tab = useRef<HTMLTableSectionElement>(null), quemRef = useRef<HTMLSpanElement>(null);
  const set = (x: Partial<Config>) => setCfg({ ...cfg, ...x }), p = poligono(doc), L = doc.leitura, [, digitou] = useState(0);

  const antes = useRef<{ chave: string; itens: Forma[] | null }>({ chave: '', itens: null });
  // Recalcula quando o documento, os dados ou a configuração mudam; digitar no texto não muda a tabela já lida.
  const { res, cn, falha, falhaPlanta, itens, zn, mp } = useMemo(() => {
  let res: Avaliacao | null = null, cn: Cena | null = null, falha = '', folhas: Folha[] | null = null, falhaPlanta = '';
  if (p) {
    res = avaliar(doc, p, cfg);
    if (res.check) { try { cn = cena(doc, p, res, cfg); } catch (e) { falha = erro(e); } if (ver === 'planta') try { folhas = planta(doc, p, res, cfg).sheets; } catch (e) { falhaPlanta = erro(e); } }
  }
  const alvo = ver === 'planta' ? folhas?.flatMap(f => f.items) : cn?.items, chave = alvo ? JSON.stringify(alvo) : '';
  const itens = !alvo ? null : chave === antes.current.chave ? antes.current.itens : formas(alvo, (cn ?? { layers: {} }).layers, ver === 'planta'); antes.current = { chave, itens };
  const zn = p && res?.check ? enquadrar(p.vertices, doc.crs) : null;
  let mp: DadosMapa | null = null;
  if (p && res?.check && Geo.isReady(doc.crs) && !Geo.isLocal(doc.crs)) try { const w = p.vertices.map(v => ({ nome: v.name, ...Geo.toWGS84(v.e, v.n, doc.crs) })); mp = { linhas: [{ pts: Geo.densify(p.vertices).map(v => { const q = Geo.toWGS84(v.e, v.n, doc.crs); return [q.lat, q.lon]; }), fechada: true }], pontos: w, zonas: zn?.zonas }; } catch { mp = null; }
  return { res, cn, falha, falhaPlanta, itens, zn, mp };
  }, [doc, versao, cfg, ver, p]); // eslint-disable-line
  const impede = res?.findings.find(f => f.sev === 'Impeditiva')?.what;
  const vazio = !p ? 'O desenho aparece aqui depois da leitura.' : (ver === 'planta' ? falhaPlanta : falha) || impede || 'Nada para mostrar.';

  useEffect(() => { if (!Geo.isLocal(doc.crs)) garantirGrade(doc.crs.datum).then(ok => { if (ok) { trocarSistema(doc, {}); tocar(); } }); }, [doc, doc.crs.datum]); // eslint-disable-line

  const temP = !!p; useEffect(() => { if (temP) carregarZonas().then(ok => { if (ok) tocar(); }); }, [temP]); // eslint-disable-line

  const parar = useRef<AbortController | null>(null), lendo = prog != null, mudou = mudouTexto(doc);
  /** Pergunta antes de jogar fora correções digitadas na tabela. */
  const segue = (acao: string) => { const n = L?.review.log.filter(x => x.field !== TEXTO).length ?? 0; return !n || confirm(acao + ' descarta ' + n + ' correção(ões) ou decisão(ões) registradas na tabela. Continuar?'); };
  const reler = (a?: number, b?: number, ok = NADA) => { if (segue('Ler de novo')) aposLer(doc, ler(doc, a, b, cfg.quem), ok); };
  /** Toda correção guarda quem a fez. */
  const comNome = () => { if (cfg.quem.trim()) return true; setRev({ t: 'Informe quem está conferindo antes de corrigir. O nome fica registrado em cada correção.', ruim: true }); quemRef.current?.querySelector('input')?.focus(); return false; };
  function aposLer(d: Doc, e: string | null, ok: Msg) { setSel(-1); setRev(NADA); setExp(NADA); setSt(e ? { t: e, ruim: true } : ok); if (d === doc) tocar(); else novo(d); }
  async function receber(files: File[], comOcr = ocr) {
    if (lendo || (!item && !segue('Abrir outro documento'))) return; const ac = parar.current = new AbortController(); setProg(0);
    try {
      const r = await lerArquivos(files, { pages: pag, forceOcr: comOcr, sinal: ac.signal }, (q, m) => { setProg(q); setSt({ t: ac.signal.aborted ? 'Cancelando ao fim desta página…' : m + '…' }); }), m = lerDados(r.text);
      const d = novoDoc({ arquivo: files.map(f => f.name).join(', '), arquivos: files, texto: r.text, extraido: r.text, ocr: r.ocrPages ? { paginas: r.ocrPages, conf: r.confidence, palavras: r.palavras, imagens: r.imagens, soltas: r.soltas } : null, titulo: files[0].name.replace(/\.[^.]+$/, '').toUpperCase() }); Object.assign(d.dados, m);
      setOriginal(false); aposLer(d, ler(d), { t: r.ocrPages ? 'Lido por OCR em ' + r.ocrPages + ' página(s), confiança média de ' + Math.round(r.confidence ?? 0) + '%. Compare os números com o original.' : files.some(ehVetor) ? 'Desenho lido. Os vértices estão na tabela da etapa 2.' : 'Texto extraído do arquivo.' });
    } catch (e) { setSt({ t: erro(e), ruim: true }); } finally { setProg(null); }
  }
  function trecho() { const t = txt.current; if (!t || t.selectionEnd - t.selectionStart < 40) { setSt({ t: 'Selecione no texto o trecho com a descrição do perímetro.', ruim: true }); return; } reler(t.selectionStart, t.selectionEnd, { t: 'Lido só o trecho selecionado.' }); }
  function exemplo() { if (!item && !segue('Abrir o exemplo')) return; const d = novoDoc({ arquivo: 'exemplo fictício', texto: Sample.memorial(Sample.LOTE, Sample.CRS24, 3), titulo: 'LOTE EXEMPLO' }); setOriginal(false); aposLer(d, ler(d), { t: 'Exemplo com dados fictícios.' }); }

  function escolher(i: number, foco?: boolean) {
    setSel(i); const v = p?.vertices[i], t = txt.current;
    if (foco) { const r = tab.current?.rows[i]; r?.scrollIntoView({ block: 'center' }); r?.querySelector('input')?.focus({ preventScroll: true }); }
    if (!v?.pos || !t || original) return; const a = doc.base + v.pos[0]; t.setSelectionRange(a, doc.base + v.pos[1]); t.scrollTop = Math.max(0, a / Math.max(1, t.value.length) * t.scrollHeight - t.clientHeight / 2);
  }
  const agir = (e: string | null, ok = '') => { setRev(e ? { t: e, ruim: true } : { t: ok }); if (!e) tocar(); return !e; };
  function marcarTabela(v: boolean) { if (!L) return; const q = cfg.quem.trim(), dv = divergencias(doc); if (v && mudou) { setRev({ t: 'O texto mudou depois da leitura. Use Ler coordenadas na etapa 1 antes de marcar a revisão.', ruim: true }); return; } if (v && dv.length) { setRev({ t: 'O OCR deixou dúvida em ' + dv.length + ' número(s) (' + [...new Set(dv.map(x => x.v.name))].slice(0, 6).join(', ') + '). Decida cada um em Dúvidas da leitura antes de marcar a revisão.', ruim: true }); return; } if (v && !q) { setRev({ t: 'Informe quem está conferindo antes de marcar a revisão.', ruim: true }); quemRef.current?.querySelector('input')?.focus(); return; } L.review.who = q; L.review.table = v; setRev(NADA); tocar(); }

  const linhas = useMemo(() => p && res && p.vertices.map((v, i) => <Linha key={idDe(v)} v={v} duv={doc.ocr ? duvidas(doc, v).map(q => q.campo) : []} i={i} res={res} marcada={i === sel} focar={() => escolher(i)} gravar={(k, s) => comNome() && agir(editar(doc, cfg.quem, v, k, s))} apagar={() => { if (comNome() && agir(excluir(doc, cfg.quem, i))) setSel(-1); }} />), [doc, versao, cfg, sel, original, res, p]); // eslint-disable-line

  const porque = L && res ? travas(doc, res, !!cn) : [], livre = !!p && !porque.length, abertas = res?.findings.filter(f => f.sev === 'Saneável' || f.sev === 'Impeditiva').length ?? 0;
  function exportar(fn: () => string) { try { setExp({ t: fn() }); return true; } catch (e) { setExp({ t: erro(e), ruim: true }); return false; } }
  const nome = nomeArquivo(doc.titulo), tituloDoc = doc.titulo.trim() || 'Perímetro', feito = [!!p, !!L?.review.table, !!L?.review.crs, livre && !abertas, livre && !!exp.t && !exp.ruim], atual = feito.indexOf(false);

  return <>
    <nav className="steps" aria-label="Etapas"><ol>{['Enviar', 'Revisar leitura', 'Confirmar sistema', 'Conferir', 'Exportar'].map((t, i) => <li key={t} className={(feito[i] ? 'done' : i === atual ? 'atual' : '') + (i && feito[i - 1] ? ' ligado' : '')}><a href={p || !i ? '#s' + (i + 1) : undefined} aria-current={i === atual ? 'step' : undefined}><i><Icone d="certo" /></i><span className="num">{i + 1}. </span>{t}{feito[i] && <span className="sr"> (concluída)</span>}</a></li>)}</ol></nav>
    <div className="work"><div className="flow">
      {item && <div className="block"><p className="hint">Conferindo <strong>{item.nome}</strong>. As correções valem para o lote.</p><button onClick={item.voltar}>Voltar ao lote</button></div>}
      <section className="block" id="s1">
        <h2>1. Enviar</h2>
        <Soltar varios aceita={DOCS} titulo="Escolha ou solte a certidão ou o memorial" ajuda="PDF, foto, Word, planilha, KML, KMZ, XML, DXF, Shapefile, GeoJSON, TXT ou CSV. Ou cole o texto abaixo." receber={f => receber(f)} />
        <div className="row"><label className="field grow">Páginas do PDF <input value={pag} placeholder="todas, ou 2-4, 7" onChange={e => setPag(e.target.value)} /></label><Marca v={ocr} set={setOcr}>Ler como imagem (OCR)</Marca></div>
        <Status m={st} />{prog != null && <div className="lendo"><progress max={1} value={prog} aria-label="Andamento da leitura" /><button onClick={() => { parar.current?.abort(); setSt({ t: 'Cancelando ao fim desta página…' }); }}>Cancelar</button></div>}
        {!p && !lendo && !doc.ocr && doc.arquivos.some(f => /\.pdf$/i.test(f.name)) && <div className="row"><button className="primary" onClick={() => { setOcr(true); receber(doc.arquivos, true); }}>Ler de novo como imagem (OCR)</button></div>}
        <div className="seg" role="group" aria-label="Visualização do documento"><button aria-pressed={!original} onClick={() => setOriginal(false)}>Texto lido</button><button aria-pressed={original} disabled={!doc.arquivos.some(temOriginal)} onClick={() => setOriginal(true)}>Original</button></div>
        <textarea ref={txt} hidden={original} spellCheck={false} aria-label="Texto do documento" placeholder="Cole aqui o texto do memorial, ou uma tabela com cabeçalho: vertice;E;N;azimute;distancia;confrontante" value={doc.texto} readOnly={lendo} onChange={e => { const antes = L?.review.table; mudarTexto(doc, e.target.value); if (antes !== L?.review.table) tocar(); else digitou(n => n + 1); }} />
        {mudou && <p className="hint need" role="status">O texto mudou depois da leitura e a tabela ainda é a anterior. Use Ler coordenadas para atualizar.</p>}
        {original && <Original arquivos={doc.arquivos} />}
        <div className="row"><button className="primary" disabled={lendo} onClick={() => reler()}>Ler coordenadas</button><button disabled={lendo} onClick={trecho}>Ler só o trecho selecionado</button><button className="link" disabled={lendo} onClick={exemplo}>Usar exemplo</button></div>
      </section>

      {p && L && res && <>
        <section className="block" id="s2">
          <h2>2. Revisar leitura</h2>
          <p className="hint">Compare cada valor com o documento. Ao clicar em uma linha, o trecho de origem é selecionado no texto. Campos corrigidos por você ficam sublinhados.</p>
          <div className="row">
            <label className="field">Quem confere <span ref={quemRef}><Entrada valor={cfg.quem} autoComplete="name" gravar={quem => { set({ quem }); setRev(NADA); if (L.review.who !== quem) { L.review.who = quem; L.review.table = false; } }} /></span></label>
            {L.polygons.length > 1 && <label className="field">Perímetro <select value={doc.ring} onChange={e => { doc.ring = +e.target.value; setSel(-1); tocar(); }}>{L.polygons.map((q, i) => <option key={i} value={i}>{q.nome ?? i + 1} ({q.vertices.length} vértices)</option>)}</select></label>}
            <button onClick={() => comNome() && agir(incluir(doc, cfg.quem), 'Vértice incluído no meio do último lado. Preencha as coordenadas do documento.')}>Incluir vértice</button>
          </div>
          <div className="table-wrap vertices"><table>
            <thead><tr>{[['Vértice'], ['E (m)'], ['N (m)'], ['Azimute', 'doc. e calculado'], ['Distância', 'doc. e calculada'], ['Diferença', 'metros'], ['Situação'], ['Confrontante']].map(([t, s]) => <th key={t}>{t}{s && <small>{s}</small>}</th>)}<th><span className="sr">Ações</span></th></tr></thead>
            <tbody ref={tab}>{linhas}</tbody>
          </table></div>
          <TrechoVertice doc={doc} v={p.vertices[sel]} />
          {!mudou && <Duvidas pode={comNome} doc={doc} p={p} quem={cfg.quem} tocar={tocar} ver={i => escolher(i, true)} />}
          {!mudou && <Lados doc={doc} p={p} quem={cfg.quem} pode={comNome} tocar={tocar} ver={i => escolher(i)} />}
          <details><summary>Correções manuais ({L.review.log.length})</summary><ul>{L.review.log.map((x, i) => <li key={i}>{x.when}, {x.who || 'autor não informado'}: {x.vertex}, {x.field}, de {x.read} para {x.value}</li>)}</ul></details>
          <div className="row gate"><Marca v={L.review.table} set={marcarTabela}><strong>Revisei a tabela com o documento{L.polygons.length > 1 ? ', nos ' + L.polygons.length + ' perímetros' : ''}</strong></Marca></div>
          <Status aviso m={rev} />
        </section>
        <EtapaSistema doc={doc} tocar={() => { setExp(NADA); tocar(); }} />
        <EtapaConferir zn={zn} doc={doc} p={p} res={res} cfg={cfg} set={set} ver={i => escolher(i, true)} corrigir={x => { if (!comNome()) return; aplicar(doc, cfg.quem, x); tocar(); }} />
        <section className="block" id="s5">
          <h2>5. Exportar</h2>
          <div className="row">
            <label className="field grow">Nome do desenho <Entrada valor={doc.titulo} gravar={s => { doc.titulo = s; tocar(); }} /></label>
            <label className="field">Malha a cada (m) <Entrada valor={cfg.gridStep} placeholder="auto" size={7} inputMode="decimal" gravar={gridStep => { if (!numeroOuVazio(gridStep)) return false; set({ gridStep }); }} /></label>
            <label className="field">Malha <select value={cfg.grid} onChange={e => set({ grid: e.target.value })}><OpcoesMalha /></select></label>
          </div>
          <div className="row"><Marca v={cfg.geo} set={geo => set({ geo })}>Malha geográfica</Marca><Marca v={cfg.labels} set={labels => set({ labels })}>Azimutes e distâncias</Marca><Marca v={cfg.conf} set={conf => set({ conf })}>Confrontantes</Marca></div>
          <p className={'hint' + (!livre || abertas ? ' need' : '')}>{livre ? (abertas ? 'Atenção: há ' + abertas + ' inconsistência(s) em aberto; elas constam no relatório.' : 'Pronto para exportar.') + (Geo.isLocal(doc.crs) ? ' Sistema local não gera KML.' : '') : 'Para liberar: ' + porque.join('; ') + '.'}</p>
          <h3>Arquivos</h3>
          <div className="row"><label className="field">Escala do DXF 1: <Entrada valor={cfg.scale} placeholder="auto" size={7} inputMode="numeric" gravar={scale => { if (!numeroOuVazio(scale)) return false; set({ scale }); }} /></label><Marca v={cfg.table} set={table => set({ table })}>Tabela no DXF</Marca></div>
          {cn && cn.omitted > 0 && <p className="hint">{cn.omitted} rótulo(s) não couberam no DXF e constam só na tabela; use uma escala maior.</p>}
          <div className="row">
            <Baixar primary disabled={!livre} fn={() => exportar(() => { const b = Cad.writeDXF(cn!, doc.crs); Cad.checkDXF(b, p.vertices); baixar(b, nome + '.dxf', 'application/dxf'); return nome + '.dxf gerado. Relido: vértices e área idênticos aos revisados.'; })}>Baixar DXF</Baixar>
            <Baixar disabled={!livre || !temKml(doc.crs)} fn={() => exportar(() => { baixar(Cad.kmlFromVertices(p.vertices, doc.crs, { title: doc.titulo.trim() || 'Perímetro', area: res.check!.area, perimeter: res.check!.perimeter, origin: Conf.crsOrigin(L, doc.crs) }), nome + '.kml', 'application/vnd.google-earth.kml+xml'); return nome + '.kml gerado.'; })}>Baixar KML</Baixar>
            <Baixar disabled={!livre} fn={() => exportar(() => { baixar(Conf.report({ file: doc.arquivo, crs: doc.crs, parsed: L, polys: [{ p, res }], zonas: [textoZonas(zn)], notaZonas: AVISO_ZONAS + ' Fonte: ' + FONTE_ZONAS + '.' }), nome + '_conferencia.csv', 'text/csv'); return nome + '_conferencia.csv gerado.'; })}>Baixar relatório (CSV)</Baixar>
          </div>
          <h3>Outros formatos</h3>
          <p className="hint">LandXML para AutoCAD Civil 3D e programas de topografia; Shapefile e GeoJSON para QGIS; CSV para planilha. O memorial em Word usa os vértices revisados e os valores calculados.{pendenciasMemorial([{ p, res }]).length ? ' Há pendências em aberto: o memorial sai marcado como minuta.' : ''}</p>
          <div className="row">
            <Baixar disabled={!livre} fn={() => exportar(() => { baixar(landxml(formasDe([p], tituloDoc), doc.crs, tituloDoc), nome + '.xml', 'application/xml'); return nome + '.xml (LandXML) gerado.'; })}>Baixar LandXML</Baixar>
            <Baixar disabled={!livre} fn={() => exportar(() => { baixar(zipShapefile(formasDe([p], tituloDoc), doc.crs, nome), nome + '_shapefile.zip', 'application/zip'); return nome + '_shapefile.zip gerado.'; })}>Baixar Shapefile</Baixar>
            <Baixar disabled={!livre || !temKml(doc.crs)} fn={() => exportar(() => { baixar(geojson(formasDe([p], tituloDoc), doc.crs, tituloDoc), nome + '.geojson', 'application/geo+json'); return nome + '.geojson gerado.'; })}>Baixar GeoJSON</Baixar>
            <Baixar disabled={!livre} fn={() => exportar(() => { baixar(tabela(formasDe([p], tituloDoc), doc.crs, [p.vertices.map(v => v.conf)]), nome + '_vertices.csv', 'text/csv'); return nome + '_vertices.csv gerado.'; })}>Baixar vértices (CSV)</Baixar>
            <Baixar disabled={!livre} fn={() => exportar(() => { baixar(zipMemorial(doc, [{ p, res }]), nome + '_memorial.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); return nome + '_memorial.docx gerado. Confira o texto antes de assinar.'; })}>Baixar memorial (Word)</Baixar>
          </div>
          <h3>Conferência no Google Earth</h3>
          <p className="hint">Perímetro, vértices com ficha, malha UTM e limite municipal, em pastas que ligam e desligam. O que tem pendência sai em laranja, com o motivo. {AVISO_EARTH}</p>
          <div className="row"><Baixar disabled={!livre || !temKml(doc.crs)} fn={() => exportar(() => { baixar(kmzConferencia([{ doc, titulo: doc.titulo.trim() || 'Perímetro', polys: [{ p, res }] }], { passo: numero(cfg.gridStep) || null }), nome + '_google_earth.kmz', 'application/vnd.google-earth.kmz'); return nome + '_google_earth.kmz gerado.'; })}>Baixar KMZ de conferência</Baixar></div>
          <h3>Planta em folha</h3>
          <div className="row">
            <label className="field">Folha <select value={cfg.folha} onChange={e => { set({ folha: e.target.value }); setVer('planta'); }}>{Object.keys(FOLHAS).map(f => <option key={f}>{f}</option>)}</select></label>
            <label className="field">Escala 1: <Entrada valor={cfg.plantaEscala} placeholder="auto" size={7} inputMode="numeric" gravar={plantaEscala => { if (!numeroOuVazio(plantaEscala)) return false; set({ plantaEscala }); setVer('planta'); }} /></label>
            {([['imovel', 'Imóvel'], ['matricula', 'Matrícula'], ['municipio', 'Município'], ['responsavel', 'Responsável técnico'], ['art', 'ART/RRT/TRT']] as const).map(([k, t]) => <label key={k} className="field grow">{t} <Entrada valor={doc.dados[k]} gravar={s => { doc.dados[k] = s; tocar(); }} /></label>)}
          </div>
          <div className="row">
            <button onClick={() => setVer('planta')}>Ver planta</button>
            <Baixar primary disabled={!livre} fn={() => exportar(() => { const f = planta(doc, p, res, cfg), n = nome + '_planta_' + cfg.folha + '.pdf'; baixar(writePDF(f.sheets, Cad.THEME, doc.titulo), n, 'application/pdf'); return n + ' gerado: escala 1:' + F(f.scale, 0) + ', ' + f.sheets.length + ' folha(s). Imprima em tamanho real (100%).' + (f.omitted ? ' ' + f.omitted + ' rótulo(s) não couberam no desenho e constam só no quadro.' : ''); })}>Baixar planta em PDF</Baixar>
            <Baixar disabled={!livre} fn={() => exportar(() => { const f = planta(doc, p, res, cfg), b = Cad.writeDXF(f, doc.crs), n = nome + '_planta_' + cfg.folha + '.dxf'; Cad.checkDXF(b, p.vertices); baixar(b, n, 'application/dxf'); return n + ' gerado: plotar em 1:' + F(f.scale, 0) + '.'; })}>Baixar planta em DXF</Baixar>
          </div>
          <Status aviso m={exp} />
          <p className="hint">{Conf.NOTICE}</p>
        </section>
      </>}
    </div>
    <aside className="side">
      <Desenho papel={ver === 'planta'} itens={itens} vazio={vazio} sel={sel} escolher={i => escolher(i, true)}>
        {p && <div className="seg lado" role="group" aria-label="O que mostrar"><button aria-pressed={ver === 'desenho'} onClick={() => setVer('desenho')}>Desenho</button><button aria-pressed={ver === 'planta'} onClick={() => setVer('planta')}>Planta em folha</button></div>}
      </Desenho>
      <Mapa dados={mp} ligado={mapa} ligar={ligarMapa} visivel={visivel} escolher={i => escolher(i, true)} />
    </aside></div>
  </>;
}

function Linha({ v, duv, i, res, marcada, focar, gravar, apagar }: { v: Vertice; duv: Campo[]; i: number; res: Avaliacao; marcada: boolean; focar: () => void; gravar: (k: Campo, s: string) => boolean; apagar: () => void }) {
  const r = res.check?.rows[i], st = r?.status ?? 'none';
  const cel = (k: Campo, w: string, calculado?: string) => {
    const agora = mostrar(v, k), lido = v.read ? mostrar(v.read, k) : '', coord = k === 'e' || k === 'n', calc = v.derived && coord, mudou = !!v.read && !v.derived && lido !== agora && !(v.lat != null && coord);
    return <td data-t={ROTULO[k]}><Entrada valor={agora} className={w + (duv.includes(k) ? ' duvida' : '') + (calc ? ' derived' : mudou ? ' edited' : '')} title={calc ? 'Calculado por azimute e distância; não consta do documento' : mudou ? 'Valor lido: ' + (lido || 'vazio') : undefined} aria-label={ROTULO[k] + ', linha ' + (i + 1)} onFocus={focar} gravar={s => gravar(k, s)} />{calculado && <small className="calc"><span className="sr">Calculado: </span>{calculado}</small>}</td>;
  };
  return <tr className={(st === 'fail' ? 'fail' : '') + (marcada ? ' sel' : '')}>
    {cel('name', 'w-v')}{cel('e', 'w-n')}{cel('n', 'w-n')}{cel('az', 'w-s', r && Geo.dms(r.az))}{cel('dist', 'w-d', r && (v.arco ? 'curva: ' : '') + F(r.dist, 3))}<td data-t="Diferença">{r?.dDist != null ? (r.dDist > 0 ? '+' : '') + F(r.dDist, 3) : ''}</td>
    <td data-t="Situação" className={'txt ' + st}>{st === 'ok' ? 'Confere' : st === 'fail' ? 'Não confere' : 'Sem dados'}</td>{cel('conf', 'w-t')}
    <td className="tira"><button title="Excluir vértice" aria-label={'Excluir vértice ' + v.name} onClick={apagar}>×</button></td>
  </tr>;
}

function Original({ arquivos }: { arquivos: File[] }) {
  const [imgs, setImgs] = useState<{ u: string; n: string }[]>([]), [m, setM] = useState<Msg>(NADA), [perto, setPerto] = useState(false);
  useEffect(() => {
    const ac = new AbortController(), urls: string[] = [], por = (b: Blob, n: string) => { const u = URL.createObjectURL(b); urls.push(u); setImgs(l => [...l, { u, n }]); }; setImgs([]); setM({ t: 'Abrindo o original…' });
    (async () => {
      for (const f of arquivos) { if (ac.signal.aborted) return; if (!temOriginal(f)) continue; if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') await verPdf(f, (b, n, t) => { por(b, f.name + ', página ' + n); setM({ t: n < t ? 'Abrindo página ' + (n + 1) + ' de ' + t + '…' : '' }); }, ac.signal); else por(f, f.name); }
      if (!ac.signal.aborted) setM(NADA);
    })().catch(e => { if (!ac.signal.aborted) setM({ t: 'Não foi possível mostrar o original: ' + erro(e), ruim: true }); });
    return () => { ac.abort(); urls.forEach(u => URL.revokeObjectURL(u)); };
  }, [arquivos]);
  return <><div className="row"><button aria-pressed={perto} onClick={() => setPerto(!perto)}>{perto ? 'Ajustar à largura' : 'Ampliar'}</button><Status m={m} /></div><div id="original" className={perto ? 'perto' : ''} tabIndex={0} aria-label="Documento original">{imgs.map(x => <img key={x.u} src={x.u} alt={'Original: ' + x.n} />)}</div></>;
}

function EtapaSistema({ doc, tocar }: { doc: Doc; tocar: () => void }) {
  const L = doc.leitura!, d = L.crs, c = doc.crs, [aviso, setAviso] = useState(''), [gd, setGd] = useState('SAD69'), [gm, setGm] = useState<Msg>(NADA), pronto = Geo.isReady(c) && !!c.datum;
  const falta = [!d.datum && 'o datum', !d.zone && 'o fuso'].filter(Boolean).join(' nem '), tipo = !pronto || Geo.isLocal(c) ? '' : Geo.transformKind(c.datum);
  const mudar = (x: Parameters<typeof trocarSistema>[1]) => { trocarSistema(doc, x); setAviso(''); tocar(); };
  function epsg(s: string) {
    if (!s) return; const x = Geo.crsFromEpsg(Number(s));
    if (!x) { setAviso('EPSG:' + s + ' não é aceito nesta versão. São aceitos SIRGAS 2000, WGS 84, SAD-69 e Córrego Alegre, geográficos ou UTM dos fusos brasileiros.'); return false; }
    if (x.geographic && !L.geographic) { setAviso('EPSG:' + s + ' é um sistema geográfico, mas o documento traz coordenadas E/N. Escolha o código UTM.'); return false; }
    mudar(x.geographic ? { datum: x.datum } : { datum: x.datum, zone: x.zone, south: x.south });
  }
  async function grade(f?: File) { if (!f) return; try { Geo.GRIDS[gd] = Geo.readNTv2(await f.arrayBuffer()); setGm({ t: f.name + ' carregada para ' + Geo.DATUMS[gd].label + '. Confira se é a grade desse datum.' }); mudar({}); } catch (e) { setGm({ t: erro(e), ruim: true }); } }
  return <section className="block" id="s3">
    <h2>3. Confirmar sistema de coordenadas</h2>
    <p className={'hint' + (falta && !pronto ? ' need' : '')}>{falta ? 'O documento não informa ' + falta + '. Escolha abaixo; ficará registrado "sistema informado pelo usuário, não consta do documento".' : 'Identificado no texto. Confira a frase de origem.'}</p>
    {[...new Set([d.evidence?.datum, d.evidence?.zone])].filter(Boolean).map(t => <blockquote key={t}>“…{t}…”</blockquote>)}
    <Sistema crs={c} mudar={mudar} />
    <div className="row"><button onClick={() => mudar({ datum: 'SIRGAS2000', zone: 24, south: true })}>Usar SIRGAS 2000 / UTM 24S (padrão local)</button><label className="field">Código EPSG <Entrada valor={pronto && !Geo.isLocal(c) ? String(Geo.epsg(c) ?? '') : ''} inputMode="numeric" size={7} gravar={epsg} /></label></div>
    <p className={'hint' + (aviso || tipo === 'parametros' || tipo === 'sem-grade' ? ' need' : '')}>{aviso || (pronto ? Geo.describe(c) + '.' + ({ grade: ' Conversão pela grade NTv2 do IBGE.', parametros: ' Sem a grade NTv2, a conversão para SIRGAS 2000/WGS 84 usa parâmetros, com precisão da ordem de metros.', 'sem-grade': ' A conversão para KML exige a grade NTv2.' }[tipo as string] ?? '') : '')}</p>
    <details><summary>Usar outra grade NTv2 (.gsb)</summary>
      <p className="hint">As grades oficiais do IBGE para SAD-69 e Córrego Alegre já vêm com o site. Use isto só para carregar outra versão. Vale até fechar a página.</p>
      <div className="row"><label className="field">Datum da grade <select value={gd} onChange={e => setGd(e.target.value)}>{['SAD69', 'SAD6996', 'CORREGO', 'CORREGO61'].map(k => <option key={k} value={k}>{Geo.DATUMS[k].label}</option>)}</select></label><input type="file" accept=".gsb" aria-label="Arquivo da grade NTv2" onChange={e => { grade(e.target.files?.[0]); e.target.value = ''; }} /></div><Status m={gm} />
    </details>
    <div className="row gate"><Marca v={L.review.crs} disabled={!pronto} set={v => { L.review.crs = v; tocar(); }}><strong>Confirmo este sistema</strong></Marca></div>
  </section>;
}

function EtapaConferir({ zn, doc, p, res, cfg, set, ver, corrigir }: { zn: Enquadramento | null; doc: Doc; p: Poligono; res: Avaliacao; cfg: Config; set: (x: Partial<Config>) => void; ver: (i: number) => void; corrigir: (x: NonNullable<Avaliacao['findings'][number]['fix']>) => void }) {
  const c = res.check, n = c?.rows.filter(r => r.status !== 'none').length ?? 0, ruins = c?.rows.filter(r => r.status === 'fail').length ?? 0;
  const [txt, setTxt] = useState(''), [cmp, setCmp] = useState<Comparacao | null>(null), [m, setM] = useState<Msg>(NADA);
  function rodar(t: string) { try { const r = comparar(doc, res, t); setCmp(r); setM({ t: r.texto, ruim: !r.igual }); } catch (e) { setCmp(null); setM({ t: erro(e), ruim: true }); } }
  async function segundo(f: File[]) { if (!f.length) return; try { const r = await lerArquivos(f, { pages: '', forceOcr: false }, (_, x) => setM({ t: x + '…' })); setTxt(r.text); rodar(r.text); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  const bloco = (t: string, b: string, s: string, k = '') => <div><span>{t}</span><b className={k}>{b}</b><small>{s}</small></div>;
  return <section className="block" id="s4">
    <h2>4. Conferir</h2>
    {c && <div className="summary">
      {bloco('Lados', n ? n - ruins + ' de ' + n + ' conferem' : 'Sem dados', c.mode === 'sgl' ? 'plano topográfico local' : 'plano da projeção', !n ? '' : ruins ? 'fail' : 'ok')}
      {bloco('Área calculada', F(c.area, 2) + ' m²', p.area ? 'documento: ' + F(p.area, 2) + ' m²' : 'não consta no texto', p.area ? (Math.abs(c.area - p.area) <= c.tolArea + (p.areaRes || 0) ? 'ok' : 'fail') : '')}
      {bloco('Perímetro calculado', F(c.perimeter, 3) + ' m', p.perimeter ? 'documento: ' + F(p.perimeter, 2) + ' m' : 'não consta no texto', p.perimeter ? (Math.abs(c.perimeter - p.perimeter) <= c.tolPer ? 'ok' : 'fail') : '')}
      {bloco('Caminhamento', res.topo?.clockwise ? 'Horário' : 'Anti-horário', p.vertices.length + ' vértices')}
    </div>}
    <div className="row">
      <label className="field">Calcular em <select value={cfg.mode} onChange={e => set({ mode: e.target.value })}><option value="auto">Automático</option><option value="plano">Plano UTM</option><option value="sgl">Plano topográfico local</option></select></label>
      <label className="field">Tolerância de distância (m) <Entrada valor={cfg.tolD} inputMode="decimal" size={6} gravar={tolD => { if (!numeroOuVazio(tolD)) return false; set({ tolD }); }} /></label>
      <label className="field">Tolerância de azimute (seg.) <Entrada valor={cfg.tolA} placeholder="automática" inputMode="decimal" size={9} gravar={tolA => { if (!numeroOuVazio(tolA)) return false; set({ tolA }); }} /></label>
    </div>
    {c && <p className="hint">Tolerância aplicada: {F(c.tolDist, 3)} m por lado (informada mais o arredondamento das coordenadas). O azimute considera o comprimento de cada lado.</p>}
    <div className="table-wrap"><table id="findings"><thead><tr>{['Nº', 'Documento', 'Inconsistência', 'Fundamento', 'Gravidade', 'Providência'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>
      {res.findings.length ? res.findings.map((f, k) => <tr key={k}><td>{k + 1}</td><td className="txt wrap">{doc.arquivo}</td>
        <td className="txt wrap">{f.what}{f.fix && <button className="fix" onClick={() => corrigir(f.fix!)}>{f.fix.label}</button>}{f.at != null && <button className="link" onClick={() => ver(f.at!)}>Ver na tabela</button>}</td>
        <td className="txt wrap">{f.basis}</td><td className={'txt sev-' + f.sev[0]}>{f.sev}</td><td className="txt wrap">{f.action}</td></tr>) : <tr><td colSpan={6} className="txt ok">Nenhuma inconsistência encontrada.</td></tr>}
    </tbody></table></div>
    <h3>Zoneamento</h3>
    {!zn ? <p className="hint">{temKml(doc.crs) ? 'Indisponível: as zonas não foram carregadas ou o perímetro ainda não tem posição calculada.' : 'Depende de um sistema de coordenadas com posição no mapa.'}</p> : <>
      <p className="zona"><b>{textoZonas(zn)}</b></p>
      {zn.parcelas.some(q => q.nome) && <p className="hint">{zn.parcelas.filter(q => q.nome).map(q => q.zona + ': ' + q.nome).join('; ')}</p>}
      {zn.limite === 0 ? <p className="hint need">O perímetro cruza um limite de zona. {zn.parcelas.map(q => q.zona + ': ' + F(q.m2, 2) + ' m²').join('; ')}.</p> : zn.limite != null && <p className="hint need">Há um limite de zona a {F(zn.limite, 1)} m do perímetro.</p>}
      {zn.sobrepostas && <p className="hint need">No arquivo da Prefeitura há zonas sobrepostas neste ponto.</p>}
      <p className="hint">{AVISO_ZONAS} Fonte: {FONTE_ZONAS}.</p></>}
    <details><summary>Comparar com outro documento</summary>
      <p className="hint">Por exemplo, a certidão contra o memorial. O ponto inicial e o sentido podem ser diferentes.</p>
      <input type="file" multiple accept={DOCS} aria-label="Segundo documento" onChange={e => { segundo([...(e.target.files ?? [])]); e.target.value = ''; }} /><Status m={m} />
      <textarea className="short" spellCheck={false} aria-label="Texto do segundo documento" placeholder="Ou cole o texto aqui." value={txt} onChange={e => setTxt(e.target.value)} /><button onClick={() => rodar(txt)}>Comparar</button>
      {cmp && <div className="table-wrap"><table><thead><tr><th>Principal</th><th>Segundo documento</th><th>Afastamento (m)</th></tr></thead><tbody>{cmp.linhas.map((x, i) => <tr key={i} className={x.ok ? '' : 'fail'}><td>{x.a}</td><td>{x.b}</td><td>{F(x.d, 3)}</td></tr>)}</tbody></table></div>}
    </details>
  </section>;
}

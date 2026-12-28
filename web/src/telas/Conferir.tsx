/* Tela "Conferir documento": enviar, revisar, confirmar o sistema, conferir e exportar. */
import { AltaPrecisao, podeReler } from './AltaPrecisao';
import type { Leitura } from '../lib/paginas';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Geo } from '../motor/geo.js';
import { Cad } from '../motor/cad.js';
import { Conf } from '../motor/conferencia.js';
import { Sample } from '../motor/amostra.js';
import { FOLHAS } from '../motor/planta.js';
import type { Avaliacao, Cena, Folha, Poligono, Vertice } from '../motor/tipos';
import { baixar, erro } from '../lib/arquivos';
import { abertas as divergencias, mudarTexto, mudouTexto, TEXTO, aplicar, avaliar, duvidas, cena, editar, excluir, identificar, incluir, ler, lerDados, mostrar, novoDoc, numero, planta, poligono, ROTULO, temKml, sistema, travas, aceitarComoEsta, trocarSistema, type Campo, type Config, type Doc } from '../lib/documento';
import { comparar, type Comparacao } from '../lib/comparar';
import { AVISO_ZONAS, carregarZonas, enquadrar, FONTE_ZONAS, textoZonas, type Enquadramento } from '../lib/zonas';
import { Duvidas, TrechoVertice } from './Duvidas';
import { AVISO_EARTH } from '../lib/earth';
import { garantirGrade } from '../lib/grades';
import { contagem, separar } from '../lib/relatorio';
import { Lados } from './Lados';
import { FORMATOS, gerar, type Formato } from '../lib/exportar';
import { anotar, anotarDoc, copiar } from '../lib/historico';
import { juntarOriginal } from '../lib/guarda';
import { ehVetor } from '../lib/vetores';
import { lerArquivos, verPdf } from '../lib/leitor';
import { Desenho, formas, type Forma } from './Desenho';
import { Local } from './Local';
import { carregarEnderecos, CIDADE, localizar } from '../lib/endereco';
import { Mapa, type DadosMapa, type QualMapa } from './Mapa';
import { Espera, Baixar, DOCS, Entrada, Icone, Marca, OpcoesMalha, Sistema, Soltar, Status, type Msg } from './pecas';

const F = Geo.fmt, NADA: Msg = { t: '' };
/** Só PDF e imagem têm o que mostrar; os demais aparecem no texto e no desenho. */
const temOriginal = (f: File) => /\.(pdf|png|jpe?g|webp|bmp)$/i.test(f.name) || f.type === 'application/pdf' || (f.type.startsWith('image/') && !ehVetor(f)); // o navegador chama DXF de imagem
const numeroOuVazio = (s: string) => !s || numero(s) != null;
let seq = 0; const ids = new WeakMap<object, number>(), idDe = (v: object) => { let i = ids.get(v); if (!i) ids.set(v, i = ++seq); return i; };
interface Props { doc: Doc; /** Muda a cada "tocar". */ versao: number; tocar: () => void; cfg: Config; setCfg: (c: Config) => void; novo: (d: Doc) => void; item: { nome: string; voltar: () => void } | null; mapa: QualMapa; ligarMapa: (m: QualMapa) => void; visivel: boolean; /** Arquivos escolhidos na tela inicial. */ chegou: File[] | null; pegou: () => void }

export function Conferir({ doc, versao, tocar, cfg, setCfg, novo, item, mapa, ligarMapa, visivel, chegou, pegou }: Props) {
  const [st, setSt] = useState<Msg>(() => doc.ocr ? { t: 'Lido por OCR. Compare os números com o original.' } : NADA), [prog, setProg] = useState<number | null>(null), [pag, setPag] = useState(''), [ocr, setOcr] = useState(false);
  const [original, setOriginal] = useState(false), [sel, setSel] = useState(-1), [rev, setRev] = useState<Msg>(NADA), [exp, setExp] = useState<Msg>(NADA), [ver, setVer] = useState<'desenho' | 'planta'>('desenho');
  const txt = useRef<HTMLTextAreaElement>(null), tab = useRef<HTMLTableSectionElement>(null), quemRef = useRef<HTMLSpanElement>(null);
  const set = (x: Partial<Config>) => setCfg({ ...cfg, ...x }), p = poligono(doc), L = doc.leitura, [, digitou] = useState(0);

  const antes = useRef<{ chave: string; itens: Forma[] | null }>({ chave: '', itens: null });
  // Recalcula quando o documento, os dados ou a configuração mudam; digitar no texto não muda a tabela já lida.
  const { res, cn, falha, falhaPlanta, itens, zn, mp, onde } = useMemo(() => {
  let res: Avaliacao | null = null, cn: Cena | null = null, falha = '', folhas: Folha[] | null = null, falhaPlanta = '';
  if (p) {
    res = avaliar(doc, p, cfg);
    if (res.check) { try { cn = cena(doc, p, res, cfg); } catch (e) { falha = erro(e); } if (ver === 'planta') try { folhas = planta(doc, p, res, cfg).sheets; } catch (e) { falhaPlanta = erro(e); } }
  }
  const alvo = ver === 'planta' ? folhas?.flatMap(f => f.items) : cn?.items, chave = alvo ? JSON.stringify(alvo) : '';
  const itens = !alvo ? null : chave === antes.current.chave ? antes.current.itens : formas(alvo, (cn ?? { layers: {} }).layers, ver === 'planta'); antes.current = { chave, itens };
  const zn = p && res?.check ? enquadrar(p.vertices, sistema(doc)) : null;
  let mp: DadosMapa | null = null;
  if (p && res?.check && !Geo.isLocal(sistema(doc))) try { const w = p.vertices.map(v => ({ nome: v.name, ...Geo.toWGS84(v.e, v.n, doc.crs) })); mp = { linhas: [{ pts: Geo.densify(p.vertices).map(v => { const q = Geo.toWGS84(v.e, v.n, doc.crs); return [q.lat, q.lon]; }), fechada: true }], pontos: w, zonas: zn?.zonas, rotulo: (c => ({ lat: c.lat, lon: c.lon, ...(q => ({ linhas: q.linhas, juntas: [q.nome, doc.dados.proprietario?.trim() ?? ''].filter(Boolean) }))(identificar(doc)) }))((m => Geo.toWGS84(m.e, m.n, doc.crs))(Cad.centro(Geo.densify(p.vertices)))) }; } catch { mp = null; }
  return { res, cn, falha, falhaPlanta, itens, zn, mp, onde: mp && p ? localizar(p.vertices, doc.crs) : null };
  }, [doc, versao, cfg, ver, p]); // eslint-disable-line
  const sis = sistema(doc), impede = !res?.check ? res?.findings.find(f => f.sev === 'Grave')?.what : '';
  const vazio = !p ? 'O desenho aparece aqui depois da leitura.' : (ver === 'planta' ? falhaPlanta : falha) || impede || 'Nada para mostrar.';

  useEffect(() => { if (!Geo.isLocal(doc.crs)) garantirGrade(doc.crs.datum).then(ok => { if (ok) { trocarSistema(doc, {}); tocar(); } }); }, [doc, doc.crs.datum]); // eslint-disable-line

  const temP = !!p; useEffect(() => { if (temP) { carregarZonas().then(ok => { if (ok) tocar(); }); carregarEnderecos().then(ok => { if (ok) tocar(); }); } }, [temP]); // eslint-disable-line

  const [folha, setFolha] = useState(0), parar = useRef<AbortController | null>(null), lendo = prog != null, mudou = mudouTexto(doc);
  /** Pergunta antes de jogar fora correções digitadas na tabela. */
  const segue = (acao: string) => { const n = L?.review.log.filter(x => x.field !== TEXTO).length ?? 0; return !n || confirm(acao + ' descarta ' + n + ' correção(ões) ou decisão(ões) registradas na tabela. Continuar?'); };
  const reler = (a?: number, b?: number, ok = NADA) => { if (!segue('Ler de novo')) return; const e = ler(doc, a, b, cfg.quem); aposLer(doc, e, ok); if (!e) anotarDoc('Leu coordenadas', doc, cfg, a == null ? 'texto da tela' : 'trecho selecionado'); };
  /** Toda correção guarda quem a fez. */
  const comNome = () => { if (cfg.quem.trim()) return true; setRev({ t: 'Informe quem está conferindo antes de corrigir. O nome fica registrado em cada correção.', ruim: true }); quemRef.current?.querySelector('input')?.focus(); return false; };
  function aposLer(d: Doc, e: string | null, ok: Msg) { setSel(-1); setRev(NADA); setExp(NADA); setSt(e ? { t: e, ruim: true } : ok); if (d === doc) tocar(); else novo(d); }
  useEffect(() => { if (chegou) { pegou(); void receber(chegou); } }, [chegou]); // eslint-disable-line
  /** Toda mudança na tela atualiza a cópia deste aparelho: fechar a página sem querer não perde nada. */
  useEffect(() => { const t = setTimeout(() => copiar(doc, cfg), 400); return () => clearTimeout(t); }, [doc, versao, cfg]);
  async function receber(files: File[], comOcr = ocr) {
    const semOriginal = !item && !!doc.reaberto && !!L && !doc.texto; if (lendo || (!item && !semOriginal && !segue('Abrir outro documento'))) return; const ac = parar.current = new AbortController(); setProg(0);
    try {
      const r = await lerArquivos(files, { pages: pag, forceOcr: comOcr, sinal: ac.signal }, (q, m) => { setProg(q); if (!ac.signal.aborted) setSt({ t: m + '…' }); }), m = lerDados(r.text);
      const d = novoDoc({ arquivo: files.map(f => f.name).join(', '), arquivos: files, folhas: r.folhas, texto: r.text, extraido: r.text, ocr: r.ocrPages ? { paginas: r.ocrPages, conf: r.confidence, palavras: r.palavras, imagens: r.imagens, soltas: r.soltas, outras: r.outras } : null, titulo: files[0].name.replace(/\.[^.]+$/, '').toUpperCase() }); Object.assign(d.dados, m);
      setOriginal(false); const falhou = ler(d);
      if (semOriginal) { if (juntarOriginal(doc, d)) { copiar(doc, cfg); setSt({ t: 'Original recolocado neste documento. As correções foram mantidas.' }); tocar(); return; } if (!segue('Este arquivo não corresponde ao documento aberto. Abri-lo')) { setSt(NADA); return; } }
      if (falhou) anotar('Leitura sem perímetro', d.arquivo); else anotarDoc('Leu documento', d, cfg, d.arquivo + (r.ocrPages ? ' (OCR)' : '')); aposLer(d, falhou, { t: r.ocrPages ? 'Lido por OCR em ' + r.ocrPages + ' página(s), confiança média de ' + Math.round(r.confidence ?? 0) + '%. Compare os números com o original.' : files.some(ehVetor) ? 'Desenho lido. Os vértices estão na tabela da etapa 2.' : 'Texto extraído do arquivo.' });
    } catch (e) { setSt({ t: erro(e), ruim: true }); } finally { setProg(null); }
  }
  /** Página relida em alta precisão: a tabela é refeita com o texto novo. */
  function trocarPagina(l: Leitura): boolean {
    if (!segue('Trocar a leitura desta página')) return false; const d = novoDoc({ arquivo: doc.arquivo, arquivos: doc.arquivos, folhas: l.folhas, texto: l.text, extraido: l.text, ocr: { paginas: l.ocrPages, conf: l.conf, palavras: l.palavras, imagens: l.imagens, soltas: l.soltas, outras: l.outras }, titulo: doc.titulo }); Object.assign(d.dados, lerDados(l.text));
    const falhou = ler(d); if (!falhou) anotarDoc('Leu documento', d, cfg, d.arquivo + ' (alta precisão)'); aposLer(d, falhou, { t: 'Página lida de novo. Compare os números com o original.' }); return true;
  }
  function trecho() { const t = txt.current; if (!t || t.selectionEnd - t.selectionStart < 40) { setSt({ t: 'Selecione no texto o trecho com a descrição do perímetro.', ruim: true }); return; } reler(t.selectionStart, t.selectionEnd, { t: 'Lido só o trecho selecionado.' }); }
  function exemplo() { if (!item && !segue('Abrir o exemplo')) return; const d = novoDoc({ arquivo: 'exemplo fictício', texto: Sample.memorial(Sample.LOTE, Sample.CRS24, 3), titulo: 'LOTE EXEMPLO' }); setOriginal(false); aposLer(d, ler(d), { t: 'Exemplo com dados fictícios.' }); }

  function escolher(i: number, foco?: boolean) {
    setSel(i); const v = p?.vertices[i], t = txt.current;
    if (foco) { const r = tab.current?.rows[i]; r?.scrollIntoView({ block: 'center' }); r?.querySelector('input')?.focus({ preventScroll: true }); }
    if (!v?.pos || !t || original) return; const a = doc.base + v.pos[0]; t.setSelectionRange(a, doc.base + v.pos[1]); t.scrollTop = Math.max(0, a / Math.max(1, t.value.length) * t.scrollHeight - t.clientHeight / 2);
  }
  /** Em tela estreita o desenho fica longe do botão: troca para a planta e leva até ela. */
  const lado = useRef<HTMLElement>(null), verPlanta = () => { setVer('planta'); requestAnimationFrame(() => { lado.current?.scrollTo({ top: 0 }); lado.current?.querySelector('.cad')?.scrollIntoView({ block: innerWidth > 1000 ? 'nearest' : 'start' }); }); };
  const agir = (e: string | null, ok = '') => { setRev(e ? { t: e, ruim: true } : { t: ok }); if (!e) tocar(); return !e; };
  function marcarTabela(v: boolean) { if (!L) return; const q = cfg.quem.trim(), dv = divergencias(doc); if (v && mudou) { setRev({ t: 'O texto mudou depois da leitura. Use Ler coordenadas na etapa 1 antes de marcar a revisão.', ruim: true }); return; } if (v && dv.length) { setRev({ t: 'O OCR deixou dúvida em ' + dv.length + ' número(s) (' + [...new Set(dv.map(x => x.v.name))].slice(0, 6).join(', ') + '). Decida cada um em Dúvidas da leitura antes de marcar a revisão.', ruim: true }); return; } if (v && !q) { setRev({ t: 'Informe quem está conferindo antes de marcar a revisão.', ruim: true }); quemRef.current?.querySelector('input')?.focus(); return; } L.review.who = q; L.review.table = v; setRev(NADA); tocar(); if (v) anotarDoc('Revisou a tabela', doc, cfg, L.review.log.length ? L.review.log.length + ' correção(ões) ou decisão(ões)' : 'sem correções'); }

  const linhas = useMemo(() => p && res && p.vertices.map((v, i) => <Linha key={idDe(v)} v={v} duv={doc.ocr ? duvidas(doc, v).map(q => q.campo) : []} i={i} res={res} marcada={i === sel} focar={() => escolher(i)} gravar={(k, s) => comNome() && agir(editar(doc, cfg.quem, v, k, s))} apagar={() => { if (comNome() && agir(excluir(doc, cfg.quem, i))) setSel(-1); }} />), [doc, versao, cfg, sel, original, res, p]); // eslint-disable-line

  const porque = L && res ? travas(doc, res, !!cn) : [], livre = !!p && !porque.length, rel = separar(res ? [res] : []), comoEsta = !!L?.review.comoEsta;
  /** O relatório acompanha o primeiro arquivo baixado e volta a sair se os dados mudarem. */
  const junto = useRef<{ d: Doc | null; k: string }>({ d: null, k: '' });
  async function sai(f: Formato) {
    try {
      const caso = { doc, p: p!, res: res!, cfg, cn }, a = await gerar(f, caso), rf = cfg.junto as Formato | '', k = versao + rf; let extra = '';
      baixar(a.dado, a.nome, a.mime); anotarDoc('Baixou arquivo', doc, cfg, a.nome, FORMATOS[f].t);
      if (rf && f !== 'tudo' && !f.startsWith('rel') && (junto.current.d !== doc || junto.current.k !== k)) { junto.current = { d: doc, k }; const b = await gerar(rf, caso); setTimeout(() => baixar(b.dado, b.nome, b.mime), 400); anotarDoc('Baixou arquivo', doc, cfg, b.nome, FORMATOS[rf].t); extra = ' O relatório de inconsistências saiu junto: ' + b.nome + '.'; }
      setExp({ t: a.msg + extra }); return true;
    } catch (e) { setExp({ t: erro(e), ruim: true }); return false; }
  }
  function gerarComoEsta() { if (!L || mudou) return; aceitarComoEsta(doc, cfg.quem); anotarDoc('Gerar como está', doc, cfg, contagem(rel.inc)); tocar(); requestAnimationFrame(() => document.getElementById('s5')?.scrollIntoView({ block: 'start' })); }
  const feito = [!!p, !!L?.review.table || comoEsta, !!L?.review.crs || comoEsta, livre, livre && !!exp.t && !exp.ruim], atual = feito.indexOf(false);

  return <>
    <nav className="steps" aria-label="Etapas"><ol>{['Enviar', 'Revisar leitura', 'Confirmar sistema', 'Relatório', 'Exportar'].map((t, i) => <li key={t} className={feito[i] ? 'done' : i === atual ? 'atual' : ''}><a href={p || !i ? '#s' + (i + 1) : undefined} aria-current={i === atual ? 'step' : undefined}><i>{feito[i] ? <Icone d="certo" /> : i + 1}</i><span className="passo"><small>{feito[i] ? 'Concluída' : i === atual ? <><span className="agora">Agora</span><span className="de">Etapa {i + 1} de 5</span></> : 'Etapa ' + (i + 1)}</small>{t}</span></a></li>)}</ol></nav>
    <div className="work"><div className="flow">
      {item && <div className="block"><p className="hint">Conferindo <strong>{item.nome}</strong>. As correções valem para o lote.</p><button onClick={item.voltar}>Voltar ao lote</button></div>}
      <section className="block" id="s1">
        <h2>1. Enviar</h2>
        <Soltar varios aceita={DOCS} titulo="Escolha ou solte a certidão ou o memorial" ajuda="PDF, foto, Word, planilha, KML, KMZ, XML, DXF, Shapefile, GeoJSON, TXT ou CSV. Ou cole o texto abaixo." receber={f => receber(f)} />
        <div className="row"><label className="field grow">Páginas do PDF <input value={pag} placeholder="todas, ou 2-4, 7" onChange={e => setPag(e.target.value)} /></label><Marca v={ocr} set={setOcr}>Ler como imagem (OCR)</Marca></div>
        <Status m={st} />{prog != null && <div className="lendo"><progress max={1} value={prog} aria-label="Andamento da leitura" /><button onClick={() => parar.current?.abort()}>Cancelar</button></div>}{prog != null && <Espera />}
        {!p && !lendo && !doc.ocr && doc.arquivos.some(f => /\.pdf$/i.test(f.name)) && <div className="row"><button className="primary" onClick={() => { setOcr(true); receber(doc.arquivos, true); }}>Ler de novo como imagem (OCR)</button></div>}
        <div className="seg" role="group" aria-label="Visualização do documento"><button aria-pressed={!original} onClick={() => setOriginal(false)}>Texto lido</button><button aria-pressed={original} disabled={!doc.arquivos.some(temOriginal)} onClick={() => setOriginal(true)}>Original</button></div>
        <textarea ref={txt} hidden={original} spellCheck={false} aria-label="Texto do documento" placeholder="Cole aqui o texto do memorial, ou uma tabela com cabeçalho: vertice;E;N;azimute;distancia;confrontante" value={doc.texto} readOnly={lendo} onChange={e => { const antes = L?.review.table; mudarTexto(doc, e.target.value); if (antes !== L?.review.table) tocar(); else digitou(n => n + 1); }} />
        {doc.reaberto && <p className="hint">{doc.texto ? 'Aberto pelo histórico. O original e os recortes foram recuperados deste aparelho.' : 'Aberto pelo histórico. O original não está neste aparelho. Envie o mesmo arquivo aqui em cima: ele volta a aparecer e as suas correções são mantidas.'}</p>}
        {mudou && <p className="hint need" role="status">O texto mudou depois da leitura e a tabela ainda é a anterior. Use Ler coordenadas para atualizar.</p>}
        {original && <Original arquivos={doc.arquivos} />}
        {!lendo && !doc.reaberto && podeReler(doc) && <AltaPrecisao doc={doc} folha={Math.min(folha, doc.folhas!.length - 1)} setFolha={setFolha} aplicar={trocarPagina} />}
        <div className="row"><button className="primary" disabled={lendo} onClick={() => reler()}>Ler coordenadas</button><button disabled={lendo} onClick={trecho}>Ler só o trecho selecionado</button><button className="link" disabled={lendo} onClick={exemplo}>Usar exemplo</button></div>
      </section>

      {p && L && res && <>
        <section className="block resultado" id="resultado">
          <h2>O que a conferência encontrou</h2>
          <p><strong>{contagem(rel.inc)}</strong></p>
          {rel.inc.length > 0 && <ul>{rel.inc.slice(0, 4).map((f, i) => <li key={i}><span className={'sev-' + f.sev[0]}>{f.sev}</span> {f.what}</li>)}{rel.inc.length > 4 && <li>e mais {rel.inc.length - 4}, no relatório</li>}</ul>}
          {comoEsta ? <p className="hint">Você escolheu gerar como está. Os arquivos estão liberados na etapa 5 e o relatório sai junto. Ainda dá para corrigir a tabela quando quiser.</p> : <p className="hint">Nada disso impede gerar os arquivos. Gere como está, com o relatório junto, ou corrija antes na etapa 2.</p>}
          {!sis.falta ? null : <p className="hint need">{sis.falta}. Sem isso não há KML, KMZ nem GeoJSON; os outros arquivos saem com as coordenadas do documento. Para liberar, escolha o sistema na etapa 3.</p>}
          <div className="row">{comoEsta ? <a className="botao primary" href="#s5">Ir para os arquivos</a> : <button className="primary" disabled={mudou || !res.check} onClick={gerarComoEsta}>Gerar como está</button>}<a className="botao" href="#s4">Ver relatório completo</a>{!comoEsta && <a className="botao" href="#s2">Corrigir antes</a>}</div>
        </section>
        <section className="block" id="s2">
          <h2>2. Revisar leitura</h2>
          <p className="hint">Compare cada valor com o documento. Ao clicar em uma linha, o trecho de origem é selecionado no texto. Campos corrigidos por você ficam sublinhados.</p>
          <div className="row">
            <label className="field">Quem confere <span ref={quemRef}><Entrada valor={cfg.quem} autoComplete="name" gravar={quem => { set({ quem }); setRev(NADA); if (L.review.who !== quem) { L.review.who = quem; L.review.table = false; } }} /></span></label>
            {L.polygons.length > 1 && <label className="field">Perímetro <select value={doc.ring} onChange={e => { doc.ring = +e.target.value; setSel(-1); tocar(); }}>{L.polygons.map((q, i) => <option key={i} value={i}>{q.nome ?? i + 1} ({q.vertices.length} vértices)</option>)}</select></label>}
            <button onClick={() => comNome() && agir(incluir(doc, cfg.quem), 'Vértice incluído no meio do último lado. Preencha as coordenadas do documento.')}>Incluir vértice</button>
          </div>
          <h3>Identificação do imóvel</h3>
          <p className="hint">Aparece no centro do desenho, na planta, no mapa, no KML e no memorial. O proprietário é lido do último registro da matrícula: confira, porque a leitura pode não reconhecer todos os atos. Deixe em branco o que não quiser mostrar.</p>
          <div className="row ident">{([['imovel', 'Imóvel'], ['lote', 'Lote'], ['quadra', 'Quadra'], ['matricula', 'Matrícula'], ['proprietario', 'Último proprietário']] as const).map(([k, t]) => <label key={k} className={'field' + (k === 'imovel' || k === 'proprietario' ? ' grow' : '')}>{t} <Entrada valor={doc.dados[k] ?? ''} size={k === 'lote' || k === 'quadra' ? 5 : k === 'matricula' ? 9 : undefined} gravar={s => { doc.dados[k] = s; doc.dados.editado = true; tocar(); }} /></label>)}</div>
          {!doc.dados.proprietario?.trim() && <p className="hint need">Proprietário não encontrado {doc.texto ? 'no texto lido. Digite o nome acima' : 'neste documento guardado. Digite o nome acima ou envie de novo o arquivo na etapa 1'} para ele sair na planta, no memorial e no relatório.</p>}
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
        <EtapaSistema doc={doc} tocar={() => { setExp(NADA); tocar(); }} confirmou={() => anotarDoc('Confirmou o sistema', doc, cfg, Geo.describe(doc.crs))} />
        <EtapaConferir sai={sai} zn={zn} doc={doc} p={p} res={res} cfg={cfg} set={set} ver={i => escolher(i, true)} corrigir={x => { if (!comNome()) return; aplicar(doc, cfg.quem, x); tocar(); }} />
        <section className="block" id="s5">
          <h2>5. Exportar</h2>
          <div className="row">
            <label className="field grow">Nome do desenho <Entrada valor={doc.titulo} gravar={s => { doc.titulo = s; tocar(); }} /></label>
            <label className="field">Malha a cada (m) <Entrada valor={cfg.gridStep} placeholder="auto" size={7} inputMode="decimal" gravar={gridStep => { if (!numeroOuVazio(gridStep)) return false; set({ gridStep }); }} /></label>
            <label className="field">Malha <select value={cfg.grid} onChange={e => set({ grid: e.target.value })}><OpcoesMalha /></select></label>
          </div>
          <div className="row"><Marca v={cfg.geo} set={geo => set({ geo })}>Malha geográfica</Marca><Marca v={cfg.labels} set={labels => set({ labels })}>Distâncias</Marca>{cfg.labels && <Marca v={cfg.azimutes} set={azimutes => set({ azimutes })}>Azimutes no desenho</Marca>}<Marca v={cfg.conf} set={conf => set({ conf })}>Confrontantes</Marca><Marca v={cfg.ident} set={ident => set({ ident })}>Identificação no centro</Marca></div>
          <p className={'hint' + (!livre ? ' need' : '')}>{livre ? (rel.inc.length ? contagem(rel.inc) + ' Elas não impedem gerar e constam no relatório.' : 'Pronto para gerar.') + (temKml(sis) ? '' : ' ' + (sis.falta ? sis.falta + ': ' : '') + 'KML, KMZ e GeoJSON ficam indisponíveis.') : 'Para liberar: ' + porque.join('; ') + (mudou || !res.check ? '.' : '; ou gere como está.')}</p>
          {!livre && !mudou && res.check && !comoEsta && <div className="row"><button className="primary" onClick={gerarComoEsta}>Gerar como está</button></div>}
          <div className="row"><Baixar primary disabled={!livre} fn={() => sai('tudo')}>Baixar tudo (ZIP)</Baixar><label className="field">Relatório junto com cada arquivo <select value={cfg.junto} onChange={e => set({ junto: e.target.value })}><option value="relpdf">em PDF</option><option value="reldocx">em Word</option><option value="relxlsx">em Excel</option><option value="">não baixar</option></select></label></div>
          <h3>Arquivos</h3>
          <div className="row"><label className="field">Escala do DXF 1: <Entrada valor={cfg.scale} placeholder="auto" size={7} inputMode="numeric" gravar={scale => { if (!numeroOuVazio(scale)) return false; set({ scale }); }} /></label><Marca v={cfg.table} set={table => set({ table })}>Tabela no DXF</Marca></div>
          {cn && cn.omitted > 0 && <p className="hint">{cn.omitted} rótulo(s) não couberam no DXF e constam só na tabela; use uma escala maior.</p>}
          <div className="row">
            <Baixar disabled={!livre} fn={() => sai('dxf')}>Baixar DXF</Baixar>
            <Baixar disabled={!livre || !temKml(sis)} fn={() => sai('kml')}>Baixar KML</Baixar>
          </div>
          <h3>Outros formatos</h3>
          <p className="hint">LandXML para AutoCAD Civil 3D e programas de topografia; Shapefile e GeoJSON para QGIS; CSV para planilha. O memorial em Word usa os vértices da tabela e os azimutes e distâncias calculados por eles.</p>
          <div className="row">
            <Baixar disabled={!livre} fn={() => sai('landxml')}>Baixar LandXML</Baixar>
            <Baixar disabled={!livre} fn={() => sai('shapefile')}>Baixar Shapefile</Baixar>
            <Baixar disabled={!livre || !temKml(sis)} fn={() => sai('geojson')}>Baixar GeoJSON</Baixar>
            <Baixar disabled={!livre} fn={() => sai('vertices')}>Baixar vértices (CSV)</Baixar>
            <Baixar disabled={!livre} fn={() => sai('memorial')}>Baixar memorial (Word)</Baixar>
          </div>
          <h3>Conferência no Google Earth</h3>
          <p className="hint">Perímetro, vértices com ficha, malha UTM e limite municipal, em pastas que ligam e desligam. O que tem pendência sai em laranja, com o motivo. {AVISO_EARTH}</p>
          <div className="row"><Baixar disabled={!livre || !temKml(sis)} fn={() => sai('kmz')}>Baixar KMZ de conferência</Baixar></div>
          <h3>Planta em folha</h3>
          <div className="row">
            <label className="field">Folha <select value={cfg.folha} onChange={e => { set({ folha: e.target.value }); setVer('planta'); }}>{Object.keys(FOLHAS).map(f => <option key={f}>{f}</option>)}</select></label>
            <label className="field">Escala 1: <Entrada valor={cfg.plantaEscala} placeholder="auto" size={7} inputMode="numeric" gravar={plantaEscala => { if (!numeroOuVazio(plantaEscala)) return false; set({ plantaEscala }); setVer('planta'); }} /></label>
            {([['endereco', 'Endereço'], ['municipio', 'Município'], ['responsavel', 'Responsável técnico'], ['art', 'ART/RRT/TRT']] as const).map(([k, t]) => <label key={k} className="field grow">{t} <Entrada valor={doc.dados[k] ?? ''} gravar={s => { doc.dados[k] = s; tocar(); }} /></label>)}
          </div>
          <div className="row">
            <button onClick={verPlanta}>Ver planta</button>
            <Baixar primary disabled={!livre} fn={() => sai('plantapdf')}>Baixar planta em PDF</Baixar>
            <Baixar disabled={!livre} fn={() => sai('plantadxf')}>Baixar planta em DXF</Baixar>
          </div>
          <Status aviso m={exp} />
          <p className="hint">{Conf.NOTICE}</p>
        </section>
      </>}
    </div>
    <aside className="side" ref={lado}>
      <Desenho papel={ver === 'planta'} itens={itens} vazio={vazio} sel={sel} escolher={i => escolher(i, true)}>
        {p && <div className="seg lado" role="group" aria-label="O que mostrar"><button aria-pressed={ver === 'desenho'} onClick={() => setVer('desenho')}>Desenho</button><button aria-pressed={ver === 'planta'} onClick={() => setVer('planta')}>Planta em folha</button></div>}
      </Desenho>
      <Local e={onde} usado={doc.dados.endereco ?? ''} usar={t => { doc.dados.endereco = t; if (!doc.dados.municipio.trim()) doc.dados.municipio = CIDADE; tocar(); }} />
      <Mapa dados={mp} qual={mapa} ligar={ligarMapa} visivel={visivel} escolher={i => escolher(i, true)} />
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

export function Original({ arquivos }: { arquivos: File[] }) {
  const [imgs, setImgs] = useState<{ u: string; n: string }[]>([]), [m, setM] = useState<Msg>(NADA), [perto, setPerto] = useState(false);
  useEffect(() => {
    const ac = new AbortController(), urls: string[] = [], por = (b: Blob, n: string) => { const u = URL.createObjectURL(b); urls.push(u); setImgs(l => [...l, { u, n }]); }; setImgs([]); setM({ t: 'Abrindo o original…' });
    (async () => {
      for (const f of arquivos) { if (ac.signal.aborted) return; if (!temOriginal(f)) continue; if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') await verPdf(f, (b, n, t) => { por(b, f.name + ', página ' + n); setM({ t: n < t ? 'Abrindo página ' + (n + 1) + ' de ' + t + '…' : '' }); }, ac.signal); else por(f, f.name); }
      if (!ac.signal.aborted) setM(NADA);
    })().catch(e => { if (!ac.signal.aborted) setM({ t: 'Não foi possível mostrar o original: ' + erro(e), ruim: true }); });
    return () => { ac.abort(); urls.forEach(u => URL.revokeObjectURL(u)); };
  }, [arquivos]);
  return <><div className="row"><button aria-pressed={perto} onClick={() => setPerto(!perto)}>{perto ? 'Ajustar à largura' : 'Ampliar'}</button><Status m={m} /></div><div className={'original' + (perto ? ' perto' : '')} tabIndex={0} aria-label="Documento original">{imgs.map(x => <img key={x.u} src={x.u} alt={'Original: ' + x.n} />)}</div></>;
}

function EtapaSistema({ doc, tocar, confirmou }: { doc: Doc; tocar: () => void; confirmou: () => void }) {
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
    <div className="row gate"><Marca v={L.review.crs} disabled={!pronto} set={v => { L.review.crs = v; tocar(); if (v) confirmou(); }}><strong>Confirmo este sistema</strong></Marca></div>
  </section>;
}

function EtapaConferir({ sai, zn, doc, p, res, cfg, set, ver, corrigir }: { sai: (f: Formato) => Promise<boolean>; zn: Enquadramento | null; doc: Doc; p: Poligono; res: Avaliacao; cfg: Config; set: (x: Partial<Config>) => void; ver: (i: number) => void; corrigir: (x: NonNullable<Avaliacao['findings'][number]['fix']>) => void }) {
  const { inc, obs } = separar([res]), c = res.check, n = c?.rows.filter(r => r.status !== 'none').length ?? 0, ruins = c?.rows.filter(r => r.status === 'fail').length ?? 0;
  const [txt, setTxt] = useState(''), [cmp, setCmp] = useState<Comparacao | null>(null), [m, setM] = useState<Msg>(NADA);
  function rodar(t: string) { try { const r = comparar(doc, res, t); setCmp(r); setM({ t: r.texto, ruim: !r.igual }); } catch (e) { setCmp(null); setM({ t: erro(e), ruim: true }); } }
  async function segundo(f: File[]) { if (!f.length) return; try { const r = await lerArquivos(f, { pages: '', forceOcr: false }, (_, x) => setM({ t: x + '…' })); setTxt(r.text); rodar(r.text); } catch (e) { setM({ t: erro(e), ruim: true }); } }
  const bloco = (t: string, b: string, s: string, k = '') => <div><span>{t}</span><b className={k}>{b}</b><small>{s}</small></div>;
  return <section className="block" id="s4">
    <h2>4. Relatório de inconsistências</h2>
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
    <h3>{contagem(inc)}</h3>
    {inc.length > 0 && <div className="table-wrap"><table id="findings"><thead><tr>{['Nº', 'Inconsistência', 'Fundamento', 'Gravidade', 'Providência sugerida'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>
      {inc.map((f, k) => <tr key={k}><td>{k + 1}</td>
        <td className="txt wrap">{f.what}{f.fix && <button className="fix" onClick={() => corrigir(f.fix!)}>{f.fix.label}</button>}{f.at != null && <button className="link" onClick={() => ver(f.at!)}>Ver na tabela</button>}</td>
        <td className="txt wrap">{f.basis}</td><td className={'txt sev-' + f.sev[0]}>{f.sev}</td><td className="txt wrap">{f.action}</td></tr>)}
    </tbody></table></div>}
    {obs.length > 0 && <details><summary>Observações ({obs.length})</summary><ul>{obs.map((f, k) => <li key={k}>{f.what}{f.at != null && <button className="link" onClick={() => ver(f.at!)}>Ver na tabela</button>}</li>)}</ul></details>}
    <p className="hint">O relatório traz as inconsistências, a comparação entre documento e cálculo, as correções feitas e a tabela de vértices. Word e Excel podem ser editados.</p>
    <div className="row"><Baixar fn={() => sai('reldocx')}>Baixar relatório em Word</Baixar><Baixar fn={() => sai('relxlsx')}>Baixar relatório em Excel</Baixar><Baixar fn={() => sai('relpdf')}>Baixar relatório em PDF</Baixar></div>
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

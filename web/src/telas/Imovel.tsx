/* Aba "Dados do imóvel": envio do documento com termo de busca, revisão de cada ocorrência ao lado do original e passagem para os arquivos. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { baixar, erro, nomeArquivo } from '../lib/arquivos';
import { CONFIG, ler, lerDados, novoDoc, type Doc } from '../lib/documento';
import { carregarEnderecos, localizar } from '../lib/endereco';
import { fichaPdf } from '../lib/ficha';
import { buscar, esquecer, esquecerTudo, guardar } from '../lib/guarda';
import { anotar, anotarDoc } from '../lib/historico';
import { CAMPOS, cepOk, confirmar, origemDe, type CampoImovel } from '../lib/imovel';
import { ALTA, lerArquivos, type Lido } from '../lib/leitor';
import type { Perfil } from '../lib/nuvem';
import { limparOcr } from '../lib/cacheOcr';
import { analisarDocumento, escolher, paginasFracas, partesDe, trechoDe } from '../lib/ocorrencias';
import type { Leitura } from '../lib/paginas';
import { Formatos, Formulario, ListaOcorrencias, PainelEnvio, Resumo, tamanho, TrechoOriginal, type OpcoesLeitura } from './ImovelPecas';
import { AltaPrecisao, podeReler } from './AltaPrecisao';
import { Localizar } from './Localizar';
import { Pagina } from './Pagina';
import { Baixar, DOCS, Espera, Icone, Marca, Soltar, Status, type Msg } from './pecas';

const NADA: Msg = { t: '' }, LIMITE = 50 * 1024 * 1024;
/** Confere a extensão, o tamanho e o começo do arquivo: um arquivo renomeado não passa. Devolve o motivo da recusa. */
export async function recusa(f: File): Promise<string> {
  if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) return 'formato não aceito. Envie PDF, JPG ou PNG' + (/\.hei[cf]$/i.test(f.name) ? ' (no iPhone, exporte a foto como JPG)' : ''); if (!f.size) return 'o arquivo está vazio'; if (f.size > LIMITE) return 'passa de 50 MB. Divida o arquivo ou reduza a qualidade';
  const b = new Uint8Array(await f.slice(0, 1024).arrayBuffer()), ok = b[0] === 0xff && b[1] === 0xd8 || b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 || String.fromCharCode(...b).includes('%PDF-'); return ok ? '' : 'o conteúdo não é de um PDF, JPG ou PNG. O arquivo pode estar corrompido';
}
const montar = (l: Lido, f: File[], titulo: string) => novoDoc({ arquivo: f.map(x => x.name).join(', '), arquivos: f, texto: l.text, extraido: l.text, ocr: l.ocrPages ? { paginas: l.ocrPages, conf: l.confidence, palavras: l.palavras, imagens: l.imagens, soltas: l.soltas, outras: l.outras } : null, titulo, folhas: l.folhas });

export function Imovel({ eu, seguir }: { eu: Perfil; /** Leva o documento confirmado para a conferência. */ seguir: (d: Doc) => boolean }) {
  const [doc, setDoc] = useState<Doc | null>(null), [fila, setFila] = useState<File[]>([]), [termo, setTermo] = useState(''), [vista, setVista] = useState<'analise' | 'localizar'>('analise'), [m, setM] = useState<Msg>(NADA), [prog, setProg] = useState<{ p: number; t: string; f: File[] } | null>(null), [negados, setNegados] = useState<string[]>([]);
  const [folha, setFolha] = useState(0), [foco, setFoco] = useState<[number, number] | null>(null), [mexeu, setMexeu] = useState(false), [vez, setVez] = useState(0), [ends, setEnds] = useState(false), [op, setOp] = useState<OpcoesLeitura>({ paginas: '', forcar: false, rapida: false }), desde = useRef(0), lida = useRef(JSON.stringify({ paginas: '', forcar: false, rapida: false })), [cit, setCit] = useState(0), [certo, setCerto] = useState(false);
  const parar = useRef<AbortController | null>(null), topo = useRef<HTMLElement>(null), visor = useRef<HTMLDivElement>(null), fim = useRef<HTMLElement>(null), id = 'analise-' + eu.id, an = doc?.analise, atual = an?.ocorrencias[an.sel], ok = !!atual?.dados.conferido, comPerimetro = !!doc?.leitura && !!atual && atual.ring >= 0;
  // fechar a página no meio da revisão não perde nada: a cópia fica neste aparelho
  useEffect(() => { let vivo = true; void buscar(eu.id, id).then(c => { const a = c?.doc.analise; if (vivo && a) setDoc(d => { if (d) return d; escolher(c.doc, a.sel); setTermo(a.metadata.termo_buscado); setFolha(a.ocorrencias[a.sel]?.folha ?? 0); return c.doc; }); }); return () => { vivo = false; parar.current?.abort(); }; }, [eu.id, id]);
  useEffect(() => { if (!doc) return; const t = setTimeout(() => void guardar(eu.id, id, [], doc, CONFIG), 400); return () => clearTimeout(t); }, [doc, vez, eu.id, id]);
  useEffect(() => { if (doc?.leitura) void carregarEnderecos().then(setEnds); }, [doc]);
  /** Sugestão do cadastro do IBGE quando há coordenadas; só entra se a pessoa aceitar. */
  const perto = useMemo(() => { const v = ends && comPerimetro && doc!.leitura!.polygons[atual!.ring]?.vertices; try { const e = v && localizar(v, doc!.crs); return e && !e.fora ? e : null; } catch { return null; } }, [doc, ends, atual, comPerimetro]);
  const marcas = useMemo(() => [...(atual?.marcas ?? []).map(([a, b], i) => ({ a, b, atual: !foco && i === cit })), ...(foco ? [{ a: foco[0], b: foco[1], atual: true }] : [])], [atual, foco, cit]);
  const mudar = (f: (d: Doc) => void) => { if (!doc) return; f(doc); doc.dados.editado = true; doc.dados.conferido = undefined; setMexeu(true); setCerto(false); setM(NADA); setVez(n => n + 1); };
  const paginaDe = (d: Doc, p: number) => Math.max(0, (d.folhas ?? []).findIndex(z => p < z.b));
  function abrir(d: Doc, i: number) { escolher(d, i); setFoco(null); setCit(0); setCerto(false); setFolha(d.analise!.ocorrencias[i]?.folha ?? 0); setM(NADA); setVez(n => n + 1); }
  function mostrar(p: [number, number]) { if (!doc) return; setFoco([p[0], p[1]]); setFolha(paginaDe(doc, p[0])); visor.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  async function conferir(files: File[]) { const r = await Promise.all(files.map(async f => ({ f, e: await recusa(f) }))); setNegados(r.filter(q => q.e).map(q => q.f.name + ': ' + q.e + '.')); const bons = r.filter(q => !q.e).map(q => q.f); if (bons.length) { setFila(bons); setM(NADA); } }
  function filtrar(d: Doc, s: string, todas = false) { d.analise = analisarDocumento(d, s, new Date(), todas); setMexeu(false); abrir(d, 0); }
  const irCit = (i: number) => { if (!doc || !atual) return; const n = atual.marcas.length, k = (i + n) % n; setCit(k); setFoco(null); setFolha(paginaDe(doc, atual.marcas[k][0])); };
  /** Página lida de novo em alta precisão: o documento é refeito e a busca, repetida. */
  function trocarPagina(l: Leitura): boolean {
    if (!doc || !an || (mexeu && !confirm('Reler esta página refaz a análise e descarta o que você corrigiu. Continuar?'))) return false; const onde = folha;
    const d = montar({ ...l, confidence: l.conf }, doc.arquivos, doc.titulo); d.dados.imovel = doc.dados.imovel; ler(d); filtrar(d, an.metadata.termo_buscado); setDoc(d); setFolha(onde); return true;
  }

  /** Lê os arquivos novos, se houver, e filtra pelo termo. Trocar só o termo não repete o OCR. */
  async function analisar(s = termo, modo: '' | 'ocr' | 'alta' = '') {
    if (prog || (mexeu && !confirm('Uma nova análise descarta o que você corrigiu nesta. Continuar?'))) return; const como = JSON.stringify(op), files = fila.length ? fila : doc && (modo || como !== lida.current) ? doc.arquivos : [], alta = modo === 'alta' || op.forcar ? ALTA : undefined;
    if (!files.length) { if (doc) { filtrar(doc, s); requestAnimationFrame(() => topo.current?.scrollIntoView({ block: 'nearest' })); } return; }
    const ac = parar.current = new AbortController(); desde.current = Date.now(); setM(NADA); setNegados([]); setProg({ p: 0, t: 'Abrindo o arquivo', f: files });
    try {
      const l = await lerArquivos(files, { pages: op.paginas, forceOcr: modo !== '' || op.forcar, usarCamada: op.rapida, alta, sinal: ac.signal }, (p, t) => { if (!ac.signal.aborted) setProg({ p, t, f: files }); }); lida.current = como; setProg({ p: 1, t: s.trim() ? 'Procurando "' + s.trim() + '"' : 'Procurando os dados do imóvel', f: files }); await new Promise(r => setTimeout(r));
      if (!/[A-Za-zÀ-ú]{3}/.test(l.text)) throw new Error('Não foi possível ler texto neste arquivo. Envie uma cópia mais nítida, reta e bem iluminada.');
      const d = montar(l, files, files[0].name.replace(/\.[^.]+$/, '').toUpperCase()); d.dados.imovel = lerDados(l.text).imovel; ler(d); filtrar(d, s); await esquecer(id); setDoc(d); setFila([]); anotar('Leu dados do imóvel', d.arquivo + (l.ocrPages ? ' (OCR)' : ''));
      requestAnimationFrame(() => topo.current?.scrollIntoView({ block: 'start' }));
    } catch (e) { setM(ac.signal.aborted ? { t: 'Leitura cancelada. As páginas já lidas ficaram guardadas: analise de novo para continuar de onde parou.' } : { t: erro(e), ruim: true }); } finally { setProg(null); }
  }
  /** A conferência recebe uma cópia: as outras ocorrências continuam aqui para revisar. */
  function irParaArquivos(d: Doc) { const { analise: _, ...c } = d; const lote = [d.dados.lote && 'LOTE ' + d.dados.lote, d.dados.quadra && 'QUADRA ' + d.dados.quadra].filter(Boolean).join(' '); return seguir({ ...c, titulo: (d.analise?.metadata.termo_buscado && lote) || d.titulo, dados: structuredClone(d.dados), crs: { ...d.crs }, leitura: structuredClone(d.leitura), ocr: d.ocr && { ...d.ocr, palavras: structuredClone(d.ocr.palavras) } }); }
  function confirma() {
    if (!doc || !atual) return; if (!cepOk(doc.dados.cep ?? '')) { setM({ t: 'O CEP precisa ter 8 números, como 48280-000. Corrija ou deixe em branco.', ruim: true }); return; }
    confirmar(doc, eu.nome); setMexeu(false); setVez(n => n + 1); setM({ t: 'Dados confirmados.' });
    if (comPerimetro) { anotarDoc('Confirmou os dados do imóvel', doc, { ...CONFIG, quem: eu.nome }); irParaArquivos(doc); return; }
    anotar('Confirmou os dados do imóvel', doc.dados.matricula ? 'Matrícula ' + doc.dados.matricula : doc.arquivo); requestAnimationFrame(() => fim.current?.scrollIntoView({ block: 'nearest' }));
  }
  /** Descrição sem coordenadas: elas vêm de outro arquivo, e os dados confirmados continuam valendo. */
  async function juntar(files: File[]) {
    if (!doc || prog) return; const ac = parar.current = new AbortController(); setProg({ p: 0, t: 'Abrindo o arquivo', f: files }); setM(NADA);
    try {
      const l = await lerArquivos(files, { pages: '', forceOcr: false, sinal: ac.signal }, (p, t) => setProg({ p, t, f: files })), d = montar(l, files, doc.titulo), e = ler(d);
      if (e) throw new Error('Este arquivo não trouxe um perímetro com coordenadas. ' + e); d.dados = { ...doc.dados }; d.ficha = doc.ficha; anotarDoc('Juntou as coordenadas', d, { ...CONFIG, quem: eu.nome }, 'Dados de ' + doc.arquivo); irParaArquivos(d);
    } catch (e) { setM({ t: erro(e), ruim: !ac.signal.aborted }); } finally { setProg(null); }
  }
  /** Tempo que falta, pelo ritmo das páginas já lidas. */
  const falta = (p: number) => { const g = (Date.now() - desde.current) / 1000; if (p < .03 || g < 20) return ''; const m = Math.ceil(g * (1 - p) / p / 60); return ' Falta' + (m > 1 ? 'm cerca de ' + m + ' minutos.' : ' cerca de 1 minuto.'); };
  async function limparLocal() { if (!confirm('Apagar deste aparelho as páginas lidas, a análise aberta e os originais guardados dos seus documentos? Os dados conferidos continuam no histórico.')) return; await limparOcr(true); await esquecerTudo(eu.id); setDoc(null); setFila([]); setTermo(''); setNegados([]); setMexeu(false); setM({ t: 'Dados locais apagados.' }); }
  function descartar() { if (!confirm('Descartar este documento e os dados revisados?')) return; void esquecer(id); setDoc(null); setFila([]); setTermo(''); setNegados([]); setMexeu(false); setM(NADA); }

  const fracas = useMemo(() => (doc ? paginasFracas(doc) : []), [doc]), camada = !!doc?.folhas?.some(z => z.camada);
  const faltam = !doc || !atual ? 0 : (Object.keys(CAMPOS) as CampoImovel[]).filter(k => !doc.dados[k]?.trim()).length + (doc.dados.confrontantes ?? []).filter(c => !c.texto.trim()).length, incertos = !doc || !atual ? 0 : (Object.keys(CAMPOS) as CampoImovel[]).filter(k => origemDe(doc, k) === 'lido' && doc.ficha?.campos[k]?.modo === 'duvida').length;
  return <div className="imovel">
    <div className="ola"><div><h2>Dados do imóvel</h2><p>Leitura dirigida de matrículas, escrituras, contratos e memoriais, com conferência antes da geração dos arquivos.</p></div>{!prog && <div className="botoes"><button className="link" onClick={() => void limparLocal()}>Limpar dados locais</button>{doc && <button onClick={descartar}>Descartar documento</button>}</div>}</div>
    {doc && !prog && <div className="seg vistas" role="group" aria-label="O que fazer com o documento">{([['analise', 'Análise'], ['localizar', 'Localizar no documento']] as const).map(([k, t]) => <button key={k} aria-pressed={vista === k} onClick={() => setVista(k)}>{t}</button>)}</div>}
    {prog ? <div className="bloco enviando" role="status"><Icone d="ficha" /><div><strong>{prog.f.map(f => f.name).join(', ')}</strong><small>{tamanho(prog.f.reduce((t, f) => t + f.size, 0))} · {prog.t}…{falta(prog.p)}</small><progress max={1} value={prog.p} aria-label="Andamento da leitura" /><Espera /></div><b>{Math.round(prog.p * 100)}%</b><button onClick={() => parar.current?.abort()}>Cancelar</button></div>
      : (!doc || vista === 'analise') && <PainelEnvio fila={fila} setFila={setFila} escolher={f => void conferir(f)} negados={negados} termo={termo} setTermo={setTermo} temDoc={!!doc} analisar={inteiro => { if (inteiro) setTermo(''); void analisar(inteiro ? '' : termo); }} op={op} setOp={setOp} />}
    {(!atual || !!prog) && <Status m={m} />}
    {doc && !prog && vista === 'localizar' && <Localizar key={doc.arquivo + doc.texto.length} doc={doc} termo={partesDe(termo)[0]?.s ?? ''} />}
    {doc && an && !prog && vista === 'analise' && <section className="analise" ref={topo}>
      <Resumo m={an.metadata} ocr={doc.ocr?.paginas ?? 0} citacoes={an.citacoes} paginas={an.paginas} />
      {fracas.length > 0 && <p className="hint need">Leitura fraca {fracas.length === 1 ? 'na página ' : 'nas páginas '}{fracas.slice(0, 12).map(i => doc.folhas![i].n).join(', ')}{fracas.length > 12 ? ' e mais ' + (fracas.length - 12) : ''}. O termo pode aparecer nelas sem ter sido reconhecido: confira no original{podeReler(doc) ? ' ou use a alta precisão' : ''}.</p>}
      {camada && <p className="hint">Este PDF já trazia um texto de OCR feito por outro programa, e a busca usou esse texto. <button className="link" onClick={() => void analisar(an.metadata.termo_buscado, 'ocr')}>Ler com o OCR do site</button></p>}
      {!atual && <div className="bloco"><h3>Termo não encontrado</h3><p className="hint">{doc.ocr ? 'O documento foi lido por OCR e pode ter erro de leitura. ' : ''}Tente só parte do nome, ou o lote e a quadra.</p><div className="row">{podeReler(doc) && <button className="primary" onClick={() => void analisar(an.metadata.termo_buscado, 'alta')}>Reprocessar com alta precisão</button>}<button onClick={() => { setTermo(''); void analisar(''); }}>Ler o documento inteiro</button></div></div>}
      {atual && <>
        {an.metadata.termo_buscado ? <ListaOcorrencias l={an.ocorrencias} sel={an.sel} escolher={i => abrir(doc, i)} confirmadas={an.ocorrencias.map(o => !!o.dados.conferido)} total={an.metadata.total_ocorrencias} /> : an.lotes > 1 && <p className="hint">O documento descreve {an.lotes} lotes. Informe um termo de busca para trazer só o que interessa.</p>}
        {an.omitidas > 0 && <p className="hint">Outras {an.omitidas} descrições só citam este termo, por exemplo como vizinho. <button className="link" onClick={() => { if (!mexeu || confirm('Mostrar todas refaz a análise e descarta o que você corrigiu. Continuar?')) filtrar(doc, an.metadata.termo_buscado, true); }}>Mostrar todas</button></p>}
        <div className="revisao">
          <div className="orig"><h3>Trecho original</h3>{atual.marcas.length > 1 && <div className="conta-achados"><p className="hint">Citações do termo nesta descrição</p><div><button aria-label="Citação anterior" onClick={() => irCit(cit - 1)}>‹</button><b>{cit + 1} de {atual.marcas.length}</b><button aria-label="Próxima citação" onClick={() => irCit(cit + 1)}>›</button></div></div>}
            {atual.trecho_original && <TrechoOriginal trecho={(cit && trechoDe(doc, atual, atual.marcas[cit])) || atual.trecho_original} termo={an.metadata.termo_buscado} origem={foco ? doc.texto.slice(...foco).replace(/[|\s]+/g, ' ').trim() : ''} />}
            <div ref={visor}><Pagina doc={doc} folha={folha} setFolha={setFolha} marcas={marcas} /></div>{podeReler(doc) && <AltaPrecisao doc={doc} folha={folha} setFolha={setFolha} aplicar={trocarPagina} />}</div>
          <div className="dados"><h3>Conferência dos dados</h3>
            <p className="hint">{faltam ? faltam + (faltam === 1 ? ' campo não identificado. ' : ' campos não identificados. ') : ''}{incertos ? incertos + ' com leitura incerta. ' : ''}Compare com o documento: a etiqueta de cada campo mostra onde ele está escrito.</p>
            <Formulario key={atual.id} doc={doc} sugestao={perto ? { logradouro: perto.rua, bairro: perto.local, cep: perto.cep } : {}} mudar={mudar} mostrar={mostrar} />
            <section className="confirma" ref={fim}>
              {!ok && <><Marca v={certo} set={setCerto}>Conferi os dados com o documento original.</Marca><button className="primary verde" disabled={!certo} onClick={confirma}>Confirmar Dados e Gerar Arquivos</button></>}
              <Status m={m} />
              {ok && <div className="pronta"><h3>Gerar os arquivos</h3>
                {comPerimetro ? <><p className="hint">A descrição tem coordenadas. Os dados confirmados entram na planta em PDF, no KMZ, no memorial e no relatório.</p><div className="row"><button className="primary verde" onClick={() => irParaArquivos(doc)}>Ir para os arquivos<Icone d="seta" /></button><Ficha doc={doc} /></div></>
                  : <><p className="hint">A ficha em PDF já pode ser baixada. Para os demais formatos, envie um arquivo com as coordenadas; os dados confirmados são mantidos.</p><div className="row"><Ficha doc={doc} primary /></div><Formatos /><Soltar titulo="Enviar as coordenadas" ajuda="Memorial, DXF, KML, KMZ, Shapefile, planilha ou outro formato aceito na conferência." aceita={DOCS} varios receber={f => void juntar(f)} /></>}
                {comPerimetro && <p className="hint">Para DWG, baixe o DXF: o AutoCAD abre e salva como DWG.</p>}</div>}
            </section>
          </div></div></>}
    </section>}
  </div>;
}
const Ficha = ({ doc, primary }: { doc: Doc; primary?: boolean }) => <Baixar primary={primary} fn={() => { const x = doc.dados, n = nomeArquivo([x.matricula && 'matricula_' + x.matricula, x.lote && 'lote_' + x.lote, x.quadra && 'quadra_' + x.quadra].filter(Boolean).join('_') || doc.titulo) + '_ficha.pdf'; baixar(fichaPdf(doc), n, 'application/pdf'); anotar('Baixou arquivo', n, 'ficha do imóvel'); return true; }}>Baixar ficha (PDF)</Baixar>;

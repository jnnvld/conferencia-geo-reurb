/* Aba "Dados do imóvel": envia a certidão, escritura, contrato ou memorial, revisa os dados lidos ao lado do original e segue para os arquivos. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CONFIG, ler, lerDados, novoDoc, type Doc } from '../lib/documento';
import { baixar, erro, nomeArquivo } from '../lib/arquivos';
import { carregarEnderecos, localizar } from '../lib/endereco';
import { buscar, esquecer, guardar } from '../lib/guarda';
import { anotar, anotarDoc } from '../lib/historico';
import { analisar, CAMPOS, cepOk, confirmar, LADOS, ORIGEM, origemDe, origemLado, palavrasEm, preencher, type Achado, type CampoImovel } from '../lib/imovel';
import { fichaPdf } from '../lib/ficha';
import { lerArquivos } from '../lib/leitor';
import type { Perfil } from '../lib/nuvem';
import type { Origem } from '../motor/planta.js';
import { Original } from './Conferir';
import { Recorte } from './Duvidas';
import { Localizar } from './Localizar';
import { Baixar, DOCS, Entrada, Icone, Marca, Soltar, Status, type Msg } from './pecas';

const NADA: Msg = { t: '' }, LIMITE = 50 * 1024 * 1024, ACEITA = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const tamanho = (n: number) => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB');
/** Confere a extensão, o tamanho e o começo do arquivo: um arquivo renomeado não passa. Devolve o motivo da recusa. */
export async function recusa(f: File): Promise<string> {
  if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) return 'formato não aceito. Envie PDF, JPG ou PNG' + (/\.hei[cf]$/i.test(f.name) ? ' (no iPhone, exporte a foto como JPG)' : ''); if (!f.size) return 'o arquivo está vazio'; if (f.size > LIMITE) return 'passa de 50 MB. Divida o arquivo ou reduza a qualidade';
  const b = new Uint8Array(await f.slice(0, 1024).arrayBuffer()), ok = b[0] === 0xff && b[1] === 0xd8 || b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 || String.fromCharCode(...b).includes('%PDF-'); return ok ? '' : 'o conteúdo não é de um PDF, JPG ou PNG. O arquivo pode estar corrompido';
}

function Selo({ o, a }: { o: Origem; a?: Achado }) {
  const duvida = o === 'lido' && a?.modo === 'duvida'; return <span className={'etiqueta ' + (o === 'ausente' ? 'nada' : duvida || o === 'deduzido' ? 'al' : o === 'lido' ? 'ok' : '')}>{duvida ? 'Leitura incerta' : ORIGEM[o]}</span>;
}
/** De onde o valor saiu: o trecho do texto e, na leitura por imagem, o recorte da página. */
function Trecho({ doc, a, nome }: { doc: Doc; a?: Achado; nome: string }) {
  const [abre, setAbre] = useState(false); if (!a?.trecho) return null; const w = palavrasEm(doc, a.pos), p = w[0]?.p;
  return <details className="trecho" open={abre} onToggle={e => setAbre(e.currentTarget.open)}><summary>Ver no documento</summary>{abre && <><blockquote>{a.trecho}</blockquote>{w.length > 0 && doc.ocr!.imagens[p] && <Recorte imagem={doc.ocr!.imagens[p]} palavras={w.filter(q => q.p === p)} alvo={nome} />}</>}</details>;
}

export function Imovel({ eu, seguir }: { eu: Perfil; /** Leva o documento confirmado para a conferência. */ seguir: (d: Doc) => boolean }) {
  const [doc, setDoc] = useState<Doc | null>(null), [m, setM] = useState<Msg>(NADA), [prog, setProg] = useState<{ p: number; t: string; f: File[] } | null>(null), [negados, setNegados] = useState<string[]>([]), [visto, setVisto] = useState(false), [vez, setVez] = useState(0), [ends, setEnds] = useState(false), [vista, setVista] = useState<'dados' | 'localizar'>('dados');
  const parar = useRef<AbortController | null>(null), topo = useRef<HTMLElement>(null), fim = useRef<HTMLElement>(null), id = 'analise-' + eu.id, ok = !!doc?.dados.conferido, x = doc?.dados;
  // fechar a página no meio da revisão não perde nada: a cópia fica neste aparelho
  useEffect(() => { let vivo = true; void buscar(eu.id, id).then(c => { if (vivo && c?.doc.ficha) setDoc(d => { if (d) return d; setVisto(!!c.doc.dados.conferido); return c.doc; }); }); return () => { vivo = false; parar.current?.abort(); }; }, [eu.id, id]);
  useEffect(() => { if (!doc) return; const t = setTimeout(() => void guardar(eu.id, id, [], doc, CONFIG), 400); return () => clearTimeout(t); }, [doc, vez, eu.id, id]);
  useEffect(() => { if (doc?.leitura) void carregarEnderecos().then(setEnds); }, [doc]);
  /** Sugestão do cadastro do IBGE quando há coordenadas; só entra se a pessoa aceitar. */
  const perto = useMemo(() => { const v = ends && doc?.leitura?.polygons[doc.ring]?.vertices; try { const e = v && localizar(v, doc!.crs); return e && !e.fora ? e : null; } catch { return null; } }, [doc, ends]);
  const sugestao: Partial<Record<CampoImovel, string>> = perto ? { logradouro: perto.rua, bairro: perto.local, cep: perto.cep } : {};
  const mudar = (f: (d: Doc) => void) => { if (!doc) return; f(doc); doc.dados.editado = true; doc.dados.conferido = undefined; setVisto(false); setM(NADA); setVez(n => n + 1); };

  async function receber(files: File[], comOcr = false) {
    if (prog || (doc && !ok && !comOcr && !confirm('Ler outro documento descarta a revisão que está aberta. Continuar?'))) return;
    const r = await Promise.all(files.map(async f => ({ f, e: await recusa(f) }))), bons = r.filter(q => !q.e).map(q => q.f); setNegados(r.filter(q => q.e).map(q => q.f.name + ': ' + q.e + '.')); if (!bons.length) return;
    const ac = parar.current = new AbortController(); setM(NADA); setProg({ p: 0, t: 'Abrindo o arquivo', f: bons });
    try {
      const l = await lerArquivos(bons, { pages: '', forceOcr: comOcr, sinal: ac.signal }, (p, t) => setProg({ p, t: ac.signal.aborted ? 'Cancelando ao fim desta página' : t, f: bons })); setProg({ p: 1, t: 'Procurando os dados do imóvel', f: bons });
      if (!/[A-Za-zÀ-ú]{3}/.test(l.text)) throw new Error('Não foi possível ler texto neste arquivo. Envie uma cópia mais nítida, reta e bem iluminada.');
      const d = novoDoc({ arquivo: bons.map(f => f.name).join(', '), arquivos: bons, texto: l.text, extraido: l.text, ocr: l.ocrPages ? { paginas: l.ocrPages, conf: l.confidence, palavras: l.palavras, imagens: l.imagens, soltas: l.soltas } : null, titulo: bons[0].name.replace(/\.[^.]+$/, '').toUpperCase(), folhas: l.folhas });
      d.dados.imovel = lerDados(l.text).imovel; ler(d); preencher(d, analisar(d)); await esquecer(id); setDoc(d); setVisto(false); setVez(n => n + 1); anotar('Leu dados do imóvel', d.arquivo + (l.ocrPages ? ' (OCR)' : ''));
      requestAnimationFrame(() => topo.current?.scrollIntoView({ block: 'start' }));
    } catch (e) { setM({ t: erro(e), ruim: !ac.signal.aborted }); } finally { setProg(null); }
  }
  function confirma() {
    if (!doc || !visto) return; if (!cepOk(doc.dados.cep ?? '')) { setM({ t: 'O CEP precisa ter 8 números, como 48280-000. Corrija ou deixe em branco.', ruim: true }); return; }
    confirmar(doc, eu.nome); setVez(n => n + 1); if (doc.leitura) anotarDoc('Confirmou os dados do imóvel', doc, { ...CONFIG, quem: eu.nome }); else anotar('Confirmou os dados do imóvel', doc.dados.matricula ? 'Matrícula ' + doc.dados.matricula : doc.arquivo); setM({ t: 'Dados confirmados.' });
    requestAnimationFrame(() => fim.current?.scrollIntoView({ block: 'nearest' }));
  }
  function irParaArquivos(d: Doc) { if (seguir(d)) { void esquecer(id); setDoc(null); setVisto(false); setM(NADA); } }
  /** A certidão não traz coordenadas: elas vêm de outro arquivo, e os dados confirmados continuam valendo. */
  async function juntar(files: File[]) {
    if (!doc || prog) return; const ac = parar.current = new AbortController(); setProg({ p: 0, t: 'Abrindo o arquivo', f: files }); setM(NADA);
    try {
      const l = await lerArquivos(files, { pages: '', forceOcr: false, sinal: ac.signal }, (p, t) => setProg({ p, t, f: files })), d = novoDoc({ arquivo: files.map(f => f.name).join(', '), arquivos: files, texto: l.text, extraido: l.text, ocr: l.ocrPages ? { paginas: l.ocrPages, conf: l.confidence, palavras: l.palavras, imagens: l.imagens, soltas: l.soltas } : null, titulo: doc.titulo }), e = ler(d);
      if (e) throw new Error('Este arquivo não trouxe um perímetro com coordenadas. ' + e); d.dados = { ...doc.dados }; d.ficha = doc.ficha; anotarDoc('Juntou as coordenadas', d, { ...CONFIG, quem: eu.nome }, 'Dados de ' + doc.arquivo); irParaArquivos(d);
    } catch (e) { setM({ t: erro(e), ruim: !ac.signal.aborted }); } finally { setProg(null); }
  }
  function descartar() { if (!confirm('Descartar esta leitura e os dados revisados?')) return; void esquecer(id); setDoc(null); setNegados([]); setVisto(false); setM(NADA); }

  const chaves = Object.keys(CAMPOS) as CampoImovel[], faltam = !doc ? [] : [...chaves.filter(k => !x![k]?.trim()).map(k => CAMPOS[k]), ...(x!.confrontantes ?? []).filter(c => !c.texto.trim()).map(c => 'confrontante ' + c.lado)], incertos = !doc ? 0 : chaves.filter(k => origemDe(doc, k) === 'lido' && doc.ficha?.campos[k]?.modo === 'duvida').length;
  const andamento = prog && <div className="bloco enviando" role="status"><Icone d="ficha" /><div><strong>{prog.f.map(f => f.name).join(', ')}</strong><small>{tamanho(prog.f.reduce((t, f) => t + f.size, 0))} · {prog.t}…</small><progress max={1} value={prog.p} aria-label="Andamento da leitura" /></div><b>{Math.round(prog.p * 100)}%</b><button onClick={() => { parar.current?.abort(); setProg({ ...prog, t: 'Cancelando ao fim desta página' }); }}>Cancelar</button></div>;

  return <div className="imovel">
    <div className="ola"><div><h2>Dados do imóvel</h2><p>Envie a certidão, a escritura, o contrato ou o memorial. O site lê os dados, você confere e segue para os arquivos.</p></div>{doc && !prog && <div className="botoes"><button onClick={descartar}>Descartar leitura</button></div>}</div>
    <div className="seg vistas" role="group" aria-label="O que fazer com o documento">{([['dados', 'Dados lidos'], ['localizar', 'Localizar no documento']] as const).map(([k, t]) => <button key={k} aria-pressed={vista === k} onClick={() => setVista(k)}>{t}</button>)}</div>
    {!prog && <Soltar titulo={doc ? 'Ler outro documento' : 'Escolha ou solte aqui o documento'} ajuda="PDF, JPG ou PNG, até 50 MB. Pode enviar várias páginas do mesmo documento de uma vez. A leitura é feita no seu aparelho." aceita={ACEITA} varios receber={f => void receber(f)} />}
    {negados.length > 0 && <div className="negados" role="alert"><Icone d="alerta" /><ul>{negados.map(t => <li key={t}>{t}</li>)}</ul></div>}
    {andamento}
    {(!doc || !!prog) && <Status m={m} />}
    {!doc && !prog && vista === 'localizar' && <section className="bloco"><h3>Como localizar</h3><p className="hint">Envie o documento e digite uma rua, uma matrícula, um lote, uma quadra ou um nome. O site abre a página e marca onde está escrito.</p></section>}
    {doc && !prog && vista === 'localizar' && <Localizar key={doc.arquivo + doc.texto.length} doc={doc} />}
    {!doc && !prog && vista === 'dados' && <section className="bloco"><h3>O que é lido</h3><p className="hint">Logradouro, lote, quadra, bairro, CEP, proprietário, matrícula e confrontantes. O que não estiver no documento aparece como "Não identificado", para você preencher.</p></section>}
    {doc && x && !prog && vista === 'dados' && <section className="revisao" ref={topo}>
      <div className="orig"><h3>Documento</h3><p className="hint">{doc.arquivo}{doc.ocr ? '. Lido por OCR, confiança média de ' + Math.round(doc.ocr.conf ?? 0) + '%.' : ''}</p><Original arquivos={doc.arquivos} />{!doc.ocr && doc.arquivos.some(f => /\.pdf$/i.test(f.name)) && <button className="link" onClick={() => void receber(doc.arquivos, true)}>Leitura ruim? Ler de novo como imagem (OCR)</button>}</div>
      <div className="dados"><h3>Dados lidos</h3>
        <p className={'hint' + (faltam.length ? ' need' : '')}>{faltam.length ? faltam.length + (faltam.length === 1 ? ' campo não identificado.' : ' campos não identificados.') + ' Preencha à mão ou deixe em branco.' : 'Todos os campos têm informação.'}{incertos > 0 && ' ' + incertos + ' com leitura incerta.'} Compare cada um com o documento.</p>
        <div className="campos">{chaves.map(k => { const o = origemDe(doc, k), a = doc.ficha?.campos[k], s = !x[k]?.trim() && sugestao[k]; return <div key={k} className={'campo ' + k + (o === 'ausente' ? ' ausente' : '')}>
          <div className="rotulo"><label htmlFor={'im-' + k}>{CAMPOS[k]}</label><Selo o={o} a={a} /></div>
          <Entrada id={'im-' + k} valor={x[k] ?? ''} placeholder="Não identificado" inputMode={k === 'cep' ? 'numeric' : undefined} gravar={v => { if (k === 'cep') { if (!cepOk(v)) return false; v = v.replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2'); } mudar(d => { d.dados[k] = v; }); }} />
          {s && <button className="sugere" onClick={() => mudar(d => { d.dados[k] = s; })}>Usar {s} <small>aproximado, pelo cadastro do IBGE</small></button>}
          {o !== 'manual' && <Trecho doc={doc} a={a} nome={CAMPOS[k]} />}</div>; })}</div>
        <h3>Confrontantes</h3>
        {doc.ficha?.confrontantes.some(c => c.modo === 'deduzido') && <p className="hint">O documento diz quem confronta em cada lado do perímetro. O ponto cardeal foi calculado pela posição do lado: confira.</p>}
        <ul className="confronta">{(x.confrontantes ?? []).map((c, i) => { const o = origemLado(doc, c), a = doc.ficha?.confrontantes.find(q => q.lado === c.lado); return <li key={i} className={o === 'ausente' ? 'ausente' : ''}>
          <select aria-label={'Lado do confrontante ' + (i + 1)} value={c.lado} onChange={e => mudar(d => { d.dados.confrontantes![i] = { ...c, lado: e.target.value }; })}>{LADOS.map(l => <option key={l}>{l}</option>)}</select>
          <Entrada valor={c.texto} placeholder="Não identificado" aria-label={'Confrontante ' + c.lado} gravar={v => mudar(d => { d.dados.confrontantes![i] = { ...c, texto: v }; })} /><Selo o={o} a={a} />
          <button className="tirar" aria-label={'Retirar confrontante ' + c.lado} title="Retirar" onClick={() => mudar(d => { d.dados.confrontantes!.splice(i, 1); })}>×</button>{(o === 'lido' || o === 'deduzido') && <Trecho doc={doc} a={a} nome={c.lado} />}</li>; })}</ul>
        <button onClick={() => mudar(d => { (d.dados.confrontantes ??= []).push({ lado: LADOS.find(l => !d.dados.confrontantes!.some(c => c.lado === l)) ?? 'Outro', texto: '' }); })}>Adicionar confrontante</button>
        <label className="field literal">Confrontações como estão no documento<textarea className="short" spellCheck={false} placeholder="Não identificado" value={x.literal ?? ''} onChange={e => mudar(d => { d.dados.literal = e.target.value; })} /></label>
        <section className="confirma" ref={fim}>
          <div className="gate"><Marca v={visto} set={v => { setVisto(v); if (!v && ok) mudar(() => {}); }}><strong>Conferi os dados com o documento</strong></Marca></div>
          {!ok && faltam.length > 0 && <p className="hint">Ficarão como não identificados: {faltam.join(', ')}.</p>}
          {!ok && <div className="row"><button className="primary" disabled={!visto} onClick={confirma}>Confirmar os dados</button></div>}
          <Status m={m} />
          {ok && <div className="pronta"><h3>Gerar os arquivos</h3>
            {doc.leitura ? <><p className="hint">O documento tem coordenadas. Os dados confirmados entram na planta em PDF, no KMZ, no memorial e no relatório.</p><div className="row"><button className="primary" onClick={() => irParaArquivos(doc)}>Ir para os arquivos<Icone d="seta" /></button><Ficha doc={doc} /></div></>
              : <><p className="hint">Este documento não traz as coordenadas do imóvel. A ficha em PDF já pode ser baixada. Para gerar planta, KMZ, KML ou DXF, envie abaixo um arquivo com as coordenadas; os dados confirmados são mantidos.</p><div className="row"><Ficha doc={doc} primary /></div><Soltar titulo="Enviar as coordenadas" ajuda="Memorial, DXF, KML, KMZ, Shapefile, planilha ou outro formato aceito na conferência." aceita={DOCS} varios receber={f => void juntar(f)} /></>}
            <p className="hint">O site não grava DWG. O AutoCAD abre o DXF e salva como DWG.</p></div>}
        </section>
      </div></section>}
  </div>;
}
const Ficha = ({ doc, primary }: { doc: Doc; primary?: boolean }) => <Baixar primary={primary} fn={() => { const n = nomeArquivo(doc.dados.matricula ? 'matricula_' + doc.dados.matricula : doc.titulo) + '_ficha.pdf'; baixar(fichaPdf(doc), n, 'application/pdf'); anotar('Baixou arquivo', n, 'ficha do imóvel'); return true; }}>Baixar ficha (PDF)</Baixar>;

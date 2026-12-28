/* Peças da análise de documentos: envio com termo de busca, resumo, ocorrências, trecho e formulário. Recebem dados prontos; a lógica fica em lib/. */
import type { FormEvent } from 'react';
import type { Doc } from '../lib/documento';
import { CAMPOS, cepOk, LADOS, ORIGEM, origemDe, origemLado, type Achado, type CampoImovel } from '../lib/imovel';
import { realcar, type Metadata, type Ocorrencia } from '../lib/ocorrencias';
import type { Origem } from '../motor/planta.js';
import { Entrada, Icone, Marca, Soltar } from './pecas';

const ACEITA = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', VAZIO = 'Não identificado — preenchimento manual';
export const tamanho = (n: number) => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB');

export interface OpcoesLeitura { paginas: string; forcar: boolean; /** Aproveita o OCR que já veio no PDF. */ rapida: boolean }
export function PainelEnvio({ fila, setFila, escolher, negados, termo, setTermo, temDoc, analisar, op, setOp }: { fila: File[]; setFila: (f: File[]) => void; escolher: (f: File[]) => void; negados: string[]; termo: string; setTermo: (s: string) => void; temDoc: boolean; analisar: (inteiro?: boolean) => void; op: OpcoesLeitura; setOp: (o: OpcoesLeitura) => void }) {
  const enviar = (e: FormEvent) => { e.preventDefault(); if ((fila.length || temDoc) && termo.trim()) analisar(); };
  return <form className={'bloco envio' + (temDoc ? ' curto' : '')} onSubmit={enviar}>
    <Soltar titulo={temDoc || fila.length ? 'Trocar o documento' : 'Arraste o documento até aqui ou clique para escolher'} ajuda="PDF, JPG ou PNG, até 50 MB. Aceita várias páginas ou arquivos do mesmo documento. A leitura é feita neste aparelho." aceita={ACEITA} varios receber={escolher} />
    {fila.length > 0 && <ul className="fila">{fila.map((f, i) => <li key={f.name + i}><Icone d="certo" /><span>{f.name}</span><small>{tamanho(f.size)}</small><button type="button" className="tirar" aria-label={'Retirar ' + f.name} onClick={() => setFila(fila.filter(x => x !== f))}>×</button></li>)}</ul>}
    {negados.length > 0 && <div className="negados" role="alert"><Icone d="alerta" /><ul>{negados.map(t => <li key={t}>{t}</li>)}</ul></div>}
    <div className="row"><label className="field grow">Termo de busca<input type="search" value={termo} placeholder="Ex.: Alameda das Estrelas, Lote 12, Quadra C" required autoComplete="off" enterKeyHint="search" onChange={e => setTermo(e.target.value)} /></label><button type="submit" className="primary" disabled={(!fila.length && !temDoc) || !termo.trim()}>Analisar Documento</button></div>
    <details className="opcoes"><summary>Opções de leitura</summary><div className="row"><label className="field">Páginas do PDF<input value={op.paginas} placeholder="todas, ou 2-4, 7" onChange={e => setOp({ ...op, paginas: e.target.value })} /></label><Marca v={op.forcar} set={v => setOp({ ...op, forcar: v })}>Forçar leitura: ler tudo como imagem, com tratamento para papel manchado ou tinta fraca. Demora mais.</Marca><Marca v={op.rapida} set={v => setOp({ ...op, rapida: v })}>Leitura rápida: se o PDF já traz texto de OCR de outro programa, usar esse texto sem reler as páginas. Pode perder citações.</Marca></div>
      {(fila.length > 0 || temDoc) && <button type="button" className="link" onClick={() => analisar(true)}>Ler o documento inteiro, sem termo</button>}</details>
    <p className="hint">São exibidos só os trechos em que o termo aparece.</p>
  </form>;
}

export function Resumo({ m, ocr, citacoes, paginas }: { m: Metadata; /** Páginas lidas como imagem. */ ocr: number; citacoes: number; paginas: number }) {
  const l: [string, string][] = [['Arquivo', m.arquivo], ['Páginas', String(m.total_paginas)], ['Termo buscado', m.termo_buscado || 'Documento inteiro'], ['Ocorrências', m.termo_buscado ? m.total_ocorrencias + (citacoes ? ' (' + citacoes + (citacoes === 1 ? ' citação' : ' citações') + ' em ' + paginas + (paginas === 1 ? ' página)' : ' páginas)') : '') : '—'], ['Processado em', new Date(m.data_processamento).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + (ocr ? ', OCR em ' + ocr + (ocr === 1 ? ' página' : ' páginas') : '')]];
  return <dl className="resumo-doc">{l.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;
}

export function ListaOcorrencias({ l, sel, escolher, confirmadas, total }: { l: Ocorrencia[]; sel: number; escolher: (i: number) => void; confirmadas: boolean[]; total: number }) {
  return <section aria-label="Ocorrências encontradas"><div className="ocorrencias">{l.map((o, i) => { const q = o.indicadores, nome = [q.numero_lote && 'Lote ' + q.numero_lote, q.quadra && 'Quadra ' + q.quadra].filter(Boolean).join(' · ') || q.logradouro || 'Trecho ' + (i + 1); return <button key={o.id} aria-pressed={i === sel} onClick={() => escolher(i)}>
    <strong>{nome}{confirmadas[i] && <Icone d="certo" />}</strong><small>Página {o.pagina}{o.nLotes ? ' · ' + o.nLotes + (o.nLotes === 1 ? ' lote' : ' lotes') : ''}{o.marcas.length > 1 ? ' · ' + o.marcas.length + ' citações' : ''}</small><small title={o.camada ? 'O texto veio de um OCR já gravado no PDF; a confiança dele é desconhecida' : 'Confiança na leitura das letras; não garante que o dado esteja certo'}>{o.camada ? 'OCR do arquivo' : 'Leitura ' + Math.round(o.confianca_leitura * 100) + '%'}</small>{o.aproximada && <em title={'No documento: ' + o.texto_encontrado}>Grafia parecida</em>}{confirmadas[i] && <span className="sr">Confirmada</span>}</button>; })}</div>
    {total > l.length && <p className="hint">Mostrando {l.length} de {total}. Acrescente o lote ou a quadra ao termo para reduzir.</p>}</section>;
}

const partes = (s: string, termo: string, k: string) => realcar(s, termo).map((p, i) => (p.m ? <mark key={k + i}>{p.s}</mark> : <span key={k + i}>{p.s}</span>));
/** O termo em verde e, se um campo foi escolhido, a origem dele em âmbar. */
export function TrechoOriginal({ trecho, termo, origem }: { trecho: string; termo: string; origem: string }) { const i = origem ? trecho.indexOf(origem) : -1; return <blockquote className="trecho-original">{i < 0 ? partes(trecho, termo, 'a') : <>{partes(trecho.slice(0, i), termo, 'a')}<mark className="origem">{origem}</mark>{partes(trecho.slice(i + origem.length), termo, 'b')}</>}</blockquote>; }

/** De onde veio o valor. Quando está escrito no documento, mostra o ponto na página. */
function Selo({ o, a, nome, mostrar }: { o: Origem; a?: Achado; nome: string; mostrar: (p: [number, number]) => void }) {
  if (o === 'ausente') return <span className="aviso-vazio" title={VAZIO}><Icone d="alerta" /><span className="sr">{VAZIO}</span></span>;
  const incerta = o === 'lido' && a?.modo === 'duvida', classe = 'etiqueta ' + (incerta || o === 'deduzido' ? 'al' : o === 'lido' ? 'ok' : ''), t = incerta ? 'Leitura incerta' : ORIGEM[o], p = o !== 'manual' && a?.pos;
  return p ? <button type="button" className={classe} title="Mostrar no documento" aria-label={t + '. Mostrar ' + nome + ' no documento'} onClick={() => mostrar(p)}>{t}</button> : <span className={classe} title={o === 'deduzido' ? a?.trecho : undefined}>{t}</span>;
}

export function Formulario({ doc, sugestao, mudar, mostrar }: { doc: Doc; sugestao: Partial<Record<CampoImovel, string>>; mudar: (f: (d: Doc) => void) => void; mostrar: (p: [number, number]) => void }) {
  const x = doc.dados, faltaLado = (doc.ficha?.sugeridos ?? []).filter(q => x.confrontantes?.some(c => c.lado === q.lado && !c.texto.trim()));
  return <>
    {!!doc.ficha?.avisos?.length && <ul className="avisos">{doc.ficha.avisos.map(a => <li key={a}><Icone d="alerta" />{a}</li>)}</ul>}
    <div className="campos">{(Object.keys(CAMPOS) as CampoImovel[]).map(k => { const o = origemDe(doc, k), ds = doc.ficha?.sugestoes?.[k], s = !x[k]?.trim() && (ds?.v || sugestao[k]), lido = doc.ficha?.campos[k]?.v; return <div key={k} className={'campo ' + k + (o === 'ausente' ? ' ausente' : '')}>
      <div className="rotulo"><label htmlFor={'im-' + k}>{CAMPOS[k]}</label><Selo o={o} a={doc.ficha?.campos[k]} nome={CAMPOS[k]} mostrar={mostrar} /></div>
      <Entrada id={'im-' + k} valor={x[k] ?? ''} placeholder={VAZIO} inputMode={k === 'cep' ? 'numeric' : undefined} gravar={v => { if (k === 'cep') { if (!cepOk(v)) return false; v = v.replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2'); } mudar(d => { d.dados[k] = v; }); }} />
      {s && <button type="button" className="sugere" onClick={() => mudar(d => { d.dados[k] = s; })}>Usar {s} <small>{ds?.v ? 'sugestão, confira no documento' : 'aproximado, pelo cadastro do IBGE'}</small></button>}{o === 'manual' && lido && <button type="button" className="sugere" onClick={() => mudar(d => { d.dados[k] = lido; })}>Voltar ao lido: {lido}</button>}</div>; })}</div>
    <h3>Confrontantes</h3>
    {faltaLado.length > 0 && <div className="aviso-lados"><p className="hint">O documento diz quem confronta em cada lado do perímetro, sem citar o ponto cardeal. A posição calculada é: {faltaLado.map(q => q.lado.toLowerCase() + ', ' + q.v).join('; ')}.</p><button type="button" onClick={() => mudar(d => { faltaLado.forEach(q => { const c = d.dados.confrontantes!.find(c => c.lado === q.lado); if (c) c.texto = q.v; }); })}>Usar estas posições</button></div>}
    <ul className="confronta">{(x.confrontantes ?? []).map((c, i) => { const o = origemLado(doc, c), a = doc.ficha?.confrontantes.find(q => q.lado === c.lado); return <li key={i} className={o === 'ausente' ? 'ausente' : ''}>
      <select aria-label={'Lado do confrontante ' + (i + 1)} value={c.lado} onChange={e => mudar(d => { d.dados.confrontantes![i] = { ...c, lado: e.target.value }; })}>{LADOS.map(l => <option key={l}>{l}</option>)}</select>
      <Entrada valor={c.texto} placeholder={VAZIO} aria-label={'Confrontante ' + c.lado} gravar={v => mudar(d => { d.dados.confrontantes![i] = { ...c, texto: v }; })} /><Selo o={o} a={a} nome={c.lado} mostrar={mostrar} />
      <button type="button" className="tirar" aria-label={'Retirar confrontante ' + c.lado} title="Retirar" onClick={() => mudar(d => { d.dados.confrontantes!.splice(i, 1); })}>×</button></li>; })}</ul>
    <button type="button" onClick={() => mudar(d => { (d.dados.confrontantes ??= []).push({ lado: LADOS.find(l => !d.dados.confrontantes!.some(c => c.lado === l)) ?? 'Outro', texto: '' }); })}>Adicionar confrontante</button>
    <label className="field literal">Descrição literal das confrontações<textarea className="short" spellCheck={false} placeholder={VAZIO} value={x.literal ?? ''} onChange={e => mudar(d => { d.dados.literal = e.target.value; })} /></label>
  </>;
}

/** O que dá para gerar agora. Sem coordenadas, os formatos de mapa e desenho ficam travados, com o motivo. */
export const Formatos = () => <><div className="row formatos">{['KMZ', 'KML', 'DXF', 'DWG'].map(f => <button key={f} type="button" disabled aria-describedby="sem-geometria">{f}</button>)}</div><p className="hint" id="sem-geometria">KMZ, KML e DXF exigem coordenadas, e esta descrição não as traz. O site não cria coordenadas. DWG não é gerado pelo navegador: use o DXF, que o AutoCAD abre e salva como DWG.</p></>;

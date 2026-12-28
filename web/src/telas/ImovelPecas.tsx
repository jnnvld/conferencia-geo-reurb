/* Peças da análise de documentos: envio com termo de busca, resumo, ocorrências, trecho e formulário. Recebem dados prontos; a lógica fica em lib/. */
import type { FormEvent } from 'react';
import type { Doc } from '../lib/documento';
import { CAMPOS, cepOk, LADOS, ORIGEM, origemDe, origemLado, type Achado, type CampoImovel } from '../lib/imovel';
import { realcar, type Metadata, type OcorrenciaLida } from '../lib/ocorrencias';
import type { Origem } from '../motor/planta.js';
import { Entrada, Icone, Soltar } from './pecas';

const ACEITA = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png', VAZIO = 'Não identificado — preenchimento manual';
export const tamanho = (n: number) => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB');

export function PainelEnvio({ fila, setFila, escolher, negados, termo, setTermo, temDoc, analisar }: { fila: File[]; setFila: (f: File[]) => void; escolher: (f: File[]) => void; negados: string[]; termo: string; setTermo: (s: string) => void; temDoc: boolean; analisar: () => void }) {
  const enviar = (e: FormEvent) => { e.preventDefault(); if (fila.length || temDoc) analisar(); };
  return <form className={'bloco envio' + (temDoc ? ' curto' : '')} onSubmit={enviar}>
    <Soltar titulo={temDoc || fila.length ? 'Trocar o documento' : 'Arraste o documento até aqui ou clique para escolher'} ajuda="PDF, JPG ou PNG, até 50 MB. Aceita várias páginas ou arquivos do mesmo documento. A leitura é feita neste aparelho." aceita={ACEITA} varios receber={escolher} />
    {fila.length > 0 && <ul className="fila">{fila.map((f, i) => <li key={f.name + i}><Icone d="certo" /><span>{f.name}</span><small>{tamanho(f.size)}</small><button type="button" className="tirar" aria-label={'Retirar ' + f.name} onClick={() => setFila(fila.filter(x => x !== f))}>×</button></li>)}</ul>}
    {negados.length > 0 && <div className="negados" role="alert"><Icone d="alerta" /><ul>{negados.map(t => <li key={t}>{t}</li>)}</ul></div>}
    <div className="row"><label className="field grow">Termo de busca<input type="search" value={termo} placeholder="Ex.: Alameda das Estrelas, Lote 12, Quadra C" autoComplete="off" enterKeyHint="search" onChange={e => setTermo(e.target.value)} /></label><button type="submit" className="primary" disabled={!fila.length && !temDoc}>Analisar Documento</button></div>
    <p className="hint">Só as descrições em que o termo aparece são extraídas. Sem termo, o documento é lido por inteiro.</p>
  </form>;
}

export function Resumo({ m, ocr }: { m: Metadata; /** Páginas lidas como imagem. */ ocr: number }) {
  const l: [string, string][] = [['Arquivo', m.arquivo], ['Páginas', String(m.total_paginas)], ['Termo buscado', m.termo_buscado || 'Documento inteiro'], ['Ocorrências', m.termo_buscado ? String(m.total_ocorrencias) : '—'], ['Processado em', new Date(m.data_processamento).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + (ocr ? ', OCR em ' + ocr + (ocr === 1 ? ' página' : ' páginas') : '')]];
  return <dl className="resumo-doc">{l.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;
}

export function ListaOcorrencias({ l, sel, escolher, confirmadas, total }: { l: OcorrenciaLida[]; sel: number; escolher: (i: number) => void; confirmadas: boolean[]; total: number }) {
  return <section aria-label="Ocorrências encontradas"><div className="ocorrencias">{l.map((o, i) => { const q = o.indicadores, nome = [q.numero_lote && 'Lote ' + q.numero_lote, q.quadra && 'Quadra ' + q.quadra].filter(Boolean).join(' · ') || q.logradouro || 'Trecho ' + (i + 1); return <button key={o.id} aria-pressed={i === sel} onClick={() => escolher(i)}>
    <strong>{nome}{confirmadas[i] && <Icone d="certo" />}</strong><small>Página {o.pagina}</small><small title="Confiança na leitura das letras; não garante que o dado esteja certo">Leitura {Math.round(o.confianca_leitura * 100)}%</small>{confirmadas[i] && <span className="sr">Confirmada</span>}</button>; })}</div>
    {total > l.length && <p className="hint">Mostrando {l.length} de {total}. Acrescente o lote ou a quadra ao termo para reduzir.</p>}</section>;
}

export const TrechoOriginal = ({ trecho, termo }: { trecho: string; termo: string }) => <blockquote className="trecho-original">{realcar(trecho, termo).map((p, i) => (p.m ? <mark key={i}>{p.s}</mark> : <span key={i}>{p.s}</span>))}</blockquote>;

/** De onde veio o valor. Quando está escrito no documento, mostra o ponto na página. */
function Selo({ o, a, nome, mostrar }: { o: Origem; a?: Achado; nome: string; mostrar: (p: [number, number]) => void }) {
  if (o === 'ausente') return <span className="aviso-vazio" title={VAZIO}><Icone d="alerta" /><span className="sr">{VAZIO}</span></span>;
  const incerta = o === 'lido' && a?.modo === 'duvida', classe = 'etiqueta ' + (incerta || o === 'deduzido' ? 'al' : o === 'lido' ? 'ok' : ''), t = incerta ? 'Leitura incerta' : ORIGEM[o], p = o !== 'manual' && a?.pos;
  return p ? <button type="button" className={classe} title="Mostrar no documento" aria-label={t + '. Mostrar ' + nome + ' no documento'} onClick={() => mostrar(p)}>{t}</button> : <span className={classe} title={o === 'deduzido' ? a?.trecho : undefined}>{t}</span>;
}

export function Formulario({ doc, sugestao, mudar, mostrar }: { doc: Doc; sugestao: Partial<Record<CampoImovel, string>>; mudar: (f: (d: Doc) => void) => void; mostrar: (p: [number, number]) => void }) {
  const x = doc.dados;
  return <>
    <div className="campos">{(Object.keys(CAMPOS) as CampoImovel[]).map(k => { const o = origemDe(doc, k), s = !x[k]?.trim() && sugestao[k]; return <div key={k} className={'campo ' + k + (o === 'ausente' ? ' ausente' : '')}>
      <div className="rotulo"><label htmlFor={'im-' + k}>{CAMPOS[k]}</label><Selo o={o} a={doc.ficha?.campos[k]} nome={CAMPOS[k]} mostrar={mostrar} /></div>
      <Entrada id={'im-' + k} valor={x[k] ?? ''} placeholder={VAZIO} inputMode={k === 'cep' ? 'numeric' : undefined} gravar={v => { if (k === 'cep') { if (!cepOk(v)) return false; v = v.replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2'); } mudar(d => { d.dados[k] = v; }); }} />
      {s && <button type="button" className="sugere" onClick={() => mudar(d => { d.dados[k] = s; })}>Usar {s} <small>aproximado, pelo cadastro do IBGE</small></button>}</div>; })}</div>
    <h3>Confrontantes</h3>
    {doc.ficha?.confrontantes.some(c => c.modo === 'deduzido') && <p className="hint">O documento diz quem confronta em cada lado do perímetro. O ponto cardeal foi calculado pela posição do lado: confira.</p>}
    <ul className="confronta">{(x.confrontantes ?? []).map((c, i) => { const o = origemLado(doc, c), a = doc.ficha?.confrontantes.find(q => q.lado === c.lado); return <li key={i} className={o === 'ausente' ? 'ausente' : ''}>
      <select aria-label={'Lado do confrontante ' + (i + 1)} value={c.lado} onChange={e => mudar(d => { d.dados.confrontantes![i] = { ...c, lado: e.target.value }; })}>{LADOS.map(l => <option key={l}>{l}</option>)}</select>
      <Entrada valor={c.texto} placeholder={VAZIO} aria-label={'Confrontante ' + c.lado} gravar={v => mudar(d => { d.dados.confrontantes![i] = { ...c, texto: v }; })} /><Selo o={o} a={a} nome={c.lado} mostrar={mostrar} />
      <button type="button" className="tirar" aria-label={'Retirar confrontante ' + c.lado} title="Retirar" onClick={() => mudar(d => { d.dados.confrontantes!.splice(i, 1); })}>×</button></li>; })}</ul>
    <button type="button" onClick={() => mudar(d => { (d.dados.confrontantes ??= []).push({ lado: LADOS.find(l => !d.dados.confrontantes!.some(c => c.lado === l)) ?? 'Outro', texto: '' }); })}>Adicionar confrontante</button>
    <label className="field literal">Descrição literal das confrontações<textarea className="short" spellCheck={false} placeholder={VAZIO} value={x.literal ?? ''} onChange={e => mudar(d => { d.dados.literal = e.target.value; })} /></label>
  </>;
}

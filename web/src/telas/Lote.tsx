/* Tela "Vários arquivos": fila de leitura, revisão por documento e ZIP organizado. */
import { useState } from 'react';
import { baixar, erro, zip } from '../lib/arquivos';
import { temKml, aceitarComoEsta, trocarSistema, type Config } from '../lib/documento';
import { kmzConferencia } from '../lib/earth';
import { FORMATOS } from '../lib/exportar';
import { anotarDoc } from '../lib/historico';
import { carregarZonas } from '../lib/zonas';
import { montarLote, situacoes, type ItemLote, type Situacao } from '../lib/lote';
import { Espera, Baixar, DOCS, Entrada, Marca, OpcoesDatum, OpcoesMalha, Soltar, Status, type Msg } from './pecas';

const FUSO = ['18S', '19S', '20S', '21S', '22S', '23S', '24S', '25S', '19N', '20N', '21N', '22N'];
interface Props { itens: ItemLote[]; cfg: Config; setCfg: (c: Config) => void; tocar: () => void; adicionar: (f: File[]) => void; retirar: (i: ItemLote) => void; abrir: (i: ItemLote) => void; ocupado: boolean; aviso: string; ocr: boolean; setOcr: (v: boolean) => void }

export function Lote({ itens, cfg, setCfg, tocar, adicionar, retirar, abrir, ocupado, aviso, ocr, setOcr }: Props) {
  const [m, setM] = useState<Msg>({ t: '' }), [orig, setOrig] = useState(true), [pl, setPl] = useState(true), [mais, setMais] = useState(false), [gera, setGera] = useState(false);
  const S = situacoes(itens, cfg), n = (...k: string[]) => S.filter(s => k.includes(s.status)).length, vao = S.filter(s => s.vai).length;
  const earth = S.filter(s => s.vai && temKml(s.it.doc.crs));
  function baixarKmz() {
    try {
      baixar(kmzConferencia(earth.map(s => ({ doc: s.it.doc, titulo: s.it.doc.dados.imovel + (s.it.doc.dados.matricula ? ' - Matrícula ' + s.it.doc.dados.matricula : ''), polys: s.it.doc.leitura!.polygons.map((p, i) => ({ p, res: s.res[i] })) })), { passo: null }), 'Lote_google_earth.kmz', 'application/vnd.google-earth.kmz'); earth.forEach(s => anotarDoc('Baixou no KMZ do lote', s.it.doc, cfg, s.nome, FORMATOS.kmz.t));
      setM({ t: 'Lote_google_earth.kmz gerado com ' + earth.length + ' imóvel(is).' + (S.length > earth.length ? ' ' + (S.length - earth.length) + ' ficaram de fora por falta de decisão ou por não terem posição no mapa.' : '') }); return true;
    } catch (e) { setM({ t: erro(e), ruim: true }); return false; }
  }
  async function baixarZip() {
    setGera(true);
    try {
      await carregarZonas(); const d = new Date(), z = (x: number) => String(x).padStart(2, '0'), nome = 'Lote_' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '_' + z(d.getHours()) + z(d.getMinutes()) + '.zip';
      baixar(zip(await montarLote(S, cfg, { original: orig, planta: pl, outros: mais })), nome, 'application/zip'); S.filter(s => s.vai).forEach(s => anotarDoc('Baixou no ZIP do lote', s.it.doc, cfg, nome + ': ' + s.nome, FORMATOS.dxf.t)); setM({ t: nome + ' gerado com ' + vao + ' imóvel(is).' + (S.length > vao ? ' ' + (S.length - vao) + ' ficaram de fora; os motivos estão no RESUMO.csv.' : '') }); return true;
    } catch (e) { setM({ t: erro(e), ruim: true }); return false; } finally { setGera(false); }
  }
  return <>
    <h2>Vários arquivos de uma vez</h2>
    <Soltar varios aceita={DOCS} titulo="Escolha ou solte os documentos" ajuda="PDF, foto, Word, planilha, KML, KMZ, XML, DXF ou Shapefile. Um arquivo por imóvel. Se o documento tem várias páginas em imagens separadas, junte-as em um PDF antes." receber={f => { setM({ t: '' }); adicionar(f); }} />
    <Marca v={ocr} set={setOcr}>Ler tudo como imagem (OCR)</Marca>
    <Status m={ocupado || !m.t ? { t: aviso } : m} />{ocupado && <Espera />}
    {S.length > 0 && <>
      <p>{S.length} documento(s): {n('pronto')} pronto(s), {n('pendente')} com inconsistências, {n('revisar')} aguardando sua decisão{n('bloqueado') ? ', ' + n('bloqueado') + ' sem dados para desenhar' : ''}{n('erro') ? ', ' + n('erro') + ' com erro' : ''}. {vao} vão para o ZIP.</p>
      <p className="hint">Abra em Conferir para revisar e corrigir, ou gere como está. As inconsistências não impedem: cada pasta do ZIP leva o relatório em PDF, Word e Excel.</p>
      {n('revisar') > 0 && <div className="row"><button className="primary" disabled={ocupado} onClick={() => { S.filter(s => s.status === 'revisar').forEach(s => { aceitarComoEsta(s.it.doc, cfg.quem); anotarDoc('Gerar como está', s.it.doc, cfg, s.motivos.length ? s.motivos.length + ' inconsistência(s)' : 'sem inconsistências'); }); tocar(); }}>Gerar todos como estão ({n('revisar')})</button></div>}
      <div className="table-wrap"><table><thead><tr>{['Arquivo', 'Matrícula', 'Imóvel', 'Datum', 'Fuso', 'Situação', 'Nome final', 'Ações'].map(t => <th key={t}>{t}</th>)}</tr></thead>
        <tbody>{S.map(s => <Linha key={s.it.id} s={s} tocar={tocar} abrir={() => abrir(s.it)} retirar={() => retirar(s.it)} />)}</tbody></table></div>
      <div className="row"><label className="field">Malha <select value={cfg.grid} onChange={e => setCfg({ ...cfg, grid: e.target.value })}><OpcoesMalha /></select></label>
        <Marca v={pl} set={setPl}>Incluir planta em PDF</Marca>
        {pl && <label className="field">Folha <select value={cfg.folha} onChange={e => setCfg({ ...cfg, folha: e.target.value })}>{['A4', 'A3', 'A2', 'A1'].map(f => <option key={f}>{f}</option>)}</select></label>}
        <Marca v={mais} set={setMais}>Incluir LandXML, Shapefile, GeoJSON, CSV e memorial</Marca>
        <Marca v={orig} set={setOrig}>Incluir o documento original renomeado</Marca>
        <Baixar primary disabled={ocupado || gera || !vao} fn={baixarZip}>Baixar ZIP</Baixar>
        <Baixar disabled={ocupado || !earth.length} fn={baixarKmz}>Baixar KMZ de conferência</Baixar></div>
      <p className="hint">O KMZ reúne no Google Earth os mesmos imóveis do ZIP, uma pasta para cada um, com vértices e malha UTM.</p>
    </>}
  </>;
}

function Linha({ s, tocar, abrir, retirar }: { s: Situacao; tocar: () => void; abrir: () => void; retirar: () => void }) {
  const { it } = s, d = it.doc, lido = it.estado === 'lido', w = s.motivos.join('; '), arq = it.file.name;
  const rot = { fila: 'Na fila', lendo: 'Lendo…', erro: it.msg, pronto: 'Pronto', pendente: 'Com inconsistências: ' + w, bloqueado: 'Não dá para desenhar: ' + w, revisar: 'Aguardando sua decisão' + (w ? '. Inconsistências: ' + w : '') }[s.status];
  const troca = (x: Parameters<typeof trocarSistema>[1]) => { trocarSistema(d, x); tocar(); };
  return <tr>
    <td className="txt wrap">{arq}</td>
    <td><Entrada valor={d.dados.matricula} disabled={!lido} className="w-s" aria-label={'Matrícula de ' + arq} gravar={x => { d.dados.matricula = x; tocar(); }} /></td>
    <td><Entrada valor={d.dados.imovel} disabled={!lido} className="w-t" aria-label={'Imóvel de ' + arq} gravar={x => { d.dados.imovel = x; tocar(); }} /></td>
    <td><select value={d.crs.datum || ''} disabled={!lido} aria-label={'Datum de ' + arq} onChange={e => troca({ datum: e.target.value })}><OpcoesDatum /></select></td>
    <td><select value={d.crs.zone ? d.crs.zone + (d.crs.south ? 'S' : 'N') : ''} disabled={!lido || d.crs.datum === 'LOCAL'} aria-label={'Fuso de ' + arq} onChange={e => troca({ zone: parseInt(e.target.value, 10) || 0, south: !e.target.value.endsWith('N') })}><option value="">Fuso</option>{FUSO.map(f => <option key={f}>{f}</option>)}</select></td>
    <td className={'txt wrap ' + (s.status === 'pronto' ? 'ok' : s.status === 'fila' || s.status === 'lendo' ? '' : 'fail')}>{rot}</td>
    <td className="wrap">{s.vai ? s.nome : 'fora do ZIP'}</td>
    <td><button className="fix" disabled={!lido} onClick={abrir}>Conferir</button><button disabled={it.estado === 'lendo'} aria-label={'Retirar ' + arq} onClick={retirar}>×</button></td>
  </tr>;
}

import { limparOcr } from './lib/cacheOcr';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CONFIG, lerDados, ler, novoDoc, type Config, type Doc } from './lib/documento';
import { erro } from './lib/arquivos';
import { lerArquivos } from './lib/leitor';
import { ehAnexo } from './lib/vetores';
import type { ItemLote } from './lib/lote';
import { limpar } from './lib/guarda';
import { aoMudar, perfil, revalidar, sair, type Perfil } from './lib/nuvem';
import { aceiteVale } from './lib/termos';
import { anotar, anotarDoc, aoMudarFila, enviar, pendentes } from './lib/historico';
import { TermosNovos, ArquivoPronto } from './telas/Avisos';
import { Entrar } from './telas/Entrar';
import { guardarMapa, mapaGuardado, type QualMapa } from './telas/Mapa';
import { MarcaTopo } from './telas/Marca';
import { Avatar, MeusDados } from './telas/MeusDados';
import { Imovel } from './telas/Imovel';
import { Inicio } from './telas/Inicio';
import { Historico, type Inicial } from './telas/Historico';
import { Usuarios } from './telas/Usuarios';
import { Conferir } from './telas/Conferir';
import { Conversor } from './telas/Conversor';
import { Lote } from './telas/Lote';
import { Icone, Protecao } from './telas/pecas';
import { usarLogo } from './lib/papel';
import { transicao } from './lib/movimento';
import { guardarTema, seguirAparelho, temaInicial, usarTema, type Tema } from './lib/tema';

type Aba = 'inicio' | 'dados' | 'conferir' | 'lote' | 'kml' | 'historico' | 'usuarios';
const ABAS: [Aba, string][] = [['inicio', 'Início'], ['dados', 'Dados do imóvel'], ['conferir', 'Conferir documento'], ['lote', 'Vários arquivos'], ['kml', 'Converter arquivos'], ['historico', 'Histórico']];
const ICONE = { inicio: 'casa', dados: 'ficha', conferir: 'conferir', lote: 'lote', kml: 'converter', historico: 'historico', usuarios: 'usuarios' } as const;
let proximo = 1;
usarTema(temaInicial()); // antes de desenhar, para não piscar

const liberado = (p: Perfil | null) => !!p && !p.trocar_senha && aceiteVale(p.termos);
/** Entrada do site. Se a sessão cai no meio do trabalho, a tela só fica escondida e volta como estava quando a mesma pessoa entra. */
export function App() {
  const [eu, setEu] = useState(perfil), [motivo, setMotivo] = useState(''), dono = useRef(eu); if (liberado(eu)) dono.current = eu;
  useEffect(() => { const f = aoMudar((p, m) => { if (!p && !m) dono.current = null; setEu(p); setMotivo(m); if (p) void enviar(); }); void revalidar(); void enviar(); const t = setInterval(() => void revalidar(), 300000); return () => { f(); clearInterval(t); }; }, []);
  const livre = liberado(eu);
  return <>{!livre && <Entrar eu={eu} motivo={motivo} />}{dono.current && <div hidden={!livre}><Site key={dono.current.id} eu={dono.current} /><ArquivoPronto /><TermosNovos aceito={dono.current.termos} /></div>}</>;
}

function Site({ eu }: { eu: Perfil }) {
  useEffect(() => { void limpar(); void limparOcr(); }, []);
  useEffect(() => { usarLogo(eu.logo); return () => usarLogo(); }, [eu.logo]);
  // Os documentos são objetos mutáveis (o motor preenche as coordenadas calculadas); "tocar" redesenha a tela.
  const [versao, setVersao] = useState(0), tocar = useCallback(() => setVersao(v => v + 1), []);
  const [aba, setAba] = useState<Aba>('inicio'), [chegou, setChegou] = useState<File[] | null>(null), [inicial, setInicial] = useState<Inicial | null>(null), [cfg, setCfg] = useState<Config>(() => ({ ...CONFIG, quem: eu.nome })), [mapa, setMapaBase] = useState<QualMapa>(mapaGuardado), setMapa = (m: QualMapa) => { setMapaBase(m); guardarMapa(m); };
  const [avulso, setAvulso] = useState<Doc>(novoDoc), [aberto, setAberto] = useState<ItemLote | null>(null), [ocrLote, setOcrLote] = useState(false), [aviso, setAviso] = useState('');
  const itens = useRef<ItemLote[]>([]), rodando = useRef(false), ocr = useRef(false); ocr.current = ocrLote;

  const [tema, setTema] = useState<Tema>(temaInicial); useEffect(() => seguirAparelho(t => { usarTema(t); setTema(t); }), []);
  const trocarTema = () => { const t = tema === 'claro' ? 'escuro' : 'claro'; guardarTema(t); transicao(() => { usarTema(t); setTema(t); }); };
  const docs = useRef<() => Doc[]>(() => []); docs.current = () => [avulso, ...itens.current.map(i => i.doc)];
  useEffect(() => {
    // arquivo solto fora da área marcada abriria no lugar do site; e fechar a aba perde a revisão
    const solto = (e: DragEvent) => { if (!e.defaultPrevented) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'; } };
    const sair = (e: BeforeUnloadEvent) => { if (docs.current().some(d => d.leitura && (d.leitura.review.log.length || d.leitura.review.table))) e.preventDefault(); };
    window.addEventListener('dragover', solto); window.addEventListener('drop', solto); window.addEventListener('beforeunload', sair);
    return () => { window.removeEventListener('dragover', solto); window.removeEventListener('drop', solto); window.removeEventListener('beforeunload', sair); };
  }, []);

  async function adicionar(todos: File[]) {
    const base = (f: File) => f.name.replace(/\.[^.]+$/, '').toLowerCase(), temShp = (f: File) => todos.some(s => /\.shp$/i.test(s.name) && base(s) === base(f)); // .dbf e .prj entram junto com o .shp deles
    todos.filter(f => !(ehAnexo(f) && temShp(f))).forEach(file => itens.current.push({ id: proximo++, file, estado: 'fila', msg: '', doc: novoDoc({ arquivo: file.name, arquivos: /\.shp$/i.test(file.name) ? [file, ...todos.filter(f => ehAnexo(f) && base(f) === base(file))] : [file] }) }));
    tocar(); if (rodando.current) return; rodando.current = true; let it: ItemLote | undefined;
    while ((it = itens.current.find(i => i.estado === 'fila'))) {
      const x = it; x.estado = 'lendo'; tocar();
      try {
        const r = await lerArquivos(x.doc.arquivos, { pages: '', forceOcr: ocr.current }, (p, m) => setAviso(x.file.name + ': ' + m + ' (' + Math.round(p * 100) + '%)')), m = lerDados(r.text), nome = m.imovel || x.file.name.replace(/\.[^.]+$/, '');
        Object.assign(x.doc, { texto: r.text, extraido: r.text, ocr: r.ocrPages ? { paginas: r.ocrPages, conf: r.confidence, palavras: r.palavras, imagens: r.imagens, soltas: r.soltas, outras: r.outras } : null, titulo: nome, dados: { ...x.doc.dados, ...m, imovel: nome } }); const falhou = ler(x.doc); if (falhou) anotar('Leitura sem perímetro', x.doc.arquivo); else anotarDoc('Leu documento', x.doc, CONFIG, x.doc.arquivo + ' (lote)'); x.estado = 'lido';
      } catch (e) { x.estado = 'erro'; x.msg = erro(e); }
      tocar();
    }
    rodando.current = false; setAviso('Leitura concluída.'); tocar();
  }
  const retirar = (it: ItemLote) => { const n = it.doc.leitura?.review.log.length; if (n && !confirm('Retirar ' + it.file.name + ' descarta ' + n + ' correção(ões) feitas nele. Continuar?')) return; itens.current = itens.current.filter(x => x !== it); if (aberto === it) setAberto(null); tocar(); };
  const teclas = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0; if (!d) return; const n = abas[(abas.findIndex(a => a[0] === aba) + (d === 1 ? 1 : abas.length - 1)) % abas.length][0]; setAba(n); document.getElementById('aba-' + n)?.focus(); };
  const doc = aberto?.doc ?? avulso, admin = eu.papel === 'admin', abas: [Aba, string][] = admin ? [...ABAS, ['usuarios', 'Usuários']] : ABAS;
  const [dados, setDados] = useState(false), inicio = () => { setAba('inicio'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const [fila, setFila] = useState(0); useEffect(() => { void pendentes().then(setFila); return aoMudarFila(setFila); }, []);
  async function encerrar() {
    if (docs.current().some(d => d.leitura && !d.reaberto && (d.leitura.review.log.length || d.leitura.review.table)) && !confirm('Sair fecha os documentos abertos. O que você já fez está no histórico. Sair?')) return;
    anotar('Saiu'); await Promise.race([enviar(), new Promise(r => setTimeout(r, 3000))]); sair();
  }
  /** Documento vindo da aba Dados do imóvel, já com os dados confirmados. */
  function seguir(d: Doc) { if (avulso.leitura?.review.log.length && !avulso.reaberto && !confirm('Seguir com este documento fecha o que está na aba Conferir. O que você já fez nele está no histórico. Continuar?')) return false; setAberto(null); setAvulso(d); setAba('conferir'); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('resultado')?.scrollIntoView({ block: 'start' }))); return true; }
  function reabrir(d: Doc, c: Config) { if (avulso.leitura?.review.log.length && !avulso.reaberto && !confirm('Abrir do histórico fecha o documento que está na aba Conferir. Continuar?')) return; setAberto(null); setAvulso(d); setCfg({ ...c, quem: eu.nome }); setAba('conferir'); }

  return <>
    <header className="top">
      <h1><button onClick={inicio} aria-label="Conferência Geo REURB: voltar ao início" title="Voltar ao início"><MarcaTopo /></button></h1>
      <nav role="tablist" aria-label="Ferramentas" onKeyDown={teclas}>
        {abas.map(([id, t]) => <button key={id} id={'aba-' + id} role="tab" aria-label={t} aria-selected={aba === id} aria-controls={'tela-' + id} tabIndex={aba === id ? 0 : -1} onClick={() => { setInicial(null); setAba(id); }}><Icone d={ICONE[id]} /><span className="longo">{t}</span><span className="curto">{id === 'lote' ? 'Em lote' : id === 'dados' ? 'Dados' : t.replace(/ (documento|arquivos)$/, '')}</span></button>)}
      </nav>
      <div className="conta"><button className="eu" onClick={() => setDados(true)} aria-label="Meus dados" title="Meus dados"><Avatar nome={eu.nome} foto={eu.foto} /></button><p className="lema">{eu.nome}<small role="status" className={fila ? 'fila' : undefined}>{fila > 0 ? fila + ' registro(s) a enviar' : admin ? 'Administrador' : 'Usuário'}</small></p>
        <button className="tema" onClick={trocarTema} aria-label={tema === 'claro' ? 'Modo noturno' : 'Modo claro'} title={tema === 'claro' ? 'Modo noturno' : 'Modo claro'}><Icone key={tema} d={tema === 'claro' ? 'lua' : 'sol'} /></button>
        <button className="sair" onClick={encerrar} aria-label="Sair" title="Sair"><Icone d="sair" /></button></div>
    </header>
    {dados && <MeusDados de={eu} eu={eu} fechar={() => setDados(false)} />}
    <main id="tela-inicio" role="tabpanel" aria-labelledby="aba-inicio" hidden={aba !== 'inicio'} className="batch">
      {aba === 'inicio' && <Protecao><Inicio eu={eu} reabrir={reabrir} irPara={setAba} receber={f => { setChegou(f); setAba('conferir'); window.scrollTo(0, 0); }} verHistorico={i => { setInicial(i); setAba('historico'); window.scrollTo(0, 0); }} /></Protecao>}
    </main>
    <main id="tela-dados" role="tabpanel" aria-labelledby="aba-dados" hidden={aba !== 'dados'} className="batch">
      <Protecao><Imovel eu={eu} seguir={seguir} /></Protecao>
    </main>
    <main id="tela-conferir" role="tabpanel" aria-labelledby="aba-conferir" hidden={aba !== 'conferir'}>
      <Protecao><Conferir key={aberto?.id ?? 0} doc={doc} versao={versao} tocar={tocar} cfg={cfg} setCfg={setCfg} mapa={mapa} ligarMapa={setMapa} visivel={aba === 'conferir'} chegou={chegou} pegou={() => setChegou(null)}
        novo={d => { setAberto(null); setAvulso(d); }} item={aberto ? { nome: aberto.file.name, voltar: () => { setAberto(null); setAba('lote'); } } : null} /></Protecao>
    </main>
    <main id="tela-lote" role="tabpanel" aria-labelledby="aba-lote" hidden={aba !== 'lote'} className="batch">
      {aba === 'lote' && <Protecao><Lote itens={itens.current} cfg={cfg} setCfg={setCfg} tocar={tocar} adicionar={adicionar} retirar={retirar} ocupado={rodando.current} aviso={aviso} ocr={ocrLote} setOcr={setOcrLote} abrir={it => { setAberto(it); setAba('conferir'); }} /></Protecao>}
    </main>
    <main id="tela-kml" role="tabpanel" aria-labelledby="aba-kml" hidden={aba !== 'kml'}>
      <Protecao><Conversor mapa={mapa} ligarMapa={setMapa} visivel={aba === 'kml'} /></Protecao>
    </main>
    <main id="tela-historico" role="tabpanel" aria-labelledby="aba-historico" hidden={aba !== 'historico'} className="batch">
      {aba === 'historico' && <Protecao><Historico key={JSON.stringify(inicial)} eu={eu} reabrir={reabrir} inicial={inicial} /></Protecao>}
    </main>
    {admin && <main id="tela-usuarios" role="tabpanel" aria-labelledby="aba-usuarios" hidden={aba !== 'usuarios'} className="batch">
      {aba === 'usuarios' && <Protecao><Usuarios eu={eu} /></Protecao>}
    </main>}
  </>;
}

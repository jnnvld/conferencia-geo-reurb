import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CONFIG, lerDados, ler, novoDoc, type Config, type Doc } from './lib/documento';
import { erro } from './lib/arquivos';
import { lerArquivos } from './lib/leitor';
import { ehAnexo } from './lib/vetores';
import type { ItemLote } from './lib/lote';
import { Conferir } from './telas/Conferir';
import { Conversor } from './telas/Conversor';
import { Lote } from './telas/Lote';
import { Icone, Protecao } from './telas/pecas';
import { transicao } from './lib/movimento';
import { guardarTema, seguirAparelho, temaInicial, usarTema, type Tema } from './lib/tema';

const ABAS = [['conferir', 'Conferir documento'], ['lote', 'Vários arquivos'], ['kml', 'Converter arquivos']] as const;
type Aba = (typeof ABAS)[number][0];
let proximo = 1;
usarTema(temaInicial()); // antes de desenhar, para não piscar

export function App() {
  // Os documentos são objetos mutáveis (o motor preenche as coordenadas calculadas); "tocar" redesenha a tela.
  const [versao, setVersao] = useState(0), tocar = useCallback(() => setVersao(v => v + 1), []);
  const [aba, setAba] = useState<Aba>('conferir'), [cfg, setCfg] = useState<Config>(CONFIG), [mapa, setMapa] = useState(false);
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
    todos.filter(f => !(ehAnexo(f) && temShp(f))).forEach(file => itens.current.push({ id: proximo++, file, estado: 'fila', msg: '', doc: novoDoc({ arquivo: file.name, arquivos: /\.shp$/i.test(file.name) ? [file, ...todos.filter(f => ehAnexo(f) && base(f) === base(file))] : [file] }), forcar: false }));
    tocar(); if (rodando.current) return; rodando.current = true; let it: ItemLote | undefined;
    while ((it = itens.current.find(i => i.estado === 'fila'))) {
      const x = it; x.estado = 'lendo'; tocar();
      try {
        const r = await lerArquivos(x.doc.arquivos, { pages: '', forceOcr: ocr.current }, (p, m) => setAviso(x.file.name + ': ' + m + ' (' + Math.round(p * 100) + '%)')), m = lerDados(r.text), nome = m.imovel || x.file.name.replace(/\.[^.]+$/, '');
        Object.assign(x.doc, { texto: r.text, extraido: r.text, ocr: r.ocrPages ? { paginas: r.ocrPages, conf: r.confidence, palavras: r.palavras, imagens: r.imagens, soltas: r.soltas } : null, titulo: nome, dados: { ...x.doc.dados, matricula: m.matricula, imovel: nome } }); ler(x.doc); x.estado = 'lido';
      } catch (e) { x.estado = 'erro'; x.msg = erro(e); }
      tocar();
    }
    rodando.current = false; setAviso('Leitura concluída.'); tocar();
  }
  const retirar = (it: ItemLote) => { const n = it.doc.leitura?.review.log.length; if (n && !confirm('Retirar ' + it.file.name + ' descarta ' + n + ' correção(ões) feitas nele. Continuar?')) return; itens.current = itens.current.filter(x => x !== it); if (aberto === it) setAberto(null); tocar(); };
  const teclas = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0; if (!d) return; const n = ABAS[(ABAS.findIndex(a => a[0] === aba) + d) % 3][0]; setAba(n); document.getElementById('aba-' + n)?.focus(); };
  const doc = aberto?.doc ?? avulso;

  return <>
    <header className="top">
      <h1><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 24 10 7l16 4-3 15z" fill="currentColor" fillOpacity=".16" stroke="currentColor" strokeWidth="2" /><g fill="var(--terra)"><circle cx="6" cy="24" r="3" /><circle cx="10" cy="7" r="3" /><circle cx="26" cy="11" r="3" /><circle cx="23" cy="26" r="3" /></g></svg>Conferência Geo REURB</h1>
      <nav role="tablist" aria-label="Ferramentas" onKeyDown={teclas}>
        {ABAS.map(([id, t]) => <button key={id} id={'aba-' + id} role="tab" aria-selected={aba === id} aria-controls={'tela-' + id} tabIndex={aba === id ? 0 : -1} onClick={() => setAba(id)}>{t}</button>)}
      </nav>
      <p className="lema">Conferência técnica de certidões e memoriais descritivos</p>
      <button className="tema" onClick={trocarTema} aria-label={tema === 'claro' ? 'Modo noturno' : 'Modo claro'}><Icone key={tema} d={tema === 'claro' ? 'lua' : 'sol'} /><span>{tema === 'claro' ? 'Modo noturno' : 'Modo claro'}</span></button>
    </header>
    <main id="tela-conferir" role="tabpanel" aria-labelledby="aba-conferir" hidden={aba !== 'conferir'}>
      <Protecao><Conferir key={aberto?.id ?? 0} doc={doc} versao={versao} tocar={tocar} cfg={cfg} setCfg={setCfg} mapa={mapa} ligarMapa={() => setMapa(true)} visivel={aba === 'conferir'}
        novo={d => { setAberto(null); setAvulso(d); }} item={aberto ? { nome: aberto.file.name, voltar: () => { setAberto(null); setAba('lote'); } } : null} /></Protecao>
    </main>
    <main id="tela-lote" role="tabpanel" aria-labelledby="aba-lote" hidden={aba !== 'lote'} className="batch">
      {aba === 'lote' && <Protecao><Lote itens={itens.current} cfg={cfg} setCfg={setCfg} tocar={tocar} adicionar={adicionar} retirar={retirar} ocupado={rodando.current} aviso={aviso} ocr={ocrLote} setOcr={setOcrLote} abrir={it => { setAberto(it); setAba('conferir'); }} /></Protecao>}
    </main>
    <main id="tela-kml" role="tabpanel" aria-labelledby="aba-kml" hidden={aba !== 'kml'}>
      <Protecao><Conversor mapa={mapa} ligarMapa={() => setMapa(true)} visivel={aba === 'kml'} /></Protecao>
    </main>
  </>;
}

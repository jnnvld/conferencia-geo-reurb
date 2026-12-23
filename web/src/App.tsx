import { useCallback, useRef, useState, type KeyboardEvent } from 'react';
import { CONFIG, lerDados, ler, novoDoc, type Config, type Doc } from './lib/documento';
import { erro } from './lib/arquivos';
import { lerArquivos } from './lib/leitor';
import type { ItemLote } from './lib/lote';
import { Conferir } from './telas/Conferir';
import { Conversor } from './telas/Conversor';
import { Lote } from './telas/Lote';

const ABAS = [['conferir', 'Conferir documento'], ['lote', 'Vários arquivos'], ['kml', 'DXF e KML']] as const;
type Aba = (typeof ABAS)[number][0];
let proximo = 1;

export function App() {
  // Os documentos são objetos mutáveis (o motor preenche as coordenadas calculadas); "tocar" redesenha a tela.
  const [, setVersao] = useState(0), tocar = useCallback(() => setVersao(v => v + 1), []);
  const [aba, setAba] = useState<Aba>('conferir'), [cfg, setCfg] = useState<Config>(CONFIG), [mapa, setMapa] = useState(false);
  const [avulso, setAvulso] = useState<Doc>(novoDoc), [aberto, setAberto] = useState<ItemLote | null>(null), [ocrLote, setOcrLote] = useState(false), [aviso, setAviso] = useState('');
  const itens = useRef<ItemLote[]>([]), rodando = useRef(false), ocr = useRef(false); ocr.current = ocrLote;

  async function adicionar(files: File[]) {
    files.forEach(file => itens.current.push({ id: proximo++, file, estado: 'fila', msg: '', doc: novoDoc({ arquivo: file.name, arquivos: [file] }), forcar: false }));
    tocar(); if (rodando.current) return; rodando.current = true; let it: ItemLote | undefined;
    while ((it = itens.current.find(i => i.estado === 'fila'))) {
      const x = it; x.estado = 'lendo'; tocar();
      try {
        const r = await lerArquivos([x.file], { pages: '', forceOcr: ocr.current }, (p, m) => setAviso(x.file.name + ': ' + m + ' (' + Math.round(p * 100) + '%)')), m = lerDados(r.text), nome = m.imovel || x.file.name.replace(/\.[^.]+$/, '');
        Object.assign(x.doc, { texto: r.text, ocr: r.ocrPages ? { paginas: r.ocrPages, conf: r.confidence, palavras: r.palavras, imagens: r.imagens, soltas: r.soltas } : null, titulo: nome, dados: { ...x.doc.dados, matricula: m.matricula, imovel: nome } }); ler(x.doc); x.estado = 'lido';
      } catch (e) { x.estado = 'erro'; x.msg = erro(e); }
      tocar();
    }
    rodando.current = false; setAviso('Leitura concluída.'); tocar();
  }
  const retirar = (it: ItemLote) => { itens.current = itens.current.filter(x => x !== it); if (aberto === it) setAberto(null); tocar(); };
  const teclas = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0; if (!d) return; const n = ABAS[(ABAS.findIndex(a => a[0] === aba) + d) % 3][0]; setAba(n); document.getElementById('aba-' + n)?.focus(); };
  const doc = aberto?.doc ?? avulso;

  return <>
    <header className="top">
      <h1>Conferência Geo REURB</h1>
      <nav role="tablist" aria-label="Ferramentas" onKeyDown={teclas}>
        {ABAS.map(([id, t]) => <button key={id} id={'aba-' + id} role="tab" aria-selected={aba === id} aria-controls={'tela-' + id} tabIndex={aba === id ? 0 : -1} onClick={() => setAba(id)}>{t}</button>)}
      </nav>
      <p className="privacy">Os documentos são lidos neste computador e não são enviados.</p>
    </header>
    <main id="tela-conferir" role="tabpanel" aria-labelledby="aba-conferir" hidden={aba !== 'conferir'}>
      <Conferir key={aberto?.id ?? 0} doc={doc} tocar={tocar} cfg={cfg} setCfg={setCfg} mapa={mapa} ligarMapa={() => setMapa(true)} visivel={aba === 'conferir'}
        novo={d => { setAberto(null); setAvulso(d); }} item={aberto ? { nome: aberto.file.name, voltar: () => setAba('lote') } : null} />
    </main>
    <main id="tela-lote" role="tabpanel" aria-labelledby="aba-lote" hidden={aba !== 'lote'} className="batch">
      {aba === 'lote' && <Lote itens={itens.current} cfg={cfg} setCfg={setCfg} tocar={tocar} adicionar={adicionar} retirar={retirar} ocupado={rodando.current} aviso={aviso} ocr={ocrLote} setOcr={setOcrLote} abrir={it => { setAberto(it); setAba('conferir'); }} />}
    </main>
    <main id="tela-kml" role="tabpanel" aria-labelledby="aba-kml" hidden={aba !== 'kml'}>
      <Conversor mapa={mapa} ligarMapa={() => setMapa(true)} visivel={aba === 'kml'} />
    </main>
  </>;
}

/* Onde fica: endereço aproximado, abaixo do desenho. */
import { useState } from 'react';
import { FONTE_ENDERECO, LONGE, metros, type Endereco } from '../lib/endereco';

export function Local({ e, usado, usar }: { e: Endereco | null; usado: string; usar: (texto: string) => void }) {
  const [copiado, setCopiado] = useState(''); if (!e) return null;
  return <section className="onde" aria-label="Onde fica">
    {e.fora ? <><h3>Onde fica</h3><p className="hint">Fora do limite de Mata de São João. A busca de endereço cobre só esse município; use o mapa abaixo.</p></>
      : <><h3>Onde fica <small>endereço aproximado</small></h3><p className="ender">{e.texto}</p>
        <p className="hint">{e.rua ? (e.dist < 1 ? 'Há endereço cadastrado dentro do perímetro.' : 'Endereço cadastrado mais próximo a ' + metros(e.dist) + '.') : 'Nenhuma rua cadastrada a menos de ' + LONGE + ' m; a localidade mais próxima está a ' + metros(e.dist) + '.'}{e.outras.length ? ' Também perto: ' + e.outras.join(' e ') + '.' : ''} Confira a rua com o documento e o CEP nos <a href="https://buscacepinter.correios.com.br/app/endereco/index.php" target="_blank" rel="noopener noreferrer">Correios</a>. Fonte: {FONTE_ENDERECO}.</p></>}
    <div className="row">
      {!e.fora && <button onClick={() => usar(e.texto)} disabled={usado === e.texto}>{usado === e.texto ? 'Na planta e no memorial' : 'Usar na planta e no memorial'}</button>}
      {!e.fora && <button onClick={() => navigator.clipboard.writeText(e.texto).then(() => setCopiado(e.texto), () => setCopiado(''))}>{copiado === e.texto ? 'Copiado' : 'Copiar'}</button>}
      <a className="botao" href={'https://www.google.com/maps/search/?api=1&query=' + e.lat.toFixed(6) + ',' + e.lon.toFixed(6)} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>
    </div>
  </section>;
}

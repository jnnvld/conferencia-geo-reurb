import { createRoot } from 'react-dom/client';
import { App } from './App';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(<App />);
// Guarda os arquivos do site (nunca os documentos) para abrir na hora e funcionar sem internet nas próximas visitas.
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });

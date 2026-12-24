/* Transições suaves. Quem pede menos movimento no aparelho recebe a mudança direta. */
import { flushSync } from 'react-dom';
export const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Troca a tela com esmaecimento, quando o navegador sabe fazer. */
export function transicao(f: () => void) { if (!document.startViewTransition || semMovimento()) f(); else document.startViewTransition(() => flushSync(f)); }

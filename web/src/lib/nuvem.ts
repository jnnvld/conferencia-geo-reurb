/* Conta e servidor: sessão, chamadas ao banco e à função de contas. A chave abaixo é pública por natureza; o acesso é decidido pelas regras do banco. */
import { ACEITE, aceiteVale, maiorAceite, VERSAO_TERMOS } from './termos';
const URL_ = 'https://rjownxukezyvfclfxdzs.supabase.co', CHAVE = 'sb_publishable_XML-JKlZP5pXfx_lrFOxXA_MHRj-8lo', GUARDA = 'geo-reurb-sessao';
export interface Perfil { id: string; nome: string; email: string; papel: 'admin' | 'usuario'; ativo: boolean; trocar_senha: boolean; criado_em?: string; termos?: string; telefone?: string; endereco?: string; matricula?: string; foto?: string; logo?: string }
interface Sessao { acesso: string; renova: string; vence: number; perfil: Perfil }
export class ErroServidor extends Error { constructor(m: string, public status: number) { super(m); } }
/** Sem conexão com o servidor (diferente de recusa). */
export class SemConexao extends Error { constructor() { super('Sem conexão com o servidor. Verifique a internet e tente de novo.'); } }

let sessao: Sessao | null = null, ouvintes: ((p: Perfil | null, motivo: string) => void)[] = [];
const ler = (): Sessao | null => { try { const s = JSON.parse(localStorage.getItem(GUARDA) ?? 'null'); return s?.acesso && s?.renova && s?.perfil?.id ? s : null; } catch { return null; } };
sessao = typeof localStorage === 'undefined' ? null : ler();
function guardar(s: Sessao | null, motivo = '') { sessao = s; try { if (s) localStorage.setItem(GUARDA, JSON.stringify(s)); else localStorage.removeItem(GUARDA); } catch { /* sem armazenamento: a sessão vale até fechar a página */ } ouvintes.forEach(f => f(s?.perfil ?? null, motivo)); }
export const perfil = () => sessao?.perfil ?? null;
export function aoMudar(f: (p: Perfil | null, motivo: string) => void) { ouvintes.push(f); return () => { ouvintes = ouvintes.filter(x => x !== f); }; }
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === GUARDA || e.key === null) { sessao = ler(); ouvintes.forEach(f => f(sessao?.perfil ?? null, '')); } }); // entrou ou saiu em outra aba

async function pedir(caminho: string, o: { metodo?: string; corpo?: unknown; jwt?: string; cab?: Record<string, string> } = {}): Promise<Response> {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
  try { return await fetch(URL_ + caminho, { method: o.metodo ?? 'GET', headers: { apikey: CHAVE, ...(o.jwt && { Authorization: 'Bearer ' + o.jwt }), ...(o.corpo !== undefined && { 'Content-Type': 'application/json' }), ...o.cab }, body: o.corpo === undefined ? undefined : JSON.stringify(o.corpo), signal: ac.signal, cache: 'no-store' }); }
  catch { throw new SemConexao(); } finally { clearTimeout(t); }
}
const json = (r: Response) => r.json().catch(() => ({})) as Promise<Record<string, unknown>>;
async function recusa(r: Response): Promise<never> {
  const b = await json(r), m = String(b.erro ?? b.msg ?? b.message ?? b.error_description ?? ''), c = String(b.error_code ?? b.code ?? '');
  if (r.status === 429) throw new ErroServidor('Muitas tentativas. Aguarde alguns minutos.', 429); if (r.status >= 500) throw new ErroServidor(b.erro ? m : 'O servidor não respondeu. Tente de novo em instantes.', r.status);
  throw new ErroServidor(c === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : c === 'user_banned' ? 'Esta conta está bloqueada. Fale com o suporte.' : m || 'Pedido recusado (' + r.status + ').', r.status);
}
async function buscarPerfil(id: string, jwt: string): Promise<Perfil> {
  const r = await pedir('/rest/v1/perfis?select=id,nome,email,papel,ativo,trocar_senha,telefone,endereco,matricula,foto,logo&id=eq.' + id, { jwt }); if (!r.ok) return recusa(r); const p = (await r.json() as Perfil[])[0];
  if (!p?.ativo) throw new ErroServidor('Esta conta está bloqueada ou não existe mais. Fale com o suporte.', 403);
  if (p.trocar_senha) return p; if (sessao?.perfil.id === id && aceiteVale(sessao.perfil.termos)) return { ...p, termos: sessao.perfil.termos };
  const a = await pedir('/rest/v1/eventos?select=detalhe&usuario=eq.' + id + '&acao=eq.' + encodeURIComponent(ACEITE) + '&order=recebido_em.desc&limit=50', { jwt }); if (!a.ok) return recusa(a); const v = maiorAceite((await a.json() as { detalhe: string }[]).map(x => x.detalhe)); return v ? { ...p, termos: v } : p;
}
interface Token { access_token: string; refresh_token: string; expires_in: number; user: { id: string } }
const montar = (t: Token, p: Perfil): Sessao => ({ acesso: t.access_token, renova: t.refresh_token, vence: Date.now() + t.expires_in * 1000, perfil: p });

export async function entrar(email: string, senha: string): Promise<Perfil> {
  const r = await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email: email.trim().toLowerCase(), password: senha } }); if (!r.ok) return recusa(r);
  const t = await r.json() as Token, p = await buscarPerfil(t.user.id, t.access_token); guardar(montar(t, p)); return p;
}
export function sair(motivo = '') { const s = sessao; guardar(null, motivo); if (s) pedir('/auth/v1/logout?scope=local', { metodo: 'POST', jwt: s.acesso }).catch(() => {}); }

/** Uma renovação por vez, também entre abas: o servidor aceita cada código de renovação uma única vez. */
const comTrava = <T>(f: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request('geo-reurb-sessao', f) as Promise<T> : f());
async function token(forcar = false): Promise<string> {
  const antes = sessao; if (!antes) throw new ErroServidor('Entre de novo.', 401); if (!forcar && antes.vence - Date.now() > 60000) return antes.acesso;
  return comTrava(async () => {
    const g = ler() ?? sessao; if (!g || g.perfil.id !== antes.perfil.id) throw new ErroServidor('Entre de novo.', 401); if (g.acesso !== antes.acesso && g.vence - Date.now() > 60000) { sessao = g; return g.acesso; }
    const r = await pedir('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: g.renova } });
    if (!r.ok) { if (r.status === 429 || r.status >= 500) return recusa(r); sair('Sua sessão terminou. Entre de novo para continuar.'); throw new ErroServidor('Sua sessão terminou. Entre de novo.', 401); }
    const t = await r.json() as Token; guardar(montar(t, g.perfil)); return t.access_token;
  });
}
async function autenticado(caminho: string, o: Parameters<typeof pedir>[1] = {}): Promise<Response> {
  let r = await pedir(caminho, { ...o, jwt: await token() }); if (r.status === 401) r = await pedir(caminho, { ...o, jwt: await token(true) }); return r.ok ? r : recusa(r);
}
/** Confere no servidor se a conta continua ativa. Sem internet, mantém a última resposta. */
export async function revalidar() {
  const s = sessao; if (!s) return; try { const p = await buscarPerfil(s.perfil.id, await token()); if (sessao && JSON.stringify({ ...sessao.perfil }) !== JSON.stringify(p)) guardar({ ...sessao, perfil: p }); }
  catch (e) { if (e instanceof ErroServidor && e.status === 403) sair(e.message); }
}
/** Consulta com o total de linhas. */
export async function listar<T>(tabela: string, q: string, de = 0, n = 50): Promise<{ l: T[]; total: number }> {
  const r = await autenticado('/rest/v1/' + tabela + '?' + q, { cab: { Range: de + '-' + (de + n - 1), 'Range-Unit': 'items', Prefer: 'count=exact' } }); return { l: await r.json() as T[], total: +(r.headers.get('content-range')?.split('/')[1] ?? 0) || 0 };
}
export const registrarNoServidor = (r: unknown) => autenticado('/rest/v1/rpc/registrar', { metodo: 'POST', corpo: { r } });
/** O aceite só vale depois de gravado no servidor, na conta da pessoa e com a data de lá. */
export async function aceitarTermos() { await registrarNoServidor({ evento: { id: crypto.randomUUID(), acao: ACEITE, detalhe: 'versão ' + VERSAO_TERMOS, em: new Date().toISOString() } }); if (sessao) guardar({ ...sessao, perfil: { ...sessao.perfil, termos: VERSAO_TERMOS } }); }
export const excluirNoServidor = (id: string) => autenticado('/rest/v1/conferencias?id=eq.' + id, { metodo: 'DELETE' });
export const arquivarNoServidor = (id: string, sim: boolean) => autenticado('/rest/v1/conferencias?id=eq.' + id, { metodo: 'PATCH', corpo: { arquivado_em: sim ? new Date().toISOString() : null } });
export async function contas(acao: string, d: Record<string, unknown> = {}): Promise<{ senha?: string }> { const o = { metodo: 'POST', corpo: { acao, ...d } }, r = acao === 'ativar' ? await pedir('/functions/v1/contas', o) : await autenticado('/functions/v1/contas', o); if (!r.ok) return recusa(r); return json(r); }
/** Sem id, edita a própria conta. O perfil guardado aqui é lido de novo do servidor. */
export async function salvarDados(id: string | null, d: Record<string, string>, atual?: string) { await contas('dados', { ...d, ...(id && { id }), ...(atual !== undefined && { atual }) }); if (!id) await revalidar(); }
export async function trocarSenha(atual: string, nova: string) { const p = sessao!.perfil; await contas('trocar', { atual, nova }); await entrar(p.email, nova); }

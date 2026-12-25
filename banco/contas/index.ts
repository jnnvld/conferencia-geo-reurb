// Contas do site: ativação do primeiro administrador, cadastro, senha provisória, bloqueio, troca de senha e dados do perfil.
// verify_jwt fica desligado porque a ativação acontece antes de existir conta; todas as outras ações conferem a sessão aqui.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!, srv = () => createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resp = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
class Falha extends Error { constructor(m: string, public status = 400) { super(m); } }

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function email(v: unknown) { const e = texto(v, 200).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Falha('Informe um e-mail válido.'); return e; }
function nome(v: unknown) { const n = texto(v, 120); if (n.length < 2) throw new Falha('Informe o nome.'); return n; }
function senha(v: unknown) { if (typeof v !== 'string' || v.length < 10) throw new Falha('A senha precisa de pelo menos 10 caracteres.'); if (new TextEncoder().encode(v).length > 72) throw new Falha('A senha pode ter no máximo 72 caracteres.'); if (new Set(v).size < 5) throw new Falha('Escolha uma senha menos repetitiva.'); return v; }
/** Senha provisória fácil de ditar, sem letras que se confundem. */
function provisoria() { const A = 'abcdefghjkmnpqrstuvwxyz23456789', r: string[] = []; while (r.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && r.length < 16) r.push(A[b % 31]); return r.join('').replace(/(.{4})(?=.)/g, '$1-'); }

const FOTO = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+\/]+={0,2}$/;
/** Só os campos enviados mudam. Vazio apaga, menos o nome e o e-mail. */
function dados(b: Record<string, unknown>) {
  const d: Record<string, string> = {}; if ('nome' in b) d.nome = nome(b.nome); if ('email' in b) d.email = email(b.email);
  if ('telefone' in b) { d.telefone = texto(b.telefone, 30); if (d.telefone && (!/^[\d\s()+.-]+$/.test(d.telefone) || d.telefone.replace(/\D/g, '').length < 8)) throw new Falha('Informe um telefone válido, com DDD.'); }
  if ('endereco' in b) d.endereco = texto(b.endereco, 300); if ('matricula' in b) d.matricula = texto(b.matricula, 40);
  if ('foto' in b) { if (typeof b.foto !== 'string' || b.foto.length > 80000 || (b.foto && !FOTO.test(b.foto))) throw new Falha('A foto não foi aceita. Escolha outra imagem.'); d.foto = b.foto; }
  if ('logo' in b) { if (typeof b.logo !== 'string' || b.logo.length > 80000 || (b.logo && !FOTO.test(b.logo))) throw new Falha('A logomarca não foi aceita. Escolha outra imagem.'); d.logo = b.logo; }
  return d;
}
const ROTULO: Record<string, string> = { nome: 'nome', email: 'e-mail', telefone: 'telefone', endereco: 'endereço', matricula: 'matrícula', foto: 'foto', logo: 'logomarca' };

async function criar(db: ReturnType<typeof srv>, x: { email: string; senha: string; nome: string; papel: string; trocar: boolean; por: string | null }) {
  const a = await db.rpc('autorizar_email', { e: x.email }); if (a.error) throw a.error;
  const u = await db.auth.admin.createUser({ email: x.email, password: x.senha, email_confirm: true });
  if (u.error) throw new Falha(/already|registered|exists/i.test(u.error.message) ? 'Já existe uma conta com este e-mail.' : /password/i.test(u.error.message) ? 'Senha recusada: escolha outra, menos comum.' : 'Não foi possível criar a conta.');
  const p = await db.from('perfis').insert({ id: u.data.user.id, nome: x.nome, email: x.email, papel: x.papel, trocar_senha: x.trocar, criado_por: x.por });
  if (p.error) { await db.auth.admin.deleteUser(u.data.user.id); throw p.error; }
  return u.data.user.id;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    if (req.method !== 'POST') throw new Falha('Método não aceito.', 405);
    const b = await req.json().catch(() => null) as Record<string, unknown> | null; if (!b || typeof b !== 'object') throw new Falha('Pedido inválido.');
    const db = srv();

    if (b.acao === 'ativar') {
      const codigo = texto(b.codigo, 100), v = await db.rpc('ativacao_valida', { codigo }); if (v.error) throw v.error; if (!v.data) throw new Falha('Código inválido, vencido ou já usado.', 403);
      const d = { nome: nome(b.nome), email: email(b.email), senha: senha(b.senha) };
      await criar(db, { ...d, papel: 'admin', trocar: false, por: null }); const f = await db.rpc('encerrar_ativacao'); if (f.error) console.error(f.error.message); // sem isso o código também não serve mais: já existe administrador
      return resp({ ok: true });
    }

    const jwt = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1]; if (!jwt) throw new Falha('Entre de novo.', 401);
    const { data: { user }, error } = await db.auth.getUser(jwt); if (error || !user) throw new Falha('Entre de novo.', 401);
    const { data: eu } = await db.from('perfis').select('*').eq('id', user.id).maybeSingle(); if (!eu?.ativo) throw new Falha('Esta conta está bloqueada. Fale com o administrador.', 403);
    const anotar = (acao: string, detalhe: string) => db.from('eventos').insert({ id: crypto.randomUUID(), usuario: user.id, acao, detalhe, em: new Date().toISOString() });

    const conferir = async (atual: unknown) => {
      const t = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
      const l = await t.auth.signInWithPassword({ email: user.email!, password: String(atual ?? '') }); if (l.error) throw new Falha(l.error.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos.' : 'A senha atual não confere.', 403); return t;
    };

    if (b.acao === 'dados') {
      if (eu.trocar_senha) throw new Falha('Escolha a sua senha antes de editar os dados.', 403);
      const id = texto(b.id, 40) || user.id, meu = id === user.id; if (!meu && eu.papel !== 'admin') throw new Falha('Só o administrador pode fazer isto.', 403);
      const { data: alvo } = meu ? { data: eu } : await db.from('perfis').select('*').eq('id', id).maybeSingle(); if (!alvo) throw new Falha('Usuário não encontrado.', 404);
      const novo = dados(b), mudou = Object.keys(novo).filter(k => novo[k] !== alvo[k]); if (!mudou.length) return resp({ ok: true });
      const d = Object.fromEntries(mudou.map(k => [k, novo[k]]));
      if (d.email) {
        if (meu) { const t = await conferir(b.atual); await t.auth.signOut({ scope: 'local' }); } // o e-mail é o login: exige a senha
        const r = await db.auth.admin.updateUserById(id, { email: d.email, email_confirm: true }); if (r.error) throw new Falha(/already|registered|exists/i.test(r.error.message) ? 'Já existe uma conta com este e-mail.' : 'Não foi possível trocar o e-mail.');
      }
      const p = await db.from('perfis').update(d).eq('id', id); if (p.error) { if (d.email) await db.auth.admin.updateUserById(id, { email: alvo.email, email_confirm: true }); throw p.error; }
      await anotar(meu ? 'Editou os próprios dados' : 'Editou dados de usuário', (meu ? '' : alvo.nome + ': ') + mudou.map(k => ROTULO[k]).join(', ')); return resp({ ok: true });
    }

    if (b.acao === 'trocar') {
      const nova = senha(b.nova); if (nova === b.atual) throw new Falha('A senha nova precisa ser diferente da atual.');
      const t = await conferir(b.atual);
      await t.auth.signOut({ scope: 'global' }); // encerra as sessões abertas com a senha antiga
      const r = await db.auth.admin.updateUserById(user.id, { password: nova }); if (r.error) throw new Falha('Senha recusada: escolha outra, menos comum.');
      const p = await db.from('perfis').update({ trocar_senha: false }).eq('id', user.id); if (p.error) throw p.error;
      await anotar('Trocou a senha', ''); return resp({ ok: true });
    }

    if (eu.papel !== 'admin' || eu.trocar_senha) throw new Falha('Só o administrador pode fazer isto.', 403);
    if (b.acao === 'criar') {
      const d = { nome: nome(b.nome), email: email(b.email) }, s = provisoria(), papel = b.papel === 'admin' ? 'admin' : 'usuario';
      const id = await criar(db, { ...d, senha: s, papel, trocar: true, por: user.id }); await anotar('Cadastrou usuário', d.nome + (papel === 'admin' ? ' (administrador)' : '')); return resp({ ok: true, id, senha: s });
    }
    const id = texto(b.id, 40), { data: alvo } = await db.from('perfis').select('*').eq('id', id).maybeSingle(); if (!alvo) throw new Falha('Usuário não encontrado.', 404);
    if (alvo.id === user.id) throw new Falha('Use Trocar senha para a sua própria conta. O seu acesso não pode ser alterado por você.');
    if (b.acao === 'senha') {
      const s = provisoria(), p = await db.from('perfis').update({ trocar_senha: true }).eq('id', id); if (p.error) throw p.error; // primeiro fecha o acesso das sessões abertas
      const r = await db.auth.admin.updateUserById(id, { password: s }); if (r.error) throw r.error; await anotar('Gerou senha provisória', alvo.nome); return resp({ ok: true, senha: s });
    }
    if (b.acao === 'situacao') {
      const ativo = b.ativo === true, p = await db.from('perfis').update({ ativo }).eq('id', id); if (p.error) throw p.error;
      const r = await db.auth.admin.updateUserById(id, { ban_duration: ativo ? 'none' : '876000h' }); if (r.error) throw r.error; await anotar(ativo ? 'Liberou usuário' : 'Bloqueou usuário', alvo.nome); return resp({ ok: true });
    }
    throw new Falha('Ação desconhecida.');
  } catch (e) {
    if (e instanceof Falha) return resp({ erro: e.message }, e.status);
    console.error(e instanceof Error ? e.message : JSON.stringify(e)); return resp({ erro: 'O servidor não conseguiu concluir. Tente de novo.' }, 500);
  }
});

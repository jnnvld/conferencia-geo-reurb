-- O dono arquiva e exclui os próprios documentos. O administrador continua podendo excluir os de todos.
-- Arquivar só tira da lista principal: o prazo de banco/limpeza.sql não muda.
alter table public.conferencias add column if not exists arquivado_em timestamptz;
grant update (arquivado_em) on public.conferencias to authenticated;
drop policy if exists "só o admin exclui" on public.conferencias;
drop policy if exists "o dono ou o admin exclui" on public.conferencias;
create policy "o dono ou o admin exclui" on public.conferencias for delete to authenticated
  using (((select private.pode()) and usuario = (select auth.uid())) or (select private.eh_admin()));
drop policy if exists "o dono arquiva" on public.conferencias;
create policy "o dono arquiva" on public.conferencias for update to authenticated
  using ((select private.pode()) and usuario = (select auth.uid()))
  with check (usuario = (select auth.uid()));

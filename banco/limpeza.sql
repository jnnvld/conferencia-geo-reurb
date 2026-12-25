-- Apaga do histórico os documentos sem uso pelo dono há mais de 6 meses, com as versões e ações ligadas a eles.
-- O dia a mais garante que nada some antes da data mostrada no site (web/src/lib/historico.ts, MESES).
create extension if not exists pg_cron;
create or replace function private.limpar_historico() returns integer language sql security definer set search_path to '' as $$
  with x as (delete from public.conferencias where atualizado_em + interval '6 months' + interval '1 day' < now() returning 1) select count(*)::integer from x
$$;
revoke all on function private.limpar_historico() from public, anon, authenticated;
select cron.schedule('limpar-historico', '17 6 * * *', 'select private.limpar_historico()');

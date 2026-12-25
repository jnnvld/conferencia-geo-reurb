-- Dados opcionais do usuário. Só a função "contas" grava; a leitura segue a regra que já existe (a própria pessoa ou o administrador).
alter table public.perfis
  add column if not exists telefone text not null default '' check (length(telefone) <= 30),
  add column if not exists endereco text not null default '' check (length(endereco) <= 300),
  add column if not exists matricula text not null default '' check (length(matricula) <= 40),
  add column if not exists foto text not null default '' check (length(foto) <= 80000);

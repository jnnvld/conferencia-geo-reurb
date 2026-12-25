-- Logomarca do responsável, usada no cabeçalho do memorial. Mesma regra da foto: só a função "contas" grava.
alter table public.perfis add column if not exists logo text not null default '' check (length(logo) <= 80000);

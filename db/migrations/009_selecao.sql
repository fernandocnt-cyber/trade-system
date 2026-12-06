-- 009 · Lista pessoal do Fernando (tela Candidatas): ações que ele isola com ★ em qualquer tela.
-- Só cria; não apaga nada.
create table if not exists public.selecao (
  ticker      text primary key,
  incluida_em timestamptz not null default now(),
  obs         text
);
alter table public.selecao enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'selecao' and policyname = 'owner_all') then
    create policy owner_all on public.selecao for all to authenticated
      using ((select private.is_owner())) with check ((select private.is_owner()));
  end if;
end $$;
grant select, insert, update, delete on public.selecao to authenticated;
revoke all on public.selecao from anon;

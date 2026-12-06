-- 008 — Botão "Atualizar triagem" no portal (A)
-- O portal grava um pedido em triagem_pedidos; o vigia (scripts/vigia.py), agendado no PC a cada 2 min,
-- pega o pedido, roda triagem_us.py e devolve status, progresso e o fim do log.
-- O vigia também cria sozinho o pedido diário (seg–sex, a partir de Triagem_HoraAuto, hora do PC).
-- Só cria objetos novos (sem DROP de tabela/coluna).

create table if not exists public.triagem_pedidos (
  id            bigint generated always as identity primary key,
  pedido_em     timestamptz not null default now(),
  origem        text not null default 'portal' check (origem in ('portal', 'agenda')),
  modo          text not null default 'completa' check (modo in ('completa', 'rapida', 'sem_opcoes')),
  status        text not null default 'pendente'
                check (status in ('pendente', 'rodando', 'cancelar', 'ok', 'erro', 'cancelado')),
  iniciado_em   timestamptz,
  atualizado_em timestamptz,
  terminado_em  timestamptz,
  maquina       text,
  progresso     text,
  log_final     text,
  run_id        bigint references public.scan_runs(id) on delete set null
);
create index if not exists triagem_pedidos_em_idx on public.triagem_pedidos (pedido_em desc);
-- no máximo um pedido aberto por vez (evita cliques repetidos)
create unique index if not exists triagem_pedidos_um_aberto
  on public.triagem_pedidos ((true)) where status in ('pendente', 'rodando', 'cancelar');

-- sinal de vida do vigia (uma linha só)
create table if not exists public.triagem_vigia (
  id       int primary key default 1 check (id = 1),
  visto_em timestamptz,
  maquina  text,
  versao   text
);

do $$
declare t text;
begin
  foreach t in array array['triagem_pedidos', 'triagem_vigia']
  loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'owner_all') then
      execute format('create policy owner_all on public.%I for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()))', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

insert into public.params (key, value, secao, ordem, fmt, descr) values
 ('Triagem_HoraAuto', 19, 'Rotina', 1, 'int',
  'Hora (no relógio do PC) a partir da qual o vigia roda a triagem sozinho, seg–sex, uma vez por dia. 0 = desligado. (A)')
on conflict (key) do nothing;

-- =====================================================================
-- Trade System — esquema v0.1 (mercado americano)
-- Tabelas de dados (escritas pelo script triagem_us.py com a service key),
-- tabelas manuais (VCP, radar, livro) e views que aplicam as regras.
-- Mudar um parâmetro em "params" recalcula o funil na hora.
-- =====================================================================

-- ---------------------------------------------------------------- acesso
create table if not exists public.app_owner (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_owner()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_owner where user_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------- parâmetros
create table if not exists public.params (
  key        text primary key,
  value      numeric not null,
  secao      text not null,
  ordem      int  not null default 0,
  fmt        text not null default 'num',      -- num | pct | int
  descr      text not null default '',
  updated_at timestamptz not null default now()
);

create or replace function public.p(k text)
returns numeric
language sql stable
set search_path = ''
as $$ select value from public.params where key = k $$;

create table if not exists public.fases (
  fase      int primary key,
  nome      text not null,
  fator     numeric not null,
  pos_max   int not null,
  expo_max  numeric not null,
  prem_max  numeric not null,
  gatilho   text not null default ''
);

create table if not exists public.tiers (
  tier  text primary key,
  fator numeric not null,
  descr text not null default ''
);

-- ---------------------------------------------------------------- dados do script
create table if not exists public.scan_runs (
  id          bigserial primary key,
  executed_at timestamptz not null default now(),
  n_fonte     int,
  n_universo  int,
  n_buscados  int,
  mercado     jsonb not null default '{}'::jsonb,
  obs         text
);

create table if not exists public.precos (
  ticker       text primary key,
  run_id       bigint references public.scan_runs(id) on delete set null,
  nome         text, setor text, industria text,
  mcap_m       numeric,
  data         date,
  fech         numeric, mm50 numeric, mm150 numeric, mm200 numeric,
  mm200_22d    numeric, mm200_84d numeric,
  max52        numeric, min52 numeric,
  volmed50     numeric, volhoje numeric, adv_m numeric,
  ret3m numeric, ret6m numeric, ret9m numeric, ret12m numeric,
  rs_bruto     numeric, rs_pct int,
  hv20 numeric, atr14_pct numeric, updown_vol50 numeric,
  buscado      boolean not null default false
);

create table if not exists public.fundamentos (
  ticker        text primary key,
  ult_balanco   date, prox_balanco date,
  eps_q0 numeric, eps_q1 numeric, eps_q2 numeric, eps_q3 numeric,
  eps_q4 numeric, eps_q5 numeric, eps_q6 numeric, eps_q7 numeric,
  epsg_q0 numeric, epsg_q1 numeric, epsg_q2 numeric, epsg_q3 numeric,
  turnaround    boolean not null default false,
  surpresa_q0 numeric, surpresa_q1 numeric,
  rec_q0_m numeric, rec_q1_m numeric, rec_q4_m numeric, rec_q5_m numeric,
  recg_q0 numeric, recg_q1 numeric,
  margbruta_q0 numeric, margbruta_q1 numeric, margbruta_q4 numeric,
  margliq_q0 numeric, margliq_q1 numeric, margliq_q4 numeric,
  estrev_0y_30d numeric, estrev_1y_30d numeric,
  pe_trailing   numeric,
  obs           text,
  updated_at    timestamptz not null default now()
);

create table if not exists public.opcoes (
  ticker        text primary key,
  fonte         text, spot numeric,
  vencimento    date, dte int, dte_na_faixa boolean,
  atm_strike numeric, atm_bid numeric, atm_ask numeric, atm_mid numeric,
  atm_spread_pct numeric, atm_oi numeric, atm_vol numeric, atm_iv numeric,
  itm_strike numeric, itm_bid numeric, itm_ask numeric, itm_mid numeric,
  itm_spread_pct numeric, itm_oi numeric, itm_vol numeric, itm_iv numeric,
  itm_delta numeric, itm_gamma numeric, itm_theta_dia numeric,
  oi_calls_venc numeric, vol_calls_venc numeric,
  hv20 numeric, iv_hv numeric,
  obs           text,
  updated_at    timestamptz not null default now()
);

create table if not exists public.iv_hist (
  data       date not null,
  ticker     text not null,
  atm_iv     numeric,
  hv20       numeric,
  vencimento date,
  primary key (data, ticker)
);

-- ---------------------------------------------------------------- dados manuais
create table if not exists public.vcp (
  id          bigserial primary key,
  ticker      text not null,
  data        date not null default current_date,
  semanas     int,
  prof_base   numeric,                 -- fração (0.22 = 22%)
  c1 numeric, c2 numeric, c3 numeric, c4 numeric,
  vol_ratio   numeric,                 -- volume da última contração / média 50d
  pivot       numeric,
  min_ult     numeric,                 -- mínima da última contração (stop técnico)
  n_base      int,
  setup       text not null default 'VCP',
  obs         text,
  created_at  timestamptz not null default now()
);

create table if not exists public.radar (
  id           bigserial primary key,
  data         date not null default current_date,
  ticker       text not null,
  setup        text,
  tier         text references public.tiers(tier),
  pivot        numeric,
  stop         numeric,
  veiculo      text,
  vencimento   date,
  strike       numeric,
  contratos    int,
  premio       numeric,                -- prêmio por ação (ou débito líquido)
  gatilho      text,
  catalisador  text,
  fonte        text,
  status       text not null default 'Aguardando',
  notas        text,
  created_at   timestamptz not null default now()
);

create table if not exists public.livro (
  id              text primary key,    -- 'EUA'
  moeda           text not null default 'USD',
  capital         numeric not null,
  capital_inicial numeric not null,
  pico            numeric not null,
  fase            int not null references public.fases(fase),
  vitorias_seg    int not null default 0,
  perdas_seg      int not null default 0,
  res_dia         numeric not null default 0,
  res_semana      numeric not null default 0,
  res_mes         numeric not null default 0,
  lucro_trim_r    numeric not null default 0,
  acerto20        numeric not null default 0.5,
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- índices
create index if not exists precos_rs_idx on public.precos (rs_pct desc);
create index if not exists vcp_ticker_idx on public.vcp (ticker, data desc);
create index if not exists radar_data_idx on public.radar (data desc);
create index if not exists iv_hist_ticker_idx on public.iv_hist (ticker, data desc);
create index if not exists precos_run_idx on public.precos (run_id);

-- ---------------------------------------------------------------- RLS
do $$
declare t text;
begin
  foreach t in array array['app_owner','params','fases','tiers','scan_runs','precos','fundamentos',
                           'opcoes','iv_hist','vcp','radar','livro']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant usage, select on all sequences in schema public to authenticated;
revoke execute on function public.is_owner() from anon;

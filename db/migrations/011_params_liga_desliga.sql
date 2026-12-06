-- 011 · Liga/desliga por parâmetro (pedido do Fernando, 06/12). Só acrescenta; não apaga nada.
-- ativo = false → public.p() devolve o valor "neutro" (com o qual o filtro deixa de cortar alguém).
-- Parâmetros sem neutro (cálculos como períodos do estocástico, delta alvo, R) não têm botão.
alter table public.params add column if not exists ativo  boolean not null default true;
alter table public.params add column if not exists neutro numeric;

create or replace function public.p(k text)
returns numeric
language sql stable
set search_path = ''
as $$ select case when ativo or neutro is null then value else neutro end from public.params where key = k $$;

-- valores efetivos (já considerando o liga/desliga), para o portal ler
create or replace view public.v_params with (security_invoker = true) as
select key, public.p(key) as value, ativo from public.params;
grant select on public.v_params to authenticated;
revoke all on public.v_params from anon;

update public.params p set neutro = v.n from (values
  -- Universo
  ('PrecoMin', 0), ('ADVMin_M', 0), ('MCapMin_M', 0), ('PrecoMin_BR', 0), ('ADVMin_BR_M', 0), ('MCapMin_BR_M', 0),
  ('BR_ExigeOpcoes', 0), ('ETF_Incluir', 0), ('BR_Tendencia', 0),
  ('BR_AcimaMin52s', -1), ('BR_AbaixoMax52s', 1), ('BR_RSMin', 0),
  -- Trend Template
  ('TT_AcimaMin52s', -1), ('TT_AbaixoMax52s', 1), ('RS_Min', 0), ('RS_Alvo', 0), ('RS_MinBusca', 0), ('MaxBusca', 100000),
  -- Fundamentos
  ('EPS_CrescMin', -1000), ('Rec_CrescMin', -1000),
  ('W_EPS0', 0), ('W_EPS1', 0), ('W_Acel', 0), ('W_Rec', 0), ('W_Marg', 0), ('W_Surp', 0), ('W_Est', 0),
  ('Fund_NotaMin', 0), ('Fund_DiasBalancoAlerta', -1), ('Turn_Min', 1000000),
  -- Estocástico
  ('Stoch_Sobrevendido', -1), ('Stoch_Sobrecomprado', 101),
  -- Opções
  ('Opt_DTEMin', 0), ('Opt_DTEMax', 100000), ('Opt_SpreadMax', 1000), ('Opt_OIMin', 0), ('Opt_OIVencMin', 0),
  ('IV_HV_Alerta', 1000), ('IVRank_Alerta', 1000),
  -- Rotina
  ('Triagem_HoraAuto', 0),
  -- Sizing e limites
  ('Prem_PosMax', 1000), ('Prem_PosMax_D', 1000), ('Pos_Unica_Max', 1000), ('Stop_Max', 1000), ('Vol_Rompimento', 0),
  ('Lim_Dia', 1000), ('Lim_Semana', 1000), ('Lim_Mes', 1000), ('DD1', 1000), ('DD2', 1000), ('DD3', 1000), ('DD4', 1000),
  -- Mercado
  ('Mkt_PctTT_Bom', 0), ('Mkt_PctTT_Ruim', 0)
) as v(k, n)
where p.key = v.k and p.neutro is null;

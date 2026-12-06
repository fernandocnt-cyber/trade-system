-- =====================================================================
-- 006 — Filtros fundamentalistas SEPA completos
--   * séries mais longas (receita a/a Q0..Q3, margem líquida Q0..Q6) para o Código 33 de 3 trimestres
--   * turnaround (M): +100% de lucro em um dos 2 últimos trimestres
--   * revisões de estimativa (contagem de revisões para cima/baixo em 30 dias)
--   * cada critério exposto em v_fund para a tela Fundamentos filtrar
-- (M) = regra de Minervini · (A) = adaptação/interpretação nossa
-- =====================================================================

alter table public.fundamentos
  add column if not exists recg_q2     numeric,
  add column if not exists recg_q3     numeric,
  add column if not exists margliq_q2  numeric,
  add column if not exists margliq_q5  numeric,
  add column if not exists margliq_q6  numeric,
  add column if not exists estrev_up30 numeric,
  add column if not exists estrev_dn30 numeric,
  add column if not exists trim_dre    int,
  add column if not exists fonte_dre   text;

insert into public.params (key, value, secao, ordem, fmt, descr) values
 ('Turn_Min', 1.00, 'Fundamentos', 12, 'pct', 'Turnaround: crescimento de lucro mínimo em um dos 2 últimos trimestres (M: +100%). Prejuízo virando lucro também conta.'),
 ('Cod33_N',  3,    'Fundamentos', 13, 'int', 'Código 33: nº de trimestres seguidos de aceleração em lucro, receita e margem (M: 3). Use 2 para a versão aproximada antiga.')
on conflict (key) do nothing;

-- v_fund muda de colunas: as views que dependem dela são recriadas
drop view if exists public.v_funil;
drop view if exists public.v_candidatas;
drop view if exists public.v_fund;

-- ---------------------------------------------------------------- Fundamentos / SEPA (M + nota A)
create view public.v_fund with (security_invoker = true) as
select
  y.*,
  ( f_eps0::int * public.p('W_EPS0') + f_eps1::int * public.p('W_EPS1')
  + f_acel::int * public.p('W_Acel') + f_rec::int  * public.p('W_Rec')
  + f_marg::int * public.p('W_Marg') + f_surp::int * public.p('W_Surp')
  + f_est::int  * public.p('W_Est') )                                       as nota,
  ( f_eps0::int * public.p('W_EPS0') + f_eps1::int * public.p('W_EPS1')
  + f_acel::int * public.p('W_Acel') + f_rec::int  * public.p('W_Rec')
  + f_marg::int * public.p('W_Marg') + f_surp::int * public.p('W_Surp')
  + f_est::int  * public.p('W_Est') ) >= public.p('Fund_NotaMin')           as nota_ok,
  (prox_balanco is not null and prox_balanco - current_date <= public.p('Fund_DiasBalancoAlerta')) as alerta_balanco,
  -- Código 33 (M, TLASMW cap. 8): N trimestres seguidos de aceleração em lucro, receita e margem.
  -- Interpretação (A): "aceleração" de lucro e receita = crescimento a/a maior que o do trimestre anterior;
  -- de margem = margem líquida acima da do mesmo trimestre do ano anterior (evita sazonalidade).
  -- Sem dados suficientes → nulo ("—" no portal), em vez de "não".
  case when eps_acel_n >= public.p('Cod33_N') and rec_acel_n >= public.p('Cod33_N')
            and marg_n >= public.p('Cod33_N') then true
       -- falhou com dado real (a sequência quebrou antes de acabarem os dados) → não
       when (eps_acel_n < eps_acel_n_max and eps_acel_n < public.p('Cod33_N'))
         or (rec_acel_n < rec_acel_n_max and rec_acel_n < public.p('Cod33_N'))
         or (marg_n < marg_n_max and marg_n < public.p('Cod33_N')) then false
       when eps_acel_n_max < public.p('Cod33_N') or rec_acel_n_max < public.p('Cod33_N')
            or marg_n_max < public.p('Cod33_N') then null
       else false end                                                       as codigo33
from (
  select
    x.*,
    -- quantos trimestres seguidos, a partir do mais recente, mostram aceleração / margem subindo
    case when not coalesce(x.epsg_q0 > x.epsg_q1, false) then 0
         when not coalesce(x.epsg_q1 > x.epsg_q2, false) then 1
         when not coalesce(x.epsg_q2 > x.epsg_q3, false) then 2 else 3 end    as eps_acel_n,
    case when not coalesce(x.recg_q0 > x.recg_q1, false) then 0
         when not coalesce(x.recg_q1 > x.recg_q2, false) then 1
         when not coalesce(x.recg_q2 > x.recg_q3, false) then 2 else 3 end    as rec_acel_n,
    case when not coalesce(x.margliq_q0 > x.margliq_q4, false) then 0
         when not coalesce(x.margliq_q1 > x.margliq_q5, false) then 1
         when not coalesce(x.margliq_q2 > x.margliq_q6, false) then 2 else 3 end as marg_n,
    -- quantos trimestres dá para avaliar com os dados disponíveis (para separar "não" de "sem dado")
    case when x.epsg_q0 is null or x.epsg_q1 is null then 0 when x.epsg_q2 is null then 1
         when x.epsg_q3 is null then 2 else 3 end                            as eps_acel_n_max,
    case when x.recg_q0 is null or x.recg_q1 is null then 0 when x.recg_q2 is null then 1
         when x.recg_q3 is null then 2 else 3 end                            as rec_acel_n_max,
    case when x.margliq_q0 is null or x.margliq_q4 is null then 0
         when x.margliq_q1 is null or x.margliq_q5 is null then 1
         when x.margliq_q2 is null or x.margliq_q6 is null then 2 else 3 end as marg_n_max
  from (
    select
      f.*,
      case when f.prox_balanco is not null then f.prox_balanco - current_date end as dias_balanco,
      -- critérios da nota (S3, aprovada em 01/12)
      coalesce(f.epsg_q0 >= public.p('EPS_CrescMin'), f.turnaround)           as f_eps0,
      coalesce(f.epsg_q1 >= public.p('EPS_CrescMin'), false)                  as f_eps1,
      coalesce(f.epsg_q0 > f.epsg_q1, false)                                  as f_acel,
      coalesce(f.epsg_q1 > f.epsg_q2, false)                                  as f_acel2,
      coalesce(f.recg_q0 >= public.p('Rec_CrescMin'), false)                  as f_rec,
      coalesce(f.margliq_q0 > f.margliq_q4, false)                            as f_marg,
      coalesce(f.surpresa_q0 > 0, false)                                      as f_surp,
      -- revisão para cima: estimativa do ano subiu em 30 dias; sem esse dado, mais revisões para cima que para baixo
      coalesce(f.estrev_0y_30d > 0, f.estrev_up30 > f.estrev_dn30, false)     as f_est,
      -- filtros extras (não entram na nota; ficam disponíveis na tela Fundamentos)
      coalesce(f.recg_q0 > f.recg_q1, false)                                  as f_rec_acel,
      coalesce(f.surpresa_q0 > 0 and f.surpresa_q1 > 0, false)                as f_surp2,
      -- Turnaround (M): +100% de lucro em um dos 2 últimos trimestres, ou prejuízo virando lucro
      (f.turnaround or coalesce(f.epsg_q0 >= public.p('Turn_Min'), false)
                    or coalesce(f.epsg_q1 >= public.p('Turn_Min'), false))     as turnaround_m
    from public.fundamentos f
  ) x
) y;

-- ---------------------------------------------------------------- Candidatas (igual à 002 + colunas SEPA novas no fim)
create view public.v_candidatas with (security_invoker = true) as
select
  t.ticker, t.nome, t.setor, t.industria, t.mcap_m, t.fech, t.rs_pct, t.rs_alvo,
  t.acima_min52, t.da_max52, t.c3_pref, t.hv20, t.adv_m, t.volhoje, t.volmed50,
  f.nota, f.nota_ok, f.epsg_q0, f.epsg_q1, f.recg_q0, f.codigo33, f.turnaround,
  f.prox_balanco, f.dias_balanco, f.alerta_balanco, f.pe_trailing,
  o.vencimento, o.dte, o.itm_strike, o.itm_delta, o.itm_mid, o.itm_spread_pct, o.itm_oi,
  o.itm_gamma, o.itm_theta_dia, o.atm_iv, o.iv_hv, o.iv_rank, o.iv_alta, o.opc_ok, o.veiculo,
  (t.tt8 and coalesce(f.nota_ok, false) and coalesce(o.opc_ok, false)) as candidata,
  (select v.setup from public.vcp v where v.ticker = t.ticker order by v.data desc, v.id desc limit 1) as setup_vcp,
  exists (select 1 from public.radar r where r.ticker = t.ticker and r.status in ('Aguardando','Executado','Parcial')) as no_radar,
  f.turnaround_m, f.eps_acel_n, f.rec_acel_n, f.marg_n, f.f_rec_acel, f.f_surp2, f.f_est
from public.v_tt t
left join public.v_fund f on f.ticker = t.ticker
left join public.v_opc  o on o.ticker = t.ticker
where t.tt8;

-- ---------------------------------------------------------------- Funil (igual à 005)
create view public.v_funil with (security_invoker = true) as
select
  (select id from public.scan_runs order by executed_at desc limit 1)          as run_id,
  (select executed_at from public.scan_runs order by executed_at desc limit 1) as executado_em,
  (select n_fonte from public.scan_runs order by executed_at desc limit 1)     as n_fonte,
  coalesce((select n_universo::bigint from public.scan_runs order by executed_at desc limit 1),
           (select count(*) from public.precos))                               as n_universo,
  (select count(*) from public.v_tt where tt7)                                 as n_tt7,
  (select count(*) from public.v_tt where tt8)                                 as n_tt8,
  (select count(*) from public.v_tt where tt8 and rs_alvo)                     as n_rs_alvo,
  (select count(*) from public.precos where buscado)                           as n_buscados,
  (select count(*) from public.v_fund where nota_ok)                           as n_fund_ok,
  (select count(*) from public.v_opc where opc_ok)                             as n_opc_ok,
  (select count(*) from public.v_candidatas where candidata)                   as n_candidatas,
  (select mercado from public.scan_runs order by executed_at desc limit 1)     as mercado;

grant select on public.v_fund, public.v_candidatas, public.v_funil to authenticated;
revoke all on public.v_fund, public.v_candidatas, public.v_funil from anon;

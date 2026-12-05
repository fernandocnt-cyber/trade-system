-- =====================================================================
-- Views com as regras do sistema + carga inicial de parâmetros
-- (M) = regra de Minervini · (A) = adaptação
-- =====================================================================

-- ---------------------------------------------------------------- Trend Template (M)
create or replace view public.v_tt with (security_invoker = true) as
select
  x.*,
  (c1 and c2 and c3 and c4 and c5 and c6 and c7)                  as tt7,      -- sem RS
  (c1 and c2 and c3 and c4 and c5 and c6 and c7 and c8)           as tt8,
  (c1::int + c2::int + c3::int + c4::int + c5::int + c6::int + c7::int + c8::int) as n_ok,
  coalesce(x.rs_pct >= public.p('RS_Alvo'), false)                as rs_alvo
from (
  select
    pr.*,
    case when pr.min52 > 0 then pr.fech / pr.min52 - 1 end         as acima_min52,
    case when pr.max52 > 0 then pr.fech / pr.max52 - 1 end         as da_max52,
    coalesce(pr.fech > pr.mm150 and pr.fech > pr.mm200, false)     as c1,
    coalesce(pr.mm150 > pr.mm200, false)                           as c2,
    coalesce(pr.mm200 > pr.mm200_22d, false)                       as c3,
    coalesce(pr.mm200 > pr.mm200_84d, false)                       as c3_pref,
    coalesce(pr.mm50 > pr.mm150 and pr.mm150 > pr.mm200, false)    as c4,
    coalesce(pr.fech > pr.mm50, false)                             as c5,
    coalesce(pr.fech >= pr.min52 * (1 + public.p('TT_AcimaMin52s')), false) as c6,
    coalesce(pr.fech >= pr.max52 * (1 - public.p('TT_AbaixoMax52s')), false) as c7,
    coalesce(pr.rs_pct >= public.p('RS_Min'), false)               as c8
  from public.precos pr
) x;

-- ---------------------------------------------------------------- Fundamentos / SEPA (M + nota A)
create or replace view public.v_fund with (security_invoker = true) as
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
  (prox_balanco is not null and prox_balanco - current_date <= public.p('Fund_DiasBalancoAlerta')) as alerta_balanco
from (
  select
    f.*,
    case when f.prox_balanco is not null then f.prox_balanco - current_date end as dias_balanco,
    coalesce(f.epsg_q0 >= public.p('EPS_CrescMin'), f.turnaround)           as f_eps0,
    coalesce(f.epsg_q1 >= public.p('EPS_CrescMin'), false)                  as f_eps1,
    coalesce(f.epsg_q0 > f.epsg_q1, false)                                  as f_acel,
    coalesce(f.epsg_q1 > f.epsg_q2, false)                                  as f_acel2,
    coalesce(f.recg_q0 >= public.p('Rec_CrescMin'), false)                  as f_rec,
    coalesce(f.margliq_q0 > f.margliq_q4, false)                            as f_marg,
    coalesce(f.surpresa_q0 > 0, false)                                      as f_surp,
    coalesce(f.estrev_0y_30d > 0, false)                                    as f_est,
    -- Código 33 aproximado: aceleração de EPS em 2 trimestres + receita acelerando + margem subindo (M)
    coalesce(f.epsg_q0 > f.epsg_q1 and f.epsg_q1 > f.epsg_q2
             and f.recg_q0 > f.recg_q1 and f.margliq_q0 > f.margliq_q1, false) as codigo33
  from public.fundamentos f
) y;

-- ---------------------------------------------------------------- Opções (A)
create or replace view public.v_opc with (security_invoker = true) as
select
  z.*,
  (spread_ok and oi_ok and oi_venc_ok and dte_ok)                           as opc_ok,
  case when not (spread_ok and oi_ok and oi_venc_ok and dte_ok) then '—'
       when iv_alta then 'Trava de débito ou call Δ ≥ 0,75'
       else 'Call ITM Δ ≈ ' || to_char(public.p('Opt_DeltaAlvo'), 'FM0.00') end as veiculo
from (
  select
    o.*,
    coalesce(o.itm_spread_pct <= public.p('Opt_SpreadMax'), false)          as spread_ok,
    coalesce(o.itm_oi >= public.p('Opt_OIMin'), false)                      as oi_ok,
    coalesce(o.oi_calls_venc >= public.p('Opt_OIVencMin'), false)           as oi_venc_ok,
    coalesce(o.dte_na_faixa, false)                                          as dte_ok,
    coalesce(o.iv_hv >= public.p('IV_HV_Alerta'), false)
      or coalesce(h.iv_rank >= public.p('IVRank_Alerta'), false)            as iv_alta,
    h.iv_rank, h.n_obs as iv_n_obs
  from public.opcoes o
  left join lateral (
    select count(*) as n_obs,
           case when count(*) >= 20 and max(atm_iv) > min(atm_iv)
                then (o.atm_iv - min(atm_iv)) / (max(atm_iv) - min(atm_iv)) end as iv_rank
    from public.iv_hist ih
    where ih.ticker = o.ticker and ih.data >= current_date - 365 and ih.atm_iv is not null
  ) h on true
) z;

-- ---------------------------------------------------------------- Candidatas
create or replace view public.v_candidatas with (security_invoker = true) as
select
  t.ticker, t.nome, t.setor, t.industria, t.mcap_m, t.fech, t.rs_pct, t.rs_alvo,
  t.acima_min52, t.da_max52, t.c3_pref, t.hv20, t.adv_m, t.volhoje, t.volmed50,
  f.nota, f.nota_ok, f.epsg_q0, f.epsg_q1, f.recg_q0, f.codigo33, f.turnaround,
  f.prox_balanco, f.dias_balanco, f.alerta_balanco, f.pe_trailing,
  o.vencimento, o.dte, o.itm_strike, o.itm_delta, o.itm_mid, o.itm_spread_pct, o.itm_oi,
  o.itm_gamma, o.itm_theta_dia, o.atm_iv, o.iv_hv, o.iv_rank, o.iv_alta, o.opc_ok, o.veiculo,
  (t.tt8 and coalesce(f.nota_ok, false) and coalesce(o.opc_ok, false)) as candidata,
  (select v.setup from public.vcp v where v.ticker = t.ticker order by v.data desc, v.id desc limit 1) as setup_vcp,
  exists (select 1 from public.radar r where r.ticker = t.ticker and r.status in ('Aguardando','Executado','Parcial')) as no_radar
from public.v_tt t
left join public.v_fund f on f.ticker = t.ticker
left join public.v_opc  o on o.ticker = t.ticker
where t.tt8;

-- ---------------------------------------------------------------- VCP (M)
create or replace view public.v_vcp with (security_invoker = true) as
select
  w.*,
  case when setup in ('Flat base','Power play') then (prof_ok and stop_ok)
       else (coalesce(proporcao_ok, false) and ult_ok and vol_ok and prof_ok and stop_ok) end as setup_valido
from (
  select
    v.*,
    pr.fech,
    num_nonnulls(v.c1, v.c2, v.c3, v.c4)                                    as n_contr,
    case when num_nonnulls(v.c1, v.c2, v.c3, v.c4) < 2 then null
         else (coalesce(v.c2 <= v.c1 * public.p('VCP_Tol'), true)
           and coalesce(v.c3 <= v.c2 * public.p('VCP_Tol'), true)
           and coalesce(v.c4 <= v.c3 * public.p('VCP_Tol'), true)) end      as proporcao_ok,
    coalesce(v.c4, v.c3, v.c2, v.c1)                                         as ult_contr,
    coalesce(coalesce(v.c4, v.c3, v.c2, v.c1) <= public.p('VCP_UltMax'), false) as ult_ok,
    coalesce(v.vol_ratio < 1, false)                                         as vol_ok,
    coalesce(v.prof_base <= public.p('Base_ProfMax'), false)                 as prof_ok,
    coalesce(v.n_base <= 3, false)                                           as base_ok,
    case when v.pivot > 0 and v.min_ult > 0 then 1 - v.min_ult / v.pivot end as stop_pct,
    coalesce(1 - v.min_ult / nullif(v.pivot, 0) <= public.p('Stop_Max'), false) as stop_ok,
    case when v.pivot > 0 and pr.fech > 0 then pr.fech / v.pivot - 1 end      as dist_pivot,
    coalesce(pr.fech / nullif(v.pivot, 0) - 1 between 0 and public.p('Pivot_Max'), false) as na_zona,
    coalesce(v.semanas::text, '?') || 'S '
      || concat_ws('/', round(v.c1 * 100), round(v.c2 * 100), round(v.c3 * 100), round(v.c4 * 100))
      || ' ' || num_nonnulls(v.c1, v.c2, v.c3, v.c4) || 'T'                  as pegada
  from public.vcp v
  left join public.precos pr on pr.ticker = v.ticker
) w;

-- ---------------------------------------------------------------- Funil e mercado
create or replace view public.v_funil with (security_invoker = true) as
select
  (select id from public.scan_runs order by executed_at desc limit 1)          as run_id,
  (select executed_at from public.scan_runs order by executed_at desc limit 1) as executado_em,
  (select n_fonte from public.scan_runs order by executed_at desc limit 1)     as n_fonte,
  (select count(*) from public.precos)                                         as n_universo,
  (select count(*) from public.v_tt where tt7)                                 as n_tt7,
  (select count(*) from public.v_tt where tt8)                                 as n_tt8,
  (select count(*) from public.v_tt where tt8 and rs_alvo)                     as n_rs_alvo,
  (select count(*) from public.precos where buscado)                           as n_buscados,
  (select count(*) from public.v_fund where nota_ok)                           as n_fund_ok,
  (select count(*) from public.v_opc where opc_ok)                             as n_opc_ok,
  (select count(*) from public.v_candidatas where candidata)                   as n_candidatas,
  (select mercado from public.scan_runs order by executed_at desc limit 1)     as mercado;

-- ---------------------------------------------------------------- Livro (fases e limites)
create or replace view public.v_livro with (security_invoker = true) as
select
  l.*,
  case when l.pico > 0 then 1 - l.capital / l.pico else 0 end                 as drawdown,
  l.capital * public.p('R_pct')                                                as r_valor,
  f.nome as fase_nome, f.fator as fase_fator, f.pos_max, f.expo_max, f.prem_max,
  l.capital * public.p('R_pct') * f.fator                                      as tamanho_tier_a,
  l.capital * f.expo_max                                                       as expo_max_valor,
  l.capital * f.prem_max                                                       as prem_max_valor,
  -l.capital * public.p('Lim_Dia')                                             as lim_dia,
  -l.capital * public.p('Lim_Semana')                                          as lim_semana,
  -l.capital * public.p('Lim_Mes')                                             as lim_mes,
  l.res_dia    <= -l.capital * public.p('Lim_Dia')                             as parar_dia,
  l.res_semana <= -l.capital * public.p('Lim_Semana')                          as parar_semana,
  l.res_mes    <= -l.capital * public.p('Lim_Mes')                             as parar_mes,
  case when l.pico > 0 and 1 - l.capital / l.pico >= public.p('DD4') then 'LINHA DE RUÍNA — encerrar o livro'
       when l.pico > 0 and 1 - l.capital / l.pico >= public.p('DD3') then '−30%: parar 30 dias, só papel'
       when l.pico > 0 and 1 - l.capital / l.pico >= public.p('DD2') then '−20%: voltar à fase 1 + revisão completa'
       when l.pico > 0 and 1 - l.capital / l.pico >= public.p('DD1') then '−10%: descer uma fase + revisar 20 trades'
       else null end                                                           as alerta_dd,
  case when l.perdas_seg >= 3 then 'Ir para a fase 0 (3 perdas seguidas)'
       when l.perdas_seg >= 2 then 'Descer uma fase (2 perdas seguidas)'
       when l.vitorias_seg >= 2 and l.fase < 2 then 'Subir uma fase'
       when l.vitorias_seg >= 2 and l.fase = 2 and l.capital >= l.pico then 'Subir para a fase 3'
       when l.fase = 3 and l.lucro_trim_r >= 3 and l.acerto20 >= 0.5 then 'Pode subir para a fase 4'
       else 'Manter' end                                                       as sugestao_fase,
  l.capital >= 2 * l.capital_inicial                                           as sweep
from public.livro l
join public.fases f on f.fase = l.fase;

grant select on public.v_tt, public.v_fund, public.v_opc, public.v_candidatas, public.v_vcp, public.v_funil, public.v_livro to authenticated;
revoke all on public.v_tt, public.v_fund, public.v_opc, public.v_candidatas, public.v_vcp, public.v_funil, public.v_livro from anon;

-- =====================================================================
-- 007 — Estocástico lento de 8 períodos na triagem
--   * precos ganha %K lento, %D lento e o %K de ontem (gravados pelo script)
--   * v_tt expõe: sobrevendido, sobrecomprado e "virando para cima"
--   * só informa e filtra no portal: NÃO entra no Trend Template, na nota nem em "candidata"
-- (A) = critério do Fernando, não é regra de Minervini.
-- =====================================================================

alter table public.precos
  add column if not exists stoch_k     numeric,
  add column if not exists stoch_d     numeric,
  add column if not exists stoch_k_ant numeric;

insert into public.params (key, value, secao, ordem, fmt, descr) values
 ('Stoch_N',             8,  'Estocástico', 1, 'int', 'Períodos do estocástico lento (A: critério do Fernando). Lido pelo script — vale a partir da próxima triagem.'),
 ('Stoch_SuavK',         3,  'Estocástico', 2, 'int', 'Suavização do %K (média simples do %K rápido). Padrão do estocástico lento: 3. Lido pelo script.'),
 ('Stoch_SuavD',         3,  'Estocástico', 3, 'int', 'Suavização do %D (média simples do %K lento). Padrão: 3. Lido pelo script.'),
 ('Stoch_Sobrevendido',  20, 'Estocástico', 4, 'num', '%K lento ≤ isto = sobrevendido (A). Recalcula na hora, sem rodar o script.'),
 ('Stoch_Sobrecomprado', 80, 'Estocástico', 5, 'num', '%K lento ≥ isto = sobrecomprado (A). Só informativo.')
on conflict (key) do nothing;

-- v_tt usava pr.* (a lista de colunas é fixada na criação). Para não apagar views, as colunas de precos
-- passam a ser listadas uma a uma, na mesma ordem, e as novas vão no fim (create or replace só aceita
-- colunas novas no fim).

-- ---------------------------------------------------------------- Trend Template (igual à 002 + estocástico no fim)
create or replace view public.v_tt with (security_invoker = true) as
select
  x.ticker, x.run_id, x.nome, x.setor, x.industria, x.mcap_m, x.data,
  x.fech, x.mm50, x.mm150, x.mm200, x.mm200_22d, x.mm200_84d, x.max52, x.min52,
  x.volmed50, x.volhoje, x.adv_m, x.ret3m, x.ret6m, x.ret9m, x.ret12m,
  x.rs_bruto, x.rs_pct, x.hv20, x.atr14_pct, x.updown_vol50, x.buscado,
  x.acima_min52, x.da_max52, x.c1, x.c2, x.c3, x.c3_pref, x.c4, x.c5, x.c6, x.c7, x.c8,
  (c1 and c2 and c3 and c4 and c5 and c6 and c7)                  as tt7,      -- sem RS
  (c1 and c2 and c3 and c4 and c5 and c6 and c7 and c8)           as tt8,
  (c1::int + c2::int + c3::int + c4::int + c5::int + c6::int + c7::int + c8::int) as n_ok,
  coalesce(x.rs_pct >= public.p('RS_Alvo'), false)                as rs_alvo,
  -- estocástico (novo, no fim)
  x.stoch_k, x.stoch_d, x.stoch_k_ant, x.stoch_sobrevendido, x.stoch_sobrecomprado, x.stoch_virando
from (
  select
    pr.ticker, pr.run_id, pr.nome, pr.setor, pr.industria, pr.mcap_m, pr.data,
    pr.fech, pr.mm50, pr.mm150, pr.mm200, pr.mm200_22d, pr.mm200_84d, pr.max52, pr.min52,
    pr.volmed50, pr.volhoje, pr.adv_m, pr.ret3m, pr.ret6m, pr.ret9m, pr.ret12m,
    pr.rs_bruto, pr.rs_pct, pr.hv20, pr.atr14_pct, pr.updown_vol50, pr.buscado,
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
    coalesce(pr.rs_pct >= public.p('RS_Min'), false)               as c8,
    pr.stoch_k, pr.stoch_d, pr.stoch_k_ant,
    -- Estocástico lento (A). Sem dado → nulo ("—" no portal)
    case when pr.stoch_k is not null then pr.stoch_k <= public.p('Stoch_Sobrevendido') end  as stoch_sobrevendido,
    case when pr.stoch_k is not null then pr.stoch_k >= public.p('Stoch_Sobrecomprado') end as stoch_sobrecomprado,
    -- virando para cima: %K subiu em relação a ontem e está acima do %D
    case when pr.stoch_k is not null and pr.stoch_d is not null and pr.stoch_k_ant is not null
         then pr.stoch_k > pr.stoch_k_ant and pr.stoch_k > pr.stoch_d end                as stoch_virando
  from public.precos pr
) x;

-- ---------------------------------------------------------------- Candidatas (igual à 006 + estocástico no fim)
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
  exists (select 1 from public.radar r where r.ticker = t.ticker and r.status in ('Aguardando','Executado','Parcial')) as no_radar,
  f.turnaround_m, f.eps_acel_n, f.rec_acel_n, f.marg_n, f.f_rec_acel, f.f_surp2, f.f_est,
  t.stoch_k, t.stoch_d, t.stoch_k_ant, t.stoch_sobrevendido, t.stoch_sobrecomprado, t.stoch_virando
from public.v_tt t
left join public.v_fund f on f.ticker = t.ticker
left join public.v_opc  o on o.ticker = t.ticker
where t.tt8;

-- ---------------------------------------------------------------- Funil (igual à 006 + TT 8/8 sobrevendidas no fim)
create or replace view public.v_funil with (security_invoker = true) as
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
  (select mercado from public.scan_runs order by executed_at desc limit 1)     as mercado,
  (select count(*) from public.v_tt where tt8 and stoch_sobrevendido)          as n_tt8_sobrevendido;

grant select on public.v_tt, public.v_candidatas, public.v_funil to authenticated;
revoke all on public.v_tt, public.v_candidatas, public.v_funil from anon;

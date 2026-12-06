-- =====================================================================
-- 010 — Ações brasileiras (B3) e ETFs no universo
--   * precos ganha "mercado" ('US' | 'BR') e "tipo" ('acao' | 'etf')
--   * params do universo B3 (valores em R$) e regra de opções para a B3
--   * v_tt e v_candidatas ganham as colunas novas no FIM (create or replace, sem drop)
--   * candidata: ETF não tem fundamentos (n/a); ação B3 sem fonte de opções segue
--     sem o filtro de opções enquanto BR_ExigeOpcoes = 0
--   * RS: o script calcula o percentil por mercado, só entre ações (ETF é encaixado
--     na distribuição das ações do seu mercado, sem mexer no RS delas)
-- (A) = adaptação nossa, não é regra de Minervini.
-- =====================================================================

alter table public.precos
  add column if not exists mercado text not null default 'US',
  add column if not exists tipo    text not null default 'acao';

create index if not exists precos_mercado_idx on public.precos (mercado, tipo);

insert into public.params (key, value, secao, ordem, fmt, descr) values
 ('PrecoMin_BR',    5,    'Universo', 11, 'num', 'B3: preço mínimo da ação (R$). (A) Lido pelo script.'),
 ('ADVMin_BR_M',    20,   'Universo', 12, 'num', 'B3: volume financeiro médio de 20 dias mínimo, R$ milhões. (A) Lido pelo script.'),
 ('MCapMin_BR_M',   1000, 'Universo', 13, 'num', 'B3: market cap mínimo, R$ milhões. (A) Lido pelo script.'),
 ('BR_ExigeOpcoes', 0,    'Universo', 14, 'int', 'B3: 1 = exige o filtro de opções para ser candidata; 0 = ignora (ainda não há fonte gratuita de opções da B3; conferir no Profit). (A)'),
 ('ETF_Incluir',    1,    'Universo', 15, 'int', '1 = ETFs (EUA e B3) entram no universo; 0 = só ações. Alavancados e inversos ficam de fora. (A) Lido pelo script.'),
 ('BR_Tendencia',   1,    'Universo', 16, 'int', 'B3: 1 = tendência pelo T-long (regra 1b); 0 = Trend Template 8/8 como nos EUA. (A)'),
 ('BR_AcimaMin52s', 0.15, 'Universo', 17, 'pct', 'B3 T-long: mínimo acima da mínima de 52 semanas (regra 1b). (A)'),
 ('BR_AbaixoMax52s',0.30, 'Universo', 18, 'pct', 'B3 T-long: máximo abaixo da máxima de 52 semanas (regra 1b). (A)'),
 ('BR_RSMin',       50,   'Universo', 19, 'int', 'B3 T-long: RS mínimo (percentil entre as ações da B3; metade superior = 50). (A)')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- Trend Template (igual à 007 + mercado/tipo no fim)
create or replace view public.v_tt with (security_invoker = true) as
select
  x.ticker, x.run_id, x.nome, x.setor, x.industria, x.mcap_m, x.data,
  x.fech, x.mm50, x.mm150, x.mm200, x.mm200_22d, x.mm200_84d, x.max52, x.min52,
  x.volmed50, x.volhoje, x.adv_m, x.ret3m, x.ret6m, x.ret9m, x.ret12m,
  x.rs_bruto, x.rs_pct, x.hv20, x.atr14_pct, x.updown_vol50, x.buscado,
  x.acima_min52, x.da_max52, x.c1, x.c2, x.c3, x.c3_pref, x.c4, x.c5, x.c6, x.c7, x.c8,
  (c1 and c2 and c3 and c4 and c5 and c6 and c7)                  as tt7,
  (c1 and c2 and c3 and c4 and c5 and c6 and c7 and c8)           as tt8,
  (c1::int + c2::int + c3::int + c4::int + c5::int + c6::int + c7::int + c8::int) as n_ok,
  coalesce(x.rs_pct >= public.p('RS_Alvo'), false)                as rs_alvo,
  x.stoch_k, x.stoch_d, x.stoch_k_ant, x.stoch_sobrevendido, x.stoch_sobrecomprado, x.stoch_virando,
  -- 010 (no fim)
  x.mercado, x.tipo, x.tlong,
  -- tendência que vale para o funil: B3 com BR_Tendencia = 1 usa o T-long; o resto, o TT 8/8
  case when x.mercado = 'BR' and coalesce(public.p('BR_Tendencia'), 0) = 1 then x.tlong
       else (c1 and c2 and c3 and c4 and c5 and c6 and c7 and c8) end as tend_ok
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
    case when pr.stoch_k is not null then pr.stoch_k <= public.p('Stoch_Sobrevendido') end  as stoch_sobrevendido,
    case when pr.stoch_k is not null then pr.stoch_k >= public.p('Stoch_Sobrecomprado') end as stoch_sobrecomprado,
    case when pr.stoch_k is not null and pr.stoch_d is not null and pr.stoch_k_ant is not null
         then pr.stoch_k > pr.stoch_k_ant and pr.stoch_k > pr.stoch_d end                as stoch_virando,
    pr.mercado, pr.tipo,
    -- T-long (regra 1b, A): preço > MM50 > MM200; MM200 não caindo; acima da mín. 52s; perto da máx. 52s; RS B3
    coalesce(pr.fech > pr.mm50 and pr.mm50 > pr.mm200 and pr.mm200 >= pr.mm200_22d
             and pr.fech >= pr.min52 * (1 + public.p('BR_AcimaMin52s'))
             and pr.fech >= pr.max52 * (1 - public.p('BR_AbaixoMax52s'))
             and pr.rs_pct >= public.p('BR_RSMin'), false)          as tlong
  from public.precos pr
) x;

-- ---------------------------------------------------------------- Candidatas (igual à 007 + B3/ETF)
-- Lista quem passa na tendência do seu mercado (tend_ok): TT 8/8, ou T-long na B3 com BR_Tendencia = 1
-- fund_na: ETF não tem fundamentos → o filtro de fundamentos não se aplica (A)
-- opc_na : ação/ETF da B3 sem fonte de opções → filtro de opções não se aplica enquanto BR_ExigeOpcoes = 0 (A)
create or replace view public.v_candidatas with (security_invoker = true) as
select
  t.ticker, t.nome, t.setor, t.industria, t.mcap_m, t.fech, t.rs_pct, t.rs_alvo,
  t.acima_min52, t.da_max52, t.c3_pref, t.hv20, t.adv_m, t.volhoje, t.volmed50,
  f.nota, f.nota_ok, f.epsg_q0, f.epsg_q1, f.recg_q0, f.codigo33, f.turnaround,
  f.prox_balanco, f.dias_balanco, f.alerta_balanco, f.pe_trailing,
  o.vencimento, o.dte, o.itm_strike, o.itm_delta, o.itm_mid, o.itm_spread_pct, o.itm_oi,
  o.itm_gamma, o.itm_theta_dia, o.atm_iv, o.iv_hv, o.iv_rank, o.iv_alta, o.opc_ok,
  case when t.mercado = 'BR' and o.ticker is null then 'Opções B3: conferir no Profit' else o.veiculo end as veiculo,
  (t.tend_ok
   and (coalesce(f.nota_ok, false) or t.tipo = 'etf')
   and (coalesce(o.opc_ok, false) or (t.mercado = 'BR' and o.ticker is null and coalesce(public.p('BR_ExigeOpcoes'), 0) = 0))
  ) as candidata,
  (select v.setup from public.vcp v where v.ticker = t.ticker order by v.data desc, v.id desc limit 1) as setup_vcp,
  exists (select 1 from public.radar r where r.ticker = t.ticker and r.status in ('Aguardando','Executado','Parcial')) as no_radar,
  f.turnaround_m, f.eps_acel_n, f.rec_acel_n, f.marg_n, f.f_rec_acel, f.f_surp2, f.f_est,
  t.stoch_k, t.stoch_d, t.stoch_k_ant, t.stoch_sobrevendido, t.stoch_sobrecomprado, t.stoch_virando,
  -- 010 (no fim)
  t.mercado, t.tipo,
  (t.tipo = 'etf')                          as fund_na,
  (t.mercado = 'BR' and o.ticker is null)   as opc_na,
  t.tt8, t.tlong
from public.v_tt t
left join public.v_fund f on f.ticker = t.ticker
left join public.v_opc  o on o.ticker = t.ticker
where t.tend_ok;

-- ---------------------------------------------------------------- Funil (igual à 007 + contagens por mercado/tipo no fim)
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
  (select count(*) from public.v_tt where tt8 and stoch_sobrevendido)          as n_tt8_sobrevendido,
  (select count(*) from public.precos where mercado = 'US' and tipo = 'acao')  as n_us_acoes,
  (select count(*) from public.precos where mercado = 'BR' and tipo = 'acao')  as n_br_acoes,
  (select count(*) from public.precos where tipo = 'etf')                      as n_etfs,
  (select count(*) from public.v_tt where tt8 and mercado = 'BR')              as n_br_tt8,
  (select count(*) from public.v_tt where tt8 and tipo = 'etf')                as n_etf_tt8,
  (select count(*) from public.v_tt where tlong and mercado = 'BR')            as n_br_tlong,
  (select count(*) from public.v_tt where tend_ok)                             as n_tend_ok;

grant select on public.v_tt, public.v_candidatas, public.v_funil to authenticated;
revoke all on public.v_tt, public.v_candidatas, public.v_funil from anon;

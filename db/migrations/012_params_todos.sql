-- 012 · Liga/desliga em TODOS os parâmetros (pedido do Fernando, 06/12). Só acrescenta/recria; não apaga nada.
-- Os parâmetros de cálculo que ficaram sem botão na 011 ganham um valor neutro (= o que "desligado" significa):
--   TT_MM200_DiasMin / TT_MM200_DiasPref → 0: critério 3 (MM200 subindo) e a preferência de 4 meses deixam de ser exigidos
--   Stoch_N / Stoch_SuavK / Stoch_SuavD  → 0: o script não calcula o estocástico ("—" nas telas)
--   Opt_DeltaAlvo → 0,50: call no dinheiro em vez de ITM · TaxaLivreRisco → 0: Black-Scholes sem juros
--   R_pct / R_max → 0: sem tamanho de trade (mostra 0) · Pivot_Max → sem limite de zona de compra
--   Cod33_N → 0: Código 33 não é exigido (todos com dados passam) · VCP_Tol / VCP_UltMax / Base_ProfMax → sem limite
update public.params p set neutro = v.n from (values
  ('TT_MM200_DiasMin', 0), ('TT_MM200_DiasPref', 0),
  ('Stoch_N', 0), ('Stoch_SuavK', 0), ('Stoch_SuavD', 0),
  ('Opt_DeltaAlvo', 0.5), ('TaxaLivreRisco', 0),
  ('R_pct', 0), ('R_max', 0), ('Pivot_Max', 1000),
  ('Cod33_N', 0), ('VCP_Tol', 1000), ('VCP_UltMax', 1000), ('Base_ProfMax', 1000)
) as v(k, n)
where p.key = v.k and p.neutro is null;

-- v_tt igual à 010, com C3, C3+ e o T-long respeitando o desligado da MM200 (o script grava a MM200 de N dias atrás;
-- com o parâmetro desligado a view para de comparar). Mesmas colunas, mesma ordem.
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
    coalesce(public.p('TT_MM200_DiasMin') <= 0 or pr.mm200 > pr.mm200_22d, false)  as c3,       -- desligado (0) = não exige
    coalesce(public.p('TT_MM200_DiasPref') <= 0 or pr.mm200 > pr.mm200_84d, false) as c3_pref,  -- desligado (0) = não exige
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
    coalesce(pr.fech > pr.mm50 and pr.mm50 > pr.mm200 and (public.p('TT_MM200_DiasMin') <= 0 or pr.mm200 >= pr.mm200_22d)
             and pr.fech >= pr.min52 * (1 + public.p('BR_AcimaMin52s'))
             and pr.fech >= pr.max52 * (1 - public.p('BR_AbaixoMax52s'))
             and pr.rs_pct >= public.p('BR_RSMin'), false)          as tlong
  from public.precos pr
) x;


grant select on public.v_tt to authenticated;
revoke all on public.v_tt from anon;

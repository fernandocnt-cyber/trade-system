-- n_universo passa a vir da execução registrada (scan_runs), não da contagem de linhas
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
  (select mercado from public.scan_runs order by executed_at desc limit 1)     as mercado;

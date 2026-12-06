-- 014 · Opções fora do sistema (pedido do Fernando, 06/12): o funil deixa de exigir opções líquidas e o script deixa
-- de buscar cadeias de opções. Nada é apagado: a tabela opcoes, v_opc e os parâmetros ficam no banco (escondidos no portal).
-- Opcoes_Usar = 0 → candidata = tendência + fundamentos. Para voltar, pôr 1 (ou ligar a seção de novo no portal).
insert into public.params (key, value, secao, ordem, fmt, descr, neutro) values
 ('Opcoes_Usar', 0, 'Opções', 0, 'int', '1 = o script busca opções e o funil exige opções líquidas; 0 = opções fora do sistema. (A)', 0)
on conflict (key) do nothing;

-- v_candidatas igual à 010, com o filtro de opções condicionado a Opcoes_Usar. Mesmas colunas, mesma ordem.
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
   and (coalesce(public.p('Opcoes_Usar'), 0) <= 0 or coalesce(o.opc_ok, false)
        or (t.mercado = 'BR' and o.ticker is null and coalesce(public.p('BR_ExigeOpcoes'), 0) = 0))
  ) as candidata,
  (select v.setup from public.vcp v where v.ticker = t.ticker order by v.data desc, v.id desc limit 1) as setup_vcp,
  exists (select 1 from public.radar r where r.ticker = t.ticker and r.status in ('Aguardando','Executado','Parcial')) as no_radar,
  f.turnaround_m, f.eps_acel_n, f.rec_acel_n, f.marg_n, f.f_rec_acel, f.f_surp2, f.f_est,
  t.stoch_k, t.stoch_d, t.stoch_k_ant, t.stoch_sobrevendido, t.stoch_sobrecomprado, t.stoch_virando,
  t.mercado, t.tipo,
  (t.tipo = 'etf')                          as fund_na,
  (t.mercado = 'BR' and o.ticker is null)   as opc_na,
  t.tt8, t.tlong
from public.v_tt t
left join public.v_fund f on f.ticker = t.ticker
left join public.v_opc  o on o.ticker = t.ticker
where t.tend_ok;

grant select on public.v_candidatas to authenticated;
revoke all on public.v_candidatas from anon;

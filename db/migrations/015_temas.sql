-- 015 · Temas (subsetores) e performance relativa (pedido do Fernando, 08/12). Tudo (A): só exibição, não muda o funil.
-- Só cria; não apaga nada.
--   * temas / tema_membros: temas curados (ex.: Cibersegurança), editáveis no portal (incluir/tirar ticker, criar tema).
--   * Grupos automáticos: indústria da Nasdaq (EUA) e setor (B3), direto de precos.
--   * Performance relativa: retorno da ação ÷ retorno do mercado (SPY nos EUA, BOVA11 na B3) e ÷ mediana do grupo.
--   * ret1s (5 pregões) e ret1m (21 pregões): colunas novas em precos, gravadas pelo script a partir desta versão.

alter table public.precos
  add column if not exists ret1s numeric,
  add column if not exists ret1m numeric;

create table if not exists public.temas (
  id        bigint generated always as identity primary key,
  nome      text not null unique,
  descr     text,
  mercado   text not null default 'US',   -- 'US' | 'BR': define o mercado de referência (SPY ou BOVA11)
  etf       text,                         -- ETF do tema, só para comparação (opcional)
  ordem     int not null default 100,
  criado_em timestamptz not null default now()
);
create table if not exists public.tema_membros (
  tema_id   bigint not null references public.temas(id) on delete cascade,
  ticker    text not null,
  incluida_em timestamptz not null default now(),
  primary key (tema_id, ticker)
);
do $$
declare t text;
begin
  foreach t in array array['temas', 'tema_membros'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'owner_all') then
      execute format('create policy owner_all on public.%I for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()))', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- temas iniciais (curadoria nossa, A)
insert into public.temas (nome, descr, mercado, etf, ordem) values
 ('Cibersegurança',              'Segurança de redes, endpoints, identidade e nuvem', 'US', 'CIBR', 10),
 ('Semicondutores',              'Chips e equipamentos para fabricar chips', 'US', 'SMH', 20),
 ('Infraestrutura de IA',        'Data centers, rede, servidores, refrigeração e energia para IA', 'US', null, 30),
 ('Software em nuvem',           'SaaS e plataformas de dados', 'US', 'IGV', 40),
 ('Energia nuclear e urânio',    'Geradoras nucleares, reatores modulares e urânio', 'US', 'URA', 50),
 ('Geração de energia',          'Geradoras independentes e equipamentos de rede elétrica', 'US', null, 60),
 ('Defesa e aeroespacial',       'Defesa, aviões e drones', 'US', 'ITA', 70),
 ('Espaço',                      'Lançadores, satélites e comunicação via satélite', 'US', null, 80),
 ('Computação quântica',         'Empresas focadas em computação quântica', 'US', null, 90),
 ('Cripto e bitcoin',            'Corretoras, tesouraria em bitcoin e mineradoras', 'US', null, 100),
 ('Fintech e pagamentos',        'Pagamentos, bancos digitais e crédito por app', 'US', null, 110),
 ('Obesidade (GLP-1)',           'Remédios para obesidade e diabetes', 'US', null, 120),
 ('Energia solar',               'Painéis, inversores e rastreadores solares', 'US', 'TAN', 130),
 ('Ouro e prata',                'Mineradoras e royalties de ouro e prata', 'US', 'GDX', 140),
 ('B3 · Bancos',                 'Bancos e financeiras da B3', 'BR', null, 200),
 ('B3 · Elétricas',              'Geração, transmissão e distribuição de energia', 'BR', null, 210),
 ('B3 · Petróleo e combustíveis','Petroleiras e distribuidoras', 'BR', null, 220),
 ('B3 · Construção civil',       'Incorporadoras', 'BR', null, 230),
 ('B3 · Mineração e siderurgia', 'Minério de ferro e aço', 'BR', null, 240),
 ('B3 · Varejo',                 'Varejo e consumo', 'BR', null, 250)
on conflict (nome) do nothing;

insert into public.tema_membros (tema_id, ticker)
select t.id, x.ticker
from (values
 ('Cibersegurança', 'CRWD,PANW,FTNT,ZS,S,OKTA,CYBR,NET,CHKP,QLYS,TENB,RPD,VRNS,GEN,AKAM,RBRK,SAIL,CVLT,FFIV,OSPN,ATEN'),
 ('Semicondutores', 'NVDA,AMD,AVGO,TSM,MU,INTC,QCOM,TXN,ADI,MRVL,LRCX,AMAT,KLAC,ASML,NXPI,MCHP,ON,MPWR,ARM,SWKS,QRVO,TER,ENTG,SNPS,CDNS'),
 ('Infraestrutura de IA', 'NVDA,AVGO,ANET,VRT,SMCI,DELL,CRDO,ALAB,CLS,COHR,LITE,PSTG,ORCL,CRWV,NBIS,MU,ETN'),
 ('Software em nuvem', 'SNOW,DDOG,MDB,CRM,NOW,WDAY,HUBS,TEAM,ZM,DOCU,TWLO,SHOP,ADBE,INTU,PLTR,APP,CFLT,ESTC,GTLB,PATH,U,NET,ZS'),
 ('Energia nuclear e urânio', 'CCJ,CEG,VST,OKLO,SMR,LEU,BWXT,UEC,NXE,TLN,UUUU,DNN'),
 ('Geração de energia', 'VST,CEG,TLN,NRG,GEV,ETN,VRT,PWR,BE'),
 ('Defesa e aeroespacial', 'LMT,RTX,NOC,GD,LHX,HII,BA,TDG,HEI,AXON,KTOS,AVAV,LDOS,BAH'),
 ('Espaço', 'RKLB,ASTS,LUNR,PL,IRDM,SATS,FLY'),
 ('Computação quântica', 'IONQ,RGTI,QBTS,QUBT'),
 ('Cripto e bitcoin', 'COIN,MSTR,MARA,RIOT,CLSK,HUT,HOOD,IREN,CIFR,GLXY,BTDR'),
 ('Fintech e pagamentos', 'PYPL,XYZ,SOFI,AFRM,UPST,NU,TOST,FOUR,V,MA,HOOD,CPAY,FI,GPN'),
 ('Obesidade (GLP-1)', 'LLY,NVO,VKTX,AMGN,MDGL'),
 ('Energia solar', 'FSLR,ENPH,SEDG,RUN,NXT,ARRY,SHLS'),
 ('Ouro e prata', 'NEM,AEM,B,GOLD,KGC,AU,WPM,FNV,AGI,PAAS,HL,CDE,RGLD'),
 ('B3 · Bancos', 'ITUB4,BBDC4,BBAS3,SANB11,BPAC11,ABCB4,BRSR6,ITSA4'),
 ('B3 · Elétricas', 'AXIA3,CPFE3,EQTL3,CMIG4,EGIE3,ENEV3,CPLE3,ISAE4,TAEE11,AURE3,ALUP11,NEOE3'),
 ('B3 · Petróleo e combustíveis', 'PETR4,PRIO3,BRAV3,RECV3,VBBR3,UGPA3,CSAN3'),
 ('B3 · Construção civil', 'CYRE3,CURY3,DIRR3,EZTC3,MRVE3,TEND3,JHSF3,MDNE3,PLPL3'),
 ('B3 · Mineração e siderurgia', 'VALE3,GGBR4,GOAU4,CBAV3,CSNA3,USIM5,CMIN3'),
 ('B3 · Varejo', 'MGLU3,LREN3,ASAI3,CEAB3,AZZA3,RADL3,VIVA3,PETZ3,SMFT3')
) v(nome, lista)
join public.temas t on t.nome = v.nome
cross join lateral unnest(string_to_array(v.lista, ',')) as x(ticker)
on conflict do nothing;

-- ---------------------------------------------------------------- grupos: temas curados + indústrias automáticas
create or replace view public.v_grupo_membros with (security_invoker = true) as
select 'tema'::text as fonte, 't' || t.id::text as grupo, t.nome, t.mercado, t.etf, t.ordem, m.ticker
from public.tema_membros m join public.temas t on t.id = m.tema_id
union all
select 'industria', 'i:' || p.mercado || ':' || case when p.mercado = 'BR' then p.setor else p.industria end,
       case when p.mercado = 'BR' then p.setor else p.industria end, p.mercado, null, 1000, p.ticker
from public.precos p
where p.tipo = 'acao' and coalesce(case when p.mercado = 'BR' then p.setor else p.industria end, '') <> '';

-- Ações de cada grupo, com retornos, relativos ao mercado e notas.
create or replace view public.v_grupo_acoes with (security_invoker = true) as
with bench as (
  select mercado, ret1s, ret1m, ret3m, ret6m, ret12m
  from (select case ticker when 'SPY' then 'US' else 'BR' end as mercado, ret1s, ret1m, ret3m, ret6m, ret12m
        from public.precos where ticker in ('SPY', 'BOVA11') and (ticker = 'SPY' or mercado = 'BR')) b
),
base as (
  select g.fonte, g.grupo, g.nome as grupo_nome, g.mercado as grupo_mercado, g.etf as grupo_etf,
         v.ticker, v.nome, v.setor, v.industria, v.mercado, v.tipo, v.mcap_m, v.fech, v.mm50, v.rs_pct, v.rs_alvo, v.da_max52,
         p.ret1s, p.ret1m, v.ret3m, v.ret6m, v.ret12m,
         v.c1, v.c2, v.c3, v.c3_pref, v.c4, v.c5, v.c6, v.c7, v.c8, v.tt8, v.tend_ok,
         (v.c1::int + v.c2::int + v.c3::int + v.c4::int + v.c5::int + v.c6::int + v.c7::int + v.c8::int
          + v.c3_pref::int + v.rs_alvo::int) as nota_tec,
         f.nota, f.nota_ok,
         v.stoch_k, v.stoch_d, v.stoch_sobrevendido, v.stoch_virando
  from public.v_grupo_membros g
  join public.v_tt v on v.ticker = g.ticker
  join public.precos p on p.ticker = g.ticker
  left join public.v_fund f on f.ticker = g.ticker
),
med as (  -- mediana do grupo (só ações)
  select grupo,
    percentile_cont(0.5) within group (order by ret1s)  as m1s,
    percentile_cont(0.5) within group (order by ret1m)  as m1m,
    percentile_cont(0.5) within group (order by ret3m)  as m3m,
    percentile_cont(0.5) within group (order by ret6m)  as m6m,
    percentile_cont(0.5) within group (order by ret12m) as m12m
  from base where tipo = 'acao' group by grupo
)
select b.*,
  (1 + b.ret1s)  / nullif(1 + k.ret1s, 0)  - 1 as rm1s,
  (1 + b.ret1m)  / nullif(1 + k.ret1m, 0)  - 1 as rm1m,
  (1 + b.ret3m)  / nullif(1 + k.ret3m, 0)  - 1 as rm3m,
  (1 + b.ret6m)  / nullif(1 + k.ret6m, 0)  - 1 as rm6m,
  (1 + b.ret12m) / nullif(1 + k.ret12m, 0) - 1 as rm12m,
  (1 + b.ret1s)  / nullif(1 + m.m1s, 0)  - 1 as rg1s,
  (1 + b.ret1m)  / nullif(1 + m.m1m, 0)  - 1 as rg1m,
  (1 + b.ret3m)  / nullif(1 + m.m3m, 0)  - 1 as rg3m,
  (1 + b.ret6m)  / nullif(1 + m.m6m, 0)  - 1 as rg6m,
  (1 + b.ret12m) / nullif(1 + m.m12m, 0) - 1 as rg12m
from base b
left join bench k on k.mercado = b.mercado
left join med m on m.grupo = b.grupo;

-- Resumo por grupo: mediana dos retornos das ações, relativo ao mercado, notas médias.
create or replace view public.v_grupos with (security_invoker = true) as
with a as (select * from public.v_grupo_acoes where tipo = 'acao'),
bench as (
  select case ticker when 'SPY' then 'US' else 'BR' end as mercado, ret1s, ret1m, ret3m, ret6m, ret12m
  from public.precos where ticker in ('SPY', 'BOVA11') and (ticker = 'SPY' or mercado = 'BR')
),
g as (
  select fonte, grupo, grupo_nome as nome, grupo_mercado as mercado, max(grupo_etf) as etf,
    count(*) as n,
    count(*) filter (where tend_ok) as n_tend,
    count(*) filter (where stoch_sobrevendido and tend_ok) as n_recuo,
    percentile_cont(0.5) within group (order by ret1s)  as ret1s,
    percentile_cont(0.5) within group (order by ret1m)  as ret1m,
    percentile_cont(0.5) within group (order by ret3m)  as ret3m,
    percentile_cont(0.5) within group (order by ret6m)  as ret6m,
    percentile_cont(0.5) within group (order by ret12m) as ret12m,
    percentile_cont(0.5) within group (order by rs_pct) as rs_med,
    avg(nota_tec) as nota_tec,
    avg(nota) as nota_fund, count(nota) as n_fund
  from a group by fonte, grupo, grupo_nome, grupo_mercado
)
select g.*,
  (1 + g.ret1s)  / nullif(1 + k.ret1s, 0)  - 1 as rm1s,
  (1 + g.ret1m)  / nullif(1 + k.ret1m, 0)  - 1 as rm1m,
  (1 + g.ret3m)  / nullif(1 + k.ret3m, 0)  - 1 as rm3m,
  (1 + g.ret6m)  / nullif(1 + k.ret6m, 0)  - 1 as rm6m,
  (1 + g.ret12m) / nullif(1 + k.ret12m, 0) - 1 as rm12m,
  (1 + e.ret3m)  / nullif(1 + k.ret3m, 0)  - 1 as etf_rm3m,
  (select t.ordem from public.temas t where 't' || t.id::text = g.grupo) as ordem
from g
left join bench k on k.mercado = g.mercado
left join public.precos e on e.ticker = g.etf;

grant select on public.v_grupo_membros, public.v_grupo_acoes, public.v_grupos to authenticated;
revoke all on public.v_grupo_membros, public.v_grupo_acoes, public.v_grupos from anon;

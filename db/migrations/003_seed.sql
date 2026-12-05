-- Carga inicial de parâmetros, fases, tiers e livro EUA
-- ---------------------------------------------------------------- carga inicial
insert into public.params (key, value, secao, ordem, fmt, descr) values
 ('PrecoMin',            10,    'Universo', 1, 'num', 'Preço mínimo da ação (US$). (A)'),
 ('ADVMin_M',            20,    'Universo', 2, 'num', 'Volume financeiro médio de 20 dias mínimo, US$ milhões. (A)'),
 ('MCapMin_M',           300,   'Universo', 3, 'num', 'Market cap mínimo, US$ milhões. Small caps entram: superperformers costumam ser small/mid caps (M).'),
 ('TT_MM200_DiasMin',    22,    'Trend Template', 1, 'int', 'Critério 3: MM200 subindo há ≥ N pregões (≥ 1 mês) (M). Lido pelo script.'),
 ('TT_MM200_DiasPref',   84,    'Trend Template', 2, 'int', 'Preferência: MM200 subindo há ≥ 4 meses (M). Lido pelo script.'),
 ('TT_AcimaMin52s',      0.30,  'Trend Template', 3, 'pct', 'Critério 6: preço ≥ 30% acima da mínima de 52 semanas (M).'),
 ('TT_AbaixoMax52s',     0.25,  'Trend Template', 4, 'pct', 'Critério 7: preço a no máx. 25% da máxima de 52 semanas (M).'),
 ('RS_Min',              90,    'Trend Template', 5, 'int', 'Critério 8: RS percentil mínimo. Minervini: 70; seu critério: top 10% (A).'),
 ('RS_Alvo',             97,    'Trend Template', 6, 'int', 'RS alvo: top 2–3% (A).'),
 ('RS_MinBusca',         80,    'Trend Template', 7, 'int', 'O script busca fundamentos e opções para TT 8/8 com RS ≥ este valor (margem para afrouxar RS_Min sem rodar de novo).'),
 ('MaxBusca',            400,   'Trend Template', 8, 'int', 'Máximo de ações com busca de fundamentos/opções por execução.'),
 ('EPS_CrescMin',        0.25,  'Fundamentos', 1, 'pct', 'Crescimento de EPS a/a mínimo (M: 20–25%; superperformers 30–40%+).'),
 ('Rec_CrescMin',        0.20,  'Fundamentos', 2, 'pct', 'Crescimento de receita a/a mínimo (M: 20–25% ou acelerando).'),
 ('W_EPS0',              2,     'Fundamentos', 3, 'num', 'Peso: EPS do último trimestre ≥ mínimo (ou turnaround).'),
 ('W_EPS1',              1,     'Fundamentos', 4, 'num', 'Peso: EPS do trimestre anterior ≥ mínimo.'),
 ('W_Acel',              2,     'Fundamentos', 5, 'num', 'Peso: aceleração (crescimento Q0 > Q-1).'),
 ('W_Rec',               2,     'Fundamentos', 6, 'num', 'Peso: receita ≥ mínimo.'),
 ('W_Marg',              1,     'Fundamentos', 7, 'num', 'Peso: margem líquida subindo a/a.'),
 ('W_Surp',              1,     'Fundamentos', 8, 'num', 'Peso: surpresa de lucro positiva no último balanço.'),
 ('W_Est',               1,     'Fundamentos', 9, 'num', 'Peso: estimativa do ano revisada para cima em 30 dias (dado do Yahoo, às vezes ausente).'),
 ('Fund_NotaMin',        6,     'Fundamentos', 10, 'num', 'Nota mínima (0–10) para ser candidata (A). Power play dispensa fundamentos (M).'),
 ('Fund_DiasBalancoAlerta', 10, 'Fundamentos', 11, 'int', 'Alerta se o balanço cai em ≤ N dias (regra B1).'),
 ('Opt_DTEMin',          60,    'Opções', 1, 'int', 'Dias até o vencimento: mínimo (O3).'),
 ('Opt_DTEMax',          120,   'Opções', 2, 'int', 'Dias até o vencimento: máximo (O3).'),
 ('Opt_DeltaAlvo',       0.70,  'Opções', 3, 'num', 'Delta alvo da call ITM (O2: 0,60–0,80).'),
 ('Opt_SpreadMax',       0.05,  'Opções', 4, 'pct', 'Spread bid-ask máximo / mid no strike ITM (O5).'),
 ('Opt_OIMin',           300,   'Opções', 5, 'int', 'Open interest mínimo no strike ITM (A).'),
 ('Opt_OIVencMin',       2000,  'Opções', 6, 'int', 'Open interest mínimo somado nas calls do vencimento (A).'),
 ('IV_HV_Alerta',        1.30,  'Opções', 7, 'num', 'IV/HV20 ≥ isto = IV alta → delta ≥ 0,75, trava ou ficar de fora (O2).'),
 ('IVRank_Alerta',       0.67,  'Opções', 8, 'pct', 'IV rank (12 meses) ≥ isto = IV alta. Só vale com ≥ 20 dias de histórico gravado.'),
 ('TaxaLivreRisco',      0.04,  'Opções', 9, 'pct', 'Taxa livre de risco anual (Black-Scholes). Lida pelo script.'),
 ('R_pct',               0.0125,'Sizing', 1, 'pct', 'R = 1,25% do livro (média de Minervini; teto 2,5%).'),
 ('R_max',               0.025, 'Sizing', 2, 'pct', 'Risco máximo por trade (fase 4) (M).'),
 ('Prem_PosMax',         0.05,  'Sizing', 3, 'pct', 'Prêmio máximo por posição, % do livro — pior caso de gap (A).'),
 ('Prem_PosMax_D',       0.025, 'Sizing', 4, 'pct', 'Prêmio máximo por posição em tier D (A).'),
 ('Pos_Unica_Max',       0.25,  'Sizing', 5, 'pct', 'Notional × delta máximo numa única ação (M: posições ótimas 20–25%).'),
 ('Stop_Max',            0.07,  'Sizing', 6, 'pct', 'Stop inicial máximo na ação (D2). Teto absoluto de Minervini: 10%.'),
 ('Pivot_Max',           0.03,  'Sizing', 7, 'pct', 'Zona de compra: até N% acima do pivot (S6) (A).'),
 ('Vol_Rompimento',      1.40,  'Sizing', 8, 'num', 'Volume no rompimento ≥ N × média de 50 dias (número de terceiros, não de Minervini).'),
 ('Lim_Dia',             0.02,  'Limites', 1, 'pct', 'Perda máxima no dia → encerra o dia (A).'),
 ('Lim_Semana',          0.04,  'Limites', 2, 'pct', 'Perda máxima na semana → semana seguinte só fase 1 (A).'),
 ('Lim_Mes',             0.08,  'Limites', 3, 'pct', 'Perda máxima no mês → sem novas entradas até o fim do mês (A).'),
 ('DD1',                 0.10,  'Limites', 4, 'pct', 'Drawdown do pico: desce uma fase + revisão de 20 trades.'),
 ('DD2',                 0.20,  'Limites', 5, 'pct', 'Drawdown: volta à fase 1 + revisão completa.'),
 ('DD3',                 0.30,  'Limites', 6, 'pct', 'Drawdown: para 30 dias, só papel.'),
 ('DD4',                 0.50,  'Limites', 7, 'pct', 'Linha de ruína do livro: encerra.'),
 ('VCP_Tol',             0.65,  'VCP', 1, 'num', 'Cada contração ≤ N × a anterior (M: "em torno de metade, com margem").'),
 ('VCP_UltMax',          0.10,  'VCP', 2, 'pct', 'Última contração ≤ 10% (M).'),
 ('Base_ProfMax',        0.35,  'VCP', 3, 'pct', 'Profundidade máxima da base em bull market (M: 10–35%; até 50% em bear).'),
 ('Mkt_PctTT_Bom',       0.15,  'Mercado', 1, 'pct', '% do universo no TT acima disto = ambiente construtivo (A).'),
 ('Mkt_PctTT_Ruim',      0.08,  'Mercado', 2, 'pct', '% abaixo disto com índice < MM50 = defensivo (A).')
on conflict (key) do nothing;

insert into public.fases (fase, nome, fator, pos_max, expo_max, prem_max, gatilho) values
 (0, 'Defesa',      0,    1, 0.10, 0.025, '3 stops seguidos, limite mensal batido, ou índice < MM50 com líderes quebrando. Só papel ou 1 piloto de ¼ R.'),
 (1, 'Sondagem',    0.25, 3, 0.25, 0.05,  'Início; ou saída da fase 0 com setups válidos.'),
 (2, 'Confirmação', 0.5,  4, 0.50, 0.10,  '2 trades seguidos com lucro na fase 1 (ou 3 dos últimos 4).'),
 (3, 'Ataque',      1,    5, 0.75, 0.15,  '2 seguidos com lucro na fase 2 e livro acima do pico anterior.'),
 (4, 'Pressão',     2,    6, 1.00, 0.20,  'Lucro no trimestre ≥ 3 R e acerto ≥ 50% nos últimos 20. Sem alavancagem.')
on conflict (fase) do nothing;

insert into public.tiers (tier, fator, descr) values
 ('A', 1.00, 'SEPA completo: TT 8/8 + RS + fundamentos + base válida + pivot'),
 ('B', 0.75, 'Tendência confirmada + setup técnico com pivot e stop (fundamentos abaixo do mínimo)'),
 ('C', 0.50, 'Fonte diversa (F1–F4) a favor da tendência'),
 ('D', 0.25, 'Fonte diversa contra a tendência — prêmio ≤ Prem_PosMax_D')
on conflict (tier) do nothing;

insert into public.livro (id, moeda, capital, capital_inicial, pico, fase)
values ('EUA', 'USD', 36000, 36000, 36000, 1)
on conflict (id) do nothing;

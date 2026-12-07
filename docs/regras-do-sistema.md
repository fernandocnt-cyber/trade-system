# Regras do sistema (versão aprovada)

Legenda: **(M)** regra de Minervini · **(T)** interpretação de terceiros · **(A)** adaptação nossa.
Parâmetros numéricos editáveis ficam na tabela `params` (tela Parâmetros do portal); os valores abaixo são os iniciais.

## 0. Capital (C)

- **C1 Três livros, três contabilidades.** Segura (R$ 500 mil, renda fixa), Trading BR (R$ 300 mil), Trading EUA
  (R$ 200 mil ≈ US$ 36 mil, medido em dólar). Fases, R, disjuntores e estatísticas são por livro, cada um sobre o próprio pico. (A)
- **C2 Válvula de uma via.** A Segura nunca repõe perda de trading. Livro que bate a linha de ruína fecha. (A)
- **C3 Sweep ao dobrar.** Livro que fecha o mês ≥ 2× a base vigente transfere 1/3 do total para a Segura, líquido de IR.
  Nova base = valor pós-sweep; o pico é redefinido. Não vende posição para fazer sweep. (A, ideia do Fernando)
- **C4 R por livro** = 1,25% do livro (média de Minervini; teto 2,5%) (M), recalculado no fechamento do mês.
- **C5 Realocação BR↔EUA** trimestral: expectância dos últimos 20–30 trades + ambiente de mercado do país. Só sai capital
  acima da base; nunca entra em livro com drawdown > 20%; no máximo 25% do livro menor por trimestre. (A)
- **C6 Granularidade.** Com o livro EUA, 1 R ≈ US$ 450: call ITM de ação cara pode não caber em 1 contrato → trava de
  débito ou ação mais barata. (A)

## 1. Seleção — EUA (S)

- **S1** Trend Template 8/8 na ação-mãe (M): preço > MM150 e MM200; MM150 > MM200; MM200 subindo ≥ 22 pregões
  (preferência ≥ 4 meses); MM50 > MM150 > MM200; preço > MM50; ≥ 30% acima da mínima de 52 s; ≤ 25% abaixo da máxima de 52 s.
- **S2** RS: mínimo 90, alvo 97 (A — Minervini pede ≥ 70, preferência 80–90). RS = percentil de 2×ret3m + ret6m + ret9m + ret12m
  dentro do universo filtrado (não é o RS Rating da IBD). Bônus: linha de RS em nova máxima antes do preço (M).
- **S3** Fundamentos (SEPA) como nota 0–10, mínimo 6 (A): EPS a/a ≥ 25% (peso 2) e no trimestre anterior (1), aceleração (2),
  receita ≥ 20% (2), margem líquida subindo (1), surpresa positiva (1), estimativas revisadas para cima (1).
  Turnaround (M): lucro +100% em um dos 2 últimos trimestres, ou prejuízo virando lucro (`Turn_Min`). Power play dispensa fundamentos (M).
  Estimativas revisadas para cima: estimativa do ano subiu em 30 dias; sem esse dado, mais revisões para cima que para baixo (A).
- **S3b** Filtros SEPA adicionais na tela Fundamentos (não mudam a nota; servem para filtrar):
  receita acelerando, duas surpresas positivas seguidas, turnaround e **Código 33** (M): N trimestres seguidos
  (`Cod33_N` = 3) de aceleração em lucro, receita e margem. Interpretação (A): aceleração de lucro e receita =
  crescimento a/a maior que o do trimestre anterior; margem = margem líquida acima da do mesmo trimestre do ano
  anterior (evita sazonalidade). Sem dados suficientes → "—", não "não".
  Fontes: receita e lucro trimestrais pela SEC (10-Q/10-K, 8+ trimestres) com o Yahoo no trimestre recém-divulgado;
  EPS, surpresas e estimativas pelo Yahoo. Empresas estrangeiras (20-F) não têm trimestres na SEC → só Yahoo.
- **S3c** Estocástico lento de 8 (A — critério do Fernando; osciladores não fazem parte do método de Minervini):
  %K rápido de 8 períodos [(fech − mínima de 8) ÷ (máxima de 8 − mínima de 8)], %K lento = média de 3 do %K rápido,
  %D = média de 3 do %K lento (`Stoch_N`, `Stoch_SuavK`, `Stoch_SuavD`, lidos pelo script). Sobrevendido = %K lento
  ≤ 20 (`Stoch_Sobrevendido`); sobrecomprado ≥ 80 (`Stoch_Sobrecomprado`); "virando para cima" = %K subiu desde
  ontem e está acima do %D. Só informa e filtra (Triagem e Candidatas): não muda o Trend Template, a nota nem
  quem é candidata. Uso: achar bons ativos recuando dentro da tendência.
- **S4** Catalisador identificado e escrito no radar (M).
- **S5** Base: só 1ª–3ª base do Estágio 2; profundidade ≤ 35% (≤ 50% em bear). Setups: VCP, flat base (≤ 10–15%), 3C,
  low cheat, double bottom com undercut, power play (M). Pegada registrada (ex.: 8S 22/11/4 3T).
- **S6** Pivot = topo da contração mais apertada. Zona de compra: pivot até +3% (A; Minervini relata 1–2% (T)).
- **S7** Volume: secando na última contração (< média 50d, com 1–2 dias muito baixos) (M); rompimento ≥ 1,4× a média (T/A);
  follow-through nos dias seguintes (M).
- **S8** Saindo de correção, comprar na ordem dos rompimentos; concentrar nos 4–5 melhores setores (M).

## 1b. Seleção — B3 (U / T / F)

Minervini puro é inviável na B3 (poucas ações, menos tendência, mais volatilidade). O que flexibiliza é a seleção;
risco e disciplina não flexibilizam.
- **U** Universo operável calculado pelo script e revisado mensalmente: liquidez da série ATM e de uma série ITM (Δ ≥ 0,6),
  spread ≤ 8%, liquidez mínima da ação-mãe. Ações à vista: fora por ora.
- **T-long** preço > MM50 > MM200; MM200 não caindo; ≥ 15% acima da mín. 52 s; até 30% da máx. 52 s; RS vs Ibovespa na metade superior.
  **T-short** (puts/travas de baixa): espelho, com mercado em distribuição.
- **F — fontes diversas** (Amplus Club, Traders Private, setups do Stormer, fundamentos, macro): exigem stop técnico ≤ 8%
  na ação-mãe, gatilho de preço escrito, entrada no radar da véspera e tag de fonte no diário. Fonte com expectância negativa
  após 30 trades é cortada.

- **U-triagem (A, 06/12/2026)** Ações e ETFs da B3 entram na triagem diária junto com os EUA (migração 010):
  lista pela brapi.dev (gratuita), preços do Yahoo (.SA), filtros em R$ (`PrecoMin_BR` = 5, `ADVMin_BR_M` = 20,
  `MCapMin_BR_M` = 1.000). RS = percentil só entre ações da B3 (nunca misturado com os EUA). Tendência pelo **T-long**
  acima (`BR_Tendencia` = 1; `BR_AcimaMin52s` 15%, `BR_AbaixoMax52s` 30%, `BR_RSMin` 50); com 0, usa o TT 8/8.
  Fundamentos da B3 pela CVM (dados abertos oficiais, desde 07/12/2026): receita, lucro, margens e LPA trimestrais
  do ITR/DFP (4º tri = ano − 9 meses; consolidado quando houver); o Yahoo só completa o trimestre que a CVM ainda
  não publicou e dá surpresas/estimativas. Sem LPA na CVM, o crescimento do lucro usa o lucro líquido (A).
  Bancos e seguradoras: a receita da CVM é de intermediação/prêmios, não comparável → receita e margem ficam fora da nota (A). Opções: ainda sem fonte gratuita → filtro não se aplica enquanto
  `BR_ExigeOpcoes` = 0 (conferir a série no Profit). O U completo (liquidez de séries ATM/ITM) depende dessa fonte.

## 1c. ETFs (A, 06/12/2026)

- ETFs dos EUA (screener da Nasdaq) e da B3 (brapi) entram no universo (`ETF_Incluir` = 1). Alavancados, inversos,
  de volatilidade e de renda com opções ficam de fora (distorcem RS e Trend Template). Mesma liquidez mínima das ações.
- RS do ETF: encaixado na distribuição das ações do seu mercado (não muda o RS das ações). Tendência: TT 8/8 (EUA) ou T-long (B3).
- Fundamentos não se aplicam (n/a): para ser candidato basta tendência (opções fora do sistema desde 06/12). Minervini não trata de ETFs (A).

## 2. Tiers (multiplicam o tamanho da fase)

| Tier | Descrição | Fator |
|---|---|---|
| A | SEPA completo | 1 |
| B | Tendência + setup técnico com pivot e stop | ¾ |
| C | Fonte diversa a favor da tendência | ½ |
| D | Fonte diversa contra a tendência (só via entrada intraday na B3; 1 posição; prêmio ≤ 2,5%) | ¼ |

## 3. Fases de exposição progressiva (por livro)

| Fase | Como entra | Fator × R | Posições | Notional×Δ máx. | Prêmio aberto máx. |
|---|---|---|---|---|---|
| 0 Defesa | 3 stops seguidos, limite mensal, ou índice < MM50 com líderes quebrando | 0 (ou piloto ¼) | 1 | 10% | 2,5% |
| 1 Sondagem | Início | ¼ | 3 | 25% | 5% |
| 2 Confirmação | 2 lucros seguidos na fase 1 | ½ | 4 | 50% | 10% |
| 3 Ataque | 2 lucros seguidos na fase 2 e livro acima do pico | 1 | 5 | 75% | 15% |
| 4 Pressão | Lucro trim. ≥ 3 R e acerto ≥ 50% nos últimos 20 | 2 | 6 | 100%, sem alavancagem | 20% |

Descida: 1 perda cheia → próximo trade um degrau menor; 2 seguidas → desce uma fase; 3 seguidas → fase 0. (M adaptado)

## 4. Limites (A — Minervini não fixa números)

- Por posição: prêmio ≤ 5% do livro (2,5% em tier D); notional×Δ ≤ 25% do livro numa ação; máx. 2 posições por setor.
- Perda: dia −2% (encerra o dia), semana −4% (semana seguinte só fase 1), mês −8% (sem novas entradas; revisar 20 trades).
- Disjuntores de drawdown do pico: −10% desce uma fase · −20% volta à fase 1 + revisão · −30% para 30 dias, só papel ·
  −50% linha de ruína do livro.
- Intraday (só B3): máx. 2 entradas/dia; −1 R intraday encerra o dia.

## 5. Opções (O) — tudo adaptação (Minervini não opera opções)

> **06/12/2026: opções fora do sistema** (pedido do Fernando). O funil não exige mais opções líquidas (candidata =
> tendência + fundamentos), o script não busca cadeias de opções e o portal não mostra opções (`Opcoes_Usar` = 0,
> migração 014). As regras O abaixo ficam registradas, sem efeito, para o caso de voltar.

- **O1** EUA: call comprada ou trava de alta (débito). B3: também put comprada e trava de baixa, só no lado vendido com
  as regras de short dele (ex-líder abaixo da MM200, mercado em distribuição, stop ~8%). Nunca vender opção a descoberto.
- **O2** Delta 0,60–0,80 (ITM). IV alta (IV/HV20 ≥ 1,3 ou IV rank ≥ 0,67): Δ ≥ 0,75, trava ou ficar de fora; grande oportunidade com IV alta: avaliar à vista.
- **O3** Vencimento 60–120 dias; rolar ou fechar abaixo de 30 dias.
- **O4** Stop definido no preço da ação. Perda por contrato ≈ Δ·ΔS − ½Γ·ΔS² + θ·dias, limitada ao prêmio.
  Contratos = piso(R × fase × tier ÷ perda por contrato), limitado pelos tetos de prêmio e de exposição.
- **O5** Liquidez: spread ≤ 5% do mid na IBKR (≤ 8% na B3); OI ≥ 300 no strike e ≥ 2.000 nas calls do vencimento.
- **O6** Exposição medida em notional × delta.
- **O7** Câmbio é risco adicional do livro EUA.
- **O8** Validar com ¼ R por ≥ 20 trades antes de subir de fase.

## 6. Disciplina, stops e saídas (D) — Etapa 3 a detalhar

- **D1** Nada de improviso: só entra o que está no Radar da véspera, com pivot, zona, stop, setup, veículo, contratos e gatilho.
- **D2** Stop inicial na ação: abaixo da mínima da última contração, máx. 7% (teto absoluto de Minervini: 10%). Stop = sai tudo.
- **D3** +2R → stop no breakeven. **D4** +2 a 3R (ou 2× o ganho médio) → vender metade. **D5** Restante: back stop ou
  fechamento < MM50 (MM20 em trades curtos). **D6** Clímax → vender na força. **D7** Stop de tempo: 10 pregões sem progresso.
  **D8** ≥ 3 violações pós-rompimento → reduzir ou sair. **D11** Revisão a cada 20 trades.
- **B1 Balanços:** alerta se o balanço cai antes do vencimento ou em ≤ 10 dias; sem colchão de lucro não abre; com colchão,
  reduz à metade antes; nunca posição cheia exposta. Reação ruim ao balanço → fora.
- **I1 Intraday (só B3):** é técnica de entrada. Atravessa a noite só se o ganho na ação-mãe for > 50% da distância do stop,
  com fechamento acima do gatilho e na metade superior do range do dia; senão zera e volta ao radar.

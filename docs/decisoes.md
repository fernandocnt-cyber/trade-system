# Registro de decisões

| Data | Decisão | Motivo / observação |
|---|---|---|
| 01/12/2026 | Construir o sistema por etapas, com ok do Fernando ao fim de cada uma | Briefing inicial |
| 01/12/2026 | EUA: só calls e travas de alta. B3: também puts e travas de baixa. IV alta → ITM ou ficar de fora; grande oportunidade → avaliar à vista | Escopo de estratégias |
| 01/12/2026 | Intraday só na B3 e só como técnica de entrada; atravessa a noite com "gordura" > 50% da distância do stop | Regra I1 |
| 01/12/2026 | Drawdown de 50% vira linha de ruína; disjuntores −10/−20/−30/−50% | Compatibilizar tolerância com o método |
| 01/12/2026 | Regra de balanço adotada, com alertas | Regra B1 |
| 01/12/2026 | Triagem com script próprio (sem Deepvue/MarketSurge por ora) | Custo; pode mudar |
| 01/12/2026 | B3 com regras próprias (universo + tendência light + fontes diversas); tier D entra; à vista fora | Minervini inviável na B3 |
| 01/12/2026 | Fontes diversas: Amplus Club, Traders Private, setups do Stormer, fundamentos, macro — catalogadas a partir do Profit | Calibrar por estatística |
| 01/12/2026 | Capital em três livros: Segura 500k / BR 300k / EUA 200k; ao dobrar, 1/3 vai para a Segura; Segura nunca repõe; base pós-sweep; revisão trimestral BR↔EUA | Ideia do Fernando + premissas recomendadas |
| 01/12/2026 | Capital da IBKR redirecionado da carteira de calls de infra de IA para o livro EUA do sistema | Decisão do Fernando |
| 03/12/2026 | Começar pelo mercado americano | — |
| 03/12/2026 | Portal web em vez de planilha ("só portal") | Diário, estatísticas e alertas |
| 03/12/2026 | Hospedagem em contas pessoais (Supabase "greendwarf98's trading org"; Vercel "GreenDwarf Trading Company"), não nas da Conartes | Separar trading da empresa |
| 03/12/2026 | Portal publicado; dono registrado; primeira triagem carregada pelo conector (universo parcial) | Script ainda não instalado no PC |
| 05/12/2026 | Projeto convertido em repositório para Claude Code (GitHub fernandocnt-cyber/trade-system) | — |
| 05/12/2026 | Filtros fundamentalistas SEPA completos: Código 33 passa de aproximação (2 trimestres de EPS + 1 de receita/margem) para 3 trimestres seguidos em lucro, receita e margem (`Cod33_N`); turnaround = +100% em um dos 2 últimos trimestres (`Turn_Min`); tela Fundamentos com filtros; receita/margem pela SEC EDGAR | Pedido do Fernando ("vamos colocar eles"). Yahoo só dá ~5 trimestres de DRE, insuficiente para o Código 33. Nota S3 mantida |
| 05/12/2026 | Vercel ligada ao repositório (Root Directory = portal): cada push na main publica o portal | Deploy automático |
| 06/12/2026 | Estocástico lento de 8 períodos (suavização 3/3) na triagem, com indicação de sobrevendido (≤ 20, `Stoch_Sobrevendido`) e filtro nas telas Triagem e Candidatas; regra S3c; migração 007 | Pedido do Fernando ("gosto de comprar os bons ativos sobrevendidos"). Critério dele (A), só informativo: não entra no funil |
| 06/12/2026 | Botão "Atualizar triagem" no portal: pedido no banco (`triagem_pedidos`, migração 008) executado no PC por `vigia.py` (Agendador, a cada 2 min), que também faz a rodada diária seg–sex a partir de `Triagem_HoraAuto` = 19h | Pedido do Fernando. Preferido a GitHub Actions: fontes (Nasdaq/Yahoo) costumam bloquear IPs de nuvem, repositório público exporia os logs, e exigiria token do GitHub na Vercel e a senha do banco no GitHub. Custo: o PC precisa estar ligado |
| 06/12/2026 | Portal simplificado: saem as telas Bases/VCP, Radar, Calculadora e Fases e o quadro de Tiers (tabelas e views ficam no banco, sem apagar dados); Triagem com um só recorte (TT 8/8); Candidatas sem os botões base/calcular e a coluna status; seção VCP oculta em Parâmetros; nova tela Melhores, que junta técnica, fundamentos e opções e ordena das mais completas para as menos (A, só exibição) | Revisão Manter/Eliminar/Ajustar do Fernando. As regras (S, D, fases, limites) não mudam; alertas de limites e fase continuam no Mercado, com os valores do livro no banco |
| 06/12/2026 | Melhores reúne as ações em tendência (critérios 1–7) com nota técnica (A: 1 ponto por critério C1–C8 + MM200 subindo há 4 meses + RS no alvo, 0–10), nota de fundamentos (S3) e estocástico, com filtros "TT 8/8", "bons fundamentos", "em recuo" (sobrevendido), "virando" e "opções"; botão gráfico em todas as telas; Candidatas passa a ser a lista pessoal do Fernando (★, tabela `selecao`, migração 009); o funil automático continua (etapa "passam em tudo") | Pedido do Fernando: achar ações em tendência de alta, com bons fundamentos, em recuo dentro da tendência, e isolar as que ele acha mais interessantes. Só exibição: regras do funil não mudam |
| 06/12/2026 | Ações e ETFs da B3 e ETFs dos EUA no universo da triagem (migração 010): colunas `mercado`/`tipo`; RS por mercado só entre ações; B3 com tendência pelo T-long da regra 1b (`BR_Tendencia`); ETFs sem fundamentos (n/a); B3 sem filtro de opções enquanto `BR_ExigeOpcoes` = 0; filtro EUA/B3/ETFs nas telas | Pedido do Fernando ("coloque as ações brasileiras também no universo", "coloque etfs também"). Não há fonte gratuita de opções da B3 nem de DRE da B3 além do Yahoo |

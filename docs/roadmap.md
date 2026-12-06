# Roadmap e pendências

## Aguardando decisão do Fernando
1. **Filtro de esticamento** (proposta de 03/12). O funil trazia só líderes esticados (PANW +25%, BB +22%, NET +18%,
   MRNA +12% acima da MM50). Proposta (A — Minervini não dá número para isso):
   - Novas medidas no script: distância da MM50 (% e em ATRs), alta em 3 semanas e % de dias de alta, aperto
     (amplitude de 10 dias ÷ ATR de 50), volume de 10 dias ÷ média de 50, distância da máxima de 52 s.
   - Rótulos: **Em base** (≤ 15% acima da MM50, faixa apertada, volume secando) · **Estendida** (15–25%, observar) ·
     **Clímax** (> 25% acima da MM50, ou > 25% em 3 semanas com ≥ 70% de dias de alta — não comprar).
   - Candidatas divididas em "Em ponto de compra" e "Líderes esticados — aguardar base".

## Próximas etapas
2. **Instalar o script no PC** dele (Python, dependências, `.env`, `instalar_vigia.bat`) e rodar a carga completa.
   O vigia (migração 008) já cobre o botão "Atualizar triagem" do portal e a rodada diária seg–sex a partir das 19h.
3. **Etapa 3 — gestão do trade e saídas**: detalhar D1–D11 para opções (rolagem, saída parcial em contratos, stop de tempo com theta).
4. **Diário de trades** com catálogo automático: importar Flex Query da IBKR (CSV) e histórico do Profit; tags de fonte;
   estatísticas por fonte/tier/fase (acerto, ganho/perda médios, expectância); alimentar `livro` (vitórias/perdas seguidas, resultados).
5. **Checklist pré-mercado** no portal.
6. **Livro B3**: ações e ETFs da B3 já entram na triagem (T-long, 06/12). Falta: fonte de opções da B3 (brapi paga,
   opcoes.net.br ou Profit) para o universo operável U e o filtro de opções; DRE da B3 pela CVM (dados abertos, ITR)
   no lugar do Yahoo; fontes diversas; intraday I1.
7. Alertas (balanço, limites, disjuntores) por e-mail/push.

## Observações técnicas
- Filtro de opções é o gargalo (5 de 234 passaram em 03/12) — esperar algumas semanas antes de afrouxar `Opt_OIMin`/`Opt_SpreadMax`.
- IV rank só passa a valer com ≥ 20 dias de `iv_hist`.
- Revisão de estimativas (Yahoo) às vezes vem vazia; agora há reserva pela contagem de revisões (up/down 30 dias).
- Receita/margem trimestrais vêm da SEC (precisa de `SEC_USER_AGENT` no `.env`). Ações estrangeiras (20-F) ficam só com o Yahoo.
- Supabase Free pausa projeto inativo; a triagem diária mantém ativo.

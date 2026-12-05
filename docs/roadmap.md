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
2. **Instalar o script no PC** dele (Python, dependências, `.env`, agendamento diário ~19h seg–sex) e rodar a carga completa.
3. **Etapa 3 — gestão do trade e saídas**: detalhar D1–D11 para opções (rolagem, saída parcial em contratos, stop de tempo com theta).
4. **Diário de trades** com catálogo automático: importar Flex Query da IBKR (CSV) e histórico do Profit; tags de fonte;
   estatísticas por fonte/tier/fase (acerto, ganho/perda médios, expectância); alimentar `livro` (vitórias/perdas seguidas, resultados).
5. **Checklist pré-mercado** no portal.
6. **Livro B3**: universo operável, T-light, fontes diversas, intraday I1, dados via Profit/brapi.
7. Alertas (balanço, limites, disjuntores) por e-mail/push.
8. **Ligar a Vercel ao GitHub** para publicar a cada push (tentativa de 05/12 não concluiu; lembrete em 07/12). Até lá, publicar pelo conector com `gitSource` (main, rootDirectory `portal`).

## Observações técnicas
- Filtro de opções é o gargalo (5 de 234 passaram em 03/12) — esperar algumas semanas antes de afrouxar `Opt_OIMin`/`Opt_SpreadMax`.
- IV rank só passa a valer com ≥ 20 dias de `iv_hist`.
- Revisão de estimativas (Yahoo) às vezes vem vazia.
- Supabase Free pausa projeto inativo; a triagem diária mantém ativo.

# Trade System — método Minervini adaptado a opções

Projeto pessoal do Fernando: trade system completo baseado em Mark Minervini (SEPA, Trend Template, VCP,
exposição progressiva), operando **opções** na Interactive Brokers (EUA) e na B3. Construído por etapas:
ao fim de cada etapa, mostrar o resultado e **esperar o ok dele** antes de seguir.

## Como trabalhar neste projeto

- Responder sempre em **português do Brasil**.
- Distinguir sempre o que é **regra de Minervini (M)**, **interpretação de terceiros (T)** e **adaptação nossa (A)**.
  Nunca atribuir a Minervini um número que ele não deu. Referência: `docs/minervini-referencia.md`.
- Dúvida que muda o resultado (critério técnico, premissa de cálculo, escopo, formato): perguntar antes, de forma
  objetiva e com opções. Dúvida menor: seguir com a opção mais razoável e informar a premissa adotada.
- Ao mexer em arquivos que ele editou, partir sempre da última versão salva — nunca sobrescrever com cópia antiga.
- Mudança de regra → atualizar `docs/regras-do-sistema.md` e registrar em `docs/decisoes.md` (data + o que mudou + por quê).
- Não fazer recomendação de investimento; o sistema executa as regras que ele aprovou.

## Arquitetura

```
scripts/triagem_us.py  ──(pós-mercado, no PC dele)──►  Supabase (Postgres)  ◄──  portal/ (Next.js na Vercel)
   universo Nasdaq + preços Yahoo                       tabelas de dados +           login único (dono),
   + fundamentos + cadeia de opções                     views com as regras          telas do funil,
                                                        (params editáveis)           triagem, fundamentos, melhores
```

- **Regras vivem no banco** (views `v_tt`, `v_fund`, `v_opc`, `v_candidatas`, `v_vcp`, `v_funil`, `v_livro`) e leem
  a tabela `params` via `public.p('Chave')`. Mudar um parâmetro no portal recalcula o funil sem rodar o script.
- O script só grava dados brutos (`precos`, `fundamentos`, `opcoes`, `iv_hist`, `scan_runs`). Parâmetros que o
  script usa no cálculo (MM200 dias, RS_MinBusca, MaxBusca, DTE, delta alvo, taxa) são lidos de `params` no início.
- Acesso: RLS em todas as tabelas, só quem está em `app_owner` lê/grava (função `private.is_owner()`).
  Novos cadastros no Auth devem ficar **desligados**.

## Infraestrutura (contas pessoais — NÃO usar as da Conartes)

| Item | Valor |
|---|---|
| Supabase | org "greendwarf98's trading org", projeto `ddidcmvjzmibfprxuctv` (sa-east-1) |
| Vercel | time "GreenDwarf Trading Company", projeto `trade-system` (região gru1) |
| Portal | https://trade-system-three.vercel.app |
| Variáveis do portal | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (na Vercel) |
| Script | `DATABASE_URL` no `scripts/.env` (Session pooler, porta 5432). **Nunca commitar.** |
| SEC | `SEC_USER_AGENT` no `scripts/.env` ("Nome email"), exigido pela SEC para baixar receita/lucro trimestrais |

O conector do Supabase/Vercel no Claude pode estar ligado à conta da Conartes; confirmar a org/time antes de
qualquer operação. Migrações estão em `db/migrations/` (001→015), na ordem. Cada uma precisa ser aplicada antes de a triagem
gravar as colunas novas (o script ignora colunas que ainda não existem e avisa no log).

## Comandos

```bash
# script (Windows: scripts\atualizar.bat)
cd scripts && pip install -r requirements.txt
python triagem_us.py --max 100        # teste rápido
python triagem_us.py                  # rotina completa (~20 min, ~2.600 símbolos)
python triagem_us.py --dry-run        # CSVs em scripts/saida, sem gravar no banco
python vigia.py                       # uma passada do vigia do botão (o Agendador roda a cada 2 min)

# portal
cd portal && npm install && npm run dev      # precisa de portal/.env.local (ver .env.local.example)
npm run build                                # deve passar sem erros antes de publicar
```

Fontes de dados gratuitas e não oficiais: Nasdaq screener e option chain, Yahoo via `yfinance`. Podem mudar sem
aviso; o script registra falhas em `obs` e segue. Há cache diário em `scripts/saida/cache_AAAA-MM-DD` para retomar.

## Estado atual (05/12/2026)

- Etapa 1 (seleção) e Etapa 2 (capital, sizing, fases, limites) **aprovadas**. Ver `docs/regras-do-sistema.md`.
- Portal no ar com: Mercado/funil, Triagem, Fundamentos, Candidatas, Melhores, Parâmetros.
  Simplificado em 06/12 (revisão do Fernando): saíram as telas Bases/VCP, Radar, Calculadora, Fases e o quadro de Tiers;
  as tabelas e views (`vcp`, `radar`, `livro`, `tiers`, `v_vcp`, `v_livro`) ficaram no banco, sem apagar dados.
  Triagem mostra só TT 8/8. Nova tela Melhores (técnica + fundamentos + opções numa linha).
  Ajuste 06/12 (PR 7; migração 009): Melhores = ações em tendência (TT 1–7) com nota técnica (0–10, A), nota de
  fundamentos e estocástico, filtros TT 8/8 / bons fundamentos / em recuo / virando / opções; botão gráfico em todas
  as telas; Candidatas virou a lista pessoal dele (tabela `selecao`, ★ em Triagem/Fundamentos/Melhores).
  Liga/desliga por parâmetro em 06/12 (migração 011): `params.ativo` + `params.neutro`; `public.p()` devolve o neutro
  quando desligado (o filtro deixa de cortar). Portal lê valores efetivos em `v_params`; script e vigia leem via `public.p()`.
  Migração 012: todos os parâmetros têm interruptor (os de cálculo também; ver neutros na 012) e v_tt respeita a MM200 desligada.
  Limpeza 06/12: Mercado sem fase/tamanho do trade/alertas do livro; Parâmetros sem as seções Sizing, Limites e VCP (valores no banco).
  Migração 013: interruptores TT_C1, TT_C2, TT_C4, TT_C5 (critérios do TT sem parâmetro próprio); v_tt e o script respeitam.
  Opções fora do sistema em 06/12 (migração 014, `Opcoes_Usar` = 0): funil sem filtro de opções, script não busca cadeias,
  portal sem colunas/parâmetros de opções. Tabela `opcoes` e `v_opc` continuam no banco.
  Tela Fundamentos (SEPA) com filtros adicionada em 05/12 (PR; migração 006).
  Estocástico lento de 8 nas telas Triagem/Candidatas em 06/12 (PR; migração 007).
  Botão "Atualizar triagem" em Mercado em 06/12 (PR; migração 008): o portal grava um pedido em `triagem_pedidos`;
  `scripts/vigia.py`, agendado no PC a cada 2 min (`instalar_vigia.bat`), roda a triagem e devolve status/log.
  O vigia também faz a rodada diária seg–sex a partir de `Triagem_HoraAuto` (19h).
- Primeira triagem real carregada em 03/12 (universo parcial de 398 ações no banco; o funil registra 1.776).
- Script instalado no PC dele em 06/12 (carga completa ok). Migração 008 aplicada em 06/12; falta rodar `instalar_vigia.bat` no PC.
- B3 e ETFs no universo em 06/12 (migração 010 aplicada): `precos.mercado` ('US'|'BR') e `precos.tipo` ('acao'|'etf');
  ticker da B3 sem ".SA" no banco (o script usa ".SA" no Yahoo). `--mercados us,br` (padrão) — só os mercados da rodada
  são substituídos em `precos`. Telas com filtro Todos/EUA/B3/ETFs; preços da B3 em R$.
- Tela Temas em 08/12 (migração 015): temas curados (`temas`, `tema_membros`, editáveis no portal) + indústrias automáticas;
  views `v_grupo_membros`, `v_grupo_acoes`, `v_grupos`; relativo a SPY/BOVA11 e à mediana do grupo. Script grava `ret1s`/`ret1m`.
- Pendências e próxima etapa: `docs/roadmap.md`. A mais imediata: **filtro de esticamento** (ele notou que o funil
  só trazia ações esticadas) — proposta feita, aguardando o ok dele.

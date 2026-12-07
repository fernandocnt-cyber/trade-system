# Trade System — script de triagem (lado do seu PC)

O portal mostra os dados; este script, rodando no seu PC depois do fechamento,
baixa as cotações, calcula o Trend Template, RS, fundamentos e opções e grava no banco.

## Instalação (uma vez, Windows)

1. Instale o Python 3.11 ou mais novo em python.org — marque **"Add python.exe to PATH"**.
2. Coloque esta pasta onde quiser (ex.: `Documentos\TradeSystem`).
3. Abra o Prompt de Comando nessa pasta e rode:
   `pip install -r requirements.txt`
4. Copie `.env.exemplo` para `.env` e cole a connection string do Supabase
   (instruções dentro do arquivo). Use a senha que você gerou ao criar o projeto.
4b. No mesmo `.env`, acrescente a linha `SEC_USER_AGENT=Seu Nome seu@email.com`. A SEC exige nome e
   e-mail de contato para liberar os dados trimestrais de receita e lucro (gratuitos e oficiais). Sem essa
   linha o script segue, mas usa só o Yahoo (~5 trimestres) e o Código 33 fica sem dado.
5. Teste rápido: `python triagem_us.py --max 100` (só as 100 maiores; ~1 min).
6. Abra o portal e confira o funil em "Mercado e funil".

7. Dê dois cliques em `instalar_vigia.bat` (uma vez). Ele cria a tarefa "TradeSystem Vigia" no
   Agendador do Windows, que roda `vigia.py` a cada 2 minutos, sem abrir janela.

## Rotina diária

- **Automática:** seg–sex, a partir das 19h (parâmetro `Triagem_HoraAuto` no portal; 0 desliga), o vigia
  roda a triagem completa uma vez por dia. Se o PC estiver desligado às 19h, roda quando ele ligar (até meia-noite).
- **Pelo portal:** em "Mercado e funil", botão **Atualizar triagem** (completa ou sem opções; o teste `--max 100` não aparece no portal porque substitui o universo do banco pelas 100 maiores).
  O vigia pega o pedido em até 2 minutos; o portal mostra se o PC está ligado, o progresso e o final do log,
  e permite cancelar.
- **Manual:** dois cliques em `atualizar.bat`.
- A rotina completa leva de 10 a 25 minutos (cerca de 2.500 ações; fundamentos e opções só para as aprovadas
  no Trend Template). Logs em `saida\vigia.log` e `saida\triagem_AAAA-MM-DD_HHMM.log`.
- O vigia só roda com você logado no Windows e, em notebook, com o carregador ligado (padrão do Agendador).
  Para remover: `schtasks /Delete /TN "TradeSystem Vigia" /F`.

## Opções do script

| Comando | O que faz |
|---|---|
| `python triagem_us.py` | rotina completa |
| `python triagem_us.py --max 150` | teste com as 150 maiores por market cap (de cada mercado) |
| `python triagem_us.py --mercados br` | só a B3 (as ações dos EUA no banco ficam como estão); `us` = só EUA |
| `python triagem_us.py --sem-etf` | sem ETFs (ou param `ETF_Incluir` = 0) |
| `python triagem_us.py --dry-run` | não grava no banco; salva CSVs na pasta `saida` |
| `python triagem_us.py --skip-opcoes` | pula as opções (mais rápido) |
| `python triagem_us.py --pausa 0.6` | mais lento entre tickers (se o Yahoo limitar) |

## Fontes de dados (gratuitas, não oficiais)

- Universo, setor e market cap: Nasdaq screener (ações e ETFs dos EUA); brapi.dev, lista pública sem token (B3).
- B3: preços pelo Yahoo com sufixo `.SA`; fundamentos (receita, lucro, margens, LPA trimestrais) pela CVM —
  dados abertos de ITR/DFP/FCA, baixados uma vez por semana em `saida\cvm` (~100–300 MB na primeira vez).
- Preços, datas de balanço, EPS, surpresas e estimativas: Yahoo Finance via `yfinance`.
- Receita e lucro trimestrais (8+ trimestres, para aceleração e Código 33): SEC EDGAR (XBRL), com o Yahoo
  cobrindo o trimestre recém-divulgado enquanto o 10-Q não sai.
- Cadeia de opções: Nasdaq option chain (reserva: Yahoo). IV, delta, gama e theta são
  calculados por Black-Scholes a partir do preço médio (mid).
- Essas fontes podem mudar sem aviso. Se uma delas falhar, o script registra em "Obs"
  e segue; o restante dos dados continua válido.

## Segurança

- O arquivo `.env` dá acesso total ao banco. Não compartilhe nem suba para nuvem pública.
- O portal usa login e regras de acesso no banco (só a sua conta lê e grava).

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
5. Teste rápido: `python triagem_us.py --max 100` (só as 100 maiores; ~1 min).
6. Abra o portal e confira o funil em "Mercado e funil".

## Rotina diária

- Dê dois cliques em `atualizar.bat` depois das 18h (horário de Brasília).
  A rotina completa leva de 10 a 25 minutos (cerca de 2.500 ações; fundamentos
  e opções só para as aprovadas no Trend Template).
- Para agendar: Agendador de Tarefas do Windows → Criar Tarefa Básica →
  diária, seg–sex, 19:00 → Iniciar programa → `atualizar.bat`.
  (Nesse caso, apague a linha `pause` do .bat.)

## Opções do script

| Comando | O que faz |
|---|---|
| `python triagem_us.py` | rotina completa |
| `python triagem_us.py --max 150` | teste com as 150 maiores por market cap |
| `python triagem_us.py --dry-run` | não grava no banco; salva CSVs na pasta `saida` |
| `python triagem_us.py --skip-opcoes` | pula as opções (mais rápido) |
| `python triagem_us.py --pausa 0.6` | mais lento entre tickers (se o Yahoo limitar) |

## Fontes de dados (gratuitas, não oficiais)

- Universo, setor e market cap: Nasdaq screener.
- Preços, datas de balanço e DRE trimestral: Yahoo Finance via `yfinance`.
- Cadeia de opções: Nasdaq option chain (reserva: Yahoo). IV, delta, gama e theta são
  calculados por Black-Scholes a partir do preço médio (mid).
- Essas fontes podem mudar sem aviso. Se uma delas falhar, o script registra em "Obs"
  e segue; o restante dos dados continua válido.

## Segurança

- O arquivo `.env` dá acesso total ao banco. Não compartilhe nem suba para nuvem pública.
- O portal usa login e regras de acesso no banco (só a sua conta lê e grava).

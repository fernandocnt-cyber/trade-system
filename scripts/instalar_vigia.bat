@echo off
REM Instala o vigia do botao "Atualizar triagem" no Agendador de Tarefas do Windows.
REM Roda vigia.py a cada 2 minutos, sem janela, enquanto voce estiver logado no PC.
REM Para remover: schtasks /Delete /TN "TradeSystem Vigia" /F
cd /d "%~dp0"
set PYW=
for /f "delims=" %%i in ('where pythonw 2^>nul') do if not defined PYW set "PYW=%%i"
if not defined PYW (
  echo Nao achei o pythonw.exe. Instale o Python marcando "Add python.exe to PATH".
  pause
  exit /b 1
)
schtasks /Create /F /TN "TradeSystem Vigia" /SC MINUTE /MO 2 /TR "\"%PYW%\" \"%~dp0vigia.py\""
if errorlevel 1 (
  echo Falhou ao criar a tarefa.
  pause
  exit /b 1
)
echo.
echo Vigia instalado. Teste: clique em "Atualizar triagem" no portal; em ate 2 minutos o status muda para "rodando".
echo Log do vigia: %~dp0saida\vigia.log
pause

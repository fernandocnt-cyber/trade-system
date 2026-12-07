@echo off
REM Instala o vigia do botao "Atualizar triagem" no Agendador de Tarefas do Windows.
REM Roda vigia.py a cada 2 minutos, sem janela, enquanto voce estiver logado no PC.
REM Para remover: schtasks /Delete /TN "TradeSystem Vigia" /F
cd /d "%~dp0"
set PYW=
for /f "delims=" %%i in ('where pythonw 2^>nul') do if not defined PYW set "PYW=%%i"
REM Python fora do PATH: procura nas pastas padrao do instalador e no lancador "py"
if not defined PYW for /d %%d in ("%LOCALAPPDATA%\Programs\Python\Python3*") do if exist "%%~d\pythonw.exe" set "PYW=%%~d\pythonw.exe"
if not defined PYW for /d %%d in ("%ProgramFiles%\Python3*") do if exist "%%~d\pythonw.exe" set "PYW=%%~d\pythonw.exe"
if not defined PYW for /f "delims=" %%i in ('py -3 -c "import sys,os;print(os.path.join(os.path.dirname(sys.executable),'pythonw.exe'))" 2^>nul') do if exist "%%i" set "PYW=%%i"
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
REM notebook: deixa rodar na bateria (o padrao do Windows e nao iniciar na bateria)
powershell -NoProfile -Command "$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable; Set-ScheduledTask -TaskName 'TradeSystem Vigia' -Settings $s | Out-Null"
echo.
echo Python usado: %PYW%
echo Vigia instalado. Teste: clique em "Atualizar triagem" no portal; em ate 2 minutos o status muda para "rodando".
echo Log do vigia: %~dp0saida\vigia.log
pause

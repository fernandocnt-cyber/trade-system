@echo off
REM Triagem diaria do Trade System (mercado americano). Rode depois do fechamento.
cd /d "%~dp0"
python triagem_us.py %*
echo.
pause

@echo off
REM ============================================================
REM  SelfPrint PRO auto print - Windows start file
REM  Sabke liye bilkul FREE hai, koi charge nahi.
REM
REM  Computer on hote hi apne aap chalane ke liye (auto-start):
REM    1. Is file (start_selfprint.bat) par right-click karke
REM       "Create shortcut" / "Send to > Desktop" se shortcut banao.
REM    2. Keyboard par Windows + R dabao, shell:startup likh kar
REM       Enter dabao - Startup folder khul jayega.
REM    3. Shortcut ko us Startup folder me daal do.
REM    4. Ab har baar computer on hone par SelfPrint apne aap
REM       chalega. Band karna ho to khuli khidki me Ctrl+C dabao
REM       ya khidki band kar do, aur shortcut Startup se hata do.
REM
REM  NOTE: Ye program Windows par test nahi hua hai - pehle
REM  python selfprint_agent.py --check aur --test se jaanch lo.
REM  agent_config.json (password wali file) isi folder me rakho
REM  aur kisi ko mat bhejo.
REM ============================================================
title SelfPrint Auto Print
cd /d "%~dp0"

REM Python dhundho: pehle py launcher, phir python
where py >nul 2>nul
if %errorlevel%==0 (
    set "PY=py -3"
) else (
    set "PY=python"
)

:loop
echo [%date% %time%] SelfPrint chal raha hai... band karne ke liye Ctrl+C
%PY% selfprint_agent.py
echo.
echo SelfPrint band ho gaya. 10 second me dobara chalega...
echo Poori tarah band karne ke liye is khidki ko band kar do.
timeout /t 10 /nobreak >nul
goto loop

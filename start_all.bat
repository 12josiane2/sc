@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo   SYNCLEAN - Demarrage Backend + Frontend
echo ========================================
echo.

REM ── Verifications prealables ────────────────────────────────────────────
if not exist "backend\venv\Scripts\python.exe" (
    echo ERREUR : venv backend introuvable.
    echo Lancez : python -m venv backend\venv ^&^& backend\venv\Scripts\pip install -r backend\requirements.txt
    pause
    exit /b 1
)

if not exist "frontend\node_modules" (
    echo ERREUR : node_modules frontend introuvable.
    echo Lancez : npm --prefix frontend install
    pause
    exit /b 1
)

REM ── Localiser npm ───────────────────────────────────────────────────────
set "NPM="
if exist "C:\Program Files\nodejs\npm.cmd"        set "NPM=C:\Program Files\nodejs\npm.cmd"
if exist "C:\Program Files (x86)\nodejs\npm.cmd"  set "NPM=C:\Program Files (x86)\nodejs\npm.cmd"
if exist "%APPDATA%\npm\npm.cmd"                  set "NPM=%APPDATA%\npm\npm.cmd"

if "%NPM%"=="" (
    echo ERREUR : npm introuvable. Installez Node.js depuis https://nodejs.org
    pause
    exit /b 1
)

echo Backend  : http://localhost:8000  ^(docs : /docs^)
echo Frontend : http://localhost:5173
echo.
echo Deux fenetres vont s'ouvrir. Fermez-les ou CTRL+C pour arreter.
echo.

REM ── Lancement dans deux fenetres separees ───────────────────────────────
start "SYNCLEAN Backend"  cmd /k "cd /d "%~dp0backend" && "%~dp0backend\venv\Scripts\python.exe" -m uvicorn main:app --reload --host 0.0.0.0 --port 8000"
start "SYNCLEAN Frontend" cmd /k "cd /d "%~dp0frontend" && "%NPM%" run dev"

endlocal

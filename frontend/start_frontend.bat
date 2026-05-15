@echo off
cd /d "%~dp0"

echo ========================================
echo  SYNCLEAN - Demarrage du frontend
echo ========================================
echo Dossier : %CD%
echo.

:: Cherche npm
set NPM=
if exist "C:\Program Files\nodejs\npm.cmd"       set NPM=C:\Program Files\nodejs\npm.cmd
if exist "C:\Program Files (x86)\nodejs\npm.cmd" set NPM=C:\Program Files (x86)\nodejs\npm.cmd
if exist "%APPDATA%\npm\npm.cmd"                  set NPM=%APPDATA%\npm\npm.cmd

if "%NPM%"=="" (
    echo ERREUR : npm introuvable.
    echo Installez Node.js depuis https://nodejs.org
    pause
    exit /b 1
)

echo npm : %NPM%
echo.
echo Installation des dependances...
"%NPM%" install
if errorlevel 1 (
    echo.
    echo ERREUR pendant npm install !
    pause
    exit /b 1
)

echo.
echo ========================================
echo  Demarrage Vite sur http://localhost:5173
echo ========================================
echo.
"%NPM%" run dev
if errorlevel 1 (
    echo.
    echo ERREUR - Verifiez que package.json existe ici :
    dir package.json 2>nul || echo package.json ABSENT
)
pause

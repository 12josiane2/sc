@echo off
setlocal enabledelayedexpansion

:: ── Configuration ──
set "PROJECT=C:\Users\hamed\app-synclean"
set "BACKUP=%PROJECT%\backup"

:: ── Horodatage YYYYMMDD_HHMMSS ──
set "dt=%date:~6,4%%date:~3,2%%date:~0,2%_%time:~0,2%%time:~3,2%%time:~6,2%"
set "dt=%dt: =0%"

:: ── Création du dossier ──
set "DIR=%BACKUP%\%dt%"
mkdir "%DIR%" 2>nul

echo.
echo ========================================
echo   SAUVEGARDE SYNCLEAN - %dt%
echo ========================================
echo.

:: ── Copie des fichiers ──
copy "%PROJECT%\frontend\src\App.jsx"    "%DIR%\App.jsx"      >nul && echo   [OK] App.jsx       || echo   [ERREUR] App.jsx
copy "%PROJECT%\backend\main.py"         "%DIR%\main.py"      >nul && echo   [OK] main.py       || echo   [ERREUR] main.py
copy "%PROJECT%\backend\database.py"     "%DIR%\database.py"  >nul && echo   [OK] database.py   || echo   [ERREUR] database.py

echo.
echo   Sauvegarde dans : %DIR%
echo ========================================
echo.
pause

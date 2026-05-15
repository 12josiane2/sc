@echo off
cd /d "%~dp0"
echo.
echo ========================================
echo   SYNCLEAN - Demarrage Backend
echo ========================================
echo.
echo Repertoire : %CD%
echo.

REM ── Vérifier et nettoyer les bases parasites ─────────────────────────────
echo [1/3] Verification de la base de donnees...

REM Supprimer toute base vide ou parasite autre que calsync.db
FOR %%G IN (*.db) DO (
    IF /I NOT "%%G"=="calsync.db" (
        echo     Suppression base parasite : %%G
        del /F "%%G" 2>nul
    )
)

REM Si calsync.db n'existe pas ou est vide, chercher une sauvegarde
IF NOT EXIST "calsync.db" (
    echo     ATTENTION : calsync.db introuvable !
    IF EXIST "calsync.db.bak" (
        echo     Restauration depuis calsync.db.bak...
        copy /Y "calsync.db.bak" "calsync.db"
    ) ELSE (
        echo     Nouvelle base sera creee au demarrage.
    )
) ELSE (
    FOR %%F IN ("calsync.db") DO (
        IF %%~zF LSS 10000 (
            echo     ATTENTION : calsync.db semble vide ^(%%~zF octets^)
            IF EXIST "calsync.db.bak" (
                echo     Restauration depuis calsync.db.bak...
                copy /Y "calsync.db.bak" "calsync.db"
            )
        ) ELSE (
            echo     OK : calsync.db ^(%%~zF octets^)
        )
    )
)

REM Faire une sauvegarde automatique si la base est grosse
FOR %%F IN ("calsync.db") DO (
    IF %%~zF GTR 10000 (
        copy /Y "calsync.db" "calsync.db.bak" >nul
        echo     Sauvegarde calsync.db.bak creee
    )
)

echo.
echo [2/3] Configuration OK
echo     Base : %CD%\calsync.db
echo.
echo [3/3] Lancement serveur...
echo.
echo     http://localhost:8000
echo     Arret : CTRL+C
echo ========================================
echo.

python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
IF %ERRORLEVEL% NEQ 0 (
    echo.
    echo ERREUR lancement. Essayez :
    echo   pip install uvicorn fastapi sqlalchemy httpx apscheduler
    pause
)

@echo off
echo 📤 Envoi des fichiers vers la preprod...

scp C:\Users\hamed\app-synclean\frontend\src\App.jsx root@76.13.50.206:/docker/synclean-preprod/frontend/src/App.jsx
if %errorlevel% neq 0 ( echo ❌ Erreur App.jsx & pause & exit /b 1 )
echo ✅ App.jsx envoyé

scp C:\Users\hamed\app-synclean\backend\main.py root@76.13.50.206:/docker/synclean-preprod/backend/main.py
if %errorlevel% neq 0 ( echo ❌ Erreur main.py & pause & exit /b 1 )
echo ✅ main.py envoyé

scp C:\Users\hamed\app-synclean\backend\database.py root@76.13.50.206:/docker/synclean-preprod/backend/database.py
if %errorlevel% neq 0 ( echo ❌ Erreur database.py & pause & exit /b 1 )
echo ✅ database.py envoyé

echo.
echo 🎉 Fichiers envoyés en preprod avec succès !
echo.
echo 🚀 Lancement du déploiement sur le VPS...
ssh root@76.13.50.206 "/docker/deploy-preprod.sh"
if %errorlevel% neq 0 ( echo ❌ Erreur déploiement & pause & exit /b 1 )

echo.
echo ✅ Déploiement préprod terminé !
pause

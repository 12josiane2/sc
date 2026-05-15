#!/bin/bash
set -e  # Arrête au premier échec

echo "🚀 Promotion preprod → prod..."
echo "📅 $(date '+%Y-%m-%d %H:%M:%S')"
echo ""

PREPROD_DIR="/docker/synclean-preprod"
PROD_DIR="/docker/synclean"
BACKUP_DIR="/docker/synclean-backup/$(date '+%Y%m%d_%H%M%S')"

# ── 1) Sauvegarde des fichiers prod actuels ──
echo "📦 Sauvegarde des fichiers prod..."
mkdir -p "$BACKUP_DIR"
cp "$PROD_DIR/frontend/src/App.jsx" "$BACKUP_DIR/App.jsx" 2>/dev/null || true
cp "$PROD_DIR/backend/main.py" "$BACKUP_DIR/main.py" 2>/dev/null || true
cp "$PROD_DIR/backend/database.py" "$BACKUP_DIR/database.py" 2>/dev/null || true
echo "   ✅ Backup → $BACKUP_DIR"

# ── 2) Vérifier que les fichiers preprod existent ──
echo ""
echo "🔍 Vérification des fichiers preprod..."
for f in "$PREPROD_DIR/frontend/src/App.jsx" "$PREPROD_DIR/backend/main.py" "$PREPROD_DIR/backend/database.py"; do
    if [ ! -f "$f" ]; then
        echo "   ❌ ERREUR : $f introuvable !"
        exit 1
    fi
    echo "   ✅ $(basename $f) — $(wc -c < "$f") octets"
done

# ── 3) Copier les fichiers source de preprod vers prod ──
echo ""
echo "📋 Copie preprod → prod..."
cp "$PREPROD_DIR/frontend/src/App.jsx" "$PROD_DIR/frontend/src/App.jsx"
cp "$PREPROD_DIR/backend/main.py" "$PROD_DIR/backend/main.py"
cp "$PREPROD_DIR/backend/database.py" "$PROD_DIR/backend/database.py"
echo "   ✅ Fichiers copiés : App.jsx, main.py, database.py"

# ── 4) Redémarrer le backend (volume — pas besoin de rebuild) ──
echo ""
echo "🔄 Redémarrage backend..."
docker compose -f "$PROD_DIR/docker-compose.yml" restart backend
sleep 3
# Vérifier que le backend est up
if docker compose -f "$PROD_DIR/docker-compose.yml" ps backend | grep -q "running\|Up"; then
    echo "   ✅ Backend redémarré"
else
    echo "   ❌ Backend KO — rollback..."
    cp "$BACKUP_DIR/main.py" "$PROD_DIR/backend/main.py"
    cp "$BACKUP_DIR/database.py" "$PROD_DIR/backend/database.py"
    docker compose -f "$PROD_DIR/docker-compose.yml" restart backend
    echo "   ⚠️  Rollback effectué"
    exit 1
fi

# ── 5) Rebuilder et redéployer le frontend ──
echo ""
echo "🏗️  Build frontend..."
cd "$PROD_DIR"
docker build -f Dockerfile.frontend -t synclean-frontend:latest . 
if [ $? -ne 0 ]; then
    echo "   ❌ Build frontend échoué — rollback..."
    cp "$BACKUP_DIR/App.jsx" "$PROD_DIR/frontend/src/App.jsx"
    docker build -f Dockerfile.frontend -t synclean-frontend:latest . 
    docker compose up -d frontend
    echo "   ⚠️  Rollback effectué"
    exit 1
fi
docker compose up -d frontend
echo "   ✅ Frontend redéployé"

# ── 6) Health check ──
echo ""
echo "🏥 Health check..."
sleep 5
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://synclean.ofaigroup.com/ 2>/dev/null || echo "000")
if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "304" ]; then
    echo "   ✅ Site accessible (HTTP $HTTP_CODE)"
else
    echo "   ⚠️  Site retourne HTTP $HTTP_CODE — vérifiez manuellement"
fi

# Vérifier l'API
API_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://synclean.ofaigroup.com/api/auth/setup 2>/dev/null || echo "000")
if [ "$API_CODE" = "200" ]; then
    echo "   ✅ API accessible (HTTP $API_CODE)"
else
    echo "   ⚠️  API retourne HTTP $API_CODE — vérifiez manuellement"
fi

echo ""
echo "🎉 Prod déployée sur https://synclean.ofaigroup.com"
echo "📦 Rollback disponible dans : $BACKUP_DIR"

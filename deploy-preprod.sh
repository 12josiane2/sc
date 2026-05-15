#!/bin/bash
echo "🚀 Build preprod..."

DATA=/docker/synclean-preprod/backend

# Créer les dossiers et fichiers manquants (sinon Docker crée des dossiers vides à leur place)
mkdir -p "$DATA" "$DATA/factures" "$DATA/photos_menage"
for f in app_config.json schedule_config.json staff_config.json reset_tokens.json \
         lists_config.json last_imports.json smtp_config.json admin_info.json; do
  [ ! -f "$DATA/$f" ] && echo "{}" > "$DATA/$f"
done
[ ! -f "$DATA/calsync.db" ] && touch "$DATA/calsync.db"

# Redémarrer le backend preprod (volume — pas besoin de rebuild)
# Si le conteneur n'existe pas, le recréer avec les bons volumes
if ! docker ps -q -f name=synclean-backend-preprod | grep -q .; then
  echo "⚙️  Recréation du backend preprod..."
  docker rm -f synclean-backend-preprod 2>/dev/null
  echo "{}" > "$DATA/tokens.json"
  docker run -d \
    --name synclean-backend-preprod \
    --restart unless-stopped \
    --network n8n_default \
    -v "$DATA/calsync.db:/app/calsync.db" \
    -v "$DATA/tokens.json:/app/tokens.json" \
    -v "$DATA/reset_tokens.json:/app/reset_tokens.json" \
    -v "$DATA/app_config.json:/app/app_config.json" \
    -v "$DATA/schedule_config.json:/app/schedule_config.json" \
    -v "$DATA/staff_config.json:/app/staff_config.json" \
    -v "$DATA/lists_config.json:/app/lists_config.json" \
    -v "$DATA/last_imports.json:/app/last_imports.json" \
    -v "$DATA/smtp_config.json:/app/smtp_config.json" \
    -v "$DATA/admin_info.json:/app/admin_info.json" \
    -v "$DATA/factures:/app/factures" \
    -v "$DATA/photos_menage:/app/photos_menage" \
    synclean-backend:latest
else
  docker restart synclean-backend-preprod
fi
echo "✅ Backend preprod redémarré"


# Rebuilder et redéployer le frontend preprod
cd /docker/synclean-preprod
docker build -f Dockerfile.frontend -t synclean-frontend:preprod . && \
docker rm -f synclean-frontend-preprod && \
docker run -d \
  --name synclean-frontend-preprod \
  --restart unless-stopped \
  --network n8n_default \
  --label "traefik.enable=true" \
  --label "traefik.http.routers.synclean-preprod.entrypoints=web,websecure" \
  --label "traefik.http.routers.synclean-preprod.rule=Host(\`preprod.ofaigroup.com\`)" \
  --label "traefik.http.routers.synclean-preprod.tls=true" \
  --label "traefik.http.routers.synclean-preprod.tls.certresolver=mytlschallenge" \
  --label "traefik.http.services.synclean-preprod.loadbalancer.server.port=80" \
  synclean-frontend:preprod && \
docker cp /docker/synclean-preprod/preprod.conf synclean-frontend-preprod:/etc/nginx/conf.d/default.conf && \
docker exec synclean-frontend-preprod nginx -s reload

# 🧹 SYNCLEAN — FastAPI + React + SQLite

Synchronisation des calendriers iCal Booking.com & Airbnb.

---

## 📁 Structure

```
app-synclean/
├── docker-compose.yml
├── backend/                   # FastAPI Python — port 8000
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .dockerignore
│   ├── main.py                ← ton fichier existant
│   ├── database.py            ← ton fichier existant
│   ├── calsync.db             ← ta base SQLite existante
│   ├── photos_menage/         ← tes photos existantes
│   ├── tokens.json
│   ├── staff_config.json
│   ├── smtp_config.json
│   └── schedule_config.json
└── frontend/                  # React Vite — port 5173
    ├── Dockerfile
    ├── .dockerignore
    └── ... (ton code React existant)
```

---

## 🚀 Démarrage

### 1. Copie tes fichiers existants

**Backend** → copie dans `app-synclean/backend/` :
- `main.py`
- `database.py`
- `calsync.db`
- `photos_menage/`
- `tokens.json`
- `staff_config.json`
- `smtp_config.json`
- `schedule_config.json`

**Frontend** → copie dans `app-synclean/frontend/` :
- `src/`
- `public/`
- `index.html`
- `package.json`
- `package-lock.json`
- `eslint.config.js`
- `.gitignore`
- `vite.config.js` (avec host: '0.0.0.0')

### 2. Vite config
Dans `frontend/vite.config.js` :
```js
server: {
  host: '0.0.0.0',
  port: 5173,
  strictPort: true,
}
```

### 3. Lancer Docker
```bash
docker compose up --build
```

---

## 🌐 Accès

| Service | URL |
|---------|-----|
| Frontend React | http://localhost:5173 |
| API FastAPI | http://localhost:8000 |
| Docs API (Swagger) | http://localhost:8000/docs |

---

## 🔧 Commandes utiles

```bash
docker compose up -d          # Démarrer en arrière-plan
docker compose down           # Arrêter
docker compose up --build     # Reconstruire
docker compose logs -f        # Voir les logs
docker compose logs -f backend  # Logs backend uniquement
docker exec -it synclean-backend bash  # Entrer dans le backend
```

---

## 💾 Données persistantes

Tous tes fichiers de données sont montés en volumes Docker :
- `calsync.db` → base SQLite
- `photos_menage/` → photos uploadées
- `tokens.json` → sessions auth
- `*_config.json` → configurations

Tes données ne seront jamais perdues même si tu relances les conteneurs.

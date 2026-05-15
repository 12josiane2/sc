"""
main.py — API backend SYNCLEAN
Synchronisation des calendriers iCal Booking.com & Airbnb

Démarrage :
    pip install fastapi uvicorn sqlalchemy httpx
    uvicorn main:app --reload
"""

import httpx
import re
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional, Optional as Opt, List

from pydantic import BaseModel as BM, field_validator
from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File, Form, Request
from fastapi.staticfiles import StaticFiles
import os, shutil, unicodedata
import csv, io
import openpyxl
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import (
    get_db, init_db,
    Calendar, Reservation, SyncLog, User, Achat, Avance,
)
try:
    from database import AuditLog
    _audit_enabled = True
except ImportError:
    AuditLog = None
    _audit_enabled = False


# ─── Lifecycle ────────────────────────────────────────────────────────────────

PHOTOS_DIR = "photos_menage"
os.makedirs(PHOTOS_DIR, exist_ok=True)
FACTURES_DIR = "factures"
os.makedirs(FACTURES_DIR, exist_ok=True)

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    # ── Migration : répare les réservations directes annulées par erreur ──
    try:
        from database import SessionLocal as _SL, Reservation as _R
        _db = _SL()
        wrongly_cancelled = _db.query(_R).filter(
            _R.resa_status == "cancelled",
            _R.uid.like("DIRECT-%"),
        ).all()
        if wrongly_cancelled:
            for _r in wrongly_cancelled:
                _r.resa_status = "active"
            _db.commit()
            print(f"✅ Migration : {len(wrongly_cancelled)} réservation(s) directe(s) restaurées")
        _db.close()
    except Exception as _e:
        print(f"⚠️  Migration directes : {_e}")
    yield

# ─── Auth JWT ────────────────────────────────────────────────────────────────
import hashlib, secrets
import json
from datetime import timedelta
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

SECRET_KEY  = "synclean-secret-2026-change-in-prod"
TOKEN_TTL   = 60 * 24 * 7  # minutes (7 jours)
TOKENS_FILE = "tokens.json"

security = HTTPBearer(auto_error=False)

def _load_tokens() -> dict:
    try:
        with open(TOKENS_FILE, "r") as f:
            data = json.load(f)
        # Nettoie les tokens expirés
        from datetime import datetime as DT
        now = DT.utcnow().isoformat()
        cleaned = {k: v for k, v in data.items() if v.get("exp", "") > now}
        return cleaned
    except Exception:
        return {}

def _save_tokens(tokens: dict):
    try:
        with open(TOKENS_FILE, "w") as f:
            json.dump(tokens, f)
    except Exception:
        pass

def hash_pwd(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def create_token(user) -> str:
    token = secrets.token_hex(32)
    from datetime import datetime as DT
    exp = (DT.utcnow() + timedelta(minutes=TOKEN_TTL)).isoformat()
    tokens = _load_tokens()
    tokens[token] = {
        "user_id":    user.id,
        "username":   user.username,
        "full_name":  user.full_name or user.username,
        "role":       user.role,
        "staff_name":   user.staff_name or "",
        "prenom":       user.prenom or "",
        "date_contrat": user.date_contrat or "",
        "exp":          exp,
    }
    _save_tokens(tokens)
    return token

def get_current_user(
    creds: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    if not creds:
        raise HTTPException(status_code=401, detail="Non authentifié")
    token = creds.credentials
    tokens = _load_tokens()
    data = tokens.get(token)
    if not data:
        raise HTTPException(status_code=401, detail="Token invalide ou expiré")
    return data

def require_role(*roles):
    """Dépendance qui vérifie que l'utilisateur a l'un des rôles requis."""
    def checker(user=Depends(get_current_user)):
        if user["role"] not in roles:
            raise HTTPException(status_code=403, detail="Accès refusé")
        return user
    return checker

require_admin      = require_role("admin")
require_gestionnaire = require_role("admin", "gestionnaire")
require_any        = require_role("admin", "gestionnaire", "femme_menage", "proprietaire")

class LoginRequest(BM):
    username: str
    password: str

class UserCreate(BM):
    username:     str
    password:     str
    full_name:    Opt[str] = ""
    email:        Opt[str] = ""
    role:         str = "gestionnaire"
    staff_name:   Opt[str] = ""
    prenom:       Opt[str] = ""
    date_contrat: Opt[str] = None

class UserUpdate(BM):
    full_name:    Opt[str] = None
    email:        Opt[str] = None
    role:         Opt[str] = None
    staff_name:   Opt[str] = None
    prenom:       Opt[str] = None
    date_contrat: Opt[str] = None
    password:     Opt[str] = None
    active:       Opt[bool] = None

class AccountSelfUpdate(BM):
    email:            Opt[str] = None
    current_password: Opt[str] = None
    new_password:     Opt[str] = None

app = FastAPI(
    title="SYNCLEAN API",
    description="Synchronisation des calendriers iCal Booking.com & Airbnb",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Schémas Pydantic ─────────────────────────────────────────────────────────

class CalendarCreate(BaseModel):
    name: str
    platform: str
    ical_url: Optional[str] = None
    active: bool = True
    proprietaire_id: Optional[int] = None
    pct_eden_flat: Optional[str] = None
    adresse: Optional[str] = None
    code_entree: Optional[str] = None
    code_entree_updated_at: Optional[str] = None
    deduction_charges: Optional[bool] = True
    identifiant_unique: Optional[str] = None
    nom_usuel: Optional[str] = None

class CalendarUpdate(BaseModel):
    name: Optional[str] = None
    platform: Optional[str] = None
    ical_url: Optional[str] = None
    active: Optional[bool] = None
    proprietaire_id: Optional[int] = None
    pct_eden_flat: Optional[str] = None
    adresse: Optional[str] = None
    code_entree: Optional[str] = None
    code_entree_updated_at: Optional[str] = None
    deduction_charges: Optional[bool] = None
    identifiant_unique: Optional[str] = None
    nom_usuel: Optional[str] = None

class CalendarOut(BaseModel):
    id: int
    name: str
    platform: str
    ical_url: Optional[str]
    active: bool
    proprietaire_id: Optional[int] = None
    pct_eden_flat: Optional[str] = None
    adresse: Optional[str] = None
    code_entree: Optional[str] = None
    code_entree_updated_at: Optional[str] = None
    deduction_charges: Optional[bool] = True
    identifiant_unique: Optional[str] = None
    nom_usuel: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    class Config:
        from_attributes = True

class ReservationOut(BaseModel):
    id: int
    calendar_id: int
    uid: Optional[str]
    summary: Optional[str]
    description: Optional[str]
    start_date: Optional[str]
    end_date: Optional[str]
    assigned_staff: Optional[str] = None
    date_menage: Optional[str] = None
    heure_menage: Optional[str] = None
    montant_location: Optional[str] = None
    resa_status: Optional[str] = "active"
    ack_at: Optional[str] = None
    synced_at: Optional[str] = None
    booking_ref: Optional[str] = None
    commission: Optional[str] = None
    old_end_date: Optional[str] = None
    billing_type: Optional[str] = None
    billing_montant: Optional[str] = None
    billing_quantite: Optional[str] = None
    prestations: Optional[List[dict]] = None

    @field_validator("prestations", mode="before")
    @classmethod
    def _parse_prestations(cls, v):
        if v is None or v == "":
            return None
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return None
        return v

    class Config:
        from_attributes = True

class SyncLogOut(BaseModel):
    id: int
    calendar_id: Optional[int]
    status: str
    message: Optional[str]
    events_found: int
    events_saved: int
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    class Config:
        from_attributes = True

class AuditLogOut(BaseModel):
    id: int
    username: str
    action: str
    entity: str
    entity_id: Optional[str] = None
    description: Optional[str] = None
    created_at: Optional[str] = None
    class Config:
        from_attributes = True

def audit(db, username: str, action: str, entity: str, entity_id=None, description: str = None):
    """Enregistre une action dans le journal de traçabilité."""
    if not _audit_enabled or AuditLog is None:
        return
    try:
        db.add(AuditLog(
            username=username,
            action=action,
            entity=entity,
            entity_id=str(entity_id) if entity_id else None,
            description=description,
        ))
        db.commit()
    except Exception as e:
        print(f"[Audit] Erreur enregistrement: {e}")

class SyncResult(BaseModel):
    calendar_id: int
    calendar_name: str
    status: str
    events_found: int
    events_saved: int
    message: str

class ReservationAssign(BaseModel):
    assigned_staff: Optional[str] = None

class ReservationPlanning(BaseModel):
    date_menage: Optional[str] = None
    heure_menage: Optional[str] = None


# ─── Parsing iCal ─────────────────────────────────────────────────────────────

def parse_ical(ics_text: str) -> list[dict]:
    events = []
    text = ics_text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n[ \t]", "", text)

    current = None
    raw_lines = []

    for line in text.split("\n"):
        if line.strip() == "BEGIN:VEVENT":
            current = {}
            raw_lines = []
        elif line.strip() == "END:VEVENT":
            if current is not None:
                current["raw_data"] = "\n".join(raw_lines)
                events.append(current)
            current = None
        elif current is not None:
            raw_lines.append(line)
            key, _, value = line.partition(":")
            key_base = key.split(";")[0].upper()

            if key_base == "UID":
                current["uid"] = value.strip()
            elif key_base in ("DTSTART", "DTSTART;VALUE=DATE"):
                current["start_date"] = value.strip()[:8]
            elif key_base in ("DTEND", "DTEND;VALUE=DATE"):
                current["end_date"] = value.strip()[:8]
            elif key_base == "SUMMARY":
                current["summary"] = value.strip()
            elif key_base == "DESCRIPTION":
                current["description"] = value.strip().replace("\\n", "\n")
            elif key_base == "STATUS":
                current["status"] = value.strip().upper()

    return events


async def fetch_ical(url: str) -> str:
    """
    Télécharge le fichier iCal.
    Essaie plusieurs stratégies pour contourner les blocages Airbnb/Booking.
    """
    strategies = [
        # Stratégie 1 : headers navigateur Chrome (contourne Airbnb)
        {
            "headers": {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Accept": "text/calendar, text/html, */*;q=0.8",
                "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
                "Accept-Encoding": "gzip, deflate, br",
                "Cache-Control": "no-cache",
            },
            "verify": True,
            "timeout": 45,
        },
        # Stratégie 2 : iCal reader générique
        {
            "headers": {
                "User-Agent": "CalDAV/iCal-Reader/1.0",
                "Accept": "text/calendar, */*",
            },
            "verify": False,
            "timeout": 30,
        },
        # Stratégie 3 : sans headers personnalisés
        {
            "headers": {},
            "verify": False,
            "timeout": 30,
        },
    ]

    errors = []

    for i, strat in enumerate(strategies, 1):
        try:
            async with httpx.AsyncClient(
                timeout=strat["timeout"],
                follow_redirects=True,
                verify=strat["verify"],
            ) as client:
                response = await client.get(url, headers=strat["headers"])
                response.raise_for_status()
                content = response.text
                if "BEGIN:VCALENDAR" in content:
                    return content
                errors.append(f"#{i}: réponse reçue mais pas un iCal valide (HTTP {response.status_code})")
        except httpx.HTTPStatusError as e:
            errors.append(f"#{i}: HTTP {e.response.status_code}")
        except httpx.TimeoutException:
            errors.append(f"#{i}: timeout")
        except Exception as e:
            errors.append(f"#{i}: {type(e).__name__}: {str(e)[:100]}")

    raise Exception("Échec après 3 tentatives — " + " | ".join(errors))


@app.get("/api/auth/setup", tags=["Auth"])
def check_setup(db: Session = Depends(get_db)):
    """Diagnostic : vérifie que la table users existe et a des utilisateurs."""
    try:
        count = db.query(User).count()
        admins = db.query(User).filter(User.role == "admin").count()
        return {"users_count": count, "admins_count": admins, "status": "ok"}
    except Exception as e:
        return {"error": str(e), "status": "error"}

@app.post("/api/auth/login", tags=["Auth"])
def login(data: LoginRequest, db: Session = Depends(get_db)):
    # Accepter connexion par username OU email
    user = db.query(User).filter(User.username == data.username, User.active == True).first()
    if not user:
        user = db.query(User).filter(User.email == data.username, User.active == True).first()
    if not user or user.hashed_password != hash_pwd(data.password):
        if user:
            print(f"[Login] FAIL user='{data.username}' stored_hash={user.hashed_password[:16]}... attempt_hash={hash_pwd(data.password)[:16]}...", flush=True)
        raise HTTPException(status_code=401, detail="Identifiants incorrects")
    token = create_token(user)
    audit(db, user.username, "login", "user", user.id, f"Connexion ({user.role})")
    return {
        "token":        token,
        "user_id":      user.id,
        "username":     user.username,
        "full_name":    user.full_name or user.username,
        "email":        user.email or "",
        "role":         user.role,
        "staff_name":   user.staff_name or "",
        "prenom":       user.prenom or "",
        "date_contrat": user.date_contrat or "",
    }


# ─── Mot de passe oublié ──────────────────────────────────────────────────────

RESET_TOKENS_FILE = "reset_tokens.json"

def _load_reset_tokens() -> dict:
    try:
        with open(RESET_TOKENS_FILE, "r") as f:
            data = json.load(f)
        now = datetime.utcnow().isoformat()
        return {k: v for k, v in data.items() if v.get("exp", "") > now}
    except:
        return {}

def _save_reset_tokens(tokens: dict):
    try:
        with open(RESET_TOKENS_FILE, "w") as f:
            json.dump(tokens, f)
    except:
        pass

class ForgotPasswordRequest(BM):
    email: str

class ResetPasswordRequest(BM):
    token: str
    new_password: str

@app.post("/api/auth/forgot-password", tags=["Auth"])
def forgot_password(data: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    """Envoie un lien de réinitialisation par email."""
    email = data.email.strip().lower()
    if not email:
        raise HTTPException(400, "Email requis")

    user = db.query(User).filter(User.email == email, User.active == True).first()
    if not user:
        # On ne révèle pas si l'email existe ou non
        return {"status": "ok", "message": "Si cette adresse est associée à un compte, un email a été envoyé."}

    # Générer un token unique
    import secrets
    token = secrets.token_urlsafe(32)
    tokens = _load_reset_tokens()
    tokens[token] = {
        "user_id": user.id,
        "username": user.username,
        "email": email,
        "exp": (datetime.utcnow() + timedelta(hours=1)).isoformat(),
    }
    _save_reset_tokens(tokens)

    # Construire le lien de réinitialisation
    # Utiliser l'URL du frontend (détection via Referer ou fallback)
    # Construire le lien avec l'origin du frontend (local ou prod)
    origin = request.headers.get("origin") or "https://synclean.ofaigroup.com"
    reset_link = f"{origin}/?reset={token}"

    # Envoyer l'email
    cfg = load_smtp_config()
    if cfg.get("smtp_host") and cfg.get("sender_email"):
        body = (
            f"Bonjour {user.full_name or user.username},\n\n"
            f"Vous avez demandé la réinitialisation de votre mot de passe SYNCLEAN.\n\n"
            f"Cliquez sur le lien ci-dessous pour définir un nouveau mot de passe :\n"
            f"{reset_link}\n\n"
            f"Ce lien est valable 1 heure.\n\n"
            f"Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.\n\n"
            f"— SYNCLEAN"
        )
        try:
            _send_email(cfg, email, "SYNCLEAN — Réinitialisation du mot de passe", body)
        except Exception as e:
            print(f"[ResetPwd] Erreur envoi email: {e}", flush=True)
            raise HTTPException(500, "Erreur envoi email. Contactez l'administrateur.")
    else:
        raise HTTPException(500, "Configuration SMTP manquante. Contactez l'administrateur.")

    audit(db, user.username, "reset_request", "user", user.id, f"Demande réinitialisation mot de passe")
    return {"status": "ok", "message": "Si cette adresse est associée à un compte, un email a été envoyé."}


@app.post("/api/auth/reset-password", tags=["Auth"])
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Réinitialise le mot de passe avec un token valide."""
    if not data.new_password or len(data.new_password) < 6:
        raise HTTPException(400, "Le mot de passe doit contenir au moins 6 caractères")

    tokens = _load_reset_tokens()
    token_data = tokens.get(data.token)
    if not token_data:
        raise HTTPException(400, "Lien expiré ou invalide. Refaites une demande.")

    user = db.query(User).filter(User.id == token_data["user_id"], User.active == True).first()
    if not user:
        raise HTTPException(400, "Utilisateur introuvable")

    new_pwd = data.new_password.strip()
    user.hashed_password = hash_pwd(new_pwd)
    db.commit()
    db.refresh(user)
    # Vérification immédiate
    print(f"[ResetPwd] User '{user.username}' password reset. Hash={user.hashed_password[:16]}... Verify={user.hashed_password == hash_pwd(new_pwd)}", flush=True)

    # Supprimer le token de reset utilisé
    del tokens[data.token]
    _save_reset_tokens(tokens)

    # Invalider toutes les sessions existantes de cet utilisateur
    auth_tokens = _load_tokens()
    auth_tokens = {k: v for k, v in auth_tokens.items() if v.get("user_id") != user.id}
    _save_tokens(auth_tokens)

    audit(db, user.username, "reset_password", "user", user.id, f"Mot de passe réinitialisé")
    return {"status": "ok", "message": "Mot de passe modifié avec succès."}

@app.post("/api/auth/logout", tags=["Auth"])
def logout(creds: HTTPAuthorizationCredentials = Depends(security)):
    if creds:
        tokens = _load_tokens()
        tokens.pop(creds.credentials, None)
        _save_tokens(tokens)
    return {"status": "ok"}

@app.get("/api/auth/me", tags=["Auth"])
def me(user=Depends(get_current_user)):
    return user

@app.get("/api/users", tags=["Users"])
def list_users(db: Session = Depends(get_db), _=Depends(require_admin)):
    users = db.query(User).all()
    return [{"id": u.id, "username": u.username, "full_name": u.full_name,
             "email": u.email, "role": u.role, "staff_name": u.staff_name,
             "prenom": u.prenom or "", "date_contrat": u.date_contrat or "",
             "active": u.active, "created_at": str(u.created_at)} for u in users]

@app.post("/api/users", tags=["Users"])
def create_user(data: UserCreate, db: Session = Depends(get_db), current_user=Depends(require_admin)):
    if db.query(User).filter(User.username == data.username).first():
        raise HTTPException(status_code=400, detail="Ce nom d'utilisateur existe déjà")
    if data.email and data.email.strip():
        existing = db.query(User).filter(User.email == data.email.strip()).first()
        if existing:
            raise HTTPException(status_code=400, detail=f"Cet email est déjà utilisé par le compte '{existing.username}'")
    user = User(
        username=data.username, full_name=data.full_name, email=data.email,
        hashed_password=hash_pwd(data.password), role=data.role,
        staff_name=data.staff_name, prenom=data.prenom or "", date_contrat=data.date_contrat, active=True,
    )
    db.add(user); db.commit(); db.refresh(user)
    audit(db, current_user["username"], "create", "user", user.id, f"Création utilisateur {user.username} ({user.role})")
    return {"id": user.id, "username": user.username, "role": user.role}

@app.patch("/api/users/{user_id}", tags=["Users"])
def update_user(user_id: int, data: UserUpdate, db: Session = Depends(get_db), current_user=Depends(require_admin)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur non trouvé")
    if data.full_name  is not None: user.full_name  = data.full_name
    if data.email      is not None:
        if data.email.strip():
            existing = db.query(User).filter(User.email == data.email.strip(), User.id != user_id).first()
            if existing:
                raise HTTPException(status_code=400, detail=f"Cet email est déjà utilisé par le compte '{existing.username}'")
        user.email = data.email
    if data.role       is not None: user.role       = data.role
    if data.staff_name  is not None: user.staff_name  = data.staff_name
    if data.prenom      is not None: user.prenom      = data.prenom
    if data.date_contrat is not None: user.date_contrat = data.date_contrat
    if data.active     is not None: user.active     = data.active
    if data.password:               user.hashed_password = hash_pwd(data.password)
    db.commit()
    audit(db, current_user["username"], "update", "user", user_id, f"Modification utilisateur {user.username}")
    return {"status": "ok"}

@app.delete("/api/users/{user_id}", tags=["Users"])
def delete_user(user_id: int, db: Session = Depends(get_db), current_user=Depends(require_admin)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur non trouvé")
    if user.role == "admin" and db.query(User).filter(User.role == "admin").count() <= 1:
        raise HTTPException(status_code=400, detail="Impossible de supprimer le dernier admin")
    audit(db, current_user["username"], "delete", "user", user_id, f"Suppression utilisateur {user.username}")
    db.delete(user); db.commit()
    return {"status": "ok"}

@app.patch("/api/users/{user_id}/account", tags=["Users"])
def update_own_account(
    user_id: int,
    data: AccountSelfUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Permet à tout utilisateur de modifier son propre email et/ou mot de passe."""
    if current_user["user_id"] != user_id and current_user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Accès refusé")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur non trouvé")
    changes = []
    if data.email is not None:
        new_email = data.email.strip()
        if new_email != (user.email or ""):
            if new_email:
                existing = db.query(User).filter(User.email == new_email, User.id != user_id).first()
                if existing:
                    raise HTTPException(status_code=400, detail=f"Cet email est déjà utilisé par un autre compte")
            user.email = new_email
            changes.append("email")
    if data.new_password:
        if not data.current_password:
            raise HTTPException(status_code=400, detail="Mot de passe actuel requis")
        if user.hashed_password != hash_pwd(data.current_password):
            raise HTTPException(status_code=401, detail="Mot de passe actuel incorrect")
        if len(data.new_password) < 6:
            raise HTTPException(status_code=400, detail="Mot de passe trop court (minimum 6 caractères)")
        user.hashed_password = hash_pwd(data.new_password)
        changes.append("mot de passe")
    if changes:
        db.commit()
        audit(db, current_user["username"], "update", "user", user_id, f"Modification compte : {', '.join(changes)}")
    return {"status": "ok", "changes": changes, "email": user.email}


# ─── Routes : Listes configurables (sync serveur) ────────────────────────────

LISTS_CONFIG_FILE = "lists_config.json"

def _load_lists():
    try:
        with open(LISTS_CONFIG_FILE, "r", encoding="utf-8") as f:
            return _json.load(f)
    except:
        return {
            "liste_achats": ["Produits ménagers", "Produits de toilette", "Épicerie", "Laverie machine", "Autre"],
            "liste_prestations": ["Lit bébé", "Parking", "Ménage", "Linge de lit", "Serviettes"],
            "liste_avances": ["Ménage", "Laverie machine", "Épicerie", "Achats divers"],
        }

def _save_lists(data: dict):
    with open(LISTS_CONFIG_FILE, "w", encoding="utf-8") as f:
        _json.dump(data, f, indent=2, ensure_ascii=False)


@app.get("/api/lists", tags=["Config"])
def get_lists(_=Depends(get_current_user)):
    """Retourne les listes configurables (achats, prestations, avances)."""
    return _load_lists()


@app.post("/api/lists", tags=["Config"])
def save_lists(payload: dict, current_user=Depends(require_admin)):
    """Enregistre les listes configurables (admin uniquement)."""
    current = _load_lists()
    for key in ["liste_achats", "liste_prestations", "liste_avances"]:
        if key in payload and isinstance(payload[key], list):
            current[key] = payload[key]
    _save_lists(current)
    return {"status": "ok"}


# ─── Routes : Informations administratives ────────────────────────────────────

ADMIN_INFO_FILE = "admin_info.json"

def _load_admin_info():
    # Priorité à app_config.json, fallback sur admin_info.json
    cfg = _load_app_config()
    if "admin_info" in cfg:
        return cfg["admin_info"]
    try:
        with open(ADMIN_INFO_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except:
        return {"raisonSociale": "", "adresse": "", "siret": ""}

@app.get("/api/admin-info", tags=["Config"])
def get_admin_info(_=Depends(get_current_user)):
    """Retourne les informations administratives."""
    cfg = _load_app_config()
    return cfg.get("admin_info", {"raisonSociale": "", "adresse": "", "siret": ""})

@app.post("/api/admin-info", tags=["Config"])
def save_admin_info(payload: dict, current_user=Depends(require_admin)):
    """Enregistre les informations administratives (admin uniquement)."""
    cfg = _load_app_config()
    info = cfg.get("admin_info", {"raisonSociale": "", "adresse": "", "siret": ""})
    for key in ["raisonSociale", "adresse", "siret"]:
        if key in payload:
            info[key] = str(payload[key]).strip()
    cfg["admin_info"] = info
    _save_app_config(cfg)
    return {"status": "ok"}


@app.get("/api/proprietaires", tags=["Users"])
def list_proprietaires(db: Session = Depends(get_db), _=Depends(require_any)):
    """Liste les propriétaires (id, nom, prénom) pour les décomptes."""
    users = db.query(User).filter(User.role == "proprietaire").all()
    return [{"id": u.id, "username": u.username, "full_name": u.full_name or "",
             "prenom": u.prenom or "", "email": u.email or ""} for u in users]


# ─── Routes : Calendriers ─────────────────────────────────────────────────────

@app.get("/api/calendars", response_model=list[CalendarOut], tags=["Calendriers"])
def list_calendars(db: Session = Depends(get_db)):
    return db.query(Calendar).order_by(Calendar.id).all()


@app.post("/api/calendars", response_model=CalendarOut, status_code=status.HTTP_201_CREATED, tags=["Calendriers"])
def create_calendar(data: CalendarCreate, db: Session = Depends(get_db), current_user=Depends(require_any)):
    if data.platform not in ("booking", "airbnb", "direct"):
        raise HTTPException(status_code=400, detail="platform doit être 'booking', 'airbnb' ou 'direct'")
    cal = Calendar(
        name=data.name, platform=data.platform,
        ical_url=str(data.ical_url) if data.ical_url else None,
        active=data.active, proprietaire_id=data.proprietaire_id, pct_eden_flat=data.pct_eden_flat,
        adresse=data.adresse, deduction_charges=data.deduction_charges,
        identifiant_unique=data.identifiant_unique, nom_usuel=data.nom_usuel,
    )
    db.add(cal); db.commit(); db.refresh(cal)
    audit(db, current_user["username"], "create", "calendar", cal.id, f"Création logement '{cal.name}'")
    return cal

@app.get("/api/calendars/{calendar_id}", response_model=CalendarOut, tags=["Calendriers"])
def get_calendar(calendar_id: int, db: Session = Depends(get_db)):
    cal = db.query(Calendar).filter(Calendar.id == calendar_id).first()
    if not cal:
        raise HTTPException(status_code=404, detail="Calendrier introuvable")
    return cal

@app.patch("/api/calendars/{calendar_id}", response_model=CalendarOut, tags=["Calendriers"])
def update_calendar(calendar_id: int, data: CalendarUpdate, db: Session = Depends(get_db), current_user=Depends(require_any)):
    cal = db.query(Calendar).filter(Calendar.id == calendar_id).first()
    if not cal:
        raise HTTPException(status_code=404, detail="Calendrier introuvable")
    update_data = data.model_dump(exclude_unset=True)
    if "code_entree" in update_data:
        update_data["code_entree_updated_at"] = datetime.utcnow().isoformat()
    for field, value in update_data.items():
        setattr(cal, field, value)
    cal.updated_at = datetime.utcnow()
    db.commit(); db.refresh(cal)
    audit(db, current_user["username"], "update", "calendar", cal.id, f"Modification logement '{cal.name}'")
    return cal

@app.delete("/api/calendars/{calendar_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["Calendriers"])
def delete_calendar(calendar_id: int, db: Session = Depends(get_db), current_user=Depends(require_any)):
    cal = db.query(Calendar).filter(Calendar.id == calendar_id).first()
    if not cal:
        raise HTTPException(status_code=404, detail="Calendrier introuvable")
    audit(db, current_user["username"], "delete", "calendar", calendar_id, f"Suppression logement '{cal.name}'")
    db.delete(cal); db.commit()


# ─── Routes : Synchronisation ─────────────────────────────────────────────────

@app.post("/api/sync/{calendar_id}", response_model=SyncResult, tags=["Synchronisation"])
async def sync_one_calendar(calendar_id: int, db: Session = Depends(get_db)):
    cal = db.query(Calendar).filter(Calendar.id == calendar_id).first()
    if not cal:
        raise HTTPException(status_code=404, detail="Calendrier introuvable")
    if not cal.ical_url:
        raise HTTPException(status_code=400, detail="Ce calendrier n'a pas d'URL iCal configurée")

    log = SyncLog(calendar_id=cal.id, status="running", started_at=datetime.utcnow())
    db.add(log)
    db.commit()

    try:
        ics_text = await fetch_ical(cal.ical_url)
        events = parse_ical(ics_text)
        now_iso = datetime.utcnow().isoformat()

        # ── Sync différentielle par UID ─────────────────────────────────────
        # Réservations existantes indexées par UID — on exclut les directes (DIRECT-)
        existing = {r.uid: r for r in db.query(Reservation).filter(
            Reservation.calendar_id == cal.id,
            Reservation.uid != None,
        ).all() if not (r.uid or "").startswith("DIRECT-")}
        # Réservations sans UID (legacy, non-directes) — on les supprime et recrée
        db.query(Reservation).filter(
            Reservation.calendar_id == cal.id,
            Reservation.uid == None,
        ).delete()

        incoming_uids = set()
        n_new = n_modified = n_unchanged = 0

        for ev in events:
            uid = ev.get("uid")
            ical_status = ev.get("status", "CONFIRMED")
            is_cancelled = ical_status in ("CANCELLED", "CANCELED")
            incoming_uids.add(uid)

            if uid and uid in existing:
                r = existing[uid]
                # Détecter modification
                changed = (
                    r.start_date != ev.get("start_date") or
                    r.end_date   != ev.get("end_date")   or
                    r.summary    != ev.get("summary")
                )
                if is_cancelled:
                    if r.resa_status != "cancelled":
                        r.resa_status = "cancelled"
                        r.synced_at = now_iso
                        n_modified += 1
                elif changed:
                    r.start_date  = ev.get("start_date")
                    r.end_date    = ev.get("end_date")
                    r.summary     = ev.get("summary")
                    r.description = ev.get("description")
                    r.raw_data    = ev.get("raw_data")
                    r.synced_at   = now_iso
                    # Ne pas écraser si déjà acquitté comme modified
                    if r.resa_status not in ("modified",):
                        r.resa_status = "modified"
                    n_modified += 1
                else:
                    # Pas de changement, mais corriger le statut si sans nom/montant
                    if r.resa_status in ("new", "active", None) and not (r.summary or "").strip() and not r.montant_location:
                        r.resa_status = "pending"
                    n_unchanged += 1
            else:
                # Nouvelle réservation
                summary = ev.get("summary") or ""
                has_name = bool(summary.strip())
                new_status = "cancelled" if is_cancelled else ("pending" if not has_name else "new")
                r = Reservation(
                    calendar_id=cal.id,
                    uid=uid,
                    summary=summary or None,
                    description=ev.get("description"),
                    start_date=ev.get("start_date"),
                    end_date=ev.get("end_date"),
                    raw_data=ev.get("raw_data"),
                    synced_at=now_iso,
                    resa_status=new_status,
                )
                db.add(r)
                n_new += 1

        # Réservations disparues de l'iCal → annulées ou en attente
        today_str = datetime.utcnow().strftime("%Y-%m-%d")
        for uid, r in existing.items():
            if uid.startswith("DIRECT-"):
                continue  # réservation directe, hors sync iCal
            if uid not in incoming_uids and r.resa_status not in ("cancelled", "pending", "terminée"):
                end_str = (r.end_date or "")[:10]
                if end_str and end_str < today_str:
                    # Séjour passé → en attente de confirmation par l'import Excel
                    r.resa_status = "pending"
                else:
                    # Séjour futur disparu → annulation réelle
                    r.resa_status = "cancelled"
                r.synced_at = now_iso
                n_modified += 1

        saved = n_new + n_modified + n_unchanged
        db.commit()

        log.status = "success"
        log.events_found = len(events)
        log.events_saved = saved
        log.message = f"{n_new} nouvelles · {n_modified} modifiées · {n_unchanged} inchangées"
        log.finished_at = datetime.utcnow()
        db.commit()

        return SyncResult(
            calendar_id=cal.id,
            calendar_name=cal.name,
            status="success",
            events_found=len(events),
            events_saved=saved,
            message=log.message,
        )

    except Exception as e:
        msg = str(e)[:500]
        log.status = "error"
        log.message = msg
        log.finished_at = datetime.utcnow()
        db.commit()
        raise HTTPException(status_code=500, detail=msg)


@app.post("/api/sync/all", response_model=list[SyncResult], tags=["Synchronisation"])
async def sync_all_calendars(db: Session = Depends(get_db)):
    """
    Synchronise tous les calendriers actifs.
    Les erreurs individuelles n'interrompent pas les autres syncs.
    """
    calendars = db.query(Calendar).filter(
        Calendar.active == True,
        Calendar.ical_url != None,
        Calendar.ical_url != "",
    ).all()

    if not calendars:
        return []

    results = []
    for cal in calendars:
        log = SyncLog(calendar_id=cal.id, status="running", started_at=datetime.utcnow())
        db.add(log)
        db.commit()

        try:
            ics_text = await fetch_ical(cal.ical_url)
            events = parse_ical(ics_text)

            db.query(Reservation).filter(Reservation.calendar_id == cal.id).delete()

            saved = 0
            for ev in events:
                r = Reservation(
                    calendar_id=cal.id,
                    uid=ev.get("uid"),
                    summary=ev.get("summary"),
                    description=ev.get("description"),
                    start_date=ev.get("start_date"),
                    end_date=ev.get("end_date"),
                    raw_data=ev.get("raw_data"),
                    synced_at=datetime.utcnow(),
                )
                db.add(r)
                saved += 1

            db.commit()

            log.status = "success"
            log.events_found = len(events)
            log.events_saved = saved
            log.message = f"{saved} réservation(s)"
            log.finished_at = datetime.utcnow()
            db.commit()

            results.append(SyncResult(
                calendar_id=cal.id,
                calendar_name=cal.name,
                status="success",
                events_found=len(events),
                events_saved=saved,
                message=log.message,
            ))

        except Exception as e:
            msg = str(e)[:500]
            log.status = "error"
            log.message = msg
            log.finished_at = datetime.utcnow()
            db.commit()

            results.append(SyncResult(
                calendar_id=cal.id,
                calendar_name=cal.name,
                status="error",
                events_found=0,
                events_saved=0,
                message=msg,
            ))

    return results


@app.get("/api/last-imports", tags=["Config"])
def get_last_imports(db: Session = Depends(get_db), _=Depends(get_current_user)):
    """Retourne les dates des dernières synchronisations/imports."""
    data = {}
    try:
        with open("last_imports.json", "r") as f:
            data = json.load(f)
    except: pass
    # Ajouter la dernière sync iCal depuis les logs
    try:
        last_log = db.query(SyncLog).filter(SyncLog.status == "success").order_by(SyncLog.finished_at.desc()).first()
        if last_log and last_log.finished_at:
            data["ical"] = str(last_log.finished_at)
    except: pass
    return data


# ─── Configuration persistante (app_config.json) ─────────────────────────────

APP_CONFIG_FILE = "app_config.json"

def _load_app_config() -> dict:
    try:
        with open(APP_CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except:
        return {}

def _save_app_config(data: dict):
    with open(APP_CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

@app.get("/api/app-config/{key}", tags=["Config"])
def get_app_config(key: str, _=Depends(get_current_user)):
    """Récupère une clé de configuration."""
    cfg = _load_app_config()
    return cfg.get(key, {})

@app.post("/api/app-config/{key}", tags=["Config"])
def save_app_config(key: str, payload: dict, _=Depends(require_any)):
    """Enregistre une clé de configuration."""
    cfg = _load_app_config()
    cfg[key] = payload
    _save_app_config(cfg)
    return {"status": "ok"}


# ─── Routes : Réservations ────────────────────────────────────────────────────

@app.get("/api/reservations", response_model=list[ReservationOut], tags=["Réservations"])
def list_reservations(
    calendar_id: Optional[int] = None,
    platform: Optional[str] = None,
    db: Session = Depends(get_db),
    _=Depends(require_any),
):
    q = db.query(Reservation).join(Calendar)
    if calendar_id:
        q = q.filter(Reservation.calendar_id == calendar_id)
    if platform:
        q = q.filter(Calendar.platform == platform)
    return q.order_by(Reservation.start_date).all()


@app.get("/api/reservations/{reservation_id}", response_model=ReservationOut, tags=["Réservations"])
def get_reservation(reservation_id: int, db: Session = Depends(get_db), _=Depends(require_any)):
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    return r


# ─── Routes : Logs ────────────────────────────────────────────────────────────

class ReservationMontant(BM):
    montant_location: Opt[str] = None

class ReservationAck(BM):
    pass  # double-clic = acquittement

class AckBody(BM):
    old_end_date: Opt[str] = None

@app.patch("/api/reservations/{reservation_id}/ack", response_model=ReservationOut, tags=["Réservations"])
def ack_reservation(reservation_id: int, body: AckBody = None, db: Session = Depends(get_db), _=Depends(require_any)):
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    r.resa_status = "active"
    r.ack_at = datetime.utcnow().isoformat()
    # Stocker l'ancienne date de départ si fournie et si une femme de ménage est affectée
    if body and body.old_end_date:
        r.old_end_date = body.old_end_date
    db.commit(); db.refresh(r)
    return r

class ReservationDirect(BM):
    calendar_id:      int
    uid:              Opt[str] = None
    summary:          Opt[str] = None
    description:      Opt[str] = None
    start_date:       Opt[str] = None
    end_date:         Opt[str] = None
    montant_location: Opt[str] = None
    resa_status:      Opt[str] = "active"
    billing_type:     Opt[str] = None
    billing_montant:  Opt[str] = None
    billing_quantite: Opt[str] = None
    prestations:      Opt[List[dict]] = None

# ─── Enrichissement depuis Excel Booking ────────────────────────────────────
MONTHS_FR = {
    "janvier":1,"février":2,"mars":3,"avril":4,"mai":5,"juin":6,
    "juillet":7,"août":8,"septembre":9,"octobre":10,"novembre":11,"décembre":12
}

def _parse_fr_date(s: str) -> str:
    """Convertit '4 mars 2026', '04/03/2026', '2026-03-04', '2026-03-04T00:00:00.000Z', etc. en 'YYYY-MM-DD'."""
    s = (s or "").replace("\xa0", " ").replace("\u202f", " ").strip()
    if not s:
        return ""
    # ISO avec T et timezone (SheetJS dates)
    if "T" in s:
        s = s.split("T")[0]
    # Format français "4 mars 2026"
    parts = s.split()
    if len(parts) == 3:
        try:
            d, m, y = parts
            mi = MONTHS_FR.get(m.lower(), 0)
            if mi > 0:
                return f"{int(y)}-{mi:02d}-{int(d):02d}"
        except:
            pass
    # Formats numériques
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%m/%d/%Y", "%d.%m.%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except:
            pass
    # Serial Excel number (jours depuis 1899-12-30)
    try:
        serial = float(s)
        if 1 < serial < 100000:
            base = datetime(1899, 12, 30)
            return (base + timedelta(days=int(serial))).strftime("%Y-%m-%d")
    except:
        pass
    return s[:10] if len(s) >= 10 else s

def _norm_date(d: str) -> str:
    """Normalise une date stockée en base vers YYYY-MM-DD."""
    d = (str(d) or "").strip().replace("/", "-").replace("\xa0", " ")
    if len(d) == 8 and d.isdigit():
        return f"{d[:4]}-{d[4:6]}-{d[6:8]}"
    parts = d.split("-")
    if len(parts) == 3 and len(parts[0]) == 2:
        return f"{parts[2]}-{parts[1]}-{parts[0]}"
    return d[:10] if len(d) >= 10 else d

def _fuzzy_match_calendar(name: str, calendars) -> Optional[int]:
    """Correspondance logement par nom exact d'abord, puis mots en commun."""
    name_low = name.lower().strip()
    for c in calendars:
        if c.name.lower().strip() == name_low:
            return c.id
    words = set(w for w in name_low.split() if len(w) > 2)
    best_score, best_id = 0, None
    for c in calendars:
        cal_words = set(w for w in c.name.lower().split() if len(w) > 2)
        score = len(words & cal_words)
        if score > best_score:
            best_score, best_id = score, c.id
    return best_id if best_score >= 2 else None

def _xls_to_csv(content_bytes: bytes, filename: str) -> str:
    """Convertit XLS/XLSX/CSV en CSV texte.
    Détecte le format par magic bytes plutôt que par extension."""
    print(f"[xls_to_csv] filename={filename!r}, size={len(content_bytes)}", flush=True)

    # CSV brut
    if filename.lower().endswith(".csv"):
        return content_bytes.decode("utf-8-sig", errors="replace")

    # Détection par magic bytes
    is_xls  = content_bytes[:2] == b'\xd0\xcf'  # Compound Document (XLS)
    is_xlsx = content_bytes[:2] == b'PK'          # ZIP (XLSX)

    if is_xls:
        print("[xls_to_csv] Détecté XLS (magic D0CF)", flush=True)
        try:
            import xlrd
            wb = xlrd.open_workbook(file_contents=content_bytes)
            ws = wb.sheet_by_index(0)
            output = io.StringIO()
            writer = csv.writer(output)
            for row_idx in range(ws.nrows):
                row = []
                for col_idx in range(ws.ncols):
                    cell = ws.cell(row_idx, col_idx)
                    if cell.ctype == xlrd.XL_CELL_DATE:
                        try:
                            dt = xlrd.xldate_as_datetime(cell.value, wb.datemode)
                            row.append(dt.strftime("%Y-%m-%d"))
                        except Exception:
                            row.append(str(cell.value))
                    else:
                        row.append(str(cell.value) if cell.value is not None else "")
                writer.writerow(row)
            print(f"[xls_to_csv] XLS converti OK : {ws.nrows} lignes", flush=True)
            return output.getvalue()
        except Exception as e:
            print(f"[xls_to_csv] ERREUR xlrd: {e}", flush=True)
            raise HTTPException(400, f"Impossible de lire le fichier .xls : {e}")

    # XLSX ou extension inconnue → openpyxl
    print("[xls_to_csv] Détecté XLSX/autre, essai openpyxl", flush=True)
    try:
        wb = openpyxl.load_workbook(io.BytesIO(content_bytes), data_only=True)
    except Exception as e:
        raise HTTPException(400, f"Impossible de lire le fichier Excel : {e}")
    ws = wb.active
    output = io.StringIO()
    writer = csv.writer(output)
    for row in ws.iter_rows(values_only=True):
        writer.writerow([str(v) if v is not None else "" for v in row])
    print(f"[xls_to_csv] XLSX converti OK", flush=True)
    return output.getvalue()

class EnrichResult(BM):
    total:   int
    updated: int
    skipped: int
    errors:  List[str]
    details: List[dict]
    columns_detected: Optional[dict] = None

class RowsPayload(BM):
    rows: List[dict]

@app.post("/api/reservations/enrich-excel", tags=["Réservations"])
async def enrich_from_excel(
    payload: RowsPayload,
    db: Session = Depends(get_db),
    _=Depends(require_any),
):
    """Enrichit les réservations existantes via données Excel parsées côté client."""
    rows = payload.rows
    print(f"[Enrich] {len(rows)} lignes reçues", flush=True)
    if rows:
        print(f"[Enrich] Colonnes: {list(rows[0].keys())}", flush=True)

    # Normalise les noms de colonnes pour matching robuste
    def _norm_col(s: str) -> str:
        import unicodedata
        s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
        # Normaliser apostrophes et guillemets
        s = s.replace("\u2019", "'").replace("\u2018", "'").replace("`", "'")
        return s.lower().strip().replace("\xa0", " ").replace("\u202f", " ")

    # Mapping colonnes attendues → clés normalisées
    COL_MAP = {
        "identifiant": "identifiant",
        "identifiant ": "identifiant",
        "id": "identifiant",
        "property id": "identifiant",
        "nom de l'etablissement": "etablissement",
        "nom de l'hebergement": "etablissement",
        "etablissement": "etablissement",
        "property": "etablissement",
        "nom du client": "client",
        "client": "client",
        "guest name": "client",
        "arrivee": "arrivee",
        "check-in": "arrivee",
        "checkin": "arrivee",
        "date d'arrivee": "arrivee",
        "depart": "depart",
        "check-out": "depart",
        "checkout": "depart",
        "date de depart": "depart",
        "paiement total": "montant",
        "prix": "montant",
        "montant": "montant",
        "total": "montant",
        "price": "montant",
        "numero de reservation": "num_resa",
        "n de reservation": "num_resa",
        "numero reservation": "num_resa",
        "n° de reservation": "num_resa",
        "booking reference": "num_resa",
        "reservation id": "num_resa",
        "reservation number": "num_resa",
        "commission": "commission",
        "commission amount": "commission",
        "montant de la commission": "commission",
        "commission (eur)": "commission",
        "commission totale": "commission",
        "commission en eur": "commission",
        "amount commission": "commission",
    }

    def _get_field(row_dict, field_key):
        """Cherche un champ par nom normalisé, retourne la valeur."""
        # 1. Match exact normalisé
        for raw_col, val in row_dict.items():
            norm = _norm_col(raw_col)
            mapped = COL_MAP.get(norm)
            if mapped == field_key:
                return str(val).strip() if val else ""
        # 2. Match partiel : le nom de colonne contient un des mots-clés
        partial_keys = [k for k, v in COL_MAP.items() if v == field_key]
        for raw_col, val in row_dict.items():
            norm = _norm_col(raw_col)
            for pk in partial_keys:
                if pk in norm or norm in pk:
                    return str(val).strip() if val else ""
        return ""

    calendars = db.query(Calendar).all()
    # Pré-calculer noms normalisés pour matching
    def _norm_cal_name_bk(name: str) -> str:
        import unicodedata as _ud
        s = _ud.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode()
        return s.lower().strip()

    cal_name_map_bk = []
    for c in calendars:
        names = [_norm_cal_name_bk(c.name or "")]
        if c.nom_usuel:
            names.append(_norm_cal_name_bk(c.nom_usuel))
        cal_name_map_bk.append((c, names))

    updated, skipped = 0, 0
    errors: List[str] = []
    details: List[dict] = []

    # Log colonnes trouvées pour debug
    if rows:
        found_cols = list(rows[0].keys())
        print(f"[Enrich] Colonnes Excel détectées : {found_cols}", flush=True)
        mapped_fields = {}
        for col in found_cols:
            norm = _norm_col(col)
            mapped = COL_MAP.get(norm, "?")
            mapped_fields[col] = mapped
        print(f"[Enrich] Mapping colonnes : {mapped_fields}", flush=True)
    print(f"[Enrich] Debut traitement {len(rows)} lignes", flush=True)

    def _clean_num(v):
        """Nettoie les valeurs numériques (xlrd ajoute .0 aux entiers, None en texte)."""
        if not v or v == "None": return ""
        # Nettoyer montants avec espaces et virgules (ex: "1 234,56 €")
        v2 = v.replace("\xa0","").replace("\u202f","").replace(" ","").replace("€","").replace("$","").strip()
        if "," in v2 and "." not in v2:
            v2 = v2.replace(",",".")
        elif "," in v2 and "." in v2:
            v2 = v2.replace(",","")
        try:
            f = float(v2)
            return f"{f:.2f}"
        except:
            pass
        if v.endswith(".0") and v[:-2].replace("-","").isdigit():
            return v[:-2]
        return v

    for row in rows:
        nom_etab   = _get_field(row, "etablissement")
        client     = _get_field(row, "client")
        arrivee    = _parse_fr_date(_get_field(row, "arrivee"))
        depart     = _parse_fr_date(_get_field(row, "depart"))
        montant    = _clean_num(_get_field(row, "montant"))
        num_resa   = _clean_num(_get_field(row, "num_resa"))
        commission = _clean_num(_get_field(row, "commission"))
        if nom_etab == "None": nom_etab = ""
        if client == "None": client = ""

        if not arrivee or not depart:
            errors.append(f"Ligne incomplète ignorée : client={client!r}")
            skipped += 1
            continue

        if not nom_etab:
            errors.append(f"Nom établissement manquant : client={client!r}")
            skipped += 1
            continue

        # 1. Trouver le calendrier par nom de l'établissement (matching par score)
        norm_etab = _norm_cal_name_bk(nom_etab)
        cal_match = None
        best_score = 0
        for (c, names) in cal_name_map_bk:
            for cname in names:
                if not cname: continue
                words_a = set(norm_etab.split())
                words_c = set(cname.split())
                if not words_c: continue
                common = len(words_a & words_c)
                score = common / max(len(words_a), len(words_c))
                if score > best_score and score >= 0.4:
                    best_score = score
                    cal_match = c

        if not cal_match:
            errors.append(f"Logement non trouvé : {nom_etab!r}")
            details.append({"client": client, "etablissement": nom_etab, "action": "skipped_no_calendar"})
            skipped += 1
            continue

        # 2. Trouver la réservation par calendrier + dates
        resas = db.query(Reservation).filter(Reservation.calendar_id == cal_match.id).all()
        match = next(
            (r for r in resas
             if _norm_date(r.start_date) == arrivee and _norm_date(r.end_date) == depart),
            None
        )

        if not match:
            errors.append(f"Réservation introuvable : {nom_etab!r} {arrivee}→{depart}")
            details.append({
                "client": client, "etablissement": nom_etab,
                "arrivee": arrivee, "depart": depart,
                "action": "skipped_not_found"
            })
            skipped += 1
            continue

        # 3. Enrichir les 3 champs — uid JAMAIS modifié
        changed = []
        if client:
            match.summary = client
            changed.append("nom")
        if montant:
            # Montant net = Paiement total - Commission
            montant_net = montant
            if commission:
                try:
                    mt = float(montant)
                    cm = float(commission)
                    montant_net = f"{(mt - cm):.2f}"
                except:
                    pass
            match.montant_location = montant_net
            changed.append("montant")
        if num_resa:
            match.booking_ref = num_resa
            changed.append("n°resa")
        if commission:
            match.commission = commission
            changed.append("commission")

        if changed:
            # Si la réservation a un nom ET un montant → terminée
            has_client = bool(match.summary and match.summary.strip())
            has_montant = bool(match.montant_location and float(match.montant_location or 0) > 0)
            if has_client and has_montant and match.resa_status in ("pending", "cancelled", "new"):
                match.resa_status = "terminée"
                changed.append("statut→terminée")
            db.add(match)
            updated += 1
            details.append({
                "client": client, "etablissement": nom_etab,
                "arrivee": arrivee, "resa_id": match.id,
                "champs": changed, "action": "updated"
            })
        else:
            skipped += 1
            details.append({"client": client, "etablissement": nom_etab, "action": "skipped_no_change"})

    # Build columns mapping for response
    cols_detected = {}
    if rows:
        for col in list(rows[0].keys()):
            norm = _norm_col(col)
            mapped = COL_MAP.get(norm, None)
            cols_detected[col] = mapped or "❌ non reconnu"

    print(f"[Enrich] Traitement terminé: updated={updated}, skipped={skipped}", flush=True)
    try:
        db.commit()
    except Exception as e:
        print(f"[Enrich] CRASH db.commit: {e}", flush=True)
        raise HTTPException(500, f"Erreur DB: {e}")
    if updated > 0:
        _save_last_import("booking")
    return EnrichResult(total=len(rows), updated=updated, skipped=skipped, errors=errors, details=details, columns_detected=cols_detected)

def _save_last_import(platform: str):
    """Enregistre la date du dernier import Excel."""
    try:
        try:
            with open("last_imports.json", "r") as f:
                data = json.load(f)
        except: data = {}
        data[platform] = datetime.utcnow().isoformat()
        with open("last_imports.json", "w") as f:
            json.dump(data, f)
    except: pass


@app.post("/api/reservations/enrich-excel-airbnb", tags=["Réservations"])
async def enrich_from_excel_airbnb(
    payload: RowsPayload,
    db: Session = Depends(get_db),
    _=Depends(require_any),
):
    """Enrichit les réservations Airbnb via données Excel parsées côté client."""
    import unicodedata, re as _re

    rows = payload.rows
    print(f"[AirbnbEnrich] {len(rows)} lignes reçues", flush=True)
    if rows:
        print(f"[AirbnbEnrich] Colonnes: {list(rows[0].keys())}", flush=True)

    def _norm(s: str) -> str:
        if not s: return ""
        s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
        return s.lower().strip().replace("\xa0", " ").replace("\u202f", " ")

    def _get(row, *keys):
        """Find column value by normalized key match."""
        for k, v in row.items():
            nk = _norm(k)
            for key in keys:
                if key in nk or nk == key:
                    return str(v).strip() if v and str(v) != "None" else ""
        return ""

    def _parse_date(val):
        """Parse date from Excel string or datetime."""
        if not val or val == "None": return ""
        val = str(val).strip()
        # datetime object converted to string: "2026-01-22 00:00:00"
        if " " in val: val = val.split(" ")[0]
        val = val.replace("/", "-")
        # YYYY-MM-DD
        if len(val) == 10 and val[4] == "-": return val
        # DD-MM-YYYY
        if len(val) == 10 and val[2] == "-":
            parts = val.split("-")
            return f"{parts[2]}-{parts[1]}-{parts[0]}"
        return val

    def _clean_montant(val):
        """Nettoie '3 874,69 €' → '3874.69'"""
        if not val or val == "None": return ""
        val = str(val)
        val = val.replace("\xa0", "").replace("\u202f", "").replace(" ", "")
        val = val.replace("€", "").replace("$", "").strip()
        val = val.replace(",", ".")
        # Remove trailing .0
        try: 
            f = float(val)
            return f"{f:.2f}"
        except: return val

    def _norm_cal_name(name: str) -> str:
        """Normalise un nom de logement pour matching."""
        n = _norm(name)
        # Retirer suffixes comme ", 1-3 guests" ou "+ Parking"
        n = _re.split(r",|;|\+|\|", n)[0].strip()
        return n

    calendars = db.query(Calendar).all()
    # Pré-calculer les noms normalisés
    cal_name_map = []
    for c in calendars:
        names = [_norm_cal_name(c.name or "")]
        if c.nom_usuel:
            names.append(_norm_cal_name(c.nom_usuel))
        cal_name_map.append((c, names))

    updated, skipped = 0, 0
    errors, details = [], []

    if rows:
        print(f"[AirbnbEnrich] Colonnes : {list(rows[0].keys())}")

    for row in rows:
        annonce   = _get(row, "annonce")
        client    = _get(row, "nom du voyageur", "voyageur", "guest")
        num_resa  = _get(row, "code de confirmation", "confirmation", "code")
        revenus   = _clean_montant(_get(row, "revenus", "revenu", "montant", "paiement"))
        date_deb  = _parse_date(_get(row, "date de debut", "date debut", "arrivee", "check-in", "date d'arrivee"))
        date_fin  = _parse_date(_get(row, "date de fin", "date fin", "depart", "check-out", "date de depart"))
        statut    = _get(row, "statut", "status")

        # Ignorer les lignes annulées
        if statut and ("annul" in _norm(statut) or "cancel" in _norm(statut)):
            skipped += 1
            continue

        if not date_deb or not date_fin:
            errors.append(f"Ligne sans dates : {client!r} / {annonce!r}")
            skipped += 1
            continue

        if not annonce:
            errors.append(f"Ligne sans annonce : {client!r}")
            skipped += 1
            continue

        # Trouver le calendrier par nom d'annonce (matching partiel)
        norm_annonce = _norm_cal_name(annonce)
        cal_match = None
        best_score = 0
        for (c, names) in cal_name_map:
            for cname in names:
                if not cname: continue
                # Score : nombre de mots communs
                words_a = set(norm_annonce.split())
                words_c = set(cname.split())
                if not words_c: continue
                common = len(words_a & words_c)
                score = common / max(len(words_a), len(words_c))
                if score > best_score and score >= 0.4:
                    best_score = score
                    cal_match = c

        if not cal_match:
            errors.append(f"Logement non trouvé : {annonce!r}")
            details.append({"client": client, "etablissement": annonce, "action": "skipped_no_calendar"})
            skipped += 1
            continue

        # Chercher la réservation par calendrier + dates
        resas = db.query(Reservation).filter(Reservation.calendar_id == cal_match.id).all()
        match = next(
            (r for r in resas
             if _norm_date(r.start_date) == date_deb and _norm_date(r.end_date) == date_fin),
            None
        )

        if not match:
            errors.append(f"Réservation introuvable : {annonce!r} {date_deb}→{date_fin}")
            details.append({"client": client, "etablissement": annonce, "arrivee": date_deb, "depart": date_fin, "action": "skipped_not_found"})
            skipped += 1
            continue

        changed = []
        if client:
            match.summary = client
            changed.append("nom")
        if num_resa:
            match.booking_ref = num_resa
            changed.append("n°resa")
        if revenus:
            match.montant_location = revenus
            changed.append("montant")

        if changed:
            has_client = bool(match.summary and match.summary.strip())
            has_montant = bool(match.montant_location and float(match.montant_location or 0) > 0)
            if has_client and has_montant and match.resa_status in ("pending", "cancelled", "new"):
                match.resa_status = "terminée"
                changed.append("statut→terminée")
            db.add(match)
            updated += 1
            details.append({"client": client, "etablissement": annonce, "arrivee": date_deb, "resa_id": match.id, "champs": changed, "action": "updated"})
        else:
            skipped += 1
            details.append({"client": client, "etablissement": annonce, "action": "skipped_no_change"})

    db.commit()
    if updated > 0:
        _save_last_import("airbnb")
    return EnrichResult(total=len(rows), updated=updated, skipped=skipped, errors=errors, details=details, columns_detected={})


def _norm_ical_date(d: str) -> str:
    """Normalise une date iCal (YYYYMMDD ou YYYY-MM-DD) vers YYYY-MM-DD."""
    d = (str(d) or "").strip().replace("/", "-")
    if len(d) >= 8 and d[:8].isdigit() and "-" not in d[:8]:
        return f"{d[:4]}-{d[4:6]}-{d[6:8]}"
    return d[:10]

@app.post("/api/reservations/direct", response_model=ReservationOut, tags=["Réservations"])
def create_direct_reservation(data: ReservationDirect, db: Session = Depends(get_db), current_user=Depends(require_any)):
    # ── Vérification chevauchement (Booking, Airbnb, Directes) ──
    new_start = _norm_ical_date(data.start_date)
    new_end   = _norm_ical_date(data.end_date)
    existing = db.query(Reservation).filter(
        Reservation.calendar_id == data.calendar_id,
        Reservation.resa_status != "cancelled",
    ).all()
    conflicts = []
    for r in existing:
        rs = _norm_ical_date(r.start_date)
        re = _norm_ical_date(r.end_date)
        if rs < new_end and re > new_start:
            conflicts.append(f"{r.summary or r.uid} ({rs} → {re})")
    if conflicts:
        raise HTTPException(
            status_code=409,
            detail=f"Chevauchement détecté avec : {', '.join(conflicts)}"
        )
    r = Reservation(
        calendar_id=data.calendar_id,
        uid=data.uid or ("DIRECT-" + str(int(datetime.utcnow().timestamp()))),
        summary=data.summary,
        description=data.description,
        start_date=data.start_date,
        end_date=data.end_date,
        montant_location=data.montant_location,
        resa_status=data.resa_status or "active",
        synced_at=datetime.utcnow().isoformat(),
        billing_type=data.billing_type,
        billing_montant=data.billing_montant,
        billing_quantite=data.billing_quantite,
        prestations=json.dumps(data.prestations, ensure_ascii=False) if data.prestations else None,
    )
    db.add(r); db.commit(); db.refresh(r)
    audit(db, current_user["username"], "create", "reservation", r.id, f"Réservation directe '{r.summary}' ({r.start_date} → {r.end_date})")
    return r

@app.patch("/api/reservations/{reservation_id}/close", response_model=ReservationOut, tags=["Réservations"])
def close_direct_reservation(reservation_id: int, db: Session = Depends(get_db), current_user=Depends(require_any)):
    """Clôture une réservation directe : passe son statut à 'closed' (verrouillée, non modifiable)."""
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    if not r.uid or not r.uid.startswith("DIRECT-"):
        raise HTTPException(status_code=400, detail="Seules les réservations directes peuvent être clôturées")
    if r.resa_status == "closed":
        raise HTTPException(status_code=400, detail="Réservation déjà clôturée")
    r.resa_status = "closed"
    db.commit(); db.refresh(r)
    audit(db, current_user["username"], "close", "reservation", r.id, f"Clôture résa directe '{r.summary}' ({r.start_date} → {r.end_date})")
    return r

@app.delete("/api/reservations/{reservation_id}", tags=["Réservations"])
def delete_reservation(reservation_id: int, db: Session = Depends(get_db), current_user=Depends(require_any)):
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    audit(db, current_user["username"], "delete", "reservation", reservation_id, f"Suppression réservation '{r.summary or r.uid}'")
    db.delete(r); db.commit()
    return {"ok": True}

@app.patch("/api/reservations/{reservation_id}/montant", response_model=ReservationOut, tags=["Réservations"])
def update_montant(reservation_id: int, data: ReservationMontant, db: Session = Depends(get_db), _=Depends(require_any)):
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    r.montant_location = data.montant_location
    db.commit(); db.refresh(r)
    return r

class PrestationsUpdate(BM):
    prestations:      List[dict]
    montant_location: Opt[str] = None

@app.patch("/api/reservations/{reservation_id}/prestations", response_model=ReservationOut, tags=["Réservations"])
def update_prestations(reservation_id: int, data: PrestationsUpdate, db: Session = Depends(get_db), current_user=Depends(require_any)):
    """Met à jour les prestations supplémentaires d'une réservation directe en cours."""
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    if not r.uid or not r.uid.startswith("DIRECT-"):
        raise HTTPException(status_code=400, detail="Modification possible uniquement sur les réservations directes")
    if r.resa_status == "closed":
        raise HTTPException(status_code=400, detail="Réservation clôturée, modification impossible")

    r.prestations = json.dumps(data.prestations, ensure_ascii=False) if data.prestations else None
    if data.montant_location is not None:
        r.montant_location = data.montant_location
    db.commit(); db.refresh(r)

    nb = len(data.prestations or [])
    audit(db, current_user["username"], "update", "reservation", reservation_id,
          f"Modification prestations résa directe '{r.summary}' ({nb} prestation{'s' if nb > 1 else ''}, total {data.montant_location or '?'} €)")
    return r

@app.patch("/api/reservations/{reservation_id}/assign", response_model=ReservationOut, tags=["Réservations"])
def assign_staff(reservation_id: int, data: ReservationAssign, db: Session = Depends(get_db), current_user=Depends(require_any)):
    """Affecte une femme de ménage à une réservation."""
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    try:
        r.assigned_staff = data.assigned_staff
    except AttributeError:
        from sqlalchemy import text
        db.execute(text("ALTER TABLE reservations ADD COLUMN assigned_staff TEXT"))
        db.commit()
        r.assigned_staff = data.assigned_staff
    db.commit()
    db.refresh(r)
    cal = db.query(Calendar).filter(Calendar.id == r.calendar_id).first()
    cal_name = cal.name if cal else f"#{r.calendar_id}"
    if data.assigned_staff:
        audit(db, current_user["username"], "update", "reservation", reservation_id,
              f"Affectation '{data.assigned_staff}' sur {cal_name} ({r.summary or r.uid})")
    else:
        audit(db, current_user["username"], "update", "reservation", reservation_id,
              f"Désaffectation femme de ménage sur {cal_name} ({r.summary or r.uid})")
    return r

@app.patch("/api/reservations/{reservation_id}/planning", response_model=ReservationOut, tags=["Réservations"])
def update_planning(reservation_id: int, data: ReservationPlanning, db: Session = Depends(get_db), current_user=Depends(require_any)):
    """Met à jour la date et l'heure réelle du ménage."""
    r = db.query(Reservation).filter(Reservation.id == reservation_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Réservation introuvable")
    changes = []
    if data.date_menage is not None:
        old = r.date_menage or "—"
        r.date_menage = data.date_menage or None
        if old != (data.date_menage or "—"):
            changes.append(f"date {old} → {data.date_menage or 'effacée'}")
    if data.heure_menage is not None:
        old = r.heure_menage or "—"
        r.heure_menage = data.heure_menage or None
        if old != (data.heure_menage or "—"):
            changes.append(f"heure {old} → {data.heure_menage or 'effacée'}")
    db.commit()
    db.refresh(r)
    if changes:
        cal = db.query(Calendar).filter(Calendar.id == r.calendar_id).first()
        cal_name = cal.name if cal else f"#{r.calendar_id}"
        audit(db, current_user["username"], "update", "reservation", reservation_id,
              f"Planning ménage {cal_name} : {', '.join(changes)}")
    return r

@app.get("/api/logs", response_model=list[SyncLogOut], tags=["Logs"])
def list_logs(limit: int = 50, db: Session = Depends(get_db)):
    return (
        db.query(SyncLog)
        .order_by(SyncLog.started_at.desc())
        .limit(limit)
        .all()
    )

@app.get("/api/audit", response_model=list[AuditLogOut], tags=["Logs"])
def list_audit(limit: int = 100, entity: Optional[str] = None, username: Optional[str] = None,
               db: Session = Depends(get_db), _=Depends(require_admin)):
    """Retourne le journal de traçabilité des actions utilisateurs."""
    if not _audit_enabled or AuditLog is None:
        return []
    try:
        q = db.query(AuditLog).order_by(AuditLog.created_at.desc())
        if entity:   q = q.filter(AuditLog.entity == entity)
        if username: q = q.filter(AuditLog.username == username)
        return q.limit(limit).all()
    except Exception:
        return []


# ─── Route de santé ───────────────────────────────────────────────────────────

@app.get("/api/health", tags=["Système"])
def health():
    return {
        "status": "ok",
        "time": datetime.utcnow().isoformat(),
        "version": "1.0.0",
    }


# ─── Point d'entrée ───────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)


# ─── Routes : Saisie heures de ménage ────────────────────────────────────────

# Opt et BM importés en haut du fichier

class CleaningEntryIn(BM):
    reservation_id: int
    staff_name: str
    start_time: Opt[str] = None
    end_time: Opt[str] = None
    cleaning_date: Opt[str] = None
    notes: Opt[str] = None

ENSURE_TABLE = """
CREATE TABLE IF NOT EXISTS cleaning_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reservation_id INTEGER NOT NULL,
    staff_name TEXT NOT NULL,
    start_time TEXT,
    end_time TEXT,
    cleaning_date TEXT,
    notes TEXT,
    duration_minutes INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)
"""

def calc_duration(start_time, end_time):
    if not start_time or not end_time:
        return None
    try:
        sh, sm = map(int, start_time.split(":"))
        eh, em = map(int, end_time.split(":"))
        return (eh * 60 + em) - (sh * 60 + sm)
    except:
        return None

@app.get("/api/cleaning-entries", tags=["Menage"])
def list_cleaning_entries(staff_name: Optional[str] = None, db: Session = Depends(get_db)):
    from sqlalchemy import text
    db.execute(text(ENSURE_TABLE)); db.commit()
    base = (
        "SELECT ce.*, r.start_date as r_start, r.end_date as r_end, "
        "r.calendar_id as calendar_id, "
        "c.name as logement_name, c.platform as logement_platform "
        "FROM cleaning_entries ce "
        "LEFT JOIN reservations r ON r.id = ce.reservation_id "
        "LEFT JOIN calendars c ON c.id = r.calendar_id"
    )
    params = {}
    if staff_name:
        base += " WHERE ce.staff_name = :sn"
        params["sn"] = staff_name
    base += " ORDER BY ce.cleaning_date DESC, ce.created_at DESC"
    rows = db.execute(text(base), params).fetchall()
    return [dict(r._mapping) for r in rows]

@app.post("/api/cleaning-entries", tags=["Ménage"])
def create_cleaning_entry(data: CleaningEntryIn, db: Session = Depends(get_db), current_user=Depends(require_any)):
    from sqlalchemy import text
    db.execute(text(ENSURE_TABLE)); db.commit()
    # ── Règle : un seul ménage par appartement par date ──
    dup = db.execute(text(
        "SELECT ce.id, ce.staff_name FROM cleaning_entries ce "
        "JOIN reservations r1 ON ce.reservation_id = r1.id "
        "JOIN reservations r2 ON r2.id = :rid "
        "WHERE r1.calendar_id = r2.calendar_id AND ce.cleaning_date = :cd"
    ), {"rid": data.reservation_id, "cd": data.cleaning_date}).fetchone()
    if dup:
        raise HTTPException(status_code=409, detail=f"Un ménage est déjà saisi pour cet appartement le {data.cleaning_date} (par {dup.staff_name})")
    dur = calc_duration(data.start_time, data.end_time)
    db.execute(text(
        "INSERT INTO cleaning_entries (reservation_id, staff_name, start_time, end_time, cleaning_date, notes, duration_minutes) "
        "VALUES (:rid, :sn, :st, :et, :cd, :nt, :dur)"
    ), {"rid": data.reservation_id, "sn": data.staff_name, "st": data.start_time,
        "et": data.end_time, "cd": data.cleaning_date, "nt": data.notes, "dur": dur})
    db.commit()
    audit(db, current_user["username"], "create", "cleaning_entry", data.reservation_id,
          f"Saisie ménage {data.staff_name} le {data.cleaning_date} ({data.start_time}–{data.end_time})")
    return {"status": "ok", "duration_minutes": dur}

@app.patch("/api/cleaning-entries/{entry_id}", tags=["Ménage"])
def update_cleaning_entry(entry_id: int, data: CleaningEntryIn, db: Session = Depends(get_db), current_user=Depends(require_any)):
    from sqlalchemy import text
    dur = calc_duration(data.start_time, data.end_time)
    db.execute(text(
        "UPDATE cleaning_entries SET start_time=:st, end_time=:et, cleaning_date=:cd, notes=:nt, duration_minutes=:dur WHERE id=:id"
    ), {"st": data.start_time, "et": data.end_time, "cd": data.cleaning_date, "nt": data.notes, "dur": dur, "id": entry_id})
    db.commit()
    audit(db, current_user["username"], "update", "cleaning_entry", entry_id,
          f"Modification saisie ménage le {data.cleaning_date}")
    return {"status": "ok", "duration_minutes": dur}

@app.delete("/api/cleaning-entries/{entry_id}", status_code=204, tags=["Ménage"])
def delete_cleaning_entry(entry_id: int, db: Session = Depends(get_db), current_user=Depends(require_any)):
    from sqlalchemy import text
    db.execute(text("DELETE FROM cleaning_entries WHERE id = :id"), {"id": entry_id})
    db.commit()
    audit(db, current_user["username"], "delete", "cleaning_entry", entry_id, "Suppression saisie ménage")


# ─── Configuration et envoi email SMTP ────────────────────────────────────────

import smtplib
import json as _json
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

SMTP_CONFIG_FILE = "smtp_config.json"

def load_smtp_config() -> dict:
    # Priorité à app_config.json, fallback sur smtp_config.json
    cfg = _load_app_config()
    if "smtp_config" in cfg and cfg["smtp_config"].get("smtp_host"):
        return cfg["smtp_config"]
    try:
        with open(SMTP_CONFIG_FILE, "r") as f:
            return _json.load(f)
    except:
        return {}

class EmailConfig(BM):
    smtp_host: Opt[str] = None
    smtp_port: Opt[str] = "587"
    sender_email: Opt[str] = None
    sender_name: Opt[str] = "SYNCLEAN"
    smtp_user: Opt[str] = None
    smtp_password: Opt[str] = None

class EmailSend(BM):
    to_email: str
    to_name: Opt[str] = None
    subject: str
    body: str

@app.post("/api/email-config", tags=["Email"])
def save_email_config(data: EmailConfig):
    """Enregistre la configuration SMTP."""
    cfg_data = data.model_dump()
    # Sauvegarder dans smtp_config.json (legacy)
    with open(SMTP_CONFIG_FILE, "w") as f:
        _json.dump(cfg_data, f, indent=2)
    # Sauvegarder aussi dans app_config.json (persistant)
    app_cfg = _load_app_config()
    app_cfg["smtp_config"] = cfg_data
    _save_app_config(app_cfg)
    return {"status": "ok"}

@app.get("/api/email-config", tags=["Email"])
def get_email_config():
    """Retourne la configuration SMTP (sans le mot de passe)."""
    cfg = load_smtp_config()
    cfg.pop("smtp_password", None)  # Ne jamais renvoyer le mot de passe
    return cfg

@app.post("/api/email-test", tags=["Email"])
def test_email(payload: dict):
    """Envoie un email de test à l'adresse fournie."""
    cfg = load_smtp_config()
    if not cfg.get("smtp_host") or not cfg.get("sender_email"):
        raise HTTPException(status_code=400, detail="SMTP non configuré")
    to_email = payload.get("to_email", cfg["sender_email"])
    _send_email(cfg, to_email, "SYNCLEAN — Test SMTP", "Ceci est un email de test SYNCLEAN.\n\nSi vous recevez ce message, votre configuration SMTP fonctionne correctement.")
    return {"status": "ok"}

@app.post("/api/email-send", tags=["Email"])
def send_email_endpoint(data: EmailSend):
    """Envoie un email via SMTP."""
    cfg = load_smtp_config()
    if not cfg.get("smtp_host") or not cfg.get("sender_email"):
        raise HTTPException(status_code=400, detail="SMTP non configuré — veuillez configurer les paramètres email dans Administration")
    _send_email(cfg, data.to_email, data.subject, data.body)
    return {"status": "ok"}

def _send_email(cfg: dict, to_email: str, subject: str, body: str, attachment_bytes=None, attachment_filename=None):
    """Envoie un email en utilisant la configuration SMTP, avec pièce jointe optionnelle."""
    msg = MIMEMultipart("mixed")
    sender_display = f"{cfg.get('sender_name', 'SYNCLEAN')} <{cfg['sender_email']}>"
    msg["From"] = sender_display
    msg["To"] = to_email
    msg["Subject"] = subject

    # Corps texte brut
    msg.attach(MIMEText(body, "plain", "utf-8"))

    # Pièce jointe PDF
    if attachment_bytes and attachment_filename:
        from email.mime.application import MIMEApplication
        part = MIMEApplication(attachment_bytes, Name=attachment_filename)
        part["Content-Disposition"] = f'attachment; filename="{attachment_filename}"'
        msg.attach(part)

    port = int(cfg.get("smtp_port", 587))
    host = cfg["smtp_host"]
    user = cfg.get("smtp_user") or cfg["sender_email"]
    pwd  = cfg.get("smtp_password", "")

    try:
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=15)
        else:
            server = smtplib.SMTP(host, port, timeout=15)
            server.ehlo()
            server.starttls()
            server.ehlo()

        if pwd:
            server.login(user, pwd)

        server.sendmail(cfg["sender_email"], to_email, msg.as_string())
        server.quit()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur SMTP : {str(e)}")


# ─── Planification envoi automatique des plannings ───────────────────────────

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

SCHEDULE_CONFIG_FILE = "schedule_config.json"
_scheduler = BackgroundScheduler(timezone="Europe/Paris")
_scheduler.start()

def load_schedule_config() -> dict:
    cfg = _load_app_config()
    if "schedule_config" in cfg:
        return cfg["schedule_config"]
    try:
        with open(SCHEDULE_CONFIG_FILE, "r") as f:
            return _json.load(f)
    except:
        return {}

class ScheduleConfig(BM):
    enabled: bool = False
    periodicite: Opt[str] = "semaine"   # "semaine" | "mois"
    heure: Opt[str] = "08:00"           # "HH:MM"
    jour_semaine: Opt[str] = "1"        # 1=Lundi … 7=Dimanche
    jour_mois: Opt[str] = "1"           # 1-28

STAFF_CONFIG_FILE = "staff_config.json"

def load_staff() -> list:
    """Charge la liste des femmes de ménage depuis le fichier JSON backend."""
    try:
        with open(STAFF_CONFIG_FILE, "r", encoding="utf-8") as f:
            return _json.load(f)
    except:
        return []

def fmt_date_fr(d) -> str:
    if not d: return "—"
    s = str(d).replace("-", "").replace("T", "")[:8]
    try:
        from datetime import datetime as DT
        import locale
        return DT.strptime(s, "%Y%m%d").strftime("%A %d %B %Y")
    except:
        return str(d)

def _run_scheduled_send():
    """Appelée par le scheduler — envoie tous les plannings depuis la DB."""
    cfg_smtp = load_smtp_config()
    if not cfg_smtp.get("smtp_host") or not cfg_smtp.get("sender_email"):
        print("[Scheduler] SMTP non configuré — envoi annulé")
        return

    femmes = load_staff()
    if not femmes:
        print("[Scheduler] Aucune femme de ménage configurée (POST /api/staff pour enregistrer)")
        return

    from database import SessionLocal, Reservation, Calendar
    from sqlalchemy import text
    db = SessionLocal()
    try:
        reservations = db.query(Reservation).all()
        calendars    = {c.id: c for c in db.query(Calendar).all()}

        for femme in femmes:
            email = femme.get("email", "") if isinstance(femme, dict) else ""
            name  = femme.get("name", str(femme)) if isinstance(femme, dict) else str(femme)
            if not email:
                print(f"[Scheduler] {name} — pas d'email, ignoré")
                continue

            # Réservations affectées à cette femme (champ assigned_staff en DB)
            mes_resas = sorted(
                [r for r in reservations if (r.assigned_staff or "") == name],
                key=lambda r: r.end_date or ""
            )

            def _build_ligne(r):
                cal = calendars.get(r.calendar_id)
                logement   = (cal.nom_usuel or cal.name) if cal else ("Logement #" + str(r.calendar_id))
                plateforme = "Booking.com" if cal and cal.platform == "booking" else "Airbnb"
                ligne = (
                    "  \u2022 " + logement + " (" + plateforme + ")\n"
                    "    Arriv\u00e9e : " + fmt_date_fr(r.start_date) + "\n"
                    "    D\u00e9part  : " + fmt_date_fr(r.end_date) + "\n"
                    "    \u2192 M\u00e9nage pr\u00e9vu le " + fmt_date_fr(r.end_date)
                )
                if r.old_end_date:
                    ligne += (
                        "\n    \u26a0\ufe0f Attention : date de d\u00e9part modifi\u00e9e"
                        " (ancien d\u00e9part : " + fmt_date_fr(r.old_end_date) + ")"
                    )
                return ligne

            # Séparer par statut (tout sauf cancelled/modified = actif)
            cancelled_set = {"cancelled"}
            modified_set  = {"modified"}
            actives   = [r for r in mes_resas if (r.resa_status or "active") not in cancelled_set and (r.resa_status or "") not in modified_set]
            modifiees = [r for r in mes_resas if (r.resa_status or "") in modified_set]
            annulees  = [r for r in mes_resas if (r.resa_status or "") in cancelled_set]

            sections = []
            if actives:
                sections.append(
                    "\U0001f4cb M\u00c9NAGES PLANIFI\u00c9S (" + str(len(actives)) + ") :\n\n"
                    + "\n\n".join(_build_ligne(r) for r in actives)
                )
            if modifiees:
                sections.append(
                    "\u26a0\ufe0f R\u00c9SERVATIONS MODIFI\u00c9ES (" + str(len(modifiees)) + ") :\n\n"
                    + "\n\n".join(_build_ligne(r) for r in modifiees)
                )
            if annulees:
                annul_lignes = []
                for r in annulees:
                    cal = calendars.get(r.calendar_id)
                    logement = (cal.nom_usuel or cal.name) if cal else ("Logement #" + str(r.calendar_id))
                    annul_lignes.append(
                        "  \u2022 " + logement + "\n"
                        + "    Arriv\u00e9e : " + fmt_date_fr(r.start_date) + "\n"
                        + "    D\u00e9part  : " + fmt_date_fr(r.end_date) + "\n"
                        + "    \u274c ANNUL\u00c9E \u2014 m\u00e9nage non n\u00e9cessaire"
                    )
                sections.append(
                    "\u274c R\u00c9SERVATIONS ANNUL\u00c9ES (" + str(len(annulees)) + ") :\n\n"
                    + "\n\n".join(annul_lignes)
                )

            from datetime import date
            today = date.today().strftime("%d/%m/%Y")
            contenu = ("\n\n" + "\u2500" * 20 + "\n\n").join(sections) if sections else "Aucun m\u00e9nage planifi\u00e9 pour le moment."
            body = (
                "Bonjour " + name + ",\n\n"
                "Voici votre planning de m\u00e9nage au " + today + " :\n\n"
                + contenu
            )
            body += (
                "\n\n" + "\u2500" * 20 + "\n"
                + "Total : " + str(len(actives)) + " m\u00e9nage" + ("s" if len(actives) > 1 else "") + " actif" + ("s" if len(actives) > 1 else "")
                + (" \u00b7 " + str(len(modifiees)) + " modifi\u00e9" + ("s" if len(modifiees) > 1 else "") if modifiees else "")
                + (" \u00b7 " + str(len(annulees)) + " annul\u00e9" + ("s" if len(annulees) > 1 else "") if annulees else "")
                + "\n\nCordialement,\nL'\u00e9quipe SYNCLEAN"
            )
            try:
                _send_email(cfg_smtp, email, f"Planning ménage — {name} — {today}", body)
                print(f"[Scheduler] ✓ Planning envoyé à {name} <{email}>")
            except Exception as e:
                print(f"[Scheduler] ✗ Erreur envoi {name}: {e}")
    finally:
        db.close()

def _apply_schedule(cfg: dict):
    """Met à jour le job APScheduler selon la config."""
    _scheduler.remove_all_jobs()
    if not cfg.get("enabled"):
        return
    heure = cfg.get("heure", "08:00")
    h, m  = heure.split(":")
    if cfg.get("periodicite") == "mois":
        day = cfg.get("jour_mois", "1")
        trigger = CronTrigger(day=day, hour=int(h), minute=int(m), timezone="Europe/Paris")
    else:
        dow = str(int(cfg.get("jour_semaine", "1")) - 1)  # APScheduler: 0=lundi
        trigger = CronTrigger(day_of_week=dow, hour=int(h), minute=int(m), timezone="Europe/Paris")
    _scheduler.add_job(_run_scheduled_send, trigger, id="send_plannings", replace_existing=True)
    print(f"[Scheduler] Planification active : {cfg}")

# Applique la config au démarrage
_apply_schedule(load_schedule_config())

@app.post("/api/email-schedule", tags=["Email"])
def save_schedule(data: ScheduleConfig):
    cfg = data.model_dump()
    with open(SCHEDULE_CONFIG_FILE, "w") as f:
        _json.dump(cfg, f, indent=2)
    # Persistance dans app_config.json
    app_cfg = _load_app_config()
    app_cfg["schedule_config"] = cfg
    _save_app_config(app_cfg)
    _apply_schedule(cfg)
    return {"status": "ok", "next_run": str(_scheduler.get_job("send_plannings").next_run_time) if _scheduler.get_job("send_plannings") else None}

@app.get("/api/email-schedule", tags=["Email"])
def get_schedule():
    cfg = load_schedule_config()
    job = _scheduler.get_job("send_plannings")
    cfg["next_run"] = str(job.next_run_time) if job else None
    return cfg


# ─── Endpoints Staff (femmes de ménage) ──────────────────────────────────────

class StaffMember(BM):
    name: str
    email: Opt[str] = ""
    tarifHoraire: Opt[str] = ""

@app.get("/api/staff", tags=["Staff"])
def get_staff(_=Depends(require_any)):
    """Retourne la liste des femmes de ménage enregistrées côté backend."""
    return load_staff()

@app.post("/api/staff", tags=["Staff"])
def save_staff(staff: list[StaffMember], _=Depends(require_any)):
    """Sauvegarde la liste complète des femmes de ménage côté backend."""
    data = [s.model_dump() for s in staff]
    with open(STAFF_CONFIG_FILE, "w", encoding="utf-8") as f:
        _json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"[Staff] {len(data)} femme(s) de ménage sauvegardée(s)")
    return {"status": "ok", "count": len(data)}


# ─── Achats ───────────────────────────────────────────────────────────────────

class AchatCreate(BM):
    calendar_id : int
    description : str
    montant     : str
    date_achat  : str  # YYYY-MM-DD
    staff_name  : Opt[str] = None
    photo       : Opt[str] = None  # base64

class AchatOut(BM):
    id          : int
    calendar_id : Opt[int] = None
    description : str
    montant     : str
    date_achat  : str
    staff_name  : Opt[str] = None
    photo       : Opt[str] = None
    created_at  : Opt[str] = None
    cancelled   : Opt[int] = 0

    @classmethod
    def from_orm_custom(cls, a):
        ca = a.created_at
        if ca and not isinstance(ca, str):
            ca = ca.isoformat()
        elif ca and isinstance(ca, str):
            ca = ca.split(".")[0]
        return cls(
            id=a.id,
            calendar_id=a.calendar_id,
            description=a.description,
            montant=a.montant,
            date_achat=a.date_achat,
            staff_name=getattr(a, "staff_name", None),
            photo=getattr(a, "photo", None),
            created_at=ca,
            cancelled=getattr(a, "cancelled", 0) or 0,
        )

@app.get("/api/achats", response_model=list[AchatOut], tags=["Achats"])
def list_achats(calendar_id: Opt[int] = None, staff_name: Opt[str] = None, db: Session = Depends(get_db), _=Depends(require_any)):
    q = db.query(Achat)
    if calendar_id:
        q = q.filter(Achat.calendar_id == calendar_id)
    if staff_name:
        q = q.filter(Achat.staff_name == staff_name)
    return [AchatOut.from_orm_custom(a) for a in q.order_by(Achat.date_achat.desc()).all()]

@app.post("/api/achats", response_model=AchatOut, tags=["Achats"])
def create_achat(data: AchatCreate, db: Session = Depends(get_db), current_user=Depends(require_any)):
    a = Achat(**data.model_dump())
    db.add(a); db.commit(); db.refresh(a)
    audit(db, current_user["username"], "create", "achat", a.id,
          f"Achat '{data.description}' {data.montant}€ le {data.date_achat}")
    return AchatOut.from_orm_custom(a)

@app.patch("/api/achats/{achat_id}", response_model=AchatOut, tags=["Achats"])
def update_achat(achat_id: int, data: AchatCreate, db: Session = Depends(get_db), current_user=Depends(require_any)):
    a = db.query(Achat).filter(Achat.id == achat_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Achat introuvable")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(a, k, v)
    db.commit(); db.refresh(a)
    audit(db, current_user["username"], "update", "achat", achat_id,
          f"Modification achat '{data.description}' {data.montant}€")
    return AchatOut.from_orm_custom(a)

@app.delete("/api/achats/{achat_id}", tags=["Achats"])
def delete_achat(achat_id: int, db: Session = Depends(get_db), current_user=Depends(require_any)):
    a = db.query(Achat).filter(Achat.id == achat_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Achat introuvable")
    audit(db, current_user["username"], "delete", "achat", achat_id,
          f"Suppression achat '{a.description}' {a.montant}€")
    db.delete(a); db.commit()
    return {"status": "deleted"}

@app.patch("/api/achats/{achat_id}/cancel", tags=["Achats"])
def cancel_achat(achat_id: int, db: Session = Depends(get_db), current_user=Depends(require_any)):
    """Annule ou réactive un achat (toggle). Un achat annulé reste visible mais n'est plus comptabilisé."""
    a = db.query(Achat).filter(Achat.id == achat_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Achat introuvable")
    a.cancelled = 0 if getattr(a, "cancelled", 0) else 1
    db.commit(); db.refresh(a)
    action = "annulation" if a.cancelled else "réactivation"
    audit(db, current_user["username"], "update", "achat", achat_id,
          f"{action.capitalize()} achat '{a.description}' {a.montant}€")
    return {"status": "ok", "cancelled": a.cancelled}


# ─── Avances pour propriétaires ───────────────────────────────────────────────


class AvanceCreate(BM):
    calendar_id: int
    date_avance: str
    montant: str
    categorie: str

class AvanceOut(BM):
    id: int
    calendar_id: int
    date_avance: str
    montant: str
    categorie: str
    created_at: Opt[str] = None
    class Config:
        from_attributes = True

@app.get("/api/avances", response_model=list[AvanceOut], tags=["Avances"])
def list_avances(db: Session = Depends(get_db), _=Depends(require_any)):
    return db.query(Avance).order_by(Avance.date_avance.desc()).all()

@app.post("/api/avances", response_model=AvanceOut, status_code=201, tags=["Avances"])
def create_avance(data: AvanceCreate, db: Session = Depends(get_db), _=Depends(require_any)):
    av = Avance(calendar_id=data.calendar_id, date_avance=data.date_avance,
                montant=data.montant, categorie=data.categorie)
    db.add(av); db.commit(); db.refresh(av)
    return av

@app.patch("/api/avances/{avance_id}", response_model=AvanceOut, tags=["Avances"])
def update_avance(avance_id: int, data: AvanceCreate, db: Session = Depends(get_db), _=Depends(require_any)):
    av = db.query(Avance).filter(Avance.id == avance_id).first()
    if not av:
        raise HTTPException(status_code=404, detail="Avance introuvable")
    for f, v in data.model_dump().items():
        setattr(av, f, v)
    db.commit(); db.refresh(av)
    return av

@app.delete("/api/avances/{avance_id}", tags=["Avances"])
def delete_avance(avance_id: int, db: Session = Depends(get_db), _=Depends(require_any)):
    av = db.query(Avance).filter(Avance.id == avance_id).first()
    if not av:
        raise HTTPException(status_code=404, detail="Avance introuvable")
    db.delete(av); db.commit()
    return {"status": "deleted"}

# ─── Génération facture PDF ────────────────────────────────────────────────────

@app.get("/api/facture/{staff_name}/{year}/{month}", tags=["Facturation"])
def generate_facture(staff_name: str, year: int, month: int, db: Session = Depends(get_db), _=Depends(require_any)):
    """Génère un PDF récapitulatif mensuel pour une femme de ménage, groupé par appartement."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib import colors
    from reportlab.lib.units import mm
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, HRFlowable
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from fastapi.responses import Response

    mois_labels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"]
    mois_label = mois_labels[month - 1] if 1 <= month <= 12 else str(month)

    # Tarif horaire depuis la config staff
    tarif = 0.0
    try:
        with open("staff_config.json", "r") as f:
            for s in json.load(f):
                if isinstance(s, dict) and s.get("name") == staff_name:
                    tarif = float(s.get("tarifHoraire") or 0)
                    break
    except:
        pass

    from sqlalchemy import text
    ym = f"{year}-{month:02d}"

    entries = db.execute(text(
        "SELECT ce.*, c.name as logement_name, c.id as cal_id "
        "FROM cleaning_entries ce "
        "LEFT JOIN reservations r ON r.id = ce.reservation_id "
        "LEFT JOIN calendars c ON c.id = r.calendar_id "
        "WHERE ce.staff_name = :sn AND substr(ce.cleaning_date,1,7) = :ym "
        "ORDER BY c.name, ce.cleaning_date"
    ), {"sn": staff_name, "ym": ym}).fetchall()

    achats_rows = db.execute(text(
        "SELECT a.*, c.name as logement_name, c.id as cal_id "
        "FROM achats a "
        "LEFT JOIN calendars c ON c.id = a.calendar_id "
        "WHERE a.staff_name = :sn AND substr(a.date_achat,1,7) = :ym AND (a.cancelled IS NULL OR a.cancelled = 0) "
        "ORDER BY c.name, a.date_achat"
    ), {"sn": staff_name, "ym": ym}).fetchall()

    # Grouper par appartement
    apparts = {}
    for e in entries:
        m = dict(e._mapping)
        key = m.get("logement_name") or f"Logement #{m.get('cal_id','?')}"
        apparts.setdefault(key, {"entries": [], "achats": []})["entries"].append(m)
    for a in achats_rows:
        m = dict(a._mapping)
        key = m.get("logement_name") or f"Logement #{m.get('cal_id','?')}"
        apparts.setdefault(key, {"entries": [], "achats": []})["achats"].append(m)

    # Styles
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=25*mm, bottomMargin=20*mm, leftMargin=18*mm, rightMargin=18*mm)
    styles = getSampleStyleSheet()
    story = []

    title_style   = ParagraphStyle("T", parent=styles["Title"], fontSize=22, textColor=colors.HexColor("#0f172a"), spaceAfter=4)
    sub_style     = ParagraphStyle("S", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#64748b"), spaceAfter=20)
    appart_style  = ParagraphStyle("A", parent=styles["Heading1"], fontSize=13, textColor=colors.HexColor("#0f172a"),
                                   backColor=colors.HexColor("#f1f5f9"), borderPad=6, spaceAfter=8, spaceBefore=14,
                                   leftIndent=6)
    section_style = ParagraphStyle("Sec", parent=styles["Heading2"], fontSize=10, spaceAfter=5, spaceBefore=4)
    cell_style    = ParagraphStyle("C", parent=styles["Normal"], fontSize=8.5)

    def fmt_date(d):
        if not d: return "—"
        try: return datetime.strptime(str(d)[:10], "%Y-%m-%d").strftime("%d/%m/%Y")
        except: return str(d)[:10]

    COL_GREEN  = colors.HexColor("#16a34a")
    COL_ORANGE = colors.HexColor("#d97706")
    COL_HEADER_GREEN  = colors.HexColor("#f0fdf4")
    COL_HEADER_ORANGE = colors.HexColor("#fffbeb")
    COL_GRID   = colors.HexColor("#e2e8f0")
    COL_TOTAL_BG = colors.HexColor("#f8fafc")

    def table_style_menage(n_rows):
        return TableStyle([
            ("BACKGROUND", (0,0), (-1,0), COL_HEADER_GREEN),
            ("TEXTCOLOR",  (0,0), (-1,0), COL_GREEN),
            ("FONTNAME",   (0,0), (-1,0), "Helvetica-Bold"),
            ("FONTNAME",   (0, n_rows-1), (-1, n_rows-1), "Helvetica-Bold"),
            ("BACKGROUND", (0, n_rows-1), (-1, n_rows-1), COL_TOTAL_BG),
            ("FONTSIZE",   (0,0), (-1,-1), 8.5),
            ("GRID",       (0,0), (-1,-1), 0.4, COL_GRID),
            ("TOPPADDING", (0,0), (-1,-1), 4),
            ("BOTTOMPADDING",(0,0),(-1,-1), 4),
            ("ALIGN",      (-1,0), (-1,-1), "RIGHT"),
            ("ALIGN",      (-2,0), (-2,-1), "RIGHT"),
        ])

    def table_style_achat(n_rows):
        return TableStyle([
            ("BACKGROUND", (0,0), (-1,0), COL_HEADER_ORANGE),
            ("TEXTCOLOR",  (0,0), (-1,0), COL_ORANGE),
            ("FONTNAME",   (0,0), (-1,0), "Helvetica-Bold"),
            ("FONTNAME",   (0, n_rows-1), (-1, n_rows-1), "Helvetica-Bold"),
            ("BACKGROUND", (0, n_rows-1), (-1, n_rows-1), COL_TOTAL_BG),
            ("FONTSIZE",   (0,0), (-1,-1), 8.5),
            ("GRID",       (0,0), (-1,-1), 0.4, COL_GRID),
            ("TOPPADDING", (0,0), (-1,-1), 4),
            ("BOTTOMPADDING",(0,0),(-1,-1), 4),
            ("ALIGN",      (-1,0), (-1,-1), "RIGHT"),
        ])

    # Numéro de facture : FA_nom_YYYYMM
    facture_num = f"FA_{staff_name.replace(' ','_')}_{year}{month:02d}"
    today_fmt = datetime.utcnow().strftime("%d/%m/%Y")

    # Infos administratives (destinataire = société de gestion)
    admin_info = _load_admin_info()

    # Infos staff (émetteur = prestataire femme de ménage)
    staff_info = {}
    try:
        with open(STAFF_CONFIG_FILE, "r") as f:
            for s in _json.load(f):
                if isinstance(s, dict) and s.get("name") == staff_name:
                    staff_info = s
                    break
    except: pass

    # ── En-tête : Émetteur (prestataire) ──
    emit_lines = [f"<b>{staff_info.get('raisonSociale') or staff_name}</b>"]
    if staff_info.get("siret"):
        emit_lines.append(f"SIRET : {staff_info['siret']}")
    if staff_info.get("email"):
        emit_lines.append(f"{staff_info['email']}")

    # ── Destinataire (société de gestion) ──
    dest_lines = []
    if admin_info.get("raisonSociale"):
        dest_lines.append(f"<b>{admin_info['raisonSociale']}</b>")
    if admin_info.get("adresse"):
        dest_lines.append(admin_info["adresse"])
    if admin_info.get("siret"):
        dest_lines.append(f"SIRET : {admin_info['siret']}")

    small_style = ParagraphStyle("Small", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#475569"), leading=12)
    small_bold  = ParagraphStyle("SmallB", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#0f172a"), leading=12)

    # Table émetteur / destinataire côte à côte
    emit_cell = Paragraph("<br/>".join(emit_lines), small_style) if emit_lines else Paragraph("", small_style)
    dest_cell = Paragraph("<br/>".join(dest_lines), small_style) if dest_lines else Paragraph("", small_style)

    header_data = [
        [Paragraph("ÉMETTEUR (Prestataire)", ParagraphStyle("HL", parent=styles["Normal"], fontSize=7, textColor=colors.HexColor("#94a3b8"), fontName="Helvetica-Bold")),
         Paragraph("DESTINATAIRE (Client)", ParagraphStyle("HR", parent=styles["Normal"], fontSize=7, textColor=colors.HexColor("#94a3b8"), fontName="Helvetica-Bold"))],
        [emit_cell, dest_cell],
    ]
    ht = Table(header_data, colWidths=[250, 250])
    ht.setStyle(TableStyle([
        ("VALIGN", (0,0), (-1,-1), "TOP"),
        ("TOPPADDING", (0,0), (-1,-1), 4),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LINEBELOW", (0,0), (-1,0), 0.3, colors.HexColor("#e2e8f0")),
    ]))
    story.append(ht)
    story.append(Spacer(1, 16))

    # Titre facture
    story.append(Paragraph(f"FACTURE", ParagraphStyle("FTitle", parent=styles["Title"], fontSize=22, textColor=colors.HexColor("#0f172a"), spaceAfter=2)))
    story.append(Paragraph(f"N° {facture_num}", ParagraphStyle("FNum", parent=styles["Normal"], fontSize=11, textColor=colors.HexColor("#B85C2A"), fontName="Helvetica-Bold", spaceAfter=2)))
    story.append(Paragraph(f"Date : {today_fmt} — Période : {mois_label} {year}", sub_style))

    grand_total_menage = 0.0
    grand_total_achats = 0.0
    grand_total_min    = 0

    # ── Par appartement ──
    for appart_name, data in sorted(apparts.items()):
        story.append(Paragraph(f"🏠  {appart_name}", appart_style))
        appt_menage = 0.0
        appt_achats = 0.0
        appt_min = 0

        # Ménages
        if data["entries"]:
            p = Paragraph("Ménages", ParagraphStyle("SM", parent=section_style, textColor=COL_GREEN))
            story.append(p)
            header = ["Date", "Arrivée", "Départ", "Durée"]
            if tarif > 0: header.append("Montant")
            rows = [header]
            for e in data["entries"]:
                dur = e.get("duration_minutes") or 0
                appt_min += dur
                h, mn = divmod(dur, 60)
                dur_str = f"{h}h{mn:02d}" if h > 0 else f"{mn}min"
                row = [fmt_date(e.get("cleaning_date")), e.get("start_time") or "—", e.get("end_time") or "—", dur_str]
                if tarif > 0:
                    amt = (dur / 60) * tarif
                    appt_menage += amt
                    row.append(f"{amt:.2f} EUR")
                rows.append(row)
            th, tmn = divmod(appt_min, 60)
            total_row = ["", "", "Total", f"{th}h{tmn:02d}"]
            if tarif > 0: total_row.append(f"{appt_menage:.2f} EUR")
            rows.append(total_row)
            grand_total_min    += appt_min
            grand_total_menage += appt_menage
            cw = [65, 55, 55, 50] + ([65] if tarif > 0 else [])
            t = Table(rows, colWidths=cw, repeatRows=1)
            t.setStyle(table_style_menage(len(rows)))
            story.append(t)
            story.append(Spacer(1, 8))

        # Achats
        if data["achats"]:
            p = Paragraph("Achats", ParagraphStyle("SA", parent=section_style, textColor=COL_ORANGE))
            story.append(p)
            rows = [["Date", "Catégorie", "Montant"]]
            for a in data["achats"]:
                amt = float(a.get("montant") or 0)
                appt_achats += amt
                rows.append([fmt_date(a.get("date_achat")), a.get("description") or "—", f"{amt:.2f} EUR"])
            rows.append(["", "Total", f"{appt_achats:.2f} EUR"])
            grand_total_achats += appt_achats
            t = Table(rows, colWidths=[65, 180, 65], repeatRows=1)
            t.setStyle(table_style_achat(len(rows)))
            story.append(t)
            story.append(Spacer(1, 8))

        # Total par appartement (si les deux sections existent)
        appt_total = round((appt_menage if data["entries"] else 0) + (appt_achats if data["achats"] else 0), 2)
        if data["entries"] or data["achats"]:
            appt_total_data = [[f"Total {appart_name}", f"{appt_total:.2f} EUR"]]
            at = Table(appt_total_data, colWidths=[390, 100])
            at.setStyle(TableStyle([
                ("BACKGROUND",    (0,0), (-1,0), colors.HexColor("#e2e8f0")),
                ("TEXTCOLOR",     (0,0), (-1,0), colors.HexColor("#0f172a")),
                ("FONTNAME",      (0,0), (-1,0), "Helvetica-Bold"),
                ("FONTSIZE",      (0,0), (-1,0), 10),
                ("TOPPADDING",    (0,0), (-1,0), 7),
                ("BOTTOMPADDING", (0,0), (-1,0), 7),
                ("ALIGN",         (-1,0), (-1,0), "RIGHT"),
                ("LEFTPADDING",   (0,0), (0,0), 8),
            ]))
            story.append(at)
            story.append(Spacer(1, 14))

    # ── Total général ──
    story.append(Spacer(1, 10))
    grand_total = round(grand_total_menage + grand_total_achats, 2)
    th, tmn = divmod(grand_total_min, 60)
    summary_rows = []
    if grand_total_min > 0:
        summary_rows.append([f"Durée totale : {th}h{tmn:02d}", ""])
    if tarif > 0 and grand_total_menage > 0:
        summary_rows.append([f"Total ménages ({tarif:.2f} EUR/h)", f"{grand_total_menage:.2f} EUR"])
    if grand_total_achats > 0:
        summary_rows.append(["Total achats", f"{grand_total_achats:.2f} EUR"])

    total_data = [["TOTAL GÉNÉRAL", f"{grand_total:.2f} EUR"]]
    tt = Table(total_data, colWidths=[390, 100])
    tt.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0), colors.HexColor("#0f172a")),
        ("TEXTCOLOR",     (0,0), (-1,0), colors.white),
        ("FONTNAME",      (0,0), (-1,0), "Helvetica-Bold"),
        ("FONTSIZE",      (0,0), (-1,0), 12),
        ("TOPPADDING",    (0,0), (-1,0), 10),
        ("BOTTOMPADDING", (0,0), (-1,0), 10),
        ("ALIGN",         (-1,0), (-1,0), "RIGHT"),
    ]))
    story.append(tt)

    story.append(Spacer(1, 20))
    footer_style = ParagraphStyle("Footer", parent=styles["Normal"], fontSize=7.5, textColor=colors.HexColor("#94a3b8"))
    story.append(Paragraph(f"Facture N° {facture_num} — Document généré automatiquement par SYNCLEAN — {mois_label} {year}", footer_style))

    doc.build(story)
    pdf_bytes = buf.getvalue()

    # Sauvegarder une copie sur disque
    facture_path = os.path.join(FACTURES_DIR, f"{facture_num}.pdf")
    with open(facture_path, "wb") as f:
        f.write(pdf_bytes)

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{facture_num}.pdf"'},
    )


@app.post("/api/facture/{staff_name}/{year}/{month}/send", tags=["Facturation"])
def send_facture_email(staff_name: str, year: int, month: int, db: Session = Depends(get_db), _=Depends(require_any)):
    """Génère le PDF de facture et l'envoie par email en pièce jointe."""
    # Générer le PDF en réutilisant l'endpoint existant
    pdf_response = generate_facture(staff_name, year, month, db, _)
    pdf_bytes = pdf_response.body

    # Récupérer l'email du staff
    staff_email = ""
    try:
        with open(STAFF_CONFIG_FILE, "r") as f:
            for s in _json.load(f):
                if isinstance(s, dict) and s.get("name") == staff_name:
                    staff_email = s.get("email", "")
                    break
    except: pass

    if not staff_email:
        raise HTTPException(status_code=400, detail=f"Aucun email renseigné pour {staff_name}")

    # Config SMTP
    cfg = load_smtp_config()
    if not cfg.get("smtp_host") or not cfg.get("sender_email"):
        raise HTTPException(status_code=400, detail="Configuration SMTP manquante")

    mois_labels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"]
    mois_label = mois_labels[month - 1] if 1 <= month <= 12 else str(month)
    facture_num = f"FA_{staff_name.replace(' ','_')}_{year}{month:02d}"

    subject = f"Facture SYNCLEAN — {mois_label} {year} — N° {facture_num}"
    body = (
        f"Bonjour {staff_name},\n\n"
        f"Veuillez trouver en pièce jointe votre facture pour {mois_label} {year}.\n\n"
        f"Numéro de facture : {facture_num}\n\n"
        f"Cordialement,\nL'équipe SYNCLEAN"
    )

    _send_email(cfg, staff_email, subject, body,
                attachment_bytes=pdf_bytes, attachment_filename=f"{facture_num}.pdf")

    return {"status": "ok", "email": staff_email, "facture_num": facture_num}


@app.get("/api/factures", tags=["Facturation"])
def list_factures(staff_name: Optional[str] = None, _=Depends(require_any)):
    """Liste les factures PDF sauvegardées, filtrable par staff_name."""
    if not os.path.exists(FACTURES_DIR):
        return []
    files = sorted(os.listdir(FACTURES_DIR), reverse=True)
    results = []
    for f in files:
        if not f.endswith(".pdf") or not f.startswith("FA_"):
            continue
        # Format: FA_staffName_YYYYMMDD.pdf
        parts = f[3:-4]  # Remove "FA_" and ".pdf"
        # Filter by staff_name if provided
        if staff_name:
            expected_prefix = staff_name.replace(" ", "_") + "_"
            if not parts.startswith(expected_prefix):
                continue
        # Extract date from filename (YYYYMMDD or YYYYMM)
        date_part = parts[-8:] if len(parts) >= 8 else parts[-6:] if len(parts) >= 6 else ""
        try:
            if len(date_part) == 8:
                date_fmt = f"{date_part[:4]}-{date_part[4:6]}-{date_part[6:8]}"
            elif len(date_part) == 6:
                date_fmt = f"{date_part[:4]}-{date_part[4:6]}"
            else:
                date_fmt = ""
        except:
            date_fmt = ""
        # File size
        filepath = os.path.join(FACTURES_DIR, f)
        size = os.path.getsize(filepath) if os.path.exists(filepath) else 0
        results.append({
            "filename": f,
            "facture_num": f[:-4],  # sans .pdf
            "date": date_fmt,
            "size": size,
        })
    return results


@app.get("/api/factures/{filename}", tags=["Facturation"])
def download_facture(filename: str, _=Depends(require_any)):
    """Télécharge une facture PDF sauvegardée."""
    from fastapi.responses import FileResponse
    filepath = os.path.join(FACTURES_DIR, filename)
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Facture introuvable")
    return FileResponse(filepath, media_type="application/pdf",
                        headers={"Content-Disposition": f'attachment; filename="{filename}"'})


# ─── Photos ménage ────────────────────────────────────────────────────────────

def slugify(text: str) -> str:
    """Transforme un texte en nom de dossier sûr."""
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = re.sub(r"[^\w\s-]", "", text.lower())
    text = re.sub(r"[\s_-]+", "_", text).strip("_-")
    return text or "logement"

@app.post("/api/photos/upload", tags=["Photos"])
async def upload_photos(
    reservation_id: int = Form(...),
    calendar_name: str = Form(...),
    cleaning_date: str = Form(...),
    files: list[UploadFile] = File(...),
    _=Depends(require_any),
):
    """Upload des photos pour une saisie ménage. Crée le dossier {appartement}_{date}."""
    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Maximum 10 photos")

    # Nom du dossier : appartement_YYYY-MM-DD
    folder_name = f"{slugify(calendar_name)}_{cleaning_date}"
    folder_path = os.path.join(PHOTOS_DIR, folder_name)
    os.makedirs(folder_path, exist_ok=True)

    saved = []
    for f in files:
        if not f.content_type.startswith("image/"):
            continue
        # Nom de fichier sûr
        safe_name = slugify(os.path.splitext(f.filename)[0]) + os.path.splitext(f.filename)[1].lower()
        # Évite les doublons
        dest = os.path.join(folder_path, safe_name)
        base, ext = os.path.splitext(safe_name)
        counter = 1
        while os.path.exists(dest):
            dest = os.path.join(folder_path, f"{base}_{counter}{ext}")
            counter += 1
        with open(dest, "wb") as out:
            shutil.copyfileobj(f.file, out)
        saved.append(os.path.basename(dest))

    return {
        "status": "ok",
        "folder": folder_name,
        "folder_path": folder_path,
        "files": saved,
        "count": len(saved),
    }

@app.get("/api/photos/{folder_name}", tags=["Photos"])
def list_photos(folder_name: str, _=Depends(require_any)):
    """Liste les photos d'un dossier ménage."""
    folder_path = os.path.join(PHOTOS_DIR, folder_name)
    if not os.path.exists(folder_path):
        return {"folder": folder_name, "files": []}
    files = [f for f in os.listdir(folder_path) if f.lower().endswith((".jpg", ".jpeg", ".png", ".heic", ".webp"))]
    return {"folder": folder_name, "files": sorted(files), "path": folder_path}

@app.get("/api/photos/{folder_name}/download/zip", tags=["Photos"])
def download_photos_zip(folder_name: str, _=Depends(require_any)):
    """Télécharge toutes les photos d'un ménage en un seul fichier ZIP."""
    import zipfile, io
    from fastapi.responses import StreamingResponse

    folder_path = os.path.join(PHOTOS_DIR, folder_name)
    if not os.path.exists(folder_path):
        raise HTTPException(status_code=404, detail="Dossier introuvable")

    files = [f for f in os.listdir(folder_path)
             if f.lower().endswith((".jpg", ".jpeg", ".png", ".heic", ".webp"))]
    if not files:
        raise HTTPException(status_code=404, detail="Aucune photo dans ce dossier")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for fname in sorted(files):
            fpath = os.path.join(folder_path, fname)
            zf.write(fpath, fname)
    buf.seek(0)

    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{folder_name}.zip"'},
    )


@app.get("/api/photos/{folder_name}/{filename}", tags=["Photos"])
def serve_photo(folder_name: str, filename: str):
    """Sert un fichier photo."""
    from fastapi.responses import FileResponse
    file_path = os.path.join(PHOTOS_DIR, folder_name, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Photo introuvable")
    return FileResponse(file_path)

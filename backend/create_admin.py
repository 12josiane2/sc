"""
Script à lancer UNE FOIS depuis le dossier backend pour créer/réinitialiser l'admin.
Usage : python create_admin.py
"""
import sys, hashlib, os
from database import SessionLocal, User, Base, engine, _DB_FILE

print(f"Base de données utilisée : {_DB_FILE}")
# Crée toutes les tables (dont users si elle n'existe pas)
Base.metadata.create_all(bind=engine)

db = SessionLocal()

def hash_pwd(p): return hashlib.sha256(p.encode()).hexdigest()

# Supprime l'admin existant si présent
existing = db.query(User).filter(User.username == "admin").first()
if existing:
    db.delete(existing)
    db.commit()
    print("Ancien admin supprimé.")

# Crée le nouvel admin
admin = User(
    username="admin",
    full_name="Administrateur",
    email="",
    hashed_password=hash_pwd("admin123"),
    role="admin",
    active=True,
)
db.add(admin)
db.commit()
print("✅ Admin créé : login=admin  mot de passe=admin123")
db.close()

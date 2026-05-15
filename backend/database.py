"""
database.py — Modèles et configuration de la base de données SQLite via SQLAlchemy
"""

from sqlalchemy import (
    create_engine, Column, Integer, String, Boolean, DateTime, Text, ForeignKey
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from datetime import datetime

# ─── Configuration ────────────────────────────────────────────────────────────

# Base de données — chemin absolu relatif à ce fichier
import pathlib as _pl
import shutil as _shutil

_DIR = _pl.Path(__file__).parent
_DB_FILE = "calsync.db"
_DB_PATH = _DIR / _DB_FILE

# ── Résolution automatique de la base ──────────────────────────────────────
# Si calsync.db n'existe pas mais qu'une autre db non-vide existe, on la copie
if not _DB_PATH.exists():
    _candidates = sorted(_DIR.glob("*.db"), key=lambda p: p.stat().st_size, reverse=True)
    for _cand in _candidates:
        if _cand.stat().st_size > 10_000:  # >10 Ko = contient des données
            print(f"⚠️  calsync.db introuvable — copie depuis {_cand.name}")
            _shutil.copy2(_cand, _DB_PATH)
            break
    else:
        print("ℹ️  Nouvelle base calsync.db créée")

DATABASE_URL = "sqlite:///" + str(_DB_PATH)
print(f"📂 Base utilisée : {_DB_PATH}")
print(f"📏 Taille        : {_DB_PATH.stat().st_size if _DB_PATH.exists() else 0} octets")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


# ─── Modèles ──────────────────────────────────────────────────────────────────

class Calendar(Base):
    """
    Calendrier iCal configuré par l'utilisateur.
    Correspond à une source (Booking.com ou Airbnb) pour un logement donné.
    """
    __tablename__ = "calendars"

    id          = Column(Integer, primary_key=True, index=True)
    name        = Column(String(200), nullable=False, comment="Nom du logement")
    platform    = Column(String(50), nullable=False, comment="booking | airbnb")
    ical_url    = Column(Text, nullable=True, comment="URL du flux iCal")
    active      = Column(Boolean, default=True, comment="Actif ou désactivé")
    proprietaire_id = Column(Integer, ForeignKey("users.id"), nullable=True, comment="Propriétaire du logement")
    pct_eden_flat   = Column(String(10), nullable=True, comment="Pourcentage EDEN Flat")
    adresse         = Column(String(500), nullable=True, comment="Adresse de l'appartement")
    code_entree     = Column(String(200), nullable=True, comment="Code d'entrée (saisi par femme de ménage)")
    deduction_charges = Column(Boolean, default=True, comment="Déduire les charges avant répartition propriétaire")
    code_entree_updated_at = Column(String(30), nullable=True, comment="Date de dernière mise à jour du code boîte à clés")
    identifiant_unique = Column(String(100), nullable=True, comment="Identifiant unique externe (ex: ID Booking/Airbnb)")
    nom_usuel          = Column(String(200), nullable=True, comment="Nom usuel affiché sur la fiche ménage")
    created_at  = Column(String(30), default=lambda: datetime.utcnow().isoformat())
    updated_at  = Column(String(30), default=lambda: datetime.utcnow().isoformat(), onupdate=lambda: datetime.utcnow().isoformat())

    # Relation vers les réservations récupérées depuis ce calendrier
    reservations = relationship(
        "Reservation",
        back_populates="calendar",
        cascade="all, delete-orphan",
    )

    def __repr__(self):
        return f"<Calendar id={self.id} platform={self.platform} name={self.name!r}>"


class Reservation(Base):
    """
    Réservation extraite d'un flux iCal.
    Chaque événement VEVENT du fichier iCal devient une Reservation.
    """
    __tablename__ = "reservations"

    id           = Column(Integer, primary_key=True, index=True)
    calendar_id  = Column(Integer, ForeignKey("calendars.id"), nullable=False)
    uid          = Column(String(500), nullable=True, comment="UID unique de l'événement iCal")
    summary      = Column(String(500), nullable=True, comment="Titre / résumé")
    description  = Column(Text, nullable=True, comment="Description complète")
    start_date   = Column(String(20), nullable=True, comment="Date de début (YYYYMMDD)")
    end_date     = Column(String(20), nullable=True, comment="Date de fin (YYYYMMDD)")
    raw_data        = Column(Text, nullable=True, comment="Données brutes de l'événement iCal")
    assigned_staff   = Column(String(200), nullable=True, comment="Femme de ménage affectée")
    date_menage      = Column(String(20),  nullable=True, comment="Date réelle du ménage (YYYY-MM-DD)")
    heure_menage     = Column(String(10),  nullable=True, comment="Heure du ménage (HH:MM)")
    montant_location = Column(String(50),  nullable=True, comment="Montant de la location en euros")
    resa_status      = Column(String(20),  nullable=True, default="active", comment="active|new|modified|cancelled")
    booking_ref      = Column(String(100), nullable=True, comment="Numéro de réservation Booking.com")
    commission       = Column(String(50),  nullable=True, comment="Commission plateforme")
    ack_at           = Column(String(30),  nullable=True, comment="Date acquittement double-clic")
    old_end_date     = Column(String(20),  nullable=True, comment="Ancienne date de départ avant modification (YYYYMMDD ou YYYY-MM-DD)")
    billing_type     = Column(String(20),  nullable=True, comment="nuitee | semaine | mois | forfait")
    billing_montant  = Column(String(50),  nullable=True, comment="Montant unitaire de facturation")
    billing_quantite = Column(String(20),  nullable=True, comment="Quantité (nuits/semaines/mois/1)")
    prestations      = Column(Text,        nullable=True, comment="Prestations supplémentaires (JSON array)")
    synced_at       = Column(String(30), default=lambda: datetime.utcnow().isoformat(), comment="Date de la dernière synchronisation")

    calendar = relationship("Calendar", back_populates="reservations")

    def __repr__(self):
        return f"<Reservation uid={self.uid!r} start={self.start_date} end={self.end_date}>"


class SyncLog(Base):
    """
    Journal de chaque synchronisation effectuée.
    Permet de tracer l'historique et les erreurs.
    """
    __tablename__ = "sync_logs"

    id            = Column(Integer, primary_key=True, index=True)
    calendar_id   = Column(Integer, ForeignKey("calendars.id"), nullable=True)
    status        = Column(String(20), nullable=False, comment="success | error | partial")
    message       = Column(Text, nullable=True, comment="Message de résultat ou d'erreur")
    events_found  = Column(Integer, default=0, comment="Nombre d'événements trouvés dans le flux")
    events_saved  = Column(Integer, default=0, comment="Nombre d'événements enregistrés en base")
    started_at    = Column(String(30), default=lambda: datetime.utcnow().isoformat())
    finished_at   = Column(String(30), nullable=True)

    calendar = relationship("Calendar", overlaps="calendar,reservations")

    def __repr__(self):
        return f"<SyncLog calendar_id={self.calendar_id} status={self.status}>"


class AuditLog(Base):
    """Journal de traçabilité des actions utilisateurs."""
    __tablename__ = "audit_logs"

    id          = Column(Integer, primary_key=True, index=True)
    username    = Column(String(200), nullable=False, comment="Utilisateur ayant effectué l'action")
    action      = Column(String(50),  nullable=False, comment="create | update | delete | login | sync")
    entity      = Column(String(100), nullable=False, comment="reservation | calendar | user | cleaning_entry | achat | avance")
    entity_id   = Column(String(100), nullable=True,  comment="ID de l'objet concerné")
    description = Column(Text,        nullable=True,  comment="Détail lisible de l'action")
    created_at  = Column(String(30),  default=lambda: datetime.utcnow().isoformat())


class User(Base):
    """Utilisateur de l'application avec rôle."""
    __tablename__ = "users"

    id           = Column(Integer, primary_key=True, index=True)
    username     = Column(String(100), unique=True, nullable=False)
    full_name    = Column(String(200), nullable=True)
    email        = Column(String(200), nullable=True)
    hashed_password = Column(String(500), nullable=False)
    role         = Column(String(50), nullable=False, default="gestionnaire",
                          comment="admin | gestionnaire | femme_menage")
    staff_name      = Column(String(200), nullable=True,
                          comment="Nom dans le planning (pour rôle femme_menage)")
    prenom          = Column(String(200), nullable=True, comment="Prénom (propriétaire)")
    date_contrat    = Column(String(20),  nullable=True, comment="Date contrat propriétaire")
    active          = Column(Boolean, default=True)
    created_at   = Column(String(30), default=lambda: datetime.utcnow().isoformat())

    def __repr__(self):
        return f"<User {self.username!r} role={self.role}>"


class Achat(Base):
    """Achat / dépense lié à un logement."""
    __tablename__ = "achats"

    id           = Column(Integer, primary_key=True, index=True)
    calendar_id  = Column(Integer, ForeignKey("calendars.id"), nullable=True,
                          comment="Logement concerné (null = général)")
    description  = Column(String(500), nullable=False)
    montant      = Column(String(50), nullable=False, comment="Montant en euros")
    date_achat   = Column(String(20), nullable=False, comment="Date YYYY-MM-DD")
    staff_name   = Column(String(200), nullable=True, comment="Femme de ménage ayant fait l'achat")
    photo        = Column(Text, nullable=True, comment="Photo du ticket (base64)")
    created_at   = Column(String(30), default=lambda: datetime.utcnow().isoformat())
    cancelled    = Column(Integer, default=0, comment="1 si annulé, 0 sinon")

    calendar = relationship("Calendar", overlaps="calendar,reservations")

    def __repr__(self):
        return f"<Achat id={self.id} montant={self.montant}>"


class Avance(Base):
    """Avance pour propriétaire (ménage, laverie, épicerie…)."""
    __tablename__ = "avances"

    id           = Column(Integer, primary_key=True, index=True)
    calendar_id  = Column(Integer, ForeignKey("calendars.id"), nullable=False,
                          comment="Appartement concerné")
    date_avance  = Column(String(20), nullable=False, comment="Date YYYY-MM-DD")
    montant      = Column(String(50), nullable=False, comment="Montant en euros")
    categorie    = Column(String(100), nullable=False, comment="Catégorie: Ménage, Laverie machine, Épicerie, Achats divers")
    created_at   = Column(String(30), default=lambda: datetime.utcnow().isoformat())

    calendar = relationship("Calendar", overlaps="calendar,reservations")

    def __repr__(self):
        return f"<Avance id={self.id} montant={self.montant} cat={self.categorie}>"


# ─── Utilitaires ──────────────────────────────────────────────────────────────

def get_db():
    """
    Générateur de session SQLAlchemy.
    À utiliser comme dépendance FastAPI : Depends(get_db)
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """
    Crée toutes les tables si elles n'existent pas encore.
    Appelé au démarrage de l'application.
    """
    Base.metadata.create_all(bind=engine)
    # Migration douce : ajoute assigned_staff si elle n'existe pas
    from sqlalchemy import text, inspect
    insp = inspect(engine)
    cols = [c["name"] for c in insp.get_columns("reservations")]
    if "assigned_staff" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN assigned_staff TEXT"))
        print("   Migration : colonne 'assigned_staff' ajoutée")
    if "date_menage" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN date_menage TEXT"))
        print("   Migration : colonne 'date_menage' ajoutée")
    if "heure_menage" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN heure_menage TEXT"))
        print("   Migration : colonne 'heure_menage' ajoutée")
    if "montant_location" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN montant_location TEXT"))
        print("   Migration : colonne 'montant_location' ajoutée")
    if "resa_status" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN resa_status TEXT DEFAULT 'active'"))
        print("   Migration : colonne 'resa_status' ajoutée")
    if "ack_at" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN ack_at TEXT"))
        print("   Migration : colonne 'ack_at' ajoutée")
    if "booking_ref" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN booking_ref TEXT"))
        print("   Migration : colonne 'booking_ref' ajoutée")
    if "commission" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN commission TEXT"))
        print("   Migration : colonne 'commission' ajoutée")
    if "old_end_date" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE reservations ADD COLUMN old_end_date TEXT"))
        print("   Migration : colonne 'old_end_date' ajoutée")
    for _col, _ddl in [
        ("billing_type",     "ALTER TABLE reservations ADD COLUMN billing_type TEXT"),
        ("billing_montant",  "ALTER TABLE reservations ADD COLUMN billing_montant TEXT"),
        ("billing_quantite", "ALTER TABLE reservations ADD COLUMN billing_quantite TEXT"),
        ("prestations",      "ALTER TABLE reservations ADD COLUMN prestations TEXT"),
    ]:
        if _col not in cols:
            with engine.begin() as conn:
                conn.execute(text(_ddl))
            print(f"   Migration : colonne '{_col}' ajoutée")
    # Colonne propriétaire dans calendars
    ccols = [c["name"] for c in insp.get_columns("calendars")]
    if "proprietaire_id" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN proprietaire_id INTEGER"))
        print("   Migration : colonne 'proprietaire_id' ajoutée dans calendars")
    if "pct_eden_flat" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN pct_eden_flat TEXT"))
        print("   Migration : colonne 'pct_eden_flat' ajoutée dans calendars")
    if "adresse" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN adresse TEXT"))
        print("   Migration : colonne 'adresse' ajoutée dans calendars")
    if "code_entree" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN code_entree TEXT"))
        print("   Migration : colonne 'code_entree' ajoutée dans calendars")
    if "deduction_charges" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN deduction_charges INTEGER DEFAULT 1"))
        print("   Migration : colonne 'deduction_charges' ajoutée dans calendars")
    if "code_entree_updated_at" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN code_entree_updated_at TEXT"))
        print("   Migration : colonne 'code_entree_updated_at' ajoutée dans calendars")
    if "identifiant_unique" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN identifiant_unique TEXT"))
        print("   Migration : colonne 'identifiant_unique' ajoutée dans calendars")
    if "nom_usuel" not in ccols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE calendars ADD COLUMN nom_usuel TEXT"))
        print("   Migration : colonne 'nom_usuel' ajoutée dans calendars")
    # Colonnes propriétaire dans users
    ucols = [c["name"] for c in insp.get_columns("users")]
    if "prenom" not in ucols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN prenom TEXT"))
        print("   Migration : colonne 'prenom' ajoutée")
    if "date_contrat" not in ucols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN date_contrat TEXT"))
        print("   Migration : colonne 'date_contrat' ajoutée")
    # Colonne staff_name dans achats
    acols = [c["name"] for c in insp.get_columns("achats")]
    if "staff_name" not in acols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE achats ADD COLUMN staff_name TEXT"))
        print("   Migration : colonne 'staff_name' ajoutée dans achats")
    if "photo" not in acols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE achats ADD COLUMN photo TEXT"))
        print("   Migration : colonne 'photo' ajoutée dans achats")
    if "cancelled" not in acols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE achats ADD COLUMN cancelled INTEGER DEFAULT 0"))
        print("   Migration : colonne 'cancelled' ajoutée dans achats")
    # Table audit_logs
    if "audit_logs" not in insp.get_table_names():
        with engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL,
                    action TEXT NOT NULL,
                    entity TEXT NOT NULL,
                    entity_id TEXT,
                    description TEXT,
                    created_at TEXT DEFAULT (datetime('now'))
                )
            """))
        print("   Migration : table 'audit_logs' créée")
    # Crée l'admin par défaut si aucun utilisateur n'existe
    db = SessionLocal()
    try:
        if db.query(User).count() == 0:
            import hashlib
            pwd = hashlib.sha256("admin123".encode()).hexdigest()
            db.add(User(username="admin", full_name="Administrateur", role="admin",
                        hashed_password=pwd, active=True))
            db.commit()
            print("   Utilisateur admin créé (login: admin / mdp: admin123)")
    finally:
        db.close()
    print(f"✅ Base de données initialisée : {_DB_FILE}")
    print(f"   Tables créées : {', '.join(Base.metadata.tables.keys())}")

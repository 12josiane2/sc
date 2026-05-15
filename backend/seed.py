"""
seed.py — Jeu de données de test pour SYNCLEAN.

Utilisation depuis le dossier backend :
    python seed.py            # ajoute les données manquantes (idempotent)
    python seed.py --reset    # vide d'abord les tables puis re-seed

Compte admin par défaut : admin / admin123
Autres comptes créés    : voir USERS ci-dessous (mot de passe : pass123)
"""
from __future__ import annotations

import argparse
import hashlib
import json
from datetime import date, datetime, timedelta

from database import (
    Achat,
    AuditLog,
    Avance,
    Base,
    Calendar,
    Reservation,
    SessionLocal,
    SyncLog,
    User,
    engine,
)


def hash_pwd(p: str) -> str:
    return hashlib.sha256(p.encode()).hexdigest()


def iso_now() -> str:
    return datetime.utcnow().isoformat()


def ymd(d: date) -> str:
    """Format YYYY-MM-DD (date ménage, achat, avance)."""
    return d.strftime("%Y-%m-%d")


def ymd_compact(d: date) -> str:
    """Format YYYYMMDD (start/end iCal)."""
    return d.strftime("%Y%m%d")


# ─── Référence temporelle ─────────────────────────────────────────────────────
TODAY = date(2026, 5, 15)


# ─── Utilisateurs ─────────────────────────────────────────────────────────────
USERS = [
    dict(username="admin",    full_name="Administrateur",  email="admin@synclean.local",
         role="admin",        password="admin123"),
    dict(username="gestion1", full_name="Sophie Martin",   email="sophie@synclean.local",
         role="gestionnaire", password="pass123"),
    dict(username="gestion2", full_name="Thomas Bernard",  email="thomas@synclean.local",
         role="gestionnaire", password="pass123"),
    dict(username="proprio1", full_name="Jean Dupuis",     email="jean.dupuis@example.com",
         role="proprietaire", password="pass123",
         prenom="Jean",       date_contrat="2024-01-15"),
    dict(username="proprio2", full_name="Marie Lemoine",   email="marie.lemoine@example.com",
         role="proprietaire", password="pass123",
         prenom="Marie",      date_contrat="2024-06-01"),
    dict(username="menage1",  full_name="Fatou Diallo",    email="fatou@synclean.local",
         role="femme_menage", password="pass123", staff_name="Fatou Diallo"),
    dict(username="menage2",  full_name="Aicha Traore",    email="aicha@synclean.local",
         role="femme_menage", password="pass123", staff_name="Aicha Traore"),
    dict(username="menage3",  full_name="Carmen Lopez",    email="carmen@synclean.local",
         role="femme_menage", password="pass123", staff_name="Carmen Lopez"),
]


# ─── Logements ────────────────────────────────────────────────────────────────
# proprio_username sert de clé logique, résolue en proprietaire_id au seed
CALENDARS = [
    dict(name="La Precieuse de St Maur", nom_usuel="St Maur",
         platform="airbnb", proprio_username="proprio1",
         ical_url="https://www.airbnb.fr/calendar/ical/1431852309089380330.ics?t=demo1",
         identifiant_unique="AIR-STM-001",
         adresse="12 quai de la Pie, 94100 Saint-Maur-des-Fosses",
         code_entree="A4527#", pct_eden_flat="20",
         deduction_charges=True),
    dict(name="Chatelain de Boissy", nom_usuel="Boissy",
         platform="booking", proprio_username="proprio1",
         ical_url="https://admin.booking.com/hotel/hoteladmin/ical.html?t=demo2",
         identifiant_unique="BKG-BSL-002",
         adresse="34 avenue du General Leclerc, 94470 Boissy-Saint-Leger",
         code_entree="B1182*", pct_eden_flat="20",
         deduction_charges=True),
    dict(name="Le Diplomate de Bobigny", nom_usuel="Bobigny",
         platform="airbnb", proprio_username="proprio1",
         ical_url="https://www.airbnb.fr/calendar/ical/552796840624662722.ics?t=demo3",
         identifiant_unique="AIR-BOB-003",
         adresse="5 rue Carnot, 93000 Bobigny",
         code_entree="C9034#", pct_eden_flat="25",
         deduction_charges=False),
    dict(name="Paris 16 Michel Ange", nom_usuel="P16 Michel Ange",
         platform="booking", proprio_username="proprio2",
         ical_url="https://admin.booking.com/hotel/hoteladmin/ical.html?t=demo4",
         identifiant_unique="BKG-P16-004",
         adresse="78 rue Michel-Ange, 75016 Paris",
         code_entree="P8821*", pct_eden_flat="18",
         deduction_charges=True),
    dict(name="Pittoresquia Gare du Nord", nom_usuel="Gare du Nord",
         platform="airbnb", proprio_username="proprio2",
         ical_url="https://www.airbnb.fr/calendar/ical/1350283546301731733.ics?t=demo5",
         identifiant_unique="AIR-GDN-005",
         adresse="22 rue de Dunkerque, 75010 Paris",
         code_entree="G3340#", pct_eden_flat="22",
         deduction_charges=True),
    dict(name="Serenity de Courbevoie", nom_usuel="Courbevoie",
         platform="booking", proprio_username="proprio2",
         ical_url="https://admin.booking.com/hotel/hoteladmin/ical.html?t=demo6",
         identifiant_unique="BKG-CBV-006",
         adresse="9 boulevard de Verdun, 92400 Courbevoie",
         code_entree="S5577*", pct_eden_flat="20",
         deduction_charges=True),
]


# ─── Réservations ─────────────────────────────────────────────────────────────
# cal_idx = index dans CALENDARS (0..5). Dates exprimées en deltas depuis TODAY.
RESERVATIONS = [
    # ── Logement 0 : St Maur (Airbnb) ──
    dict(cal_idx=0, uid="evt-stm-001@airbnb.com", summary="Reserved",
         start_delta=-60, end_delta=-55, staff="Fatou Diallo",
         heure="11:00", montant="420", commission="42",
         booking_ref=None, billing_type="forfait", billing_montant="80",
         billing_quantite="1", prestations=["draps", "linge_toilette"],
         status="active", acked=True),
    dict(cal_idx=0, uid="evt-stm-002@airbnb.com", summary="Reserved",
         start_delta=-20, end_delta=-15, staff="Fatou Diallo",
         heure="11:00", montant="510", commission="51",
         booking_ref=None, billing_type="forfait", billing_montant="80",
         billing_quantite="1", prestations=["draps"],
         status="active", acked=True),
    dict(cal_idx=0, uid="evt-stm-003@airbnb.com", summary="Reserved",
         start_delta=2, end_delta=7, staff="Fatou Diallo",
         heure="11:00", montant="490", commission="49",
         booking_ref=None, billing_type="forfait", billing_montant="80",
         billing_quantite="1", prestations=["draps", "linge_toilette"],
         status="active", acked=False),
    dict(cal_idx=0, uid="evt-stm-004@airbnb.com", summary="Reserved",
         start_delta=12, end_delta=18, staff=None,
         heure=None, montant="640", commission="64",
         booking_ref=None, billing_type="forfait", billing_montant="80",
         billing_quantite="1", prestations=[],
         status="new", acked=False),

    # ── Logement 1 : Boissy (Booking) ──
    dict(cal_idx=1, uid="evt-bsl-001@booking.com", summary="John Smith",
         start_delta=-45, end_delta=-40, staff="Aicha Traore",
         heure="14:00", montant="380", commission="57",
         booking_ref="BK-4501782", billing_type="nuitee",
         billing_montant="55", billing_quantite="5", prestations=["draps"],
         status="active", acked=True),
    dict(cal_idx=1, uid="evt-bsl-002@booking.com", summary="Anna Mueller",
         start_delta=-7, end_delta=-3, staff="Aicha Traore",
         heure="14:00", montant="320", commission="48",
         booking_ref="BK-4523891", billing_type="nuitee",
         billing_montant="55", billing_quantite="4",
         prestations=["draps", "linge_toilette"],
         status="active", acked=True),
    dict(cal_idx=1, uid="evt-bsl-003@booking.com", summary="L. Garcia",
         start_delta=4, end_delta=10, staff="Aicha Traore",
         heure="14:00", montant="540", commission="81",
         booking_ref="BK-4540012", billing_type="nuitee",
         billing_montant="55", billing_quantite="6", prestations=["draps"],
         status="active", acked=False),

    # ── Logement 2 : Bobigny (Airbnb) — modifié + cancelled ──
    dict(cal_idx=2, uid="evt-bob-001@airbnb.com", summary="Reserved",
         start_delta=-30, end_delta=-25, staff="Carmen Lopez",
         heure="10:00", montant="290", commission="29",
         booking_ref=None, billing_type="forfait", billing_montant="70",
         billing_quantite="1", prestations=["draps"],
         status="active", acked=True),
    dict(cal_idx=2, uid="evt-bob-002@airbnb.com", summary="Reserved",
         start_delta=1, end_delta=6, staff="Carmen Lopez",
         heure="10:00", montant="350", commission="35",
         booking_ref=None, billing_type="forfait", billing_montant="70",
         billing_quantite="1", prestations=["draps", "linge_toilette"],
         status="modified", acked=False,
         old_end_delta=4),
    dict(cal_idx=2, uid="evt-bob-003@airbnb.com", summary="Reserved",
         start_delta=14, end_delta=20, staff=None,
         heure=None, montant="0", commission="0",
         booking_ref=None, billing_type="forfait", billing_montant="70",
         billing_quantite="1", prestations=[],
         status="cancelled", acked=False),

    # ── Logement 3 : Paris 16 (Booking) ──
    dict(cal_idx=3, uid="evt-p16-001@booking.com", summary="K. Tanaka",
         start_delta=-50, end_delta=-43, staff="Fatou Diallo",
         heure="11:00", montant="980", commission="147",
         booking_ref="BK-7710233", billing_type="nuitee",
         billing_montant="90", billing_quantite="7",
         prestations=["draps", "linge_toilette"],
         status="active", acked=True),
    dict(cal_idx=3, uid="evt-p16-002@booking.com", summary="R. Williams",
         start_delta=-10, end_delta=-5, staff="Fatou Diallo",
         heure="11:00", montant="720", commission="108",
         booking_ref="BK-7723118", billing_type="nuitee",
         billing_montant="90", billing_quantite="5",
         prestations=["draps", "linge_toilette"],
         status="active", acked=True),
    dict(cal_idx=3, uid="evt-p16-003@booking.com", summary="Patel family",
         start_delta=6, end_delta=13, staff="Fatou Diallo",
         heure="11:00", montant="1240", commission="186",
         booking_ref="BK-7748200", billing_type="semaine",
         billing_montant="180", billing_quantite="1",
         prestations=["draps", "linge_toilette"],
         status="active", acked=False),

    # ── Logement 4 : Gare du Nord (Airbnb) ──
    dict(cal_idx=4, uid="evt-gdn-001@airbnb.com", summary="Reserved",
         start_delta=-35, end_delta=-31, staff="Carmen Lopez",
         heure="14:00", montant="410", commission="41",
         booking_ref=None, billing_type="forfait", billing_montant="75",
         billing_quantite="1", prestations=["draps"],
         status="active", acked=True),
    dict(cal_idx=4, uid="evt-gdn-002@airbnb.com", summary="Reserved",
         start_delta=-5, end_delta=-1, staff="Carmen Lopez",
         heure="14:00", montant="380", commission="38",
         booking_ref=None, billing_type="forfait", billing_montant="75",
         billing_quantite="1", prestations=["draps", "linge_toilette"],
         status="active", acked=True),
    dict(cal_idx=4, uid="evt-gdn-003@airbnb.com", summary="Reserved",
         start_delta=3, end_delta=9, staff="Carmen Lopez",
         heure="14:00", montant="560", commission="56",
         booking_ref=None, billing_type="forfait", billing_montant="75",
         billing_quantite="1", prestations=["draps"],
         status="active", acked=False),
    dict(cal_idx=4, uid="evt-gdn-004@airbnb.com", summary="Reserved",
         start_delta=22, end_delta=29, staff=None,
         heure=None, montant="780", commission="78",
         booking_ref=None, billing_type="forfait", billing_montant="75",
         billing_quantite="1", prestations=[],
         status="new", acked=False),

    # ── Logement 5 : Courbevoie (Booking) ──
    dict(cal_idx=5, uid="evt-cbv-001@booking.com", summary="M. Dubois",
         start_delta=-25, end_delta=-22, staff="Aicha Traore",
         heure="10:00", montant="240", commission="36",
         booking_ref="BK-9912001", billing_type="nuitee",
         billing_montant="60", billing_quantite="3", prestations=["draps"],
         status="active", acked=True),
    dict(cal_idx=5, uid="evt-cbv-002@booking.com", summary="O. Rossi",
         start_delta=-2, end_delta=3, staff="Aicha Traore",
         heure="10:00", montant="380", commission="57",
         booking_ref="BK-9925780", billing_type="nuitee",
         billing_montant="60", billing_quantite="5",
         prestations=["draps", "linge_toilette"],
         status="active", acked=True),
    dict(cal_idx=5, uid="evt-cbv-003@booking.com", summary="C. Schmidt",
         start_delta=8, end_delta=15, staff="Aicha Traore",
         heure="10:00", montant="540", commission="81",
         booking_ref="BK-9940512", billing_type="nuitee",
         billing_montant="60", billing_quantite="7", prestations=["draps"],
         status="active", acked=False),
]


# ─── Achats / dépenses ────────────────────────────────────────────────────────
ACHATS = [
    dict(cal_idx=0, date_delta=-40, description="Produits menagers (Carrefour)",
         montant="34.50",  staff="Fatou Diallo"),
    dict(cal_idx=1, date_delta=-30, description="Ampoules LED x4",
         montant="22.80",  staff="Aicha Traore"),
    dict(cal_idx=3, date_delta=-12, description="Capsules cafe Nespresso",
         montant="29.90",  staff="Fatou Diallo"),
    dict(cal_idx=4, date_delta=-8,  description="Papier toilette + savon",
         montant="18.40",  staff="Carmen Lopez"),
    dict(cal_idx=2, date_delta=-3,  description="Sac aspirateur x5",
         montant="14.20",  staff="Carmen Lopez"),
    dict(cal_idx=None, date_delta=-50, description="Caisse generale (produits divers)",
         montant="89.00",  staff=None),
]


# ─── Avances propriétaires ────────────────────────────────────────────────────
AVANCES = [
    dict(cal_idx=0, date_delta=-40, montant="60.00", categorie="Menage"),
    dict(cal_idx=0, date_delta=-15, montant="22.50", categorie="Laverie machine"),
    dict(cal_idx=1, date_delta=-30, montant="55.00", categorie="Menage"),
    dict(cal_idx=3, date_delta=-12, montant="29.90", categorie="Epicerie"),
    dict(cal_idx=4, date_delta=-8,  montant="18.40", categorie="Achats divers"),
    dict(cal_idx=5, date_delta=-22, montant="45.00", categorie="Menage"),
]


# ─── Helpers de seed ──────────────────────────────────────────────────────────

def seed_users(db) -> dict[str, int]:
    """Crée les utilisateurs manquants, retourne {username: id}."""
    out: dict[str, int] = {}
    for u in USERS:
        existing = db.query(User).filter(User.username == u["username"]).first()
        if existing:
            out[u["username"]] = existing.id
            continue
        user = User(
            username=u["username"],
            full_name=u["full_name"],
            email=u.get("email"),
            hashed_password=hash_pwd(u["password"]),
            role=u["role"],
            staff_name=u.get("staff_name"),
            prenom=u.get("prenom"),
            date_contrat=u.get("date_contrat"),
            active=True,
        )
        db.add(user)
        db.flush()
        out[u["username"]] = user.id
        print(f"  + user {u['username']:10s} ({u['role']})")
    return out


def seed_calendars(db, user_ids: dict[str, int]) -> list[int]:
    """Crée les logements manquants, retourne la liste des IDs dans l'ordre de CALENDARS."""
    ids: list[int] = []
    for c in CALENDARS:
        existing = db.query(Calendar).filter(Calendar.name == c["name"]).first()
        if existing:
            ids.append(existing.id)
            continue
        cal = Calendar(
            name=c["name"],
            nom_usuel=c.get("nom_usuel"),
            platform=c["platform"],
            ical_url=c["ical_url"],
            active=True,
            proprietaire_id=user_ids.get(c["proprio_username"]),
            pct_eden_flat=c.get("pct_eden_flat"),
            adresse=c.get("adresse"),
            code_entree=c.get("code_entree"),
            code_entree_updated_at=iso_now(),
            deduction_charges=c.get("deduction_charges", True),
            identifiant_unique=c.get("identifiant_unique"),
        )
        db.add(cal)
        db.flush()
        ids.append(cal.id)
        print(f"  + calendar {c['name']}")
    return ids


def seed_reservations(db, cal_ids: list[int]) -> int:
    n = 0
    for r in RESERVATIONS:
        if db.query(Reservation).filter(Reservation.uid == r["uid"]).first():
            continue
        start = TODAY + timedelta(days=r["start_delta"])
        end   = TODAY + timedelta(days=r["end_delta"])
        ack_at = iso_now() if r.get("acked") else None
        old_end = None
        if "old_end_delta" in r:
            old_end = ymd_compact(TODAY + timedelta(days=r["old_end_delta"]))
        res = Reservation(
            calendar_id=cal_ids[r["cal_idx"]],
            uid=r["uid"],
            summary=r["summary"],
            description=f"Reservation {r['uid']} — donnees de demonstration",
            start_date=ymd_compact(start),
            end_date=ymd_compact(end),
            assigned_staff=r.get("staff"),
            date_menage=ymd(end) if r.get("staff") else None,
            heure_menage=r.get("heure"),
            montant_location=r["montant"],
            commission=r.get("commission"),
            booking_ref=r.get("booking_ref"),
            resa_status=r["status"],
            ack_at=ack_at,
            old_end_date=old_end,
            billing_type=r.get("billing_type"),
            billing_montant=r.get("billing_montant"),
            billing_quantite=r.get("billing_quantite"),
            prestations=json.dumps(r.get("prestations", [])),
            synced_at=iso_now(),
        )
        db.add(res)
        n += 1
    if n:
        print(f"  + {n} reservations")
    return n


def seed_sync_logs(db, cal_ids: list[int]) -> int:
    n = 0
    for cid in cal_ids:
        if db.query(SyncLog).filter(SyncLog.calendar_id == cid).first():
            continue
        started  = datetime.utcnow() - timedelta(hours=2)
        finished = started + timedelta(seconds=3)
        db.add(SyncLog(
            calendar_id=cid,
            status="success",
            message="Synchronisation de demonstration",
            events_found=4,
            events_saved=4,
            started_at=started.isoformat(),
            finished_at=finished.isoformat(),
        ))
        n += 1
    if n:
        print(f"  + {n} sync logs")
    return n


def seed_achats(db, cal_ids: list[int]) -> int:
    n = 0
    for a in ACHATS:
        cid = cal_ids[a["cal_idx"]] if a["cal_idx"] is not None else None
        d = ymd(TODAY + timedelta(days=a["date_delta"]))
        dup = (db.query(Achat)
                 .filter(Achat.description == a["description"],
                         Achat.date_achat == d)
                 .first())
        if dup:
            continue
        db.add(Achat(
            calendar_id=cid,
            description=a["description"],
            montant=a["montant"],
            date_achat=d,
            staff_name=a.get("staff"),
        ))
        n += 1
    if n:
        print(f"  + {n} achats")
    return n


def seed_avances(db, cal_ids: list[int]) -> int:
    n = 0
    for av in AVANCES:
        cid = cal_ids[av["cal_idx"]]
        d = ymd(TODAY + timedelta(days=av["date_delta"]))
        dup = (db.query(Avance)
                 .filter(Avance.calendar_id == cid,
                         Avance.date_avance == d,
                         Avance.categorie == av["categorie"])
                 .first())
        if dup:
            continue
        db.add(Avance(
            calendar_id=cid,
            date_avance=d,
            montant=av["montant"],
            categorie=av["categorie"],
        ))
        n += 1
    if n:
        print(f"  + {n} avances")
    return n


def seed_audit_logs(db) -> int:
    samples = [
        ("admin",    "login",  "user",        None, "Connexion admin"),
        ("gestion1", "create", "reservation", "1",  "Creation manuelle reservation"),
        ("gestion1", "update", "calendar",    "1",  "Mise a jour code d'entree"),
        ("admin",    "sync",   "calendar",    "3",  "Synchronisation manuelle iCal"),
    ]
    n = 0
    for username, action, entity, eid, desc in samples:
        dup = (db.query(AuditLog)
                 .filter(AuditLog.username == username,
                         AuditLog.action == action,
                         AuditLog.entity == entity,
                         AuditLog.description == desc)
                 .first())
        if dup:
            continue
        db.add(AuditLog(
            username=username, action=action, entity=entity,
            entity_id=eid, description=desc,
        ))
        n += 1
    if n:
        print(f"  + {n} audit logs")
    return n


def reset_data(db) -> None:
    """Vide les tables de données (préserve les utilisateurs autres que l'admin recréé)."""
    print("[RESET] Suppression des donnees existantes...")
    for model in (AuditLog, SyncLog, Avance, Achat, Reservation, Calendar):
        deleted = db.query(model).delete()
        if deleted:
            print(f"  - {deleted:4d} {model.__tablename__}")
    deleted = db.query(User).filter(User.username != "admin").delete()
    if deleted:
        print(f"  - {deleted:4d} users (admin preserve)")
    db.commit()


# ─── Entrée ───────────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description="Seed de donnees de test SYNCLEAN")
    parser.add_argument("--reset", action="store_true",
                        help="Vide les tables de donnees avant le seed")
    args = parser.parse_args()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if args.reset:
            reset_data(db)

        print("[SEED] Insertion des donnees de test...")
        user_ids = seed_users(db)
        cal_ids  = seed_calendars(db, user_ids)
        db.commit()

        seed_reservations(db, cal_ids)
        seed_sync_logs(db, cal_ids)
        seed_achats(db, cal_ids)
        seed_avances(db, cal_ids)
        seed_audit_logs(db)
        db.commit()

        print()
        print("==== Recapitulatif ====================")
        print(f"  users        : {db.query(User).count()}")
        print(f"  calendars    : {db.query(Calendar).count()}")
        print(f"  reservations : {db.query(Reservation).count()}")
        print(f"  achats       : {db.query(Achat).count()}")
        print(f"  avances      : {db.query(Avance).count()}")
        print(f"  sync_logs    : {db.query(SyncLog).count()}")
        print(f"  audit_logs   : {db.query(AuditLog).count()}")
        print("=======================================")
        print()
        print("Comptes de test :")
        print("  admin    / admin123  (admin)")
        print("  gestion1 / pass123   (gestionnaire)")
        print("  proprio1 / pass123   (proprietaire)")
        print("  menage1  / pass123   (femme de menage - Fatou Diallo)")
        print()
        print("OK Seed termine.")
    except Exception as e:
        db.rollback()
        print(f"ERREUR : {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()

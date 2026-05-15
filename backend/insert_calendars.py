"""
insert_calendars.py — Insertion des 6 logements Airbnb dans la base de données CalSync
Exécuter depuis le dossier backend : python insert_calendars.py
"""

import sqlite3
from datetime import datetime

# ─── Données à insérer ────────────────────────────────────────────────────────

CALENDARS = [
    {
        "name": "La Précieuse de St Maur",
        "platform": "airbnb",
        "ical_url": "https://www.airbnb.fr/calendar/ical/1431852309089380330.ics?t=50acf17cc41f4adba47455ab9f502e3f",
        "active": True,
    },
    {
        "name": "Chatelain de Boissy st Léger",
        "platform": "airbnb",
        "ical_url": "https://www.airbnb.fr/calendar/ical/794799127226118821.ics?t=45d84ac543974ea19461c8cb55066ea4",
        "active": True,
    },
    {
        "name": "Le diplomate de Bobigny",
        "platform": "airbnb",
        "ical_url": "https://www.airbnb.fr/calendar/ical/552796840624662722.ics?t=9863de13e8384a11b1c2a7eef8f311ab",
        "active": True,
    },
    {
        "name": "Paris 16 Michel Ange",
        "platform": "airbnb",
        "ical_url": "https://www.airbnb.fr/calendar/ical/985279155218503948.ics?t=0a0a7d24087c449e9dd9289828e0d6d4",
        "active": True,
    },
    {
        "name": "Pittoresquia de paris gare",
        "platform": "airbnb",
        "ical_url": "https://www.airbnb.fr/calendar/ical/1350283546301731733.ics?t=5556d258b7304229920b75b99cd7c426",
        "active": True,
    },
    {
        "name": "Serenity de Courbevoie",
        "platform": "airbnb",
        "ical_url": "https://www.airbnb.fr/calendar/ical/1388533548761437824.ics?t=762302c7a2764319b66cdf94d737ba79",
        "active": True,
    },
]

# ─── Connexion à la base ───────────────────────────────────────────────────────

DB_PATH = "calsync.db"  # chemin relatif depuis le dossier backend

def main():
    try:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()

        now = datetime.utcnow().isoformat()
        inserted = 0
        skipped = 0

        for cal in CALENDARS:
            # Vérifie si un calendrier avec le même nom existe déjà
            cursor.execute(
                "SELECT id FROM calendars WHERE name = ?",
                (cal["name"],)
            )
            existing = cursor.fetchone()

            if existing:
                print(f"⚠️  Déjà présent (ignoré) : {cal['name']}")
                skipped += 1
                continue

            cursor.execute(
                """
                INSERT INTO calendars (name, platform, ical_url, active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    cal["name"],
                    cal["platform"],
                    cal["ical_url"],
                    1 if cal["active"] else 0,
                    now,
                    now,
                )
            )
            print(f"✅ Inséré : {cal['name']}")
            inserted += 1

        conn.commit()
        conn.close()

        print()
        print(f"─── Résultat ──────────────────────────────")
        print(f"✅ {inserted} calendrier(s) inséré(s)")
        print(f"⚠️  {skipped} calendrier(s) ignoré(s) (déjà existants)")
        print(f"📁 Base : {DB_PATH}")
        print()
        print("Relancez le serveur si besoin, puis synchronisez depuis l'interface.")

    except sqlite3.OperationalError as e:
        if "no such table" in str(e):
            print("❌ Table 'calendars' introuvable.")
            print("   → Assurez-vous d'avoir démarré le backend au moins une fois :")
            print("     uvicorn main:app --reload")
        else:
            print(f"❌ Erreur SQLite : {e}")
    except FileNotFoundError:
        print(f"❌ Base de données '{DB_PATH}' introuvable.")
        print("   → Lancez d'abord le backend pour créer la base :")
        print("     uvicorn main:app --reload")

if __name__ == "__main__":
    main()

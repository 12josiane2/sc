#!/usr/bin/env python3
"""
update_identifiants.py
----------------------
Met à jour la colonne `identifiant_unique` de la table `calendars`
en faisant correspondre les noms d'appartements du fichier Excel
avec ceux déjà en base, par similarité de texte.

Usage :
    python3 update_identifiants.py --db /app/calsync.db --xls identifiants.xls
    python3 update_identifiants.py --db /app/calsync.db --xls identifiants.xls --dry-run
    python3 update_identifiants.py --db /app/calsync.db --xls identifiants.xls --seuil 0.4
"""

import argparse
import sqlite3
import re
import unicodedata
import sys

try:
    import xlrd
except ImportError:
    print("❌ Module 'xlrd' manquant. Installez-le : pip install xlrd")
    sys.exit(1)


# ─── Normalisation ────────────────────────────────────────────────────────────

def normalize(text: str) -> str:
    """Normalise un nom pour comparaison : minuscules, sans accents, sans ponctuation."""
    text = text.lower().strip()
    # Supprimer les accents
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    # Garder seulement lettres et chiffres
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def tokens(text: str) -> set:
    """Retourne l'ensemble des mots significatifs (longueur >= 3)."""
    return {w for w in normalize(text).split() if len(w) >= 3}


def similarity(a: str, b: str) -> float:
    """
    Score de similarité entre deux noms [0.0 – 1.0].
    Combinaison de plusieurs méthodes pour gérer noms courts vs longs.
    """
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return 0.0

    # Score 1 : intersection de mots / max des deux ensembles
    inter = ta & tb
    score_tokens = len(inter) / max(len(ta), len(tb))

    # Score 2 : couverture du nom le plus court par le plus long
    # (ex: "Belle chambre thiais" vs "Belle Chambre Meublée ... Thiais")
    shorter, longer = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    coverage = len(shorter & longer) / len(shorter) if shorter else 0.0

    # Score 3 : sous-chaîne exacte (après normalisation)
    na, nb = normalize(a), normalize(b)
    substring_bonus = 0.15 if (na in nb or nb in na) else 0.0

    # Score final = pondération
    score = max(score_tokens, coverage * 0.85) + substring_bonus
    return min(1.0, score)


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Met à jour identifiant_unique dans calendars")
    parser.add_argument("--db",      required=True, help="Chemin vers calsync.db")
    parser.add_argument("--xls",     required=True, help="Chemin vers le fichier Excel (.xls)")
    parser.add_argument("--seuil",   type=float, default=0.35, help="Score minimum de similarité (défaut: 0.35)")
    parser.add_argument("--dry-run", action="store_true", help="Simulation sans écriture en base")
    args = parser.parse_args()

    # ── Lire le fichier Excel ──────────────────────────────────────────────────
    print(f"\n📄 Lecture du fichier : {args.xls}")
    wb = xlrd.open_workbook(args.xls)
    ws = wb.sheet_by_index(0)
    excel_rows = []
    for r in range(1, ws.nrows):
        ident = ws.cell_value(r, 0)
        nom   = ws.cell_value(r, 1)
        if ident and nom:
            excel_rows.append((str(int(ident)), str(nom).strip()))
    print(f"   {len(excel_rows)} appartements dans le fichier Excel")

    # ── Lire les calendriers en base ──────────────────────────────────────────
    print(f"\n🗄  Connexion à la base : {args.db}")
    conn = sqlite3.connect(args.db)
    cur  = conn.cursor()

    # S'assurer que la colonne existe
    cols = [c[1] for c in cur.execute("PRAGMA table_info(calendars)").fetchall()]
    if "identifiant_unique" not in cols:
        print("   ⚙️  Ajout de la colonne identifiant_unique...")
        cur.execute("ALTER TABLE calendars ADD COLUMN identifiant_unique TEXT")
        conn.commit()

    db_cals = cur.execute("SELECT id, name, identifiant_unique FROM calendars").fetchall()
    print(f"   {len(db_cals)} logements en base")

    # ── Matching ──────────────────────────────────────────────────────────────
    print(f"\n🔍 Matching (seuil similarité = {args.seuil})\n")
    print(f"{'BASE (nom DB)':<40} {'EXCEL (nom fichier)':<55} {'SCORE':>6}  {'IDENTIFIANT'}")
    print("─" * 120)

    updates = []
    no_match = []

    for cal_id, cal_name, cal_ident in db_cals:
        best_score = 0.0
        best_excel = None

        for ident, excel_name in excel_rows:
            score = similarity(cal_name, excel_name)
            if score > best_score:
                best_score = score
                best_excel = (ident, excel_name)

        if best_excel and best_score >= args.seuil:
            ident, excel_name = best_excel
            marker = "✅" if best_score >= 0.6 else "⚠️ "
            print(f"{marker} {cal_name:<38} {excel_name:<55} {best_score:>5.2f}  {ident}")
            updates.append((ident, cal_id, cal_name, excel_name, best_score))
        else:
            score_str = f"{best_score:.2f}" if best_excel else "N/A"
            print(f"❌ {cal_name:<38} {'(aucune correspondance)':<55} {score_str:>5}  —")
            no_match.append(cal_name)

    # ── Résumé ────────────────────────────────────────────────────────────────
    print(f"\n{'─' * 120}")
    print(f"\n📊 Résumé :")
    print(f"   ✅ Correspondances trouvées : {len(updates)}")
    print(f"   ❌ Sans correspondance      : {len(no_match)}")
    if no_match:
        print(f"\n   Logements non appariés :")
        for n in no_match:
            print(f"      • {n}")

    # ── Écriture en base ──────────────────────────────────────────────────────
    if args.dry_run:
        print(f"\n⚠️  Mode DRY-RUN — aucune modification en base")
    else:
        confirm = input(f"\n✏️  Appliquer {len(updates)} mise(s) à jour ? [o/N] ").strip().lower()
        if confirm == "o":
            for ident, cal_id, cal_name, excel_name, score in updates:
                cur.execute(
                    "UPDATE calendars SET identifiant_unique = ? WHERE id = ?",
                    (ident, cal_id)
                )
            conn.commit()
            print(f"✅ {len(updates)} identifiant(s) mis à jour en base !")
        else:
            print("Annulé — aucune modification.")

    conn.close()


if __name__ == "__main__":
    main()

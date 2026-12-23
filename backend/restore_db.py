"""Check a backup, or put it back in place of the clinic database.

    python restore_db.py --check backups/clinic-20261104-020000.db
        Opens the copy with HEALIX_DB_KEY, checks it is undamaged, and says what is in it.
        Changes nothing. Do this once a term: a backup that won't open is no backup.

    python restore_db.py backups/clinic-20261104-020000.db
        Stop the server first. Saves the current database to backups/ as
        clinic-before-restore-<time>.db, then replaces it with the copy.
"""

import os
import sys
from datetime import datetime

from backup_db import BACKUP_DIR
from db.connection import DB_KEY, connect, database, driver, sqlite_only


def inspect(path):
    """What is in a backup, or raises SystemExit saying why it can't be used."""
    if not os.path.exists(path):
        sys.exit(f"No file at {path}")
    conn = connect(path)
    try:
        result = conn.execute("PRAGMA integrity_check").fetchone()[0]
        counts = {
            table: conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
            for table in ("patients", "visit_logs", "appointments", "staff")
        }
        latest = conn.execute("SELECT max(visit_datetime) FROM visit_logs").fetchone()[0]
    except driver.DatabaseError as error:
        hint = "Is HEALIX_DB_KEY the key it was made with?" if DB_KEY else "It may be encrypted: set HEALIX_DB_KEY."
        sys.exit(f"{path} does not open ({error}). {hint}")
    finally:
        conn.close()
    if result != "ok":
        sys.exit(f"{path} is damaged: {result}")
    return counts, latest


def main():
    sqlite_only("Restore from TiDB Cloud instead.")
    args = [arg for arg in sys.argv[1:] if arg != "--check"]
    if len(args) != 1:
        sys.exit(__doc__)
    backup = args[0]
    counts, latest = inspect(backup)
    print(f"{backup} is undamaged.")
    print("  " + ", ".join(f"{n} {table}" for table, n in counts.items()))
    print("  Latest visit:", latest or "none")
    if "--check" in sys.argv[1:]:
        return

    os.makedirs(BACKUP_DIR, exist_ok=True)
    if os.path.exists(database):
        saved = os.path.join(BACKUP_DIR, f"clinic-before-restore-{datetime.now():%Y%m%d-%H%M%S}.db")
        current, copy = connect(database), connect(saved)
        try:
            current.backup(copy)
        finally:
            copy.close()
            current.close()
        print("Current database saved to", saved)

    source, target = connect(backup), connect(database)
    try:
        source.backup(target)
    finally:
        target.close()
        source.close()
    print("Restored", backup, "to", database)


if __name__ == "__main__":
    main()

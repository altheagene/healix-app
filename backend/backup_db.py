"""Copy the clinic database to backups/ and keep the most recent copies.

Safe to run while the server is running: it uses SQLite's online backup.
Run it daily, e.g. from Windows Task Scheduler or cron:  python backup_db.py

With HEALIX_DB_KEY set, each copy is encrypted with the same key as the database, so a
copy that leaks is as unreadable as the database itself. Keep copies off this machine
too: point HEALIX_BACKUP_DIR at another disk or a synced folder. Check that a copy
really restores, once a term:  python restore_db.py --check <backup file>
"""

import os
import sys
from datetime import datetime

from db.connection import DB_KEY, connect, database, sqlite_only

KEEP = int(os.environ.get("HEALIX_BACKUPS_TO_KEEP", "14"))
BACKUP_DIR = os.environ.get(
    "HEALIX_BACKUP_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "backups")
)


def main():
    sqlite_only("Use TiDB Cloud's own backups instead.")
    if not os.path.exists(database):
        sys.exit(f"No database at {database}")
    os.makedirs(BACKUP_DIR, exist_ok=True)

    target = os.path.join(BACKUP_DIR, f"clinic-{datetime.now():%Y%m%d-%H%M%S}.db")
    source = connect(database)
    copy = connect(target)
    try:
        source.backup(copy)
    finally:
        copy.close()
        source.close()
    print("Backed up to", target, "(encrypted)" if DB_KEY else "(NOT encrypted: HEALIX_DB_KEY is not set)")

    backups = sorted(backup_files(BACKUP_DIR))
    for old in backups[:-KEEP]:
        os.remove(os.path.join(BACKUP_DIR, old))
        print("Removed old backup", old)


def backup_files(folder):
    """The copies this script made. Plain originals that encrypt_db.py set aside are not counted."""
    return [f for f in os.listdir(folder) if f.startswith("clinic-") and f.endswith(".db") and ".plaintext-" not in f]


if __name__ == "__main__":
    main()

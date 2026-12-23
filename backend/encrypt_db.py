"""Encrypt the clinic database (and the student list) with HEALIX_DB_KEY. Run it once.

    1. Stop the server.
    2. Make a key and keep it somewhere safe, apart from the database (a password
       manager, the host's secret settings). Without it the data cannot be read again.
           python -c "import secrets; print(secrets.token_hex(32))"
    3. Set HEALIX_DB_KEY to it, then run:  python encrypt_db.py
       Add --backups to also encrypt the copies already in backups/.
    4. Start the server with the same HEALIX_DB_KEY.

Nothing is deleted. Each plain file is renamed to *.plaintext-<time>.db once its encrypted
copy has been checked. When the app works, delete those plain copies yourself.
Files already encrypted with this key are left alone, so it is safe to run again.
"""

import os
import sys
from datetime import datetime

from db.connection import DB_KEY, KEY_HELP, connect, database, driver, is_plain_sqlite, sqlite_only, studentdb


def _row_counts(conn, schema="main"):
    tables = [row[0] for row in conn.execute(
        f"SELECT name FROM {schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
    return {table: conn.execute(f'SELECT count(*) FROM {schema}."{table}"').fetchone()[0] for table in tables}


def encrypt_file(path):
    """Writes an encrypted copy, checks it, then swaps it in. Returns where the plain file went."""
    stamp = f"{datetime.now():%Y%m%d-%H%M%S}"
    encrypted = f"{path}.encrypting"
    if os.path.exists(encrypted):
        os.remove(encrypted)

    # Opened without a key, so SQLCipher reads it as the plain SQLite file it is.
    plain = driver.connect(path)
    try:
        plain.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        version = plain.execute("PRAGMA user_version").fetchone()[0]
        before = _row_counts(plain)
        plain.execute(f"ATTACH DATABASE ? AS encrypted KEY \"x'{DB_KEY}'\"", [encrypted])
        plain.execute("SELECT sqlcipher_export('encrypted')")
        plain.execute(f"PRAGMA encrypted.user_version = {int(version)}")
        plain.execute("DETACH DATABASE encrypted")
    finally:
        plain.close()

    check = connect(encrypted)
    try:
        result = check.execute("PRAGMA integrity_check").fetchone()[0]
        after = _row_counts(check)
    finally:
        check.close()
    if result != "ok" or after != before:
        os.remove(encrypted)
        raise RuntimeError(f"The encrypted copy of {path} did not check out ({result}); nothing was changed.")
    with open(encrypted, "rb") as f:
        if f.read(16) == b"SQLite format 3\x00":
            os.remove(encrypted)
            raise RuntimeError(f"The copy of {path} came out unencrypted; nothing was changed.")

    root, ext = os.path.splitext(path)
    plain_copy = f"{root}.plaintext-{stamp}{ext or '.db'}"
    os.replace(path, plain_copy)
    os.replace(encrypted, path)
    for leftover in (f"{path}-wal", f"{path}-shm"):
        if os.path.exists(leftover):
            os.remove(leftover)
    return plain_copy


def main():
    sqlite_only("TiDB Cloud encrypts its storage itself.")
    if not DB_KEY:
        sys.exit(f"Set HEALIX_DB_KEY first. {KEY_HELP}")
    targets = [path for path in (database, studentdb) if os.path.exists(path) and os.path.getsize(path)]
    if "--backups" in sys.argv[1:]:
        from backup_db import BACKUP_DIR
        if os.path.isdir(BACKUP_DIR):
            targets += sorted(
                os.path.join(BACKUP_DIR, name) for name in os.listdir(BACKUP_DIR)
                if name.endswith(".db") and ".plaintext-" not in name
            )

    plain_copies = []
    for path in targets:
        if not is_plain_sqlite(path):
            print("Already encrypted:", path)
            continue
        try:
            plain_copies.append(encrypt_file(path))
        except PermissionError:
            sys.exit(f"{path} is in use. Stop the server and try again.")
        print("Encrypted:", path)

    if plain_copies:
        print("\nThe unencrypted originals are kept here. Delete them once the app works:")
        for path in plain_copies:
            print("  ", path)


if __name__ == "__main__":
    main()

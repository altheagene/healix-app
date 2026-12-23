"""Opens the clinic database and runs SQL. Models call this. Routes do not.

A write the database refuses (a duplicate, a missing reference, a bad value) returns
False or None, because that is an answer the caller can act on. Anything else, such as
the database file being missing or locked, raises, and becomes a 503 response instead
of being mistaken for "no rows" or "already exists".

Encryption at rest: with HEALIX_DB_KEY set, the database files are SQLCipher files,
AES-256 encrypted, and unreadable without the key. Every connection goes through
connect() below, so nothing opens them any other way. Without the key (development,
tests) they are ordinary SQLite files. encrypt_db.py turns an existing one into the other.
"""

import os
import re
import sqlite3

KEY_HELP = 'Make one with:  python -c "import secrets; print(secrets.token_hex(32))"'

# A raw 256-bit key, as 64 hex characters. SQLCipher uses it as is; a passphrase would
# instead go through 256,000 rounds of PBKDF2 on every connection, and the app opens one per query.
DB_KEY = os.environ.get("HEALIX_DB_KEY", "").strip()
if DB_KEY:
    if not re.fullmatch(r"[0-9a-fA-F]{64}", DB_KEY):
        raise RuntimeError(f"HEALIX_DB_KEY must be 64 hex characters. {KEY_HELP}")
    from sqlcipher3 import dbapi2 as driver
else:
    driver = sqlite3

Row = driver.Row
# The driver's own exception classes: SQLCipher's are not sqlite3's.
DatabaseError = driver.Error


def is_plain_sqlite(path):
    """True for an unencrypted SQLite file. An encrypted one starts with random bytes instead."""
    with open(path, "rb") as f:
        return f.read(16) == b"SQLite format 3\x00"


def connect(path):
    """Opens a database file, unlocking it with HEALIX_DB_KEY when one is set."""
    conn = driver.connect(path)
    if DB_KEY:
        conn.execute(f"PRAGMA key = \"x'{DB_KEY}'\"")
    return conn

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
# Overridable so tests, or a server with a separate data disk, can point elsewhere.
database = os.environ.get("HEALIX_DB", os.path.join(BASE_DIR, "clinic.db"))
studentdb = os.environ.get("HEALIX_STUDENT_DB", os.path.join(BASE_DIR, "students.db"))

# Errors that mean "the database said no to this write", not "the database is broken".
REJECTED_WRITE = (driver.IntegrityError, driver.InterfaceError, driver.ProgrammingError)


def check_database():
    """Stops the server at startup, with what to do, if the key and the file don't match."""
    if os.environ.get("HEALIX_REQUIRE_ENCRYPTION") == "1" and not DB_KEY:
        raise RuntimeError(f"HEALIX_REQUIRE_ENCRYPTION is on, so set HEALIX_DB_KEY. {KEY_HELP}")
    if not os.path.exists(database) or os.path.getsize(database) == 0:
        return
    if DB_KEY and is_plain_sqlite(database):
        raise RuntimeError(f"{database} is not encrypted yet. Stop here and run: python encrypt_db.py")
    conn = connect(database)
    try:
        conn.execute("SELECT count(*) FROM sqlite_master").fetchone()
    except driver.DatabaseError as error:
        if DB_KEY:
            raise RuntimeError(
                f"{database} does not open with HEALIX_DB_KEY. Either it is not encrypted yet "
                "(run: python encrypt_db.py) or the key is wrong."
            ) from error
        raise RuntimeError(f"{database} is encrypted. Set HEALIX_DB_KEY to open it.") from error
    finally:
        conn.close()


def enable_wal():
    """Write-ahead logging: readers no longer wait for a writer, which matters once
    several staff use the app at once. The setting is stored in the database file."""
    conn = connect(database)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
    finally:
        conn.close()


def getprocess(sql, values) -> list:
    conn = connect(database)
    try:
        conn.row_factory = Row
        return [dict(row) for row in conn.execute(sql, values).fetchall()]
    finally:
        conn.close()


def postprocess(sql, values) -> bool:
    cursor = _write(sql, values)
    return cursor is not None and cursor.rowcount > 0


def insertprocess(sql, values):
    """Runs an INSERT and returns the new row's id, or None if the database refused it."""
    cursor = _write(sql, values)
    return cursor.lastrowid if cursor is not None else None


def _write(sql, values):
    conn = connect(database)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        cursor = conn.execute(sql, values)
        conn.commit()
        return cursor
    except REJECTED_WRITE as e:
        print("Write refused:", e)
        return None
    finally:
        conn.close()

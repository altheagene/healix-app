"""Keeps each school's records apart. Every school has its own copy of Healix with its own
database; HEALIX_SCHOOL names the school, and that name is written into the database the
first time. From then on a copy set up for any other school refuses to start on it, so a
wrong setting can never open one school's records in another school's Healix."""

import os
import re

from db.connection import MYSQL, connect, database, getprocess, insertprocess, table_columns

SCHOOL = os.environ.get("HEALIX_SCHOOL", "").strip().lower()
TABLE = "clinic_school"


def _has_accounts():
    return bool(table_columns("staff") and getprocess("SELECT 1 FROM staff LIMIT 1", []))


def _school_of_database():
    rows = getprocess(f"SELECT school FROM {TABLE} WHERE id = 1", []) if table_columns(TABLE) else []
    return rows[0]["school"] if rows else None


def check_school():
    """Stops the server, before it reads or changes any record, if this is not the school's database."""
    if SCHOOL and not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,39}", SCHOOL):
        raise RuntimeError("HEALIX_SCHOOL may only use letters, digits and -, like st-mary.")
    owner = _school_of_database()
    if owner is None:
        if not SCHOOL:
            if MYSQL and not _has_accounts():
                raise RuntimeError("Set HEALIX_SCHOOL to a short name for the school, like st-mary. "
                                   "It locks this database to that school.")
            if MYSQL:
                print("WARNING: HEALIX_SCHOOL is not set, so this database is not locked to a school.", flush=True)
            return
        if _has_accounts() and os.environ.get("HEALIX_ADMIN_PASSWORD"):
            # A new school's settings, on a database a clinic already uses.
            raise RuntimeError("This database already has a clinic's accounts in it. For a new school, give it a "
                               "database of its own. If this is that clinic, delete HEALIX_ADMIN_PASSWORD first.")
        conn = connect(database)
        try:
            conn.execute(f"CREATE TABLE IF NOT EXISTS {TABLE} (id INTEGER PRIMARY KEY, school VARCHAR(40) NOT NULL)")
            conn.commit()
        finally:
            conn.close()
        # If another copy got there first this is refused, and its name is the one read back.
        insertprocess(f"INSERT INTO {TABLE} (id, school) VALUES (1, ?)", [SCHOOL])
        owner = _school_of_database()
    if owner != SCHOOL:
        raise RuntimeError("This database belongs to another school. Check HEALIX_SCHOOL and the database settings. "
                           "Nothing was opened.")
    if MYSQL:
        _check_login()


def _check_login():
    """The database login must not be able to read another school's records either."""
    others = getprocess("SELECT table_schema AS name FROM information_schema.tables"
                        " WHERE table_name = ? AND table_schema <> DATABASE()", [TABLE])
    for other in others:
        name = other["name"].replace("`", "``")
        rows = getprocess(f"SELECT school FROM `{name}`.{TABLE} WHERE id = 1", [])
        if rows and rows[0]["school"] != SCHOOL:
            raise RuntimeError("This database login can also open another school's records. "
                               "Give each school its own TiDB cluster, with its own login.")

"""Encryption at rest: encrypt_db.py, encrypted backups, restore checks and the startup check.
Each step runs as its own process, the way staff run these scripts, against copies in tmp_path."""

import os
import shutil
import sqlite3
import subprocess
import sys

import pytest

from conftest import BACKEND, DB, STUDENTS
from db.connection import DB_KEY, MYSQL

pytest.importorskip("sqlcipher3")
pytestmark = pytest.mark.skipif(MYSQL or bool(DB_KEY), reason="needs plain SQLite files to start from")

KEY = "a1" * 32
PLAIN_HEADER = b"SQLite format 3\x00"


@pytest.fixture
def files(tmp_path):
    shutil.copyfile(DB, tmp_path / "clinic.db")
    shutil.copyfile(STUDENTS, tmp_path / "students.db")
    return tmp_path


def run(files, *args, key=KEY):
    env = {
        **os.environ,
        "HEALIX_DB": str(files / "clinic.db"),
        "HEALIX_STUDENT_DB": str(files / "students.db"),
        "HEALIX_BACKUP_DIR": str(files / "backups"),
        "HEALIX_DB_KEY": key,
    }
    return subprocess.run([sys.executable, *args], cwd=BACKEND, env=env, capture_output=True, text=True)


def header(path):
    with open(path, "rb") as f:
        return f.read(16)


def test_encrypting_makes_the_files_unreadable_without_the_key(files):
    result = run(files, "encrypt_db.py")
    assert result.returncode == 0, result.stderr
    for name in ("clinic.db", "students.db"):
        assert header(files / name) != PLAIN_HEADER
        with pytest.raises(sqlite3.DatabaseError):
            sqlite3.connect(files / name).execute("SELECT * FROM sqlite_master").fetchall()
    # The plain originals are kept, not deleted, until someone has checked the app works.
    assert len(list(files.glob("clinic.plaintext-*.db"))) == 1
    assert "Already encrypted" in run(files, "encrypt_db.py").stdout


def test_the_app_starts_only_with_the_right_key(files):
    run(files, "encrypt_db.py")
    assert run(files, "-c", "import app").returncode == 0
    wrong = run(files, "-c", "import app", key="b2" * 32)
    assert wrong.returncode != 0 and "does not open with HEALIX_DB_KEY" in wrong.stderr
    missing = run(files, "-c", "import app", key="")
    assert missing.returncode != 0 and "is encrypted" in missing.stderr
    plain = run(files, "-c", "import shutil; shutil.copyfile(r'%s', r'%s'); import app" % (
        next(files.glob("clinic.plaintext-*.db")), files / "clinic.db"))
    assert plain.returncode != 0 and "not encrypted yet" in plain.stderr


def test_a_short_key_is_refused(files):
    result = run(files, "-c", "import app", key="not-a-real-key")
    assert result.returncode != 0 and "64 hex characters" in result.stderr


def test_backups_are_encrypted_and_restore(files):
    run(files, "encrypt_db.py")
    assert run(files, "backup_db.py").returncode == 0
    backup = next((files / "backups").glob("clinic-*.db"))
    assert header(backup) != PLAIN_HEADER

    check = run(files, "restore_db.py", "--check", str(backup))
    assert check.returncode == 0 and "undamaged" in check.stdout
    assert "does not open" in run(files, "restore_db.py", "--check", str(backup), key="b2" * 32).stderr

    restored = run(files, "restore_db.py", str(backup))
    assert restored.returncode == 0, restored.stderr
    assert list((files / "backups").glob("clinic-before-restore-*.db"))

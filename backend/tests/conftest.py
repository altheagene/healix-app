"""Test setup. Every test gets a fresh database built from db/schema.sql with made-up
data, so no test ever reads or writes the real clinic database."""

import atexit
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
_tmp = Path(tempfile.mkdtemp(prefix="healix-tests-"))
atexit.register(shutil.rmtree, _tmp, ignore_errors=True)
DB = _tmp / "clinic.db"
TEMPLATE = _tmp / "template.db"
STUDENTS = _tmp / "students.db"

# Must be set before any backend module is imported, because they read it at import.
os.environ.update(
    HEALIX_SECRET="test-only-secret",
    HEALIX_DB=str(DB),
    HEALIX_STUDENT_DB=str(STUDENTS),
    # No calls to the breach service from tests; test_security.py fakes its answers.
    HEALIX_BREACH_CHECK="0",
)
sys.path.insert(0, str(BACKEND))

# Opens files the way the app does, so the suite also runs against encrypted databases:
#   HEALIX_DB_KEY=<64 hex characters> python -m pytest
from db.connection import Row, connect  # noqa: E402

PASSWORD = "correct-horse-1"
# Admins and doctors must use two-step sign-in (roles.MFA_REQUIRED_ROLES); in the test
# database theirs is already set up with this secret, and the login fixture types the code.
MFA_SECRET = "JBSWY3DPEHPK3PXP"
ROLE_USERS = {1: "staff", 2: "nurse", 3: "doctor", 4: "admin"}


def _build_database(path):
    from werkzeug.security import generate_password_hash

    conn = connect(path)
    conn.executescript((BACKEND / "db" / "schema.sql").read_text(encoding="utf-8"))
    conn.executemany(
        "INSERT INTO staff_categories (staff_category_id, category_name) VALUES (?, ?)",
        [(1, "Staff"), (2, "Nurse"), (3, "Doctor"), (4, "Admin")],
    )
    hashed = generate_password_hash(PASSWORD)
    conn.executemany(
        """INSERT INTO staff (staff_id, first_name, last_name, staff_category_id, sex,
                              phone, email, username, password)
           VALUES (?, 'Test', ?, ?, 'female', '0', ?, ?, ?)""",
        [(role, name, role, f"{name}@example.com", name, hashed) for role, name in ROLE_USERS.items()],
    )
    conn.execute("INSERT INTO allergies (allergy_id, allergy_name) VALUES (1, 'Penicillin')")
    conn.execute("INSERT INTO conditions (condition_id, condition_name) VALUES (1, 'Asthma')")
    conn.execute("INSERT INTO services (service_id, service_name) VALUES (1, 'Checkup')")
    conn.execute("INSERT INTO supplies_categories (category_id, category_name) VALUES (1, 'Medicine')")
    conn.execute(
        """INSERT INTO supplies (supply_id, supply_name, category_id, auto_deduct, is_active)
           VALUES (1, 'Paracetamol', 1, 1, 1)"""
    )
    conn.execute(
        """INSERT INTO batches (batch_id, supply_id, batch_number, expiration_date, stock_level, is_active)
           VALUES (1, 1, 'B-1', '2099-01-01', 10, 1)"""
    )
    conn.execute(
        """INSERT INTO patients (patient_id, is_student, student_id, first_name, middle_name,
                                 last_name, birthday, sex, notes)
           VALUES (1, 1, 'S-0001', 'Ana', 'B', 'Cruz', '2005-01-01', 'female', 'original note')"""
    )
    conn.executemany(
        """INSERT INTO appointments (appointment_id, appointment_date, patient_id, service_id, status)
           VALUES (?, '2026-01-01', 1, 1, 'Scheduled')""",
        [(1,), (2,)],
    )
    conn.commit()
    conn.close()

    students = connect(STUDENTS)
    students.execute("CREATE TABLE students (student_id TEXT PRIMARY KEY, first_name TEXT)")
    students.execute("INSERT INTO students VALUES ('S-0001', 'Ana')")
    students.commit()
    students.close()


_build_database(DB)
import app as app_module  # noqa: E402  runs the startup migrations against DB

# The app switches the database to WAL mode; fold the log back in before copying.
_conn = connect(DB)
_conn.execute("UPDATE staff SET totp_enabled = 1, totp_secret = ? WHERE staff_category_id IN (2, 3, 4)", [MFA_SECRET])
_conn.commit()
_conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
_conn.close()
shutil.copyfile(DB, TEMPLATE)


@pytest.fixture(autouse=True)
def fresh_database():
    for leftover in (Path(f"{DB}-wal"), Path(f"{DB}-shm")):
        leftover.unlink(missing_ok=True)
    shutil.copyfile(TEMPLATE, DB)
    import maintenance

    maintenance._last_run = None
    yield


@pytest.fixture
def app():
    return app_module.app


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def db():
    conn = connect(DB)
    conn.row_factory = Row
    yield conn
    conn.close()


def take_session(client):
    """The session token the last response set as a cookie, removed from the test client's
    cookie jar, so each test chooses which session a request uses (see the headers fixture)."""
    cookie = client.get_cookie("healix_session")
    assert cookie is not None and cookie.value, "no session cookie was set"
    client.delete_cookie("healix_session")
    return cookie.value


def current_code():
    import totp
    return totp.code_at(MFA_SECRET, int(time.time() // totp.STEP_SECONDS))


@pytest.fixture
def login(client):
    def _login(username, password=PASSWORD):
        response = client.post("/validateuser", json={"username": username, "password": password})
        assert response.status_code == 200, response.json
        if response.json.get("mfa_required"):
            response = client.post("/verifymfa", json={"mfa_token": response.json["mfa_token"], "code": current_code()})
            assert response.status_code == 200, response.json
            # Each code works once; forget it so a test can sign in again in the same 30 seconds.
            conn = connect(DB)
            conn.execute("UPDATE staff SET totp_last_step = NULL")
            conn.commit()
            conn.close()
        return take_session(client)
    return _login


@pytest.fixture
def headers(login):
    """headers("nurse") -> Authorization headers for a fresh login as that role."""
    def _headers(username):
        return {"Authorization": "Bearer " + login(username)}
    return _headers

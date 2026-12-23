"""Test setup. Every test gets a fresh database built from db/schema.sql with made-up
data, so no test ever reads or writes the real clinic database.

By default that is a SQLite file. To run the same tests on a local TiDB or MySQL:
    docker run -d --rm --name healix-tidb -p 127.0.0.1:4000:4000 pingcap/tidb:v8.5.4
    HEALIX_TEST_MYSQL=127.0.0.1:4000 python -m pytest
They make their own database there, healix_test_<number>, and drop it at the end."""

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

TEST_MYSQL = os.environ.get("HEALIX_TEST_MYSQL", "")
for name in [name for name in os.environ if name.startswith("MYSQL_")]:
    del os.environ[name]  # never the clinic's own database
os.environ.pop("HEALIX_SCHOOL", None)
if TEST_MYSQL:
    _host, _port = TEST_MYSQL.split(":")
    assert _host in ("127.0.0.1", "localhost"), "tests only run against a database on this computer"
    os.environ.update(MYSQL_HOST=_host, MYSQL_PORT=_port, MYSQL_DATABASE=f"healix_test_{os.getpid()}",
                      MYSQL_USER=os.environ.get("HEALIX_TEST_MYSQL_USER", "root"),
                      MYSQL_PASSWORD=os.environ.get("HEALIX_TEST_MYSQL_PASSWORD", ""))
    DB = STUDENTS = os.environ["MYSQL_DATABASE"]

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
from db.connection import MYSQL, Row, connect  # noqa: E402

PASSWORD = "correct-horse-1"
# Admins and doctors must use two-step sign-in (roles.MFA_REQUIRED_ROLES); in the test
# database theirs is already set up with this secret, and the login fixture types the code.
MFA_SECRET = "JBSWY3DPEHPK3PXP"
ROLE_USERS = {1: "staff", 2: "nurse", 3: "doctor", 4: "admin"}


_hashed = None


def _build_database(path):
    conn = connect(path)
    if MYSQL:
        from db.mysql import create_tables
        create_tables(conn, BACKEND / "db" / "schema_mysql.sql")
    else:
        conn.executescript((BACKEND / "db" / "schema.sql").read_text(encoding="utf-8"))
    _add_rows(conn)
    conn.commit()
    conn.close()


def _add_rows(conn):
    from werkzeug.security import generate_password_hash

    global _hashed
    _hashed = _hashed or generate_password_hash(PASSWORD)
    conn.executemany(
        "INSERT INTO staff_categories (staff_category_id, category_name) VALUES (?, ?)",
        [(1, "Staff"), (2, "Nurse"), (3, "Doctor"), (4, "Admin")],
    )
    conn.executemany(
        """INSERT INTO staff (staff_id, first_name, last_name, staff_category_id, sex,
                              phone, email, username, password)
           VALUES (?, 'Test', ?, ?, 'female', '0', ?, ?, ?)""",
        [(role, name, role, f"{name}@example.com", name, _hashed) for role, name in ROLE_USERS.items()],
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


def _build_registry():
    students = connect(STUDENTS)
    students.execute("DROP TABLE IF EXISTS students")
    students.execute("CREATE TABLE students (student_id VARCHAR(50) PRIMARY KEY, first_name VARCHAR(50))")
    students.execute("INSERT INTO students VALUES ('S-0001', 'Ana')")
    students.commit()
    students.close()


if MYSQL:
    import mysql.connector

    def _server(sql):
        with mysql.connector.connect(host=os.environ["MYSQL_HOST"], port=int(os.environ["MYSQL_PORT"]),
                                     user=os.environ["MYSQL_USER"], password=os.environ["MYSQL_PASSWORD"]) as conn:
            conn.cursor().execute(sql)

    _server(f"CREATE DATABASE `{DB}`")
    atexit.register(_server, f"DROP DATABASE `{DB}`")
_build_database(DB)
_build_registry()
import app as app_module  # noqa: E402  runs the startup migrations against DB

# The app switches the database to WAL mode; fold the log back in before copying.
def _turn_on_mfa(conn):
    conn.execute("UPDATE staff SET totp_enabled = 1, totp_secret = ? WHERE staff_category_id IN (2, 3, 4)",
                 [MFA_SECRET])
    conn.commit()


_conn = connect(DB)
_turn_on_mfa(_conn)
if not MYSQL:
    _conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
_conn.close()
if not MYSQL:
    shutil.copyfile(DB, TEMPLATE)


def _empty_and_refill():
    """The MySQL version of copying the template file back: clear every table a test wrote to."""
    raw = connect(DB)
    conn = raw.raw
    with conn.cursor() as cursor:
        cursor.execute("SHOW TABLES")
        tables = [name for (name,) in cursor.fetchall() if name != "students"]
        cursor.execute(" UNION ALL ".join(f"(SELECT '{t}' FROM `{t}` LIMIT 1)" for t in tables))
        used = [name for (name,) in cursor.fetchall()]
        cursor.execute("SET foreign_key_checks = 0")
        for table in used:
            cursor.execute(f"TRUNCATE TABLE `{table}`")
        cursor.execute("SET foreign_key_checks = 1")
    _add_rows(raw)
    _turn_on_mfa(raw)
    raw.close()


@pytest.fixture(autouse=True)
def fresh_database():
    if MYSQL:
        _empty_and_refill()
    else:
        _copy_template()
    import maintenance

    maintenance._last_run = None
    yield


def _copy_template():
    for leftover in (Path(f"{DB}-wal"), Path(f"{DB}-shm")):
        leftover.unlink(missing_ok=True)
    shutil.copyfile(TEMPLATE, DB)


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

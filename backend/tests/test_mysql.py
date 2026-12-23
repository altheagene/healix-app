"""The MySQL/TiDB side. The first tests need no server and always run; the last ones need
HEALIX_TEST_MYSQL (see conftest.py). With it, the rest of the suite runs on that database too."""

import os
import re
import subprocess
import sys
import threading

import pytest

import app as app_module
from conftest import BACKEND, DB
from db.connection import MYSQL, connect, getprocess, table_columns
from db.dbhelper import updaterecord
from db.mysql import _translate
from models import visit_model
from validation import ValidationError

on_mysql = pytest.mark.skipif(not MYSQL, reason="needs HEALIX_TEST_MYSQL")


def _mysql_tables():
    text = (BACKEND / "db" / "schema_mysql.sql").read_text(encoding="utf-8")
    tables = {}
    for name, body in re.findall(r"CREATE TABLE IF NOT EXISTS (\w+) \((.*?)\n\)", text, re.DOTALL):
        words = [line.split()[0] for line in body.strip().splitlines()]
        tables[name] = {word.lower() for word in words if word not in ("PRIMARY", "FOREIGN", "KEY")}
    return tables


def test_both_schemas_have_the_same_columns():
    """Fails when a column is added to migrations.py or schema.sql but not to schema_mysql.sql."""
    tables = _mysql_tables()
    assert len(tables) == 21
    for table, columns in tables.items():
        if table != "students":  # the tests use a cut-down one
            assert table_columns(table) == columns, table


@pytest.mark.parametrize("sql, expected, names", [
    ("a = ? AND b = '?'", "a = %s AND b = '?'", ()),
    ("a = :x OR b = :y OR c = :x", "a = %s OR b = %s OR c = %s", ("x", "y", "x")),
    ("a = '12:30' AND b LIKE :like ESCAPE '!'", "a = '12:30' AND b LIKE %s ESCAPE '!'", ("like",)),
    ("CAST(a AS TEXT)", "CAST(a AS CHAR)", ()),
    ("group_concat(a.name, ', ')", "group_concat(a.name SEPARATOR ', ')", ()),
    ("a -- what's this?\n = ?", "a -- what's this?\n = %s", ()),
])
def test_queries_are_translated(sql, expected, names):
    assert _translate(sql) == (expected, names)


def _start(**settings):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("MYSQL_", "HEALIX_ADMIN"))}
    return subprocess.run([sys.executable, "-c", "import app"], cwd=BACKEND, env={**env, **settings},
                          capture_output=True, text=True, timeout=60)


def test_a_remote_database_needs_an_encrypted_connection():
    result = _start(MYSQL_HOST="db.example.com", MYSQL_USER="u", MYSQL_PASSWORD="p")
    assert result.returncode != 0 and "MYSQL_SSL=1" in result.stderr


def test_a_missing_sqlite_file_is_explained_and_not_created(tmp_path):
    path = tmp_path / "clinic.db"
    result = _start(HEALIX_DB=str(path))
    assert result.returncode != 0 and "setup_db.py" in result.stderr
    assert not path.exists()


def test_every_page_of_data_loads(client, headers):
    """Runs each read once, so a query one database can't understand shows up."""
    h = headers("nurse")
    visit = {"patient_id": 1, "service_id": 1, "staff_id": 2, "visit_datetime": "2026-01-05 09:00:00",
             "complaint": "Fever", "medications": [{"supply_id": 1, "quantity": 1, "dose": "500 mg"}]}
    assert client.post("/addvisitlog", headers=h, json=visit).json["success"]
    args = {"idnum": 1, "patient_id": 1, "visit_id": 1, "supply_id": 1, "staff_id": 2, "id": 1, "student_id": "S-0001",
            "fromdate": "2026-01-01", "todate": "2026-12-31", "from": "2026-01-01", "to": "2026-12-31",
            "date_from": "2026-01-01", "date_to": "2026-12-31", "q": "a%", "slip_id": 1}
    h = headers("admin")
    paths = [str(rule) for rule in app_module.app.url_map.iter_rules() if "GET" in rule.methods and "<" not in str(rule)]
    assert len(paths) > 30
    for path in paths:
        assert client.get(path, headers=h, query_string=args).status_code < 500, path
    for path in ("/searchpatients", "/searchvisits"):
        for sort in ("patient_id", "name", "last_visit", "level", "date", "patient", "outcome"):
            for extra in ({"flag": "frequent"}, {"stage": "elementary"}, {"sex": "male", "visited_within": 7}):
                query = {"sort": sort, "direction": "desc", **extra}
                assert client.get(path, headers=h, query_string=query).status_code == 200, (path, query)


def test_an_empty_number_field_is_saved_as_nothing(client, headers):
    body = {"first_name": "Lea", "last_name": "Diaz", "birthday": "1980-01-01", "sex": "female",
            "is_student": False, "level": "", "department": ""}
    result = client.post("/addpatient", headers=headers("nurse"), json=body).json
    assert result["success"], result
    assert getprocess("SELECT level FROM patients WHERE patient_id = ?", [result["patient_id"]])[0]["level"] is None


def test_saving_the_same_values_again_counts_as_saved():
    assert updaterecord("patients", patient_id=1, notes="original note") is True


@on_mysql
def test_these_tests_really_run_on_the_server():
    assert "tidb" in getprocess("SELECT version() AS v", [])[0]["v"].lower() or os.environ["MYSQL_PORT"] != "4000"


@on_mysql
def test_two_people_cannot_give_the_same_last_tablets():
    """Ten in stock, two visits giving eight at the same moment: one is saved, one refused."""
    ready, results = threading.Barrier(2), []

    def give():
        ready.wait()
        try:
            visit_model.add_visit_log([{"supply_id": 1, "quantity": 8}], 2, patient_id=1, service_id=1,
                                      staff_id=2, visit_datetime="2026-01-05 09:00:00")
            results.append("saved")
        except ValidationError:
            results.append("refused")

    threads = [threading.Thread(target=give) for _ in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == ["refused", "saved"]
    assert getprocess("SELECT stock_level FROM batches WHERE batch_id = 1", [])[0]["stock_level"] == 2
    assert getprocess("SELECT count(*) AS n FROM visit_logs", [])[0]["n"] == 1


@on_mysql
def test_a_connection_goes_back_clean():
    conn = connect(DB)
    conn.execute("UPDATE patients SET notes = 'half done' WHERE patient_id = 1")
    conn.close()  # never committed
    assert getprocess("SELECT notes FROM patients WHERE patient_id = 1", [])[0]["notes"] == "original note"


@on_mysql
def test_an_empty_server_gets_tables_and_a_first_admin():
    name = f"{DB}_first"
    settings = {key: os.environ[key] for key in ("MYSQL_HOST", "MYSQL_PORT", "MYSQL_USER", "MYSQL_PASSWORD")}
    settings |= {"MYSQL_DATABASE": name, "HEALIX_SCHOOL": "st-mary"}
    try:
        without = _start(**settings)
        assert without.returncode != 0 and "HEALIX_ADMIN_USERNAME" in without.stderr
        settings |= {"HEALIX_ADMIN_USERNAME": "head", "HEALIX_ADMIN_PASSWORD": "quiet river morning lamp"}
        first = _start(**settings)
        assert first.returncode == 0, first.stderr
        assert "Created the first admin" in first.stdout
        assert "Created" not in _start(**settings).stdout
        conn = connect(name)
        rows = conn.execute("SELECT username, staff_category_id, must_change_password, password FROM staff").fetchall()
        conn.close()
        assert [row[:3] for row in rows] == [("head", 4, 1)]
        assert rows[0][3].startswith(("scrypt:", "pbkdf2:"))
    finally:
        conn = connect(DB)
        conn.execute(f"DROP DATABASE IF EXISTS `{name}`")
        conn.close()

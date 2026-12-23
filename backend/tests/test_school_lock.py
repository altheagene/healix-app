"""One school's Healix must never open another school's records (school_lock.py)."""

import os
import subprocess
import sys

import pytest

import school_lock
from conftest import BACKEND, DB
from db.connection import MYSQL, connect

on_mysql = pytest.mark.skipif(not MYSQL, reason="needs HEALIX_TEST_MYSQL")


@pytest.fixture(autouse=True)
def no_lock_left(monkeypatch):
    monkeypatch.delenv("HEALIX_ADMIN_PASSWORD", raising=False)
    yield
    _run(f"DROP TABLE IF EXISTS {school_lock.TABLE}")


def _run(sql):
    conn = connect(DB)
    conn.execute(sql)
    conn.commit()
    conn.close()


@pytest.fixture
def as_school(monkeypatch):
    def _as(name):
        monkeypatch.setattr(school_lock, "SCHOOL", name)
        school_lock.check_school()
    return _as


def test_the_first_school_locks_the_database(as_school):
    as_school("st-mary")
    as_school("st-mary")  # and can start again
    with pytest.raises(RuntimeError, match="belongs to another school"):
        as_school("st-john")
    with pytest.raises(RuntimeError, match="belongs to another school"):
        as_school("")


def test_a_new_schools_settings_do_not_take_over_a_clinic_in_use(as_school, monkeypatch):
    monkeypatch.setenv("HEALIX_ADMIN_PASSWORD", "four random words here")
    with pytest.raises(RuntimeError, match="already has a clinic's accounts"):
        as_school("st-john")
    monkeypatch.delenv("HEALIX_ADMIN_PASSWORD")
    as_school("st-mary")


def test_a_clinic_from_before_the_lock_still_starts(as_school):
    as_school("")


@pytest.mark.parametrize("name", ["st mary", "a", "x" * 41, "st'mary"])
def test_odd_names_are_refused(as_school, name):
    with pytest.raises(RuntimeError, match="letters, digits"):
        as_school(name)


def test_a_session_from_one_school_is_not_valid_at_another():
    """Even if someone copies one school's HEALIX_SECRET to the other."""
    def python(school, code):
        env = {**os.environ, "HEALIX_SCHOOL": school}
        return subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True)
    token = python("st-mary", "import auth; print(auth.create_token(4, 0))").stdout.strip()
    read = f"import auth; print(auth.read_token({token!r})[0]['staff_id'])"
    assert python("st-mary", read).stdout.strip() == "4"
    assert "BadSignature" in python("st-john", read).stderr


@on_mysql
def test_a_new_database_must_name_its_school(as_school, monkeypatch):
    monkeypatch.setattr(school_lock, "_has_accounts", lambda: False)
    with pytest.raises(RuntimeError, match="Set HEALIX_SCHOOL"):
        as_school("")


@on_mysql
def test_a_login_that_reaches_another_school_is_refused(as_school):
    other = f"{DB}_other"
    _run(f"CREATE DATABASE {other}")
    try:
        _run(f"CREATE TABLE {other}.{school_lock.TABLE} (id INTEGER PRIMARY KEY, school VARCHAR(40))")
        _run(f"INSERT INTO {other}.{school_lock.TABLE} VALUES (1, 'st-john')")
        with pytest.raises(RuntimeError, match="can also open another school"):
            as_school("st-mary")
    finally:
        _run(f"DROP DATABASE {other}")

"""Password rules, forced password changes, sliding sessions and the stored login throttle."""

import time

import pytest

import app as app_module
import auth
from conftest import take_session
from passwords import password_problem


@pytest.mark.parametrize("weak", [
    "fourteen-chars",           # too short
    "passwordpassword",         # common words strung together
    "welcome2026!welcome",      # common words with digits and symbols
    "123456789012345",          # a run along the number row
    "qwertyuiopasdfgh",         # a run along the keyboard
    "aaaaaaaaaaaaaaaa",         # too few different characters
    "nurse-on-duty-today",      # holds the username
])
def test_weak_passwords(weak):
    assert password_problem(weak, "nurse")


def test_a_phrase_is_fine():
    assert password_problem("quiet river lunch break", "nurse") is None


def _must_change(db, username):
    return db.execute("SELECT must_change_password FROM staff WHERE username = ?", [username]).fetchone()[0]


def test_after_an_admin_reset_they_choose_their_own(client, headers, login, db):
    client.post("/adminresetpassword", headers=headers("admin"), json={"staff_id": 1, "new_password": "temporary-phrase-77"})
    response = client.post("/validateuser", json={"username": "staff", "password": "temporary-phrase-77"})
    assert response.json["user"]["must_change_password"] is True
    h = {"Authorization": "Bearer " + take_session(client)}

    blocked = client.get("/getallservices", headers=h)
    assert blocked.status_code == 403 and blocked.json["code"] == "password_change_required"
    assert client.get("/me", headers=h).json["must_change_password"] is True

    same = {"current_password": "temporary-phrase-77", "new_password": "temporary-phrase-77"}
    assert client.post("/resetpassword", headers=h, json=same).status_code == 400

    changed = client.post("/resetpassword", headers=h,
                          json={"current_password": "temporary-phrase-77", "new_password": "my own quiet phrase"})
    assert changed.json == {"success": True}
    fresh = {"Authorization": "Bearer " + take_session(client)}
    assert client.get("/getallservices", headers=fresh).status_code == 200
    assert _must_change(db, "staff") == 0


def test_new_staff_choose_their_own_at_first_sign_in(client, headers, db):
    body = {"first_name": "New", "last_name": "Person", "staff_category_id": 1, "username": "newperson",
            "password": "first-day-phrase-1", "must_change_password": 0}
    assert client.post("/addstaff", headers=headers("admin"), json=body).json == {"success": True}
    assert _must_change(db, "newperson") == 1


def test_an_old_short_password_works_once_then_must_be_replaced(client, db):
    from passwords import hash_password
    db.execute("UPDATE staff SET password = ? WHERE username = 'staff'", [hash_password("oldpass1")])
    db.commit()
    response = client.post("/validateuser", json={"username": "staff", "password": "oldpass1"})
    assert response.status_code == 200
    assert response.json["user"]["must_change_password"] is True
    assert _must_change(db, "staff") == 1


def test_a_busy_session_gets_a_fresh_token(client, headers, monkeypatch):
    h = headers("nurse")
    assert "X-Healix-Token" not in client.get("/getallservices", headers=h).headers
    monkeypatch.setattr(app_module, "REFRESH_AFTER", -1)
    fresh = client.get("/getallservices", headers=h).headers["X-Healix-Token"]
    assert client.get("/getallservices", headers={"Authorization": "Bearer " + fresh}).status_code == 200


def test_an_idle_session_ends(client, headers, monkeypatch):
    h = headers("nurse")
    later = time.time() + auth.IDLE_TIMEOUT + 5
    monkeypatch.setattr(time, "time", lambda: later)
    assert client.get("/getallservices", headers=h).status_code == 401


def test_a_session_ends_after_the_longest_day_however_busy(client):
    long_ago = int(time.time()) - auth.MAX_SESSION - 60
    token = auth.create_token(2, 0, signed_in_at=long_ago)
    assert client.get("/getallservices", headers={"Authorization": "Bearer " + token}).status_code == 401


def test_failed_logins_are_kept_in_the_database(client, db):
    client.post("/validateuser", json={"username": "nurse", "password": "nope"})
    keys = {row[0] for row in db.execute("SELECT throttle_key FROM login_failures")}
    assert keys == {"account:nurse:127.0.0.1", "address:127.0.0.1"}

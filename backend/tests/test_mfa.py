"""Two-step sign-in (controllers/mfa_controller.py) and the breach and Unicode password rules."""

import io
import time
import unicodedata
import urllib.request

import pytest

import passwords
import totp
from conftest import MFA_SECRET, PASSWORD, current_code, take_session


def _password_step(client, username):
    return client.post("/validateuser", json={"username": username, "password": PASSWORD}).json


def test_rfc_6238_codes():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # "12345678901234567890"
    assert [totp.code_at(secret, t // 30) for t in (59, 1111111109, 2000000000)] == ["287082", "081804", "279037"]


def test_a_password_alone_opens_nothing_for_an_admin(client):
    step = _password_step(client, "admin")
    assert step["mfa_required"] is True and "token" not in step
    # The in-between token is not a session token.
    assert client.get("/getallservices", headers={"Authorization": "Bearer " + step["mfa_token"]}).status_code == 401


def test_the_code_finishes_signing_in_and_works_once(client):
    step = _password_step(client, "admin")
    done = client.post("/verifymfa", json={"mfa_token": step["mfa_token"], "code": current_code()})
    assert done.status_code == 200 and take_session(client)
    assert "totp_secret" not in done.json["user"] and done.json["user"]["mfa_enabled"] is True
    again = client.post("/verifymfa", json={"mfa_token": _password_step(client, "admin")["mfa_token"], "code": current_code()})
    assert again.status_code == 400


def test_wrong_codes_are_throttled(client):
    token = _password_step(client, "admin")["mfa_token"]
    codes = [client.post("/verifymfa", json={"mfa_token": token, "code": "000000"}).status_code for _ in range(6)]
    assert codes == [400] * 5 + [429]


def test_setting_it_up_and_using_a_recovery_code(client, headers, login, db):
    h = headers("staff")
    assert client.get("/mfa/status", headers=h).json == {"enabled": False, "required": False, "recovery_codes_left": 0}
    secret = client.post("/mfa/setup", headers=h).json["secret"]
    assert client.post("/mfa/enable", headers=h, json={"code": "123456"}).status_code == 400
    enabled = client.post("/mfa/enable", headers=h, json={"code": totp.code_at(secret, int(time.time() // 30))}).json
    codes = enabled["recovery_codes"]
    take_session(client)  # the fresh session for this browser; the old Bearer one has ended
    assert len(codes) == 10
    assert client.get("/getallservices", headers=h).status_code == 401  # other sessions ended

    token = _password_step(client, "staff")["mfa_token"]
    used = client.post("/verifymfa", json={"mfa_token": token, "code": codes[0].upper()})
    assert used.status_code == 200 and used.json["recovery_codes_left"] == 9
    take_session(client)
    token = _password_step(client, "staff")["mfa_token"]
    assert client.post("/verifymfa", json={"mfa_token": token, "code": codes[0]}).status_code == 400
    stored = [row[0] for row in db.execute("SELECT code_hash FROM mfa_recovery_codes")]
    assert codes[1].replace("-", "") not in " ".join(stored)


def test_roles_that_need_it_are_held_at_setup(client, login, db):
    db.execute("UPDATE staff SET totp_enabled = 0, totp_secret = NULL WHERE username = 'doctor'")
    db.commit()
    h = {"Authorization": "Bearer " + login("doctor")}
    blocked = client.get("/getallservices", headers=h)
    assert blocked.status_code == 403 and blocked.json["code"] == "mfa_setup_required"
    assert client.get("/me", headers=h).json["mfa_setup_required"] is True
    assert client.post("/mfa/setup", headers=h).status_code == 200


def test_required_roles_cannot_turn_it_off(client, headers):
    assert client.post("/mfa/disable", headers=headers("admin"), json={"password": PASSWORD}).status_code == 403


def test_admin_reset_for_a_lost_phone(client, headers, db):
    assert client.post("/adminresetmfa", headers=headers("doctor"), json={"staff_id": 4}).status_code == 403
    assert client.post("/adminresetmfa", headers=headers("admin"), json={"staff_id": 3}).json == {"success": True}
    assert tuple(db.execute("SELECT totp_enabled, totp_secret FROM staff WHERE staff_id = 3").fetchone()) == (0, None)


def test_staff_lists_never_include_the_secret(client, headers):
    h = headers("admin")
    for path in ("/findstaff?id=3", "/finduser?id=4"):
        row = client.get(path, headers=h).json[0]
        assert MFA_SECRET not in str(row) and "totp_secret" not in row


def test_unicode_passwords_match_however_typed(client, headers):
    composed = unicodedata.normalize("NFC", "señora malinis na klinika")
    decomposed = unicodedata.normalize("NFD", composed)
    assert composed != decomposed
    body = {"current_password": PASSWORD, "new_password": decomposed}
    assert client.post("/resetpassword", headers=headers("staff"), json=body).json["success"] is True
    assert client.post("/validateuser", json={"username": "staff", "password": composed}).status_code == 200


def _fake_breach_service(monkeypatch, password, count):
    import hashlib
    suffix = hashlib.sha1(password.encode()).hexdigest().upper()[5:]
    seen = {}

    def fake_urlopen(request, timeout):
        seen["url"] = request.full_url
        return io.BytesIO(f"{suffix}:{count}\r\n0000000000000000000000000000000000A:0".encode())

    monkeypatch.setenv("HEALIX_BREACH_CHECK", "1")
    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    return seen


def test_breached_passwords_are_refused_and_only_a_prefix_is_sent(monkeypatch):
    phrase = "a perfectly long phrase 2026"
    seen = _fake_breach_service(monkeypatch, phrase, 12)
    assert "data breach" in passwords.password_problem(phrase, "nurse")
    assert seen["url"].endswith("/range/" + __import__("hashlib").sha1(phrase.encode()).hexdigest().upper()[:5])


def test_an_unreachable_breach_service_does_not_block_anyone(monkeypatch):
    def offline(request, timeout):
        raise OSError("no network")
    monkeypatch.setenv("HEALIX_BREACH_CHECK", "1")
    monkeypatch.setattr(urllib.request, "urlopen", offline)
    assert passwords.breach_count("a perfectly long phrase 2026") is None
    assert passwords.password_problem("a perfectly long phrase 2026", "nurse") is None


def test_a_password_found_in_a_breach_must_be_replaced_at_sign_in(client, monkeypatch, db):
    _fake_breach_service(monkeypatch, PASSWORD, 3)
    response = client.post("/validateuser", json={"username": "staff", "password": PASSWORD})
    assert response.json["user"]["must_change_password"] is True
    assert db.execute("SELECT must_change_password FROM staff WHERE username = 'staff'").fetchone()[0] == 1


@pytest.mark.parametrize("bad", ["", "12345", "abcdef", None])
def test_malformed_codes(bad):
    assert totp.matching_step(MFA_SECRET, bad) is None


def _remember(client, username="nurse", **extra):
    """Signs in with a code. Returns the device cookie, or None, and leaves it in the browser."""
    token = _password_step(client, username)["mfa_token"]
    done = client.post("/verifymfa", json={"mfa_token": token, "code": current_code(), "remember": True, **extra})
    assert done.status_code == 200, done.json
    take_session(client)
    return client.get_cookie("healix_device")


def test_a_remembered_device_needs_only_the_password(client):
    cookie = _remember(client)
    assert cookie.http_only and cookie.secure and cookie.same_site == "Strict" and cookie.max_age == 30 * 24 * 60 * 60
    step = _password_step(client, "nurse")
    assert step["user"]["username"] == "nurse" and "mfa_required" not in step
    h = {"Authorization": "Bearer " + take_session(client)}
    # Signing out does not forget the device.
    assert client.post("/logout", headers=h).status_code == 200
    assert "user" in _password_step(client, "nurse")
    wrong = client.post("/validateuser", json={"username": "nurse", "password": "not the password"})
    assert wrong.status_code == 401


def test_a_device_is_remembered_for_one_person_and_only_when_asked(client):
    assert _remember(client, remember=False) is None
    _remember(client, "doctor")
    assert _password_step(client, "admin")["mfa_required"] is True


def test_a_remembered_device_expires_and_cannot_be_forged(client, monkeypatch):
    import remembered_device

    cookie = _remember(client)
    client.set_cookie("healix_device", cookie.value[:-2] + "xx")
    assert _password_step(client, "nurse")["mfa_required"] is True
    client.set_cookie("healix_device", cookie.value)
    monkeypatch.setattr(remembered_device, "REMEMBER_SECONDS", -1)
    assert _password_step(client, "nurse")["mfa_required"] is True


@pytest.mark.parametrize("change", ["password", "authenticator"])
def test_changing_the_password_or_authenticator_forgets_devices(client, db, change):
    _remember(client)
    if change == "password":
        # The same password hashed again stands in for any new one.
        db.execute("UPDATE staff SET password = ? WHERE username = 'nurse'", [passwords.hash_password(PASSWORD)])
    else:
        db.execute("UPDATE staff SET totp_secret = ? WHERE username = 'nurse'", [totp.new_secret()])
    db.commit()
    assert _password_step(client, "nurse")["mfa_required"] is True


def test_a_recovery_code_does_not_remember_the_device(client, db):
    from models.mfa_model import new_recovery_codes

    code = new_recovery_codes(2)[0]
    assert _remember(client, code=code) is None

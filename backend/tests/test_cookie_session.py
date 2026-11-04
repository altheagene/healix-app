"""The session cookie, CSRF protection and the proxy guard (auth.py, app.py, proxy_guard.py)."""

import pytest

import app as app_module
import proxy_guard
from conftest import PASSWORD

CSRF = {"X-Healix-CSRF": "1"}


def _sign_in(client, username="staff"):
    response = client.post("/validateuser", json={"username": username, "password": PASSWORD})
    assert response.status_code == 200
    return response


def test_the_cookie_is_out_of_reach_of_page_scripts(client):
    header = _sign_in(client).headers["Set-Cookie"]
    assert header.startswith("healix_session=")
    for flag in ("HttpOnly", "Secure", "SameSite=Strict", "Path=/"):
        assert flag in header


def test_the_cookie_alone_opens_the_app(client):
    _sign_in(client)
    assert client.get("/getallservices").status_code == 200


def test_writes_with_the_cookie_need_the_csrf_header(client):
    _sign_in(client)
    body = {"service_name": "Dental check"}
    refused = client.post("/addservice", json=body)
    assert refused.status_code == 403 and "did not come from Healix" in refused.json["error"]
    assert client.post("/addservice", json=body, headers=CSRF).status_code == 200


def test_log_out_ends_the_session_and_clears_the_cookie(client):
    _sign_in(client)
    response = client.post("/logout", headers=CSRF)
    assert "healix_session=;" in response.headers["Set-Cookie"]
    assert client.get("/getallservices").status_code == 401


def test_idle_sign_out_leaves_other_devices_signed_in(client, headers):
    other_device = headers("staff")
    _sign_in(client)
    assert "healix_session=;" in client.post("/signout").headers["Set-Cookie"]
    assert client.get("/getallservices").status_code == 401
    assert client.get("/getallservices", headers=other_device).status_code == 200


def test_a_busy_session_gets_a_fresh_cookie(client, monkeypatch):
    _sign_in(client)
    monkeypatch.setattr(app_module, "REFRESH_AFTER", -1)
    response = client.get("/getallservices")
    assert response.headers["Set-Cookie"].startswith("healix_session=")
    assert "X-Healix-Token" not in response.headers


@pytest.fixture
def proxy_secret(monkeypatch):
    monkeypatch.setattr(proxy_guard, "PROXY_SECRET", "proxy-only-secret")
    return {"X-Healix-Proxy": "proxy-only-secret"}


def test_with_a_proxy_secret_direct_calls_are_refused(client, proxy_secret):
    refused = client.post("/validateuser", json={"username": "staff", "password": PASSWORD})
    assert refused.status_code == 403
    wrong = client.post("/validateuser", json={"username": "staff", "password": PASSWORD},
                        headers={"X-Healix-Proxy": "guess"})
    assert wrong.status_code == 403
    allowed = client.post("/validateuser", json={"username": "staff", "password": PASSWORD}, headers=proxy_secret)
    assert allowed.status_code == 200


def test_the_proxy_reports_the_real_address(client, proxy_secret, db):
    for _ in range(5):
        client.post("/validateuser", json={"username": "staff", "password": "nope"},
                    headers={**proxy_secret, "X-Healix-Client-IP": "203.0.113.7"})
    keys = {row[0] for row in db.execute("SELECT throttle_key FROM login_failures")}
    assert "address:203.0.113.7" in keys
    # Someone else, from another address, is not caught by that lockout.
    other = client.post("/validateuser", json={"username": "staff", "password": PASSWORD},
                        headers={**proxy_secret, "X-Healix-Client-IP": "198.51.100.2"})
    assert other.status_code == 200

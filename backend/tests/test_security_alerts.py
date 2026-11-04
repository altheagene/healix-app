"""The admin dashboard's summary of attacks on sign-in (models/security_model.py)."""

from conftest import PASSWORD


def test_only_admins_see_it(client, headers):
    assert client.get("/securityalerts", headers=headers("doctor")).status_code == 403
    quiet = client.get("/securityalerts", headers=headers("admin")).json
    assert quiet["alerts"] == [] and quiet["failed_sign_ins"] == 0


def test_guessing_and_lockouts_raise_alerts(client, headers):
    for _ in range(6):  # the 6th is refused by the throttle
        client.post("/validateuser", json={"username": "staff", "password": "wrong guess"})
    token = client.post("/validateuser", json={"username": "doctor", "password": PASSWORD}).json["mfa_token"]
    client.post("/verifymfa", json={"mfa_token": token, "code": "000000"})

    summary = client.get("/securityalerts", headers=headers("admin")).json
    assert summary["failed_sign_ins"] == 5 and summary["lockouts"] == 1 and summary["wrong_codes"] == 1
    assert summary["accounts"][0] == {"account": "staff", "failures": 5, "lockouts": 1}
    assert any("lockout" in alert for alert in summary["alerts"])
    assert any("right password" in alert for alert in summary["alerts"])


def test_a_wrong_code_shows_in_my_activity(client, headers):
    token = client.post("/validateuser", json={"username": "doctor", "password": PASSWORD}).json["mfa_token"]
    client.post("/verifymfa", json={"mfa_token": token, "code": "000000"})
    actions = [row["action"] for row in client.get("/myactivity", headers=headers("doctor")).json]
    assert "login_code_failed" in actions

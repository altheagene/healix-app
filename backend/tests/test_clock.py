"""The clinic's clock must not depend on where the server runs."""

from datetime import datetime, timedelta, timezone

import pytest

import clock


@pytest.fixture
def early_morning(monkeypatch):
    """10 pm on March 2 in UTC, which is 6 am on March 3 at the clinic."""
    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 3, 2, 22, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(clock, "datetime", Frozen)


def test_now_is_clinic_time(early_morning):
    assert clock.timestamp() == "2026-03-03 06:00:00"
    assert clock.today().isoformat() == "2026-03-03"


def test_offsets():
    assert clock.parse_offset("+08:00") == timedelta(hours=8)
    assert clock.parse_offset("-03:30") == -timedelta(hours=3, minutes=30)
    for bad in ("8", "Asia/Manila", "+25:00", "+08:75"):
        with pytest.raises(RuntimeError):
            clock.parse_offset(bad)


def test_a_visit_ends_after_it_starts(client, headers, early_morning):
    nurse = headers("nurse")
    visit_id = client.post("/addvisitlog", headers=nurse, json={
        "patient_id": 1, "service_id": 1, "staff_id": 2, "visit_datetime": "2026-03-03 05:40:00"}).json["visit_id"]
    assert client.get("/clinicnow", headers=nurse).json[0]["minutes_in_clinic"] == 20
    client.post("/visitoutcome", headers=nurse, json={"visit_id": visit_id, "disposition": "returned_to_class"})
    visit = client.get(f"/getvisit?idnum={visit_id}", headers=nurse).json
    assert (visit["time_in"], visit["time_out"]) == ("2026-03-03 05:40:00", "2026-03-03 06:00:00")
    assert client.get("/searchvisits", headers=nurse).json["stats"]["today"] == 1


def test_todays_appointments_follow_the_clinic(client, headers, db, early_morning):
    db.execute("UPDATE appointments SET appointment_date = '2026-03-03' WHERE appointment_id = 1")
    db.commit()
    rows = client.get("/getappointmentstoday", headers=headers("staff")).json
    assert [row["appointment_id"] for row in rows] == [1]


def test_last_sign_in_is_shown_in_clinic_time(client, headers, db):
    admin = headers("admin")
    db.execute("""UPDATE audit_logs SET created_at = '2026-03-02 22:00:00' WHERE action IN ('login', 'login_code')""")
    db.commit()
    people = client.get("/getstaffandcateg", headers=admin).json
    assert next(p for p in people if p["staff_id"] == 4)["last_login"] == "2026-03-03 06:00:00"

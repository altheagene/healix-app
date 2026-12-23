import json
from datetime import timedelta

import clock

TODAY = clock.today()


def _day(offset):
    return (TODAY + timedelta(days=offset)).isoformat()


def _visit(db, offset, notes="private note"):
    db.execute(
        """INSERT INTO visit_logs (patient_id, service_id, staff_id, visit_datetime, notes, Weight, complaint)
           VALUES (1, 1, 2, ?, ?, '50', 'secret complaint')""", (f"{_day(offset)} 09:00:00", notes))


def _appointment(db, offset, status="Upcoming", time="09:00"):
    return db.execute(
        "INSERT INTO appointments (appointment_date, patient_id, service_id, status, start_time) VALUES (?, 1, 1, ?, ?)",
        (_day(offset), status, time)).lastrowid


def _clear(db):
    db.execute("DELETE FROM appointments")
    db.commit()


def _get(client, headers, db, user="staff"):
    db.commit()
    response = client.get("/dashboard", headers=headers(user))
    assert response.status_code == 200, response.json
    return response.json


def test_empty_clinic(client, headers, db):
    _clear(db)
    data = _get(client, headers, db)
    assert [d["date"] for d in data["days"]] == [_day(-2), _day(-1), _day(0)]
    assert data["month"] == {"month": TODAY.isoformat()[:7], "visits": 0, "appointments": 0, "upcoming": 0, "completed": 0}
    assert data["schedule"] == [] and data["week"]["appointments"] == []
    assert data["stock"] == {"items": 1, "in_stock": 1}


def test_visits_are_counts_only(client, headers, db):
    _clear(db)
    _visit(db, 0)
    _visit(db, 0)
    data = _get(client, headers, db)
    assert data["days"][-1]["visits"] == 2 and data["month"]["visits"] == 2
    sent = json.dumps(data)
    assert "private note" not in sent and "secret complaint" not in sent


def test_the_old_route_that_sent_every_visit_is_gone(client, headers):
    assert client.get("/getvisitlogs", headers=headers("admin")).status_code in (403, 404)


def test_day_cards_are_the_latest_active_days(client, headers, db):
    _clear(db)
    for offset in (-40, -9, -5):
        _visit(db, offset)
    _appointment(db, -5, "Upcoming")
    _appointment(db, 0, "Completed")
    days = _get(client, headers, db)["days"]
    assert [d["date"] for d in days] == [_day(-9), _day(-5), _day(0)]
    assert (days[1]["visits"], days[1]["appointments"], days[1]["upcoming"]) == (1, 1, 1)
    assert days[2]["completed"] == 1


def test_schedule_prefers_today_then_what_is_next(client, headers, db):
    _clear(db)
    later = _appointment(db, 9)
    soon = _appointment(db, 3)
    assert [a["appointment_id"] for a in _get(client, headers, db)["schedule"]] == [soon, later]
    afternoon = _appointment(db, 0, time="1:00 PM")
    morning = _appointment(db, 0, time="10:00 AM")
    schedule = _get(client, headers, db)["schedule"]
    assert [a["appointment_id"] for a in schedule] == [morning, afternoon]
    assert schedule[0]["patient_name"] == "Ana B Cruz" and schedule[0]["service_name"] == "Checkup"


def test_week_is_the_one_with_the_next_appointment(client, headers, db):
    _clear(db)
    _appointment(db, 1, "Cancelled")
    booked = _appointment(db, 20)
    week = _get(client, headers, db)["week"]
    start = TODAY + timedelta(days=20)
    assert week["start"] == (start - timedelta(days=start.weekday())).isoformat()
    assert [a["appointment_id"] for a in week["appointments"]] == [booked]


def test_dates_that_make_no_sense_do_not_break_it(client, headers, db):
    _clear(db)
    db.execute("INSERT INTO appointments (appointment_date, patient_id, service_id, status) VALUES ('soon', 1, 1, 'Upcoming')")
    db.execute("INSERT INTO appointments (appointment_date, patient_id, service_id, status) VALUES (NULL, 1, 1, 'Upcoming')")
    assert len(_get(client, headers, db)["days"]) == 3

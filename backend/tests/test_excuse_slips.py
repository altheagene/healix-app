"""Excuse slips for instructors (models/excuse_model.py)."""

from datetime import datetime


def _visit(client, h):
    body = {"patient_id": 1, "service_id": 1, "staff_id": 2, "visit_datetime": "2026-11-04 10:00:00",
            "complaint": "Stomach ache, private detail"}
    return client.post("/addvisitlog", headers=h, json=body).json["visit_id"]


def test_front_desk_issues_a_numbered_slip_without_the_reason(client, headers):
    visit_id = _visit(client, headers("nurse"))
    desk = headers("staff")
    body = {"visit_id": visit_id, "excused_from": ["subject", "pe", "bogus"], "subject": "Math 7",
            "instructor": "Mr. Reyes", "pe_until": "Friday", "advice": "rested_returned"}
    response = client.post("/addexcuseslip", headers=desk, json=body)
    slip = response.json["slip"]
    assert response.status_code == 200 and slip["slip_id"]
    assert slip["excused_from"] == ["subject", "pe"]  # unknown choices dropped
    assert slip["issued_by_name"] and slip["issued_by_role"] == "Staff"
    assert "complaint" not in slip and "Stomach" not in str(slip)  # the reason stays in the visit

    assert [s["slip_id"] for s in client.get(f"/excuseslips?visit_id={visit_id}", headers=desk).json] == [slip["slip_id"]]
    today = datetime.now().strftime("%Y-%m-%d")
    assert len(client.get(f"/excuseslips?date={today}", headers=desk).json) == 1


def test_a_slip_needs_a_visit_and_something_ticked(client, headers):
    h = headers("nurse")
    assert client.post("/addexcuseslip", headers=h, json={"visit_id": 999, "excused_from": ["pe"]}).status_code == 404
    visit_id = _visit(client, h)
    assert client.post("/addexcuseslip", headers=h, json={"visit_id": visit_id, "excused_from": []}).status_code == 400
    assert client.get("/excuseslips?date=not-a-date", headers=h).status_code == 400

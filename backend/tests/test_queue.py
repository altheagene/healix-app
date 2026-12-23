"""The clinic's waiting line (models/queue_model.py)."""


def _add(client, h, patient_id=1, reason="Headache"):
    return client.post("/addtoqueue", headers=h, json={"patient_id": patient_id, "reason": reason})


def _visit(client, h, patient_id=1):
    body = {"patient_id": patient_id, "service_id": 1, "staff_id": 3, "visit_datetime": "2026-11-04 10:00:00"}
    return client.post("/addvisitlog", headers=h, json=body)


def test_front_desk_adds_and_a_nurse_calls_them_in(client, headers):
    desk, nurse = headers("staff"), headers("nurse")
    added = _add(client, desk)
    assert added.status_code == 200 and added.json["success"] is True
    assert _add(client, desk).status_code == 409  # already waiting

    line = client.get("/clinicqueue", headers=desk).json
    assert [(r["patient_id"], r["status"], r["reason"]) for r in line] == [(1, "waiting", "Headache")]

    queue_id = line[0]["queue_id"]
    assert client.post("/callpatient", headers=desk, json={"queue_id": queue_id}).status_code == 403
    called = client.post("/callpatient", headers=nurse, json={"queue_id": queue_id})
    assert called.json == {"success": True, "patient_id": 1}
    assert client.post("/callpatient", headers=nurse, json={"queue_id": queue_id}).status_code == 409
    row = client.get("/clinicqueue", headers=desk).json[0]
    assert row["status"] == "seeing" and row["called_by_name"]

    assert _visit(client, nurse).json["success"] is True
    assert client.get("/clinicqueue", headers=desk).json == []  # now on Clinic now instead
    assert _add(client, desk).json["error"] == "They are already being seen."


def test_leaving_the_line_keeps_the_record(client, headers, db):
    desk = headers("staff")
    queue_id = _add(client, desk).json["queue_id"]
    assert client.post("/leavequeue", headers=desk, json={"queue_id": queue_id}).json == {"success": True}
    assert client.get("/clinicqueue", headers=desk).json == []
    assert db.execute("SELECT status FROM clinic_queue WHERE queue_id = ?", [queue_id]).fetchone()[0] == "left"
    assert _add(client, desk).status_code == 200  # may come back later


def test_unknown_patients_are_refused(client, headers):
    assert _add(client, headers("staff"), patient_id=999).status_code == 404


def test_a_visit_keeps_all_its_vital_signs(client, headers):
    nurse = headers("nurse")
    body = {"patient_id": 1, "service_id": 1, "staff_id": 2, "visit_datetime": "2026-11-04 10:00:00",
            "complaint": "Dizzy", "temperature": "37.1", "blood_pressure": "110/70", "pulse_rate": "88",
            "respiratory_rate": "18"}
    visit_id = client.post("/addvisitlog", headers=nurse, json=body).json["visit_id"]
    client.post("/updatevisitlog", headers=nurse, json={"visit_id": visit_id, "pulse_rate": "80"})
    visit = client.get(f"/getvisit?idnum={visit_id}", headers=nurse).json
    assert (visit["blood_pressure"], visit["pulse_rate"], visit["respiratory_rate"]) == ("110/70", "80", "18")

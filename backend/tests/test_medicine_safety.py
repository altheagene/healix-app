import pytest

from models.medicine_safety import allergy_match, ingredients_of

DAY = "2026-03-02"


@pytest.fixture
def stocked(db):
    """Paracetamol (1) from the base data, plus Bioflu (2), Amoxicillin (3) and an antiseptic (4)."""
    db.executemany(
        "INSERT INTO supplies (supply_id, supply_name, category_id, auto_deduct, is_active, min_hours) VALUES (?, ?, 1, ?, 1, ?)",
        [(2, "Bioflu", 1, 6), (3, "Amoxicillin 500mg", 1, None), (4, "Antiseptic", 0, 0)],
    )
    db.executemany(
        "INSERT INTO batches (supply_id, batch_number, expiration_date, stock_level, is_active) VALUES (?, ?, '2099-01-01', 10, 1)",
        [(2, "B-2"), (3, "B-3")],
    )
    db.commit()


def _med(supply_id=1, at="09:00", **extra):
    return {"supply_id": supply_id, "quantity": 1, "given_at": f"{DAY}T{at}", **extra}


def _save(client, h, *meds, at="09:00"):
    return client.post("/addvisitlog", headers=h, json={
        "patient_id": 1, "service_id": 1, "staff_id": 3, "visit_datetime": f"{DAY} {at}:00", "medications": list(meds),
    })


def _check(client, h, *meds, **extra):
    response = client.post("/checkmedicines", headers=h, json={
        "patient_id": 1, "visit_datetime": f"{DAY} 09:00:00", "medications": list(meds), **extra})
    assert response.status_code == 200, response.json
    return response.json["warnings"]


def _allergic(db, allergy_id=1):
    db.execute("INSERT INTO patient_allergies (patient_id, allergy_id) VALUES (1, ?)", (allergy_id,))
    db.commit()


@pytest.mark.parametrize("allergy, medicine, matches", [
    ("Penicillin", {"supply_name": "Amoxicillin 500mg"}, True),
    ("Allergic to amoxicillin", {"supply_name": "Augmentin"}, True),
    ("NSAIDs", {"supply_name": "Medicol Advance"}, True),
    ("Aspirin", {"supply_name": "Mefenamic Acid"}, True),
    ("Sulfa drugs", {"supply_name": "Co-trimoxazole"}, True),
    ("Paracetamol", {"supply_name": "Fever relief", "brand": "Biogesic"}, True),
    ("Peanuts", {"supply_name": "Skin lotion", "active_ingredients": "peanut oil"}, True),
    ("Penicillin", {"supply_name": "Paracetamol"}, False),
    ("Rice", {"supply_name": "Licorice syrup"}, False),
    ("Drug allergy", {"supply_name": "Allergy medicine"}, False),
    ("", {"supply_name": "Paracetamol"}, False),
])
def test_allergy_matching(allergy, medicine, matches):
    assert bool(allergy_match(allergy, medicine)) is matches


def test_ingredients_come_from_the_label_and_the_item():
    assert ingredients_of({"supply_name": "Bioflu"}) == {"paracetamol", "phenylephrine", "chlorphenamine"}
    assert ingredients_of({"supply_name": "Syrup", "active_ingredients": "Acetaminophen 250mg, menthol"}) == {
        "paracetamol", "menthol"}


def test_allergy_stops_the_save_until_a_reason_is_written(client, headers, db, stocked):
    _allergic(db)
    nurse = headers("nurse")
    refused = _save(client, nurse, _med(3))
    assert refused.status_code == 409 and refused.json["code"] == "medicine_warning"
    assert refused.json["warnings"][0]["kind"] == "allergy"
    assert db.execute("SELECT count(*) FROM visit_logs").fetchone()[0] == 0
    assert db.execute("SELECT stock_level FROM batches WHERE batch_number = 'B-3'").fetchone()[0] == 10

    saved = _save(client, nurse, _med(3, override_reason="Doctor confirmed it is tolerated"))
    row = client.get(f"/getmedicationdetails?idnum={saved.json['visit_id']}", headers=nurse).json[0]
    assert row["override_reason"] == "Doctor confirmed it is tolerated"
    assert "Penicillin" in row["warning"]


def test_dose_time_and_giver_are_saved(client, headers):
    nurse = headers("nurse")
    visit_id = _save(client, nurse, _med(dose="500 mg", at="09:20", override_reason="not needed")).json["visit_id"]
    row = client.get(f"/getmedicationdetails?idnum={visit_id}", headers=nurse).json[0]
    assert (row["dose"], row["given_at"], row["given_by_name"]) == ("500 mg", f"{DAY} 09:20:00", "Test nurse")
    # Nothing was warned about, so there was nothing to override.
    assert row["warning"] is None and row["override_reason"] is None


def test_repeat_too_soon_warns_and_later_only_informs(client, headers):
    nurse = headers("nurse")
    assert _save(client, nurse, _med(at="09:00")).status_code == 200
    soon = _check(client, nurse, _med(at="11:00"))
    assert [(w["level"], w["needs_reason"]) for w in soon] == [("warning", True)] and "2 h 0 min" in soon[0]["message"]
    # Written up late: a dose given shortly before one already recorded counts too.
    assert _check(client, nurse, _med(at="08:00"))[0]["level"] == "warning"
    # Exactly the limit is long enough.
    assert _check(client, nurse, _med(at="13:00"))[0]["level"] == "info"
    assert _save(client, nurse, _med(at="11:00"), at="11:00").status_code == 409
    assert _save(client, nurse, _med(at="13:00"), at="13:00").status_code == 200


def test_same_ingredient_under_another_name(client, headers, stocked):
    nurse = headers("nurse")
    _save(client, nurse, _med(1, at="09:00"))
    # Bioflu has paracetamol, and its own 6 hours apply.
    warning = _check(client, nurse, _med(2, at="14:00"))[0]
    assert warning["level"] == "warning" and "paracetamol" in warning["message"]


def test_two_in_one_visit(client, headers, stocked):
    nurse = headers("nurse")
    found = _check(client, nurse, _med(1), _med(2))
    assert [(w["index"], w["level"]) for w in found] == [(1, "warning")]
    assert _save(client, nurse, _med(1), _med(2)).status_code == 409


def test_zero_hours_means_no_limit_and_other_patients_do_not_count(client, headers, db, stocked):
    nurse = headers("nurse")
    assert _check(client, nurse, _med(4), _med(4)) == []
    _save(client, nurse, _med(1))
    db.execute("""INSERT INTO patients (patient_id, is_student, first_name, last_name, birthday, sex)
                  VALUES (2, 1, 'Ben', 'Lim', '2006-01-01', 'male')""")
    db.commit()
    assert _check(client, nurse, _med(1), patient_id=2) == []


def test_editing_asks_again_only_for_what_changed(client, headers, db, stocked):
    nurse, doctor = headers("nurse"), headers("doctor")
    visit_id = _save(client, nurse, _med(3, dose="1 capsule")).json["visit_id"]
    _allergic(db)  # found out afterwards

    def edit(*meds):
        return client.post("/updatevisitlog", headers=doctor, json={
            "visit_id": visit_id, "notes": "typo fixed", "medications": list(meds)})

    def saved():
        return client.get(f"/getmedicationdetails?idnum={visit_id}", headers=nurse).json[0]

    assert edit(_med(3, dose="1 capsule")).json["success"]
    assert saved()["given_by_name"] == "Test nurse"
    # An older form that sends no dose or time leaves both alone.
    assert edit({"supply_id": 3, "quantity": 1}).json["success"]
    assert (saved()["dose"], saved()["given_at"]) == ("1 capsule", f"{DAY} 09:00:00")
    assert edit(_med(3, dose="2 capsules")).status_code == 409
    assert edit(_med(3, dose="", override_reason="Checked")).json["success"]
    assert saved()["dose"] is None and saved()["given_by_name"] == "Test doctor"


def test_visits_from_before_this_can_be_edited_and_still_count(client, headers, db):
    nurse = headers("nurse")
    visit_id = _save(client, nurse, _med()).json["visit_id"]
    db.execute("UPDATE medication_details SET given_at = NULL, given_by = NULL, dose = NULL")
    db.commit()
    body = {"visit_id": visit_id, "medications": [_med(at="09:00", dose="")]}
    assert client.post("/updatevisitlog", headers=nurse, json=body).json["success"]
    db.execute("UPDATE medication_details SET given_at = NULL")
    db.commit()
    assert _check(client, nurse, _med(at="10:00"))[0]["level"] == "warning"


def test_adding_to_a_saved_visit_is_checked_too(client, headers):
    nurse = headers("nurse")
    visit_id = _save(client, nurse, _med()).json["visit_id"]
    body = {"visit_id": visit_id, "medications": [_med(at="09:30")]}
    assert client.post("/addmedicationdetails", headers=nurse, json=body).status_code == 409


def test_bad_time_is_refused_and_staff_cannot_check(client, headers):
    assert _save(client, headers("nurse"), {"supply_id": 1, "quantity": 1, "given_at": "soon"}).status_code == 400
    assert client.post("/checkmedicines", headers=headers("staff"), json={}).status_code == 403


def test_item_settings(client, headers):
    nurse = headers("nurse")
    save = lambda **f: client.post("/updatesupply", headers=nurse, json={"supply_id": 1, **f})  # noqa: E731
    assert save(active_ingredients=" paracetamol ", min_hours="6").json["success"]
    item = client.get("/getsupplydetails?idnum=1", headers=nurse).json[0]
    assert (item["active_ingredients"], item["min_hours"]) == ("paracetamol", 6)
    assert save(min_hours="").json["success"]
    assert save(min_hours=999).status_code == 400 and save(min_hours=-1).status_code == 400

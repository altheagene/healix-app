"""Made-up records for the demo (demo_app.py). Nobody here is real.

Times are counted from now, so the clinic always looks like it is mid-morning: someone is
waiting, someone is resting, and there are three months of visits behind them. Phone
numbers start with 0900, which is not a mobile prefix, so nobody's phone rings.
"""

import random
from datetime import datetime, timedelta

import clock
from db.connection import connect, database
from school import BASIC_EDUCATION

# One account for each role; the ids are the role ids in roles.py.
STAFF_FOR_ROLE = {"staff": 1, "nurse": 2, "doctor": 3, "admin": 4}

STAFF = [
    (1, "Paolo", "Mendoza", 1, "male", "demo.frontdesk"),
    (2, "Grace", "Villanueva", 2, "female", "demo.nurse"),
    (3, "Ramon", "Dela Cruz", 3, "male", "demo.doctor"),
    (4, "Celia", "Navarro", 4, "female", "demo.admin"),
    (5, "Joy", "Pascual", 2, "female", "jpascual"),
]
ALLERGIES = ["Penicillin", "Ibuprofen", "Peanuts", "Shellfish", "Dust", "Sulfa drugs"]
CONDITIONS = ["Asthma", "Epilepsy", "Type 1 diabetes", "Migraine", "Scoliosis"]

# first, last, sex, department, level, strand, allergies, conditions
PATIENTS = [
    ("Mika", "Santos", "female", BASIC_EDUCATION, 8, None, ["Penicillin"], []),
    ("Joshua", "Reyes", "male", BASIC_EDUCATION, 11, "STEM", [], ["Asthma"]),
    ("Andrea", "Bautista", "female", BASIC_EDUCATION, 5, None, [], []),
    ("Rafael", "Manalo", "male", BASIC_EDUCATION, 12, "ABM", ["Ibuprofen"], []),
    ("Bea", "Fernandez", "female", "College of Nursing", 2, None, [], ["Migraine"]),
    ("Carlo", "Aquino", "male", "College of Engineering", 3, None, [], []),
    ("Tricia", "Lim", "female", BASIC_EDUCATION, 3, None, ["Peanuts"], []),
    ("Miguel", "Torres", "male", BASIC_EDUCATION, 9, None, [], []),
    ("Angela", "Ramos", "female", "College of Business", 1, None, ["Shellfish"], []),
    ("Diego", "Castillo", "male", BASIC_EDUCATION, 6, None, [], ["Epilepsy"]),
    ("Kyla", "Domingo", "female", BASIC_EDUCATION, 10, None, [], []),
    ("Nathan", "Ocampo", "male", "College of Computer Studies", 4, None, ["Dust"], ["Asthma"]),
    ("Sofia", "Garcia", "female", BASIC_EDUCATION, 1, None, [], []),
    ("Enzo", "Valdez", "male", BASIC_EDUCATION, 7, None, [], []),
    ("Hannah", "Cabrera", "female", BASIC_EDUCATION, 12, "HUMSS", ["Sulfa drugs"], []),
    ("Lance", "Soriano", "male", "College of Arts and Sciences", 2, None, [], []),
    ("Patricia", "Yap", "female", BASIC_EDUCATION, 4, None, [], ["Type 1 diabetes"]),
    ("Gabriel", "Salazar", "male", BASIC_EDUCATION, 11, "TVL", [], []),
]
# On the school's list but new to the clinic, for trying check-in.
NEW_STUDENTS = [
    ("2026-0101", "Isabel", "Marquez", "female", BASIC_EDUCATION, 7),
    ("2026-0102", "Marco", "Evangelista", "male", "College of Pharmacy", 1),
]

# name, category, unit, ingredients, hours between doses, reorder level, opening stock, days to expiry
SUPPLIES = [
    ("Paracetamol 500mg", 1, "tablets", "paracetamol", 4, 50, 300, 420),
    ("Bioflu", 1, "tablets", "paracetamol, phenylephrine, chlorphenamine", 6, 30, 120, 300),
    ("Amoxicillin 500mg", 1, "capsules", "amoxicillin", 8, 30, 90, 240),
    ("Ibuprofen 200mg", 1, "tablets", "ibuprofen", 6, 30, 140, 360),
    ("Cetirizine 10mg", 1, "tablets", "cetirizine", 24, 20, 80, 500),
    ("Loperamide 2mg", 1, "capsules", "loperamide", 6, 20, 60, 24),
    ("Hyoscine 10mg", 1, "tablets", "hyoscine", 6, 40, 45, 400),
    ("Oral rehydration salts", 1, "sachets", "", None, 25, 70, 600),
    ("Gauze pads", 2, "pieces", "", None, 40, 150, 900),
    ("Adhesive bandages", 2, "pieces", "", None, 50, 220, 900),
    ("Digital thermometer", 3, "pieces", "", None, 2, 5, None),
]

# complaint, service, assessment, treatment, medicine (or None), dose, temperature
CASES = [
    ("Headache", 1, "Tension headache", "Rested for 20 minutes, given water", "Paracetamol 500mg", "1 tablet", 36.8),
    ("Fever", 1, "Febrile, throat slightly red", "Cold compress, fluids", "Paracetamol 500mg", "1 tablet", 38.4),
    ("Cough and colds", 1, "Common cold", "Advised fluids and a mask", "Bioflu", "1 tablet", 37.1),
    ("Dysmenorrhea", 1, "Menstrual cramps", "Warm compress, rested", "Hyoscine 10mg", "1 tablet", 36.6),
    ("Stomach ache", 1, "Mild hyperacidity after skipping breakfast", "Light snack, rested", None, None, 36.7),
    ("Scraped knee", 2, "Superficial abrasion", "Cleaned and dressed", None, None, 36.5),
    ("Sprained ankle", 2, "Mild sprain, no deformity", "Ice, elevation, bandage", "Ibuprofen 200mg", "1 tablet", 36.6),
    ("Allergic rhinitis", 1, "Sneezing, clear discharge", "Moved away from dust", "Cetirizine 10mg", "1 tablet", 36.6),
    ("Loose bowel movement", 1, "Mild dehydration", "Oral rehydration", "Oral rehydration salts", "1 sachet", 37.0),
    ("Dizziness", 1, "Lack of sleep, vitals normal", "Rested for 30 minutes", None, None, 36.4),
]


def _text(moment):
    return moment.strftime("%Y-%m-%d %H:%M:%S")


def fill():
    """Fills the visitor's empty copy. Everyone gets the same clinic, with today's dates."""
    pick = random.Random(7)
    now = clock.now()
    midnight = datetime.combine(now.date(), datetime.min.time())

    def ago(minutes):
        """That long ago, but still today, even just after midnight."""
        return _text(max(midnight, now - timedelta(minutes=minutes)))

    conn = connect(database)
    try:
        with conn:
            _people(conn)
            supply_ids = _stock(conn, now)
            _past_visits(conn, pick, now, supply_ids)
            _today(conn, ago, supply_ids)
            _appointments(conn, now)
            conn.execute(
                """UPDATE batches SET stock_level = (SELECT sum(item_in) - sum(item_out) FROM inventory i
                                                     WHERE i.batch_id = batches.batch_id)""")
    finally:
        conn.close()


def _people(conn):
    conn.executemany(
        """INSERT INTO staff (staff_id, first_name, last_name, staff_category_id, sex, username, phone, email, password)
           VALUES (?, ?, ?, ?, ?, ?, '0900 000 0000', ? || '@example.com', 'none')""",
        [(*person, person[5]) for person in STAFF])
    conn.executemany("INSERT INTO allergies (allergy_id, allergy_name) VALUES (?, ?)", enumerate(ALLERGIES, 1))
    conn.executemany("INSERT INTO conditions (condition_id, condition_name) VALUES (?, ?)", enumerate(CONDITIONS, 1))
    year = clock.today().year
    for number, (first, last, sex, department, level, strand, allergies, conditions) in enumerate(PATIENTS, 1):
        age = 5 + level + (0 if department == BASIC_EDUCATION else 12)
        conn.execute(
            """INSERT INTO patients (patient_id, is_student, student_id, department, level, strand, first_name,
                                     last_name, birthday, sex, email, phone, emergency_contact_name,
                                     emergency_contact_phone)
               VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0900 000 0000', ?, ?)""",
            (number, f"2026-{number:04d}", department, level, strand, first, last,
             f"{year - age}-{number % 12 + 1:02d}-{number % 27 + 1:02d}", sex,
             f"{first}.{last}@example.com".lower(), f"Mrs. {last}", f"0900 000 {number:04d}"))
        conn.executemany("INSERT INTO patient_allergies VALUES (?, ?)",
                         [(number, ALLERGIES.index(name) + 1) for name in allergies])
        conn.executemany("INSERT INTO patient_conditions VALUES (?, ?)",
                         [(number, CONDITIONS.index(name) + 1) for name in conditions])
    conn.executemany(
        """INSERT INTO students (student_id, first_name, last_name, birthday, sex, department, level,
                                 emergency_contact_name, emergency_contact_phone)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '0900 000 0000')""",
        [(student_id, first, last, f"{year - (12 if department == BASIC_EDUCATION else 18)}-05-14", sex,
          department, level, f"Mr. {last}") for student_id, first, last, sex, department, level in NEW_STUDENTS])


def _stock(conn, now):
    supply_ids = {}
    arrived = now - timedelta(days=95)
    for number, (name, category, unit, ingredients, hours, reorder, stock, expires) in enumerate(SUPPLIES, 1):
        supply_ids[name] = number
        conn.execute(
            """INSERT INTO supplies (supply_id, supply_name, category_id, auto_deduct, is_active, unit,
                                     reorder_level, active_ingredients, min_hours)
               VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)""",
            (number, name, category, int(category == 1), unit, reorder, ingredients or None, hours))
        expiry = (now + timedelta(days=expires)).date().isoformat() if expires else None
        conn.execute(
            """INSERT INTO batches (batch_id, supply_id, batch_number, expiration_date, stock_level, is_active)
               VALUES (?, ?, ?, ?, ?, 1)""", (number, number, f"DEMO-{number:03d}", expiry, stock))
        _move(conn, number, arrived, stock, 0, "restock", 4)
    return supply_ids


def _move(conn, batch_id, moment, item_in, item_out, reason, staff_id, visit_id=None):
    text = moment if isinstance(moment, str) else _text(moment)
    conn.execute(
        """INSERT INTO inventory (inv_date, created_at, batch_id, item_in, item_out, reason, staff_id, visit_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (text[:10], text, batch_id, item_in, item_out, reason, staff_id, visit_id))


def _visit(conn, patient_id, case, time_in, staff_id, supply_ids, **more):
    complaint, service, assessment, treatment, medicine, dose, temperature = case
    fields = {
        "patient_id": patient_id, "service_id": service, "staff_id": staff_id, "visit_datetime": time_in,
        "time_in": time_in, "complaint": complaint, "assessment": assessment, "treatment": treatment,
        "Temperature": str(temperature), "blood_pressure": "110/70", "pulse_rate": "82", "respiratory_rate": "18",
        **more,
    }
    visit_id = conn.execute(
        f"INSERT INTO visit_logs ({', '.join(fields)}) VALUES ({', '.join('?' * len(fields))})",
        list(fields.values())).lastrowid
    if medicine:
        conn.execute(
            """INSERT INTO medication_details (visit_id, supply_id, quantity, dose, given_at, given_by)
               VALUES (?, ?, 1, ?, ?, ?)""", (visit_id, supply_ids[medicine], dose, time_in, staff_id))
        _move(conn, supply_ids[medicine], time_in, 0, 1, "dispensed", staff_id, visit_id)
    return visit_id


def _allowed(patient_id, case):
    """The made-up nurse doesn't give ibuprofen to someone allergic to it."""
    return not (case[4] == "Ibuprofen 200mg" and "Ibuprofen" in PATIENTS[patient_id - 1][6])


def _past_visits(conn, pick, now, supply_ids):
    visits = []
    for days in range(90, 0, -1):
        day = now.date() - timedelta(days=days)
        if day.weekday() < 5:
            visits += [(day, pick.randint(1, len(PATIENTS))) for _ in range(pick.randint(1, 4))]
    # Someone who keeps coming back, which the clinic should notice.
    visits += [(now.date() - timedelta(days=days), 5) for days in (4, 11, 18, 25)]
    for day, patient_id in sorted(visits):
        case = pick.choice([case for case in CASES if _allowed(patient_id, case)])
        started = datetime.combine(day, datetime.min.time()) + timedelta(minutes=pick.randint(8 * 60, 16 * 60))
        ended = started + timedelta(minutes=pick.randint(10, 45))
        more = {"time_out": _text(ended), "disposition": pick.choice(["returned_to_class", "rested_returned"])}
        if case[0] == "Fever":
            more.update(disposition="sent_home", picked_up_by=f"Mrs. {PATIENTS[patient_id - 1][1]}",
                        picked_up_at=_text(ended), parent_notified=1, notified_at=_text(ended - timedelta(minutes=8)),
                        notified_method="call", notified_by="Grace Villanueva")
        _visit(conn, patient_id, case, _text(started), pick.choice([2, 2, 5, 3]), supply_ids, **more)


def _today(conn, ago, supply_ids):
    _visit(conn, 11, CASES[5], ago(150), 5, supply_ids, time_out=ago(135), disposition="returned_to_class")
    # In the clinic now. Rafael had paracetamol 40 minutes ago, so more is too soon.
    _visit(conn, 4, CASES[1], ago(40), 2, supply_ids, parent_notified=1, notified_at=ago(30),
           notified_method="call", notified_by="Grace Villanueva")
    _visit(conn, 3, CASES[4], ago(12), 2, supply_ids)
    conn.executemany(
        "INSERT INTO clinic_queue (patient_id, reason, status, arrived_at, added_by) VALUES (?, ?, 'waiting', ?, 1)",
        [(1, "Sore throat", ago(9)), (8, "Dizziness", ago(4))])


def _appointments(conn, now):
    today = now.date()
    # None after today: the dashboard opens on the latest days that have anything on them.
    rows = [
        (-6, 6, 4, "Completed", "9:00 AM"), (-3, 9, 4, "Completed", "10:00 AM"), (-1, 15, 5, "Cancelled", "2:00 PM"),
        (0, 12, 5, "Completed", "9:00 AM"), (0, 16, 4, "Upcoming", "1:00 PM"), (0, 5, 5, "Upcoming", "3:00 PM"),
        (0, 7, 4, "Upcoming", "2:00 PM"), (-1, 17, 5, "Completed", "9:00 AM"), (-2, 14, 4, "Completed", "11:00 AM"),
    ]
    conn.executemany(
        """INSERT INTO appointments (appointment_date, patient_id, service_id, status, start_time)
           VALUES (?, ?, ?, ?, ?)""",
        [((today + timedelta(days=days)).isoformat(), *rest) for days, *rest in rows])

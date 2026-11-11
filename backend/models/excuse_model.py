"""Clinic excuse slips: the small paper a student takes back to their instructor.

Each slip is numbered and kept here, linked to the visit, so the clinic can confirm a
slip is real when a teacher asks, and a reprint carries the same number. The slip says
what the student is excused from and what to do next, never why: the reason stays in
the visit record (DepEd DM 305 s. 2025; Data Privacy Act).
"""

from datetime import datetime

from db.connection import getprocess, insertprocess, postprocess

# What a student can be excused from. Must match app/excuseSlips.ts.
EXCUSED_FROM = ("subject", "period", "pe", "rest_of_day")
ADVICE = ("return_to_class", "rested_returned", "sent_home", "referred")


def ensure_excuse_table():
    postprocess(
        """CREATE TABLE IF NOT EXISTS excuse_slips (
               slip_id INTEGER PRIMARY KEY AUTOINCREMENT,
               visit_id INTEGER NOT NULL,
               patient_id INTEGER NOT NULL,
               excused_from TEXT NOT NULL,
               subject TEXT,
               instructor TEXT,
               from_time TEXT,
               to_time TEXT,
               pe_until TEXT,
               advice TEXT,
               issued_by INTEGER,
               issued_by_name TEXT,
               issued_by_role TEXT,
               issued_at TEXT NOT NULL
           )""",
        [],
    )
    postprocess("CREATE INDEX IF NOT EXISTS idx_excuse_slips_visit ON excuse_slips(visit_id)", [])


def visit_for_slip(visit_id):
    rows = getprocess("SELECT visit_id, patient_id FROM visit_logs WHERE visit_id = ?", [visit_id])
    return rows[0] if rows else None


def staff_name(staff_id):
    rows = getprocess("SELECT trim(first_name || ' ' || last_name) AS name FROM staff WHERE staff_id = ?", [staff_id])
    return rows[0]["name"] if rows else None


def add_slip(visit, fields, staff_id, role_name):
    return insertprocess(
        """INSERT INTO excuse_slips (visit_id, patient_id, excused_from, subject, instructor, from_time, to_time,
                                     pe_until, advice, issued_by, issued_by_name, issued_by_role, issued_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        [
            visit["visit_id"], visit["patient_id"], ",".join(fields["excused_from"]),
            fields.get("subject"), fields.get("instructor"), fields.get("from_time"), fields.get("to_time"),
            fields.get("pe_until"), fields.get("advice"),
            staff_id, staff_name(staff_id), role_name, datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        ],
    )


_SELECT = """
    SELECT e.*, v.time_in, v.time_out, v.visit_datetime,
           p.first_name, p.middle_name, p.last_name, p.student_id, p.department, p.level, p.strand
    FROM excuse_slips e
    JOIN visit_logs v ON v.visit_id = e.visit_id
    JOIN patients p ON p.patient_id = e.patient_id
"""


def _rows(where, values):
    rows = getprocess(f"{_SELECT} WHERE {where} ORDER BY e.slip_id DESC", values)
    for row in rows:
        row["excused_from"] = [key for key in (row["excused_from"] or "").split(",") if key]
    return rows


def slip(slip_id):
    rows = _rows("e.slip_id = ?", [slip_id])
    return rows[0] if rows else None


def slips_for_visit(visit_id):
    return _rows("e.visit_id = ?", [visit_id])


def slips_on(day):
    """Every slip issued on one day (YYYY-MM-DD), for printing several on one sheet."""
    return _rows("date(e.issued_at) = ?", [day])

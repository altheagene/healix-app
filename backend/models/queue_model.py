"""The clinic's waiting line.

The front desk takes a student's ID and adds them here as waiting. A nurse or doctor
calls the next one ("See now"), which marks them as being seen; saving the visit then
takes them off the line, and the visit shows on Clinic now until its outcome is recorded.
Someone who leaves before being seen is marked as left, not deleted.
Only today's entries count, so a line left over from yesterday does not linger.
"""

from datetime import datetime

from db.connection import getprocess, insertprocess, postprocess

WAITING, SEEING, DONE, LEFT = "waiting", "seeing", "done", "left"


def ensure_queue_table():
    postprocess(
        """CREATE TABLE IF NOT EXISTS clinic_queue (
               queue_id INTEGER PRIMARY KEY AUTOINCREMENT,
               patient_id INTEGER NOT NULL,
               reason TEXT,
               status TEXT NOT NULL DEFAULT 'waiting',
               arrived_at TEXT NOT NULL,
               added_by INTEGER,
               called_at TEXT,
               called_by INTEGER,
               finished_at TEXT,
               visit_id INTEGER
           )""",
        [],
    )
    postprocess("CREATE INDEX IF NOT EXISTS idx_clinic_queue_status ON clinic_queue(status, arrived_at)", [])


def _now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _today():
    return datetime.now().strftime("%Y-%m-%d")


def patient_exists(patient_id):
    return bool(getprocess("SELECT 1 FROM patients WHERE patient_id = ?", [patient_id]))


def already_here(patient_id):
    """'queue' if they are in today's line, 'visit' if a visit is open, else None."""
    if getprocess(
        "SELECT 1 FROM clinic_queue WHERE patient_id = ? AND status IN (?, ?) AND date(arrived_at) = ?",
        [patient_id, WAITING, SEEING, _today()],
    ):
        return "queue"
    if getprocess(
        """SELECT 1 FROM visit_logs WHERE patient_id = ? AND time_in IS NOT NULL
           AND time_out IS NULL AND disposition IS NULL""",
        [patient_id],
    ):
        return "visit"
    return None


def add_to_queue(patient_id, reason, staff_id):
    return insertprocess(
        "INSERT INTO clinic_queue (patient_id, reason, status, arrived_at, added_by) VALUES (?, ?, ?, ?, ?)",
        [patient_id, reason, WAITING, _now(), staff_id],
    )


def queue_today():
    """Everyone waiting or being called in today, first to arrive first."""
    rows = getprocess(
        """
        SELECT q.queue_id, q.patient_id, q.reason, q.status, q.arrived_at, q.called_at,
               p.first_name, p.last_name, p.student_id,
               (SELECT group_concat(a.allergy_name, ', ') FROM patient_allergies pa
                  JOIN allergies a ON a.allergy_id = pa.allergy_id WHERE pa.patient_id = p.patient_id) AS allergies,
               st.first_name || ' ' || st.last_name AS called_by_name
        FROM clinic_queue q
        JOIN patients p ON p.patient_id = q.patient_id
        LEFT JOIN staff st ON st.staff_id = q.called_by
        WHERE q.status IN (?, ?) AND date(q.arrived_at) = ?
        ORDER BY q.arrived_at, q.queue_id
        """,
        [WAITING, SEEING, _today()],
    )
    now = datetime.now()
    for row in rows:
        try:
            waited = now - datetime.fromisoformat(row["arrived_at"])
            row["minutes_waiting"] = max(0, int(waited.total_seconds() // 60))
        except (TypeError, ValueError):
            row["minutes_waiting"] = None
    return rows


def queue_entry(queue_id):
    rows = getprocess("SELECT queue_id, patient_id, status FROM clinic_queue WHERE queue_id = ?", [queue_id])
    return rows[0] if rows else None


def call_patient(queue_id, staff_id):
    return postprocess(
        "UPDATE clinic_queue SET status = ?, called_at = ?, called_by = ? WHERE queue_id = ? AND status = ?",
        [SEEING, _now(), staff_id, queue_id, WAITING],
    )


def leave_queue(queue_id):
    return postprocess(
        "UPDATE clinic_queue SET status = ?, finished_at = ? WHERE queue_id = ? AND status IN (?, ?)",
        [LEFT, _now(), queue_id, WAITING, SEEING],
    )


def visit_started(patient_id, visit_id):
    """A visit was saved: the patient is off the line and on Clinic now."""
    return postprocess(
        "UPDATE clinic_queue SET status = ?, finished_at = ?, visit_id = ? WHERE patient_id = ? AND status IN (?, ?)",
        [DONE, _now(), visit_id, patient_id, WAITING, SEEING],
    )

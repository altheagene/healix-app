"""Visit and medication queries. This file talks to SQLite and does not know about HTTP."""


from db.connection import REJECTED_WRITE, connect, database, getprocess
from db.dbhelper import checked_columns, deleterecord
from models.inventory_model import FIRST_TO_EXPIRE, log_movement
from validation import ValidationError


def get_clinic_visits(**kwargs):
    values = list(kwargs.values())
    sql = """
        SELECT
                v.visit_id,
                v.visit_datetime,
                v.notes,
                v.complaint,
                v.disposition,
                s.service_id,
                s.service_name,
                p.patient_id,
                trim(coalesce(p.first_name, '') || ' ' || coalesce(nullif(trim(p.middle_name), '') || ' ', '')
                     || coalesce(p.last_name, '')) AS patient_name,
                st.staff_id,
                st.first_name || ' ' || st.last_name AS staff_name
            FROM visit_logs v
            JOIN services s ON v.service_id = s.service_id
            JOIN patients p ON v.patient_id = p.patient_id
            JOIN staff st ON v.staff_id = st.staff_id
            WHERE DATE(v.visit_datetime) BETWEEN ? AND ?
            ORDER BY v.visit_datetime;
            """
    return getprocess(sql, values)


def get_patient_clinic_logs(**kwargs):
    values = list(kwargs.values())
    sql = """
        SELECT
                v.visit_id,
                v.visit_datetime,
                v.notes,
                v.complaint,
                v.assessment,
                v.treatment,
                v.time_in,
                v.time_out,
                v.disposition,
                v.referred_to,
                v.picked_up_by,
                v.picked_up_at,
                v.parent_notified,
                v.notified_at,
                v.notified_method,
                v.notified_by,
                s.service_id,
                v.Weight,
                v.Temperature,
                v.blood_pressure,
                v.pulse_rate,
                v.respiratory_rate,
                s.service_name,
                p.patient_id,
                trim(coalesce(p.first_name, '') || ' ' || coalesce(nullif(trim(p.middle_name), '') || ' ', '')
                     || coalesce(p.last_name, '')) AS patient_name,
                st.staff_id,
                st.first_name || ' ' || st.last_name AS staff_name
            FROM visit_logs v
            JOIN services s ON v.service_id = s.service_id
            JOIN patients p ON v.patient_id = p.patient_id
            JOIN staff st ON v.staff_id = st.staff_id
            WHERE p.patient_id  = ?
            ORDER BY v.visit_datetime;
            """
    return getprocess(sql, values)


def get_medication_details(**kwargs):
    values = list(kwargs.values())
    sql = """
            SELECT
            s.supply_id,
            s.supply_name,
            s.auto_deduct,
            s.unit,
            m.quantity,
            m.dose,
            m.given_at,
            m.given_by,
            m.warning,
            m.override_reason,
            nullif(trim(coalesce(st.first_name, '') || ' ' || coalesce(st.last_name, '')), '') AS given_by_name
            FROM medication_details m
            JOIN supplies s on s.supply_id = m.supply_id
            LEFT JOIN staff st ON st.staff_id = m.given_by
            WHERE visit_id = ?
            ORDER BY m.medication_detail_id
            """
    return getprocess(sql, values)


def visit_basics(visit_id):
    """Whose visit it is and when, or None if there is no such visit."""
    rows = getprocess("SELECT visit_id, patient_id, visit_datetime FROM visit_logs WHERE visit_id = ?", [visit_id])
    return rows[0] if rows else None


def get_visit_logs():
    sql = """
        SELECT
            v.visit_id,
            v.visit_datetime,
            v.notes,
            v.Weight,
            v.Temperature,
            s.service_name,
            trim(coalesce(p.first_name, '') || ' ' || coalesce(nullif(trim(p.middle_name), '') || ' ', '')
                 || coalesce(p.last_name, '')) AS patient_name,
            st.first_name || ' ' || st.last_name AS staff_name
        FROM visit_logs v
        JOIN services s ON v.service_id = s.service_id
        JOIN patients p ON v.patient_id = p.patient_id
        JOIN staff st ON v.staff_id = st.staff_id
        ORDER BY v.visit_datetime DESC
    """
    return getprocess(sql, [])


def add_visit_log(medications=(), moved_by=None, **fields):
    """Saves the visit and its medicines, deducting stock, all or nothing.
    Returns the new visit_id, or None if the database refused it."""
    keys = list(fields.keys())
    values = list(fields.values())
    try:
        checked_columns("visit_logs", keys)
    except ValueError as error:
        print("POST error:", error)
        return None
    columns = "`,`".join(keys)
    placeholders = ",".join(["?"] * len(values))
    sql = f"INSERT INTO visit_logs (`{columns}`) VALUES ({placeholders})"

    conn = _connect()
    try:
        with conn:  # commits on success, rolls back on any error
            cursor = conn.cursor()
            cursor.execute(sql, values)
            visit_id = cursor.lastrowid
            _insert_medications(cursor, visit_id, medications or [], moved_by)
        return visit_id
    except REJECTED_WRITE as error:
        print("Write refused:", error)
        return None
    finally:
        conn.close()


def add_medications_for_visit(visit_id, medications, moved_by=None):
    conn = _connect()
    try:
        with conn:
            _insert_medications(conn.cursor(), visit_id, medications or [], moved_by)
        return True
    except REJECTED_WRITE as error:
        print("Write refused:", error)
        return False
    finally:
        conn.close()


def update_visit(visit_id, fields, medications=None, moved_by=None):
    """Updates the visit and, when medications is given, replaces its medicines
    (returning the old ones to stock first), all or nothing."""
    fields = {key: value for key, value in fields.items() if key != "visit_id"}
    try:
        checked_columns("visit_logs", fields.keys())
    except ValueError as error:
        print("POST error:", error)
        return False

    conn = _connect()
    try:
        with conn:  # commits on success, rolls back on any error
            cursor = conn.cursor()
            if fields:
                assignments = ",".join(f"`{key}` = ?" for key in fields)
                cursor.execute(
                    f"UPDATE visit_logs SET {assignments} WHERE visit_id = ?",
                    [*fields.values(), visit_id],
                )
                if cursor.rowcount != 1:
                    return False
            if medications is not None:
                _replace_medications(cursor, visit_id, medications, moved_by)
        return True
    except REJECTED_WRITE as error:
        print("Write refused:", error)
        return False
    finally:
        conn.close()


def replace_visit_medications(visit_id, medications, moved_by=None):
    return update_visit(visit_id, {}, medications, moved_by)


def _replace_medications(cursor, visit_id, medications, staff_id=None):
    cursor.execute(
        """
        SELECT m.supply_id, m.quantity, s.auto_deduct
        FROM medication_details m
        JOIN supplies s ON s.supply_id = m.supply_id
        WHERE m.visit_id = ?
        """,
        (visit_id,),
    )
    for supply_id, quantity, auto_deduct in cursor.fetchall():
        if auto_deduct and quantity:
            _return_stock(cursor, supply_id, quantity, visit_id, staff_id)
    cursor.execute("DELETE FROM medication_details WHERE visit_id = ?", (visit_id,))
    _insert_medications(cursor, visit_id, medications or [], staff_id)


def _connect():
    conn = connect(database)
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def _insert_medications(cursor, visit_id, medications, staff_id=None):
    for med in medications:
        supply_id = med.get("supply_id")
        if supply_id in (None, ""):
            continue
        supply_id = int(supply_id)
        quantity = int(med.get("quantity") or 0)
        cursor.execute(
            """
            INSERT INTO medication_details
                (visit_id, supply_id, quantity, dose, given_at, given_by, warning, override_reason)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (visit_id, supply_id, quantity, med.get("dose"), med.get("given_at"),
             med.get("given_by"), med.get("warning"), med.get("override_reason")),
        )
        if _supply_auto_deducts(cursor, supply_id) and quantity > 0:
            _dispense(cursor, supply_id, quantity, visit_id, staff_id)


def _supply_auto_deducts(cursor, supply_id):
    cursor.execute(
        "SELECT auto_deduct FROM supplies WHERE supply_id = ?",
        (supply_id,),
    )
    row = cursor.fetchone()
    return bool(row and row[0])


def _dispense(cursor, supply_id, quantity, visit_id, staff_id):
    """Takes the medicine from the batches that expire first. Refuses, and so rolls
    back the whole visit, when there is not enough in stock."""
    cursor.execute(
        f"""
        SELECT batch_id, stock_level FROM batches
        WHERE supply_id = ? AND stock_level > 0 AND is_active = 1
        ORDER BY {FIRST_TO_EXPIRE}
        """,
        (supply_id,),
    )
    batches = cursor.fetchall()
    available = sum(stock for _, stock in batches)
    if available < quantity:
        name = cursor.execute("SELECT supply_name, unit FROM supplies WHERE supply_id = ?", (supply_id,)).fetchone()
        unit = f" {name[1]}" if name and name[1] else ""
        raise ValidationError(f"Only {available}{unit} of {name[0] if name else 'this medicine'} left in stock")
    remaining = quantity
    for batch_id, stock in batches:
        if remaining <= 0:
            break
        take = min(stock, remaining)
        cursor.execute("UPDATE batches SET stock_level = stock_level - ? WHERE batch_id = ?", (take, batch_id))
        log_movement(cursor, batch_id, 0, take, "dispensed", staff_id, visit_id)
        remaining -= take


def _return_stock(cursor, supply_id, quantity, visit_id, staff_id):
    """Puts medicine back when a visit's medicines are changed, on the batch it would
    be given from next."""
    cursor.execute(
        f"SELECT batch_id FROM batches WHERE supply_id = ? AND is_active = 1 ORDER BY {FIRST_TO_EXPIRE} LIMIT 1",
        (supply_id,),
    )
    row = cursor.fetchone()
    if not row:
        print(f"Warning: No active batch to restore supply_id {supply_id}")
        return
    cursor.execute("UPDATE batches SET stock_level = stock_level + ? WHERE batch_id = ?", (int(quantity), row[0]))
    log_movement(cursor, row[0], int(quantity), 0, "returned", staff_id, visit_id)


def delete_visit_medications(visit_id):
    return deleterecord("medication_details", visit_id=visit_id)

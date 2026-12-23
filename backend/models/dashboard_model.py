"""What the dashboard shows, worked out here so the page never downloads whole tables.

Visits appear only as counts. No notes, vitals or complaints leave the server."""

import re
from datetime import date, timedelta

import clock
from db.connection import getprocess

DAY_CARDS = 3
SCHEDULE_ITEMS = 6

_APPOINTMENTS = """
    SELECT a.appointment_id, substr(a.appointment_date, 1, 10) AS date, a.start_time, s.service_name,
           trim(coalesce(p.first_name, '') || ' ' || coalesce(nullif(trim(p.middle_name), '') || ' ', '')
                || coalesce(p.last_name, '')) AS patient_name
    FROM appointments a
    JOIN services s ON s.service_id = a.service_id
    JOIN patients p ON p.patient_id = a.patient_id
"""


def dashboard():
    today = clock.today()
    week_start = _week_shown(today)
    return {
        "today": today.isoformat(),
        "days": _day_cards(today),
        "month": _month(today),
        "stock": getprocess(
            """
            SELECT count(*) AS items,
                   coalesce(SUM(EXISTS (SELECT 1 FROM batches b WHERE b.supply_id = s.supply_id
                                        AND b.is_active = 1 AND b.stock_level > 0)), 0) AS in_stock
            FROM supplies s
            """, [])[0],
        "week": {
            "start": week_start.isoformat(),
            "appointments": getprocess(
                f"{_APPOINTMENTS} WHERE substr(a.appointment_date, 1, 10) BETWEEN ? AND ? "
                "ORDER BY a.appointment_date, a.start_time",
                [week_start.isoformat(), (week_start + timedelta(days=6)).isoformat()],
            ),
        },
        "schedule": _schedule(today),
    }


def _day_cards(today):
    """The latest days with any visit or appointment, oldest first, filled up with the days before."""
    rows = getprocess(
        """
        SELECT day FROM (SELECT substr(visit_datetime, 1, 10) AS day FROM visit_logs
                         UNION SELECT substr(appointment_date, 1, 10) FROM appointments) AS days
        WHERE date(day) IS NOT NULL ORDER BY day DESC LIMIT ?
        """,
        [DAY_CARDS],
    )
    days = sorted(row["day"] for row in rows)
    while len(days) < DAY_CARDS:
        days.insert(0, (date.fromisoformat(days[0]) - timedelta(days=1)).isoformat() if days else today.isoformat())
    return [{"date": day, **_counts("= ?", [day])} for day in days]


def _counts(when, params):
    """Visits and appointments on the days matching `when`, a condition written in this file."""
    visits = getprocess(f"SELECT count(*) AS n FROM visit_logs WHERE substr(visit_datetime, 1, 10) {when}", params)
    appointments = getprocess(
        f"""
        SELECT count(*) AS appointments,
               coalesce(SUM(lower(status) = 'upcoming'), 0) AS upcoming,
               coalesce(SUM(lower(status) = 'completed'), 0) AS completed
        FROM appointments WHERE substr(appointment_date, 1, 10) {when}
        """,
        params,
    )
    return {"visits": visits[0]["n"], **appointments[0]}


def _month(today):
    """Counts for the month of the latest visit or appointment."""
    latest = getprocess(
        """
        SELECT max(day) AS day FROM (SELECT substr(visit_datetime, 1, 10) AS day FROM visit_logs
                                     UNION ALL SELECT substr(appointment_date, 1, 10) FROM appointments) AS days
        WHERE date(day) IS NOT NULL
        """, [])[0]["day"]
    month = (latest or today.isoformat())[:7]
    return {"month": month, **_counts("LIKE ?", [f"{month}-%"])}


def _week_shown(today):
    """The Monday of the week with the next appointment, else the last one, else this week."""
    rows = getprocess(
        """
        SELECT coalesce(
            min(CASE WHEN day >= ? AND status != 'cancelled' THEN day END), max(day)) AS day
        FROM (SELECT substr(appointment_date, 1, 10) AS day, lower(coalesce(status, '')) AS status
              FROM appointments) AS days
        WHERE date(day) IS NOT NULL
        """,
        [today.isoformat()],
    )
    focus = date.fromisoformat(rows[0]["day"]) if rows[0]["day"] else today
    return focus - timedelta(days=focus.weekday())


def _schedule(today):
    """Today's appointments; with none today, the next ones; with none coming, the first on record."""
    for when, params in (
        ("substr(a.appointment_date, 1, 10) = ?", [today.isoformat()]),
        ("substr(a.appointment_date, 1, 10) > ?", [today.isoformat()]),
        ("1 = 1", []),
    ):
        # A few more than are shown: start times are free text, so they are sorted here.
        rows = getprocess(f"{_APPOINTMENTS} WHERE {when} ORDER BY date LIMIT 200", params)
        if rows:
            return sorted(rows, key=lambda row: (row["date"] or "", _hour(row["start_time"])))[:SCHEDULE_ITEMS]
    return []


def _hour(time):
    """The hour of "09:30", "9:30 AM" or "1:00 PM"; 9 when there is none. As parseHour in home.tsx."""
    match = re.search(r"\d{1,2}", str(time or ""))
    if not match:
        return 9
    hour, text = int(match[0]), str(time).lower()
    if "pm" in text and hour < 12:
        return hour + 12
    return 0 if "am" in text and hour == 12 else hour

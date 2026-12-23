"""Adds columns newer code needs to databases created before it. Runs at startup.
Each step only adds; nothing is renamed or dropped, so running it twice is harmless.
A column added here also goes in db/schema_mysql.sql."""

from db.connection import postprocess, table_columns
from school import LEGACY_NAMES

# (table, column, definition)
COLUMNS = [
    # Graduated or departed patients are archived, not deleted, so their records are kept.
    ("patients", "archived", "INTEGER NOT NULL DEFAULT 0"),
    # Structured visit notes, alongside the free-text notes.
    ("visit_logs", "complaint", "TEXT"),
    ("visit_logs", "assessment", "TEXT"),
    ("visit_logs", "treatment", "TEXT"),
    # How the visit ended and whether a parent was told. Visits saved before these
    # existed have no time_in, so they never show as "still in the clinic".
    ("visit_logs", "time_in", "TEXT"),
    ("visit_logs", "time_out", "TEXT"),
    ("visit_logs", "disposition", "TEXT"),
    ("visit_logs", "referred_to", "TEXT"),
    ("visit_logs", "picked_up_by", "TEXT"),
    ("visit_logs", "picked_up_at", "TEXT"),
    ("visit_logs", "parent_notified", "INTEGER NOT NULL DEFAULT 0"),
    ("visit_logs", "notified_at", "TEXT"),
    ("visit_logs", "notified_method", "TEXT"),
    ("visit_logs", "notified_by", "TEXT"),
    # The rest of the vital signs on a school clinic log form. Free text, as written:
    # "110/70" mmHg, beats and breaths per minute.
    ("visit_logs", "blood_pressure", "TEXT"),
    ("visit_logs", "pulse_rate", "TEXT"),
    ("visit_logs", "respiratory_rate", "TEXT"),
    # Senior High School track/strand (STEM, ABM, ...). See school.py.
    ("patients", "strand", "TEXT"),
    # Why stock moved, who moved it, and when. Rows saved before these have none.
    ("inventory", "reason", "TEXT"),
    ("inventory", "note", "TEXT"),
    ("inventory", "staff_id", "INTEGER"),
    ("inventory", "visit_id", "INTEGER"),
    ("inventory", "created_at", "TEXT"),
    # What one unit of stock is (tablets, sachets, pieces), and the count at which
    # the item needs reordering. See models/inventory_model.py.
    ("supplies", "unit", "TEXT"),
    ("supplies", "reorder_level", "INTEGER"),
    # What the medicine contains and how long to leave between doses, for the checks in
    # models/medicine_safety.py.
    ("supplies", "active_ingredients", "TEXT"),
    ("supplies", "min_hours", "INTEGER"),
    # How a medicine was given. Rows saved before these have none; the visit's own time
    # stands in for given_at. `warning` is what the nurse was told, `override_reason` why
    # it was given anyway.
    ("medication_details", "dose", "TEXT"),
    ("medication_details", "given_at", "TEXT"),
    ("medication_details", "given_by", "INTEGER"),
    ("medication_details", "warning", "TEXT"),
    ("medication_details", "override_reason", "TEXT"),
    # Staff who leave are switched off, not deleted, so their name stays on past records.
    ("staff", "is_active", "INTEGER NOT NULL DEFAULT 1"),
    # Set when an admin chooses someone's password, or theirs is weaker than the rules
    # now allow: they pick their own before they can do anything else.
    ("staff", "must_change_password", "INTEGER NOT NULL DEFAULT 0"),
    # Two-step sign-in (models/mfa_model.py). The pending secret is one being set up
    # and not yet confirmed; the last step stops a code being used twice.
    ("staff", "totp_secret", "TEXT"),
    ("staff", "totp_pending_secret", "TEXT"),
    ("staff", "totp_enabled", "INTEGER NOT NULL DEFAULT 0"),
    ("staff", "totp_last_step", "INTEGER"),
]


def run_migrations():
    existing = {table: table_columns(table) for table in {table for table, _, _ in COLUMNS}}
    for table, column, definition in COLUMNS:
        if column.lower() not in existing[table]:
            postprocess(f"ALTER TABLE {table} ADD COLUMN {column} {definition}", [])

    # Older records used other names for some departments; move them to the current list.
    for old_name, department in LEGACY_NAMES.items():
        postprocess("UPDATE patients SET department = ? WHERE department = ?", [department, old_name])

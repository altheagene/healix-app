"""What an empty clinic database needs before anyone can use it: roles, the choices the
forms offer, and one admin account. Rows already there are never changed."""

import os

from db.connection import getprocess, insertprocess
from passwords import hash_password, password_problem
from roles import ADMIN, ROLES

# Medicine must be category 1: the visit form lists the supplies in it.
SUPPLY_CATEGORIES = ("Medicine", "Medical supplies", "Equipment")
SERVICES = ("Consultation", "First aid", "Medicine request", "Physical exam", "Follow-up")


def _is_empty(table):
    return not getprocess(f"SELECT 1 FROM {table} LIMIT 1", [])


def add_reference_rows():
    if _is_empty("staff_categories"):
        for role in ROLES:
            insertprocess("INSERT INTO staff_categories (staff_category_id, category_name) VALUES (?, ?)",
                          [role["staff_category_id"], role["category_name"]])
    if _is_empty("supplies_categories"):
        for number, name in enumerate(SUPPLY_CATEGORIES, start=1):
            insertprocess("INSERT INTO supplies_categories (category_id, category_name) VALUES (?, ?)", [number, name])
    if _is_empty("services"):
        for name in SERVICES:
            insertprocess("INSERT INTO services (service_name) VALUES (?)", [name])


def add_first_admin():
    """Only while there are no accounts at all, from HEALIX_ADMIN_USERNAME and
    HEALIX_ADMIN_PASSWORD. They choose their own password at the first sign-in, so the
    one in the host's settings stops working."""
    if not _is_empty("staff"):
        return
    username = os.environ.get("HEALIX_ADMIN_USERNAME", "").strip()
    password = os.environ.get("HEALIX_ADMIN_PASSWORD", "")
    if not username or not password:
        raise RuntimeError("There are no accounts yet. Set HEALIX_ADMIN_USERNAME and HEALIX_ADMIN_PASSWORD, "
                           "then start again to create the first admin.")
    problem = password_problem(password, username)
    if problem:
        raise RuntimeError(f"HEALIX_ADMIN_PASSWORD: {problem}")
    insertprocess(
        """INSERT INTO staff (first_name, last_name, staff_category_id, username, password, must_change_password)
           VALUES ('Clinic', 'Admin', ?, ?, ?, 1)""",
        [ADMIN, username, hash_password(password)],
    )
    print(f"Created the first admin account, '{username}'.", flush=True)

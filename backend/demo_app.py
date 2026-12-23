"""The public demo: the same Healix, on made-up data, as a server of its own.

    waitress-serve --host=127.0.0.1 --port=5001 demo_app:app

It never opens the clinic's database. The settings for it are dropped below before any
Healix module is imported, and the demo signs its sessions with a key of its own, so a
demo sign-in means nothing to the real API and the other way round. app/routes/api.ts
sends a visitor here once they start a demo.

Each visitor gets a small SQLite file of their own, filled by demo_data.py, so nobody sees
what someone else typed. It is deleted when they leave, or once their session has run out.
"""

import atexit
import os
import re
import secrets
import shutil
import tempfile
import time
from threading import Lock

DIR = tempfile.mkdtemp(prefix="healix-demo-")
atexit.register(shutil.rmtree, DIR, ignore_errors=True)
TEMPLATE = os.path.join(DIR, "template.db")

for name in list(os.environ):
    if name.startswith("MYSQL_") or name in (
        "HEALIX_ADMIN_USERNAME", "HEALIX_ADMIN_PASSWORD", "HEALIX_DB_KEY", "HEALIX_REQUIRE_ENCRYPTION",
        "HEALIX_SCHOOL",
    ):
        del os.environ[name]
os.environ.update(
    HEALIX_SECRET=secrets.token_urlsafe(48),
    HEALIX_SESSION_COOKIE="healix_demo_session",
    HEALIX_DB=TEMPLATE,
    HEALIX_STUDENT_DB=TEMPLATE,
    HEALIX_MFA_REQUIRED="0",
    HEALIX_BREACH_CHECK="0",
)

from db import connection  # noqa: E402

_conn = connection.connect(TEMPLATE)
with open(os.path.join(connection.BASE_DIR, "schema.sql"), encoding="utf-8") as _schema:
    _conn.executescript(_schema.read())
_conn.close()

import app as healix  # noqa: E402  adds the newer tables and columns to the template
from flask import g, has_request_context, jsonify, request  # noqa: E402

import demo_data  # noqa: E402
from auth import COOKIE_SECURE, IDLE_TIMEOUT, MAX_SESSION, clear_session_cookie, create_token, set_session_cookie  # noqa: E402
from first_start import add_reference_rows  # noqa: E402
from maintenance import run_daily_tasks  # noqa: E402
from models.staff_model import find_staff  # noqa: E402
from roles import EVERYONE, ROUTE_ROLES, role_name  # noqa: E402
from views.api_view import json_error, json_success  # noqa: E402

app = healix.app
add_reference_rows()
_conn = connection.connect(TEMPLATE)
_conn.execute("PRAGMA journal_mode=DELETE")  # back into one file, so copying it copies everything
_conn.close()

DEMO_COOKIE = "healix_demo"
MAX_DEMOS = 100                  # open at once
STARTS_PER_ADDRESS = (10, 3600)  # demos one address may start, per this many seconds
MAX_BYTES = 5_000_000            # how big one visitor's file may grow
app.config["MAX_CONTENT_LENGTH"] = 100_000

# There is no real account behind a demo, so there is nothing for these to change.
NOT_IN_DEMO = {
    "/validateuser", "/verifymfa", "/resetpassword",
    "/mfa/setup", "/mfa/enable", "/mfa/disable", "/mfa/recoverycodes",
}

_lock = Lock()
_last_used = {}  # demo id -> when it was last used
_starts = {}     # address -> when it started demos


def _file(demo_id):
    return os.path.join(DIR, f"{demo_id}.db")


def _path(_):
    """Every connection made while answering a visitor opens that visitor's own file."""
    if not has_request_context():
        return TEMPLATE
    demo_id = g.get("demo_id")
    if not demo_id:
        raise RuntimeError("no demo for this request")
    return _file(demo_id)


connection.choose_path = _path


def _forget(demo_id):
    _last_used.pop(demo_id, None)
    try:
        os.remove(_file(demo_id))
    except OSError:
        pass  # already gone, or still open for another request: the folder goes at exit


def _clear_cookies(response):
    response.delete_cookie(DEMO_COOKIE, path="/", httponly=True, secure=COOKIE_SECURE, samesite="Strict")
    return clear_session_cookie(response)


def choose_demo():
    """Runs before Healix's own checks: finds the visitor's demo, or refuses."""
    if request.path == "/demo/start":
        # Or another site could put a signed-in nurse's browser into the demo.
        if request.headers.get("X-Healix-CSRF") != "1":
            return json_error("This request did not come from Healix.", 403)
        return None
    demo_id = request.cookies.get(DEMO_COOKIE, "")
    with _lock:
        known = bool(re.fullmatch(r"[0-9a-f]{32}", demo_id)) and demo_id in _last_used
        if known:
            _last_used[demo_id] = time.time()
    if not known:
        response = jsonify({"error": "This demo has ended."})
        response.status_code = 401
        return _clear_cookies(response)
    g.demo_id = demo_id
    if request.path in NOT_IN_DEMO:
        return json_error("This isn't available in the demo.", 403)
    if request.method == "POST" and os.path.getsize(_file(demo_id)) > MAX_BYTES:
        return json_error("This demo is full. Leave it and start a new one.", 403)
    return None


# After the proxy check, which finds the visitor's address, and before everything else.
_before = app.before_request_funcs[None]
_before.insert(1, choose_demo)
_before.remove(run_daily_tasks)  # once a day for one database; demo_data.py leaves nothing to do


def _sign_in(response_data, staff_id):
    user = find_staff(staff_id)[0]
    user["category_name"] = role_name(user["staff_category_id"])
    user["must_change_password"] = False
    return set_session_cookie(jsonify({**response_data, "user": user}), create_token(staff_id, 0))


def _role_wanted():
    role = (request.get_json(silent=True) or {}).get("role")
    return role if role in demo_data.STAFF_FOR_ROLE else None


@app.route("/demo/start", methods=["POST"])
def start_demo():
    role = _role_wanted()
    if not role:
        return json_error("Unknown role")
    now = time.time()
    limit, seconds = STARTS_PER_ADDRESS
    with _lock:
        # A session left alone this long has run out, so nobody can come back to it.
        for old in [key for key, used in _last_used.items() if now - used > IDLE_TIMEOUT + 60]:
            _forget(old)
        for address in [key for key, times in _starts.items() if now - times[-1] > seconds]:
            del _starts[address]
        recent = [at for at in _starts.get(request.remote_addr, []) if now - at < seconds]
        if len(recent) >= limit or len(_last_used) >= MAX_DEMOS:
            return json_error("The demo is busy right now. Please try again in a little while.", 429)
        _starts[request.remote_addr] = [*recent, now]
        demo_id = secrets.token_hex(16)
        _last_used[demo_id] = now
    try:
        shutil.copyfile(TEMPLATE, _file(demo_id))
        g.demo_id = demo_id
        demo_data.fill()
    except Exception:
        with _lock:
            _forget(demo_id)
        raise
    response = _sign_in({}, demo_data.STAFF_FOR_ROLE[role])
    response.set_cookie(DEMO_COOKIE, demo_id, max_age=MAX_SESSION, path="/",
                        httponly=True, secure=COOKIE_SECURE, samesite="Strict")
    return response


@app.route("/demo/role", methods=["POST"])
def switch_role():
    """Look at the same clinic as someone else. Only the demo can do this."""
    role = _role_wanted()
    if not role:
        return json_error("Unknown role")
    staff_id = demo_data.STAFF_FOR_ROLE[role]
    # They may have edited this account while trying the Staff page.
    connection.postprocess(
        "UPDATE staff SET is_active = 1, staff_category_id = ?, must_change_password = 0, token_version = 0 "
        "WHERE staff_id = ?", [staff_id, staff_id])
    return _sign_in({}, staff_id)


def leave_demo():
    with _lock:
        _forget(g.demo_id)
    # Nothing left to write the audit row to.
    return _clear_cookies(json_success(True))


for _endpoint in ("staff.logout_route", "staff.signout_route"):
    app.view_functions[_endpoint] = leave_demo
healix.OPEN_PATHS.add("/demo/start")
ROUTE_ROLES[("POST", "/demo/role")] = EVERYONE

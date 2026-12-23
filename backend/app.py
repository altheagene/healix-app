from flask import Flask, g, jsonify, request
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix
import os

from auth import (
    REFRESH_AFTER,
    SESSION_COOKIE,
    BadSignature,
    SignatureExpired,
    create_token,
    read_token,
    set_session_cookie,
)
from proxy_guard import check_proxy
from roles import permission_error, role_name, unlisted_routes
from security_headers import add_security_headers
from errors import register_error_handlers
from maintenance import run_daily_tasks
from db.connection import MYSQL, check_database, connect, database, enable_wal
from first_start import add_first_admin, add_reference_rows
from migrations import run_migrations
from school_lock import check_school
from login_throttle import ensure_throttle_table
from passwords import upgrade_plaintext_passwords
from controllers.appointment_controller import appointment_bp
from controllers.audit_controller import audit_bp
from controllers.mfa_controller import mfa_bp
from controllers.inventory_controller import inventory_bp
from controllers.patient_controller import patient_bp
from controllers.service_controller import service_bp
from controllers.staff_controller import staff_bp
from controllers.visit_controller import visit_bp
from models.mfa_model import ensure_mfa_table
from models.queue_model import ensure_queue_table
from models.excuse_model import ensure_excuse_table
from models.staff_model import ensure_session_column, get_session_staff
from roles import mfa_required_for
from models.audit_model import (
    action_for,
    ensure_audit_table,
    resource_for,
    should_audit,
    write_audit_log,
)


DEV_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("HEALIX_ALLOWED_ORIGINS", DEV_ORIGINS).split(",")
    if origin.strip()
]

app = Flask(__name__)
# Only behind a reverse proxy (Railway, nginx) may X-Forwarded-For be trusted, and
# then only the one hop the proxy adds. Otherwise any client could fake its address.
if os.environ.get("HEALIX_TRUST_PROXY") == "1":
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
CORS(app, origins=ALLOWED_ORIGINS, allow_headers=["Content-Type", "Authorization"],
     expose_headers=["X-Healix-Token"])
app.after_request(add_security_headers)
# Before everything else, so the client address is right for the throttle and audit log.
app.before_request(check_proxy)
register_error_handlers(app)
app.before_request(run_daily_tasks)
app.register_blueprint(appointment_bp)
app.register_blueprint(inventory_bp)
app.register_blueprint(patient_bp)
app.register_blueprint(service_bp)
app.register_blueprint(staff_bp)
app.register_blueprint(visit_bp)
app.register_blueprint(audit_bp)
app.register_blueprint(mfa_bp)
check_database()
enable_wal()
if MYSQL:
    from db.mysql import create_database, create_tables

    create_database(database)
    check_school()
    _conn = connect(database)
    create_tables(_conn, os.path.join(os.path.dirname(os.path.abspath(__file__)), "db", "schema_mysql.sql"))
    _conn.close()
    run_migrations()
    add_reference_rows()
    add_first_admin()
else:
    check_school()
    ensure_session_column()
    run_migrations()
    ensure_audit_table()
    ensure_throttle_table()
    ensure_mfa_table()
    ensure_queue_table()
    ensure_excuse_table()
upgrade_plaintext_passwords()

OPEN_PATHS = {"/validateuser", "/verifymfa", "/signout"}
# Reads don't change anything, so only writes need the CSRF header.
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
# All someone who must choose a new password can do until they have.
PASSWORD_CHANGE_PATHS = {"/me", "/resetpassword", "/logout"}
# All someone whose role needs two-step sign-in can do until they have set it up.
MFA_SETUP_PATHS = PASSWORD_CHANGE_PATHS | {"/mfa/status", "/mfa/setup", "/mfa/enable"}
for route in unlisted_routes(app.url_map, OPEN_PATHS):
    print("WARNING: no role rule in roles.ROUTE_ROLES, so every role is refused:", route)


@app.before_request
def require_token():
    if request.method == "OPTIONS" or request.path in OPEN_PATHS:
        return None

    token = request.cookies.get(SESSION_COOKIE)
    g.cookie_session = bool(token)
    if not token:
        header = request.headers.get("Authorization", "")
        token = header.removeprefix("Bearer ").strip() if header.startswith("Bearer ") else ""
    if not token:
        return jsonify({"error": "Missing token"}), 401
    # The browser sends the cookie by itself, even on a request another site set up;
    # only Healix's own pages add this header.
    if g.cookie_session and request.method not in SAFE_METHODS and request.headers.get("X-Healix-CSRF") != "1":
        return jsonify({"error": "This request did not come from Healix."}), 403

    try:
        claims, age = read_token(token)
    except SignatureExpired:
        return jsonify({"error": "Token expired"}), 401
    except BadSignature:
        return jsonify({"error": "Invalid token"}), 401

    staff = get_session_staff(claims.get("staff_id"))
    if not staff or staff["token_version"] != claims.get("v"):
        return jsonify({"error": "Session ended"}), 401
    if age > REFRESH_AFTER:
        # Still in use, so it lives on: the browser swaps in this one (see refresh_token).
        g.fresh_token = create_token(staff["staff_id"], staff["token_version"], claims.get("t"))

    request.staff = {
        "staff_id": staff["staff_id"],
        "username": staff["username"],
        "staff_category_id": staff["staff_category_id"],
        "category_name": role_name(staff["staff_category_id"]),
    }
    if staff["must_change_password"] and request.path not in PASSWORD_CHANGE_PATHS:
        return jsonify({"error": "Choose a new password first.", "code": "password_change_required"}), 403
    needs_mfa_setup = mfa_required_for(staff["staff_category_id"]) and not staff["totp_enabled"]
    if needs_mfa_setup and request.path not in MFA_SETUP_PATHS:
        return jsonify({"error": "Set up two-step sign-in first.", "code": "mfa_setup_required"}), 403
    denied = permission_error(
        request.staff.get("staff_category_id"),
        request.method,
        request.path,
    )
    if denied:
        return jsonify({"error": denied}), 403


@app.after_request
def refresh_token(response):
    fresh = getattr(g, "fresh_token", None)
    if fresh and response.status_code < 400:
        if getattr(g, "cookie_session", False):
            set_session_cookie(response, fresh)
        else:
            response.headers["X-Healix-Token"] = fresh
    return response


def _request_details():
    if request.method == "GET":
        args = request.args.to_dict(flat=True)
        return args or None
    return request.get_json(silent=True)


@app.after_request
def record_audit(response):
    try:
        if not should_audit(request.method, request.path, response.status_code):
            return response

        actor = getattr(g, "audit_actor", None) or getattr(request, "staff", None) or {}
        username = actor.get("username")
        if not username and request.path == "/validateuser":
            body = request.get_json(silent=True) or {}
            username = body.get("username")

        action = action_for(request.path, request.method, response.status_code)
        if action in ("login_throttled", "login_code_throttled"):
            # Shows up in the server log (Railway), as well as on the admin dashboard.
            print(f"SECURITY: {action} for {username or '(unknown)'} from {request.remote_addr}", flush=True)
        write_audit_log(
            staff_id=actor.get("staff_id"),
            username=username,
            role_name=actor.get("category_name") or actor.get("role_name"),
            action=action,
            resource=resource_for(request.path),
            method=request.method,
            path=request.path,
            status_code=response.status_code,
            ip_address=request.remote_addr,
            user_agent=request.headers.get("User-Agent"),
            details=_request_details(),
            success=200 <= response.status_code < 400,
        )
    except Exception as exc:
        print("AUDIT hook error:", exc)
    return response


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))

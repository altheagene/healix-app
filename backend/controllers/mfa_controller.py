"""Two-step sign-in: after the password, a 6-digit code from an authenticator app.

Sign-in with it on:
    POST /validateuser  password right  -> {"mfa_required": true, "mfa_token": ...}
    POST /verifymfa     code right      -> the usual {"token", "user"}
The mfa_token lasts 5 minutes and only works here, so a password alone opens nothing.
A recovery code can stand in for the 6-digit code when the phone is lost.
With "remember": true, a 6-digit code also skips this step on that browser for 30 days
(remembered_device.py). A recovery code does not: it may be used on a borrowed computer.
"""

from flask import Blueprint, g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

import totp
from auth import SECRET, create_token, set_session_cookie
from login_throttle import clear_account, record_failure, retry_after
from models import mfa_model
from models.staff_model import end_sessions, find_staff, get_staff_password, get_session_staff
from passwords import password_matches
from remembered_device import remember_device
from roles import mfa_required_for, role_name
from views.api_view import json_error, json_success

mfa_bp = Blueprint("mfa", __name__)

MFA_TOKEN_SECONDS = 5 * 60
_mfa_serializer = URLSafeTimedSerializer(SECRET, salt="healix-mfa")


def create_mfa_token(staff_id, token_version):
    return _mfa_serializer.dumps({"staff_id": staff_id, "v": token_version})


def _code_matches(staff_id, code):
    """"app" for a right 6-digit code, "recovery" for a recovery code, else None. Spends the code."""
    record = mfa_model.mfa_record(staff_id)
    if not record or not record["totp_enabled"]:
        return None
    step = totp.matching_step(record["totp_secret"], code, record["totp_last_step"])
    if step is not None:
        mfa_model.record_used_step(staff_id, step)
        return "app"
    return "recovery" if mfa_model.use_recovery_code(staff_id, code) else None


@mfa_bp.route("/verifymfa", methods=["POST"])
def verify_mfa_route():
    data = request.get_json() or {}
    try:
        claims = _mfa_serializer.loads(str(data.get("mfa_token") or ""), max_age=MFA_TOKEN_SECONDS)
    except SignatureExpired:
        return json_error("That took too long. Sign in again.", 400)
    except BadSignature:
        return json_error("Sign in again.", 400)

    staff = get_session_staff(claims.get("staff_id"))
    if not staff or staff["token_version"] != claims.get("v"):
        return json_error("Sign in again.", 400)
    # So wrong codes and lockouts are logged against this account.
    g.audit_actor = {"staff_id": staff["staff_id"], "username": staff["username"]}
    throttle_key = f"mfa:{staff['staff_id']}"
    wait = retry_after(throttle_key, request.remote_addr)
    if wait:
        response, status = json_error("Too many wrong codes. Try again later.", 429)
        response.headers["Retry-After"] = str(wait)
        return response, status
    matched = _code_matches(staff["staff_id"], data.get("code"))
    if not matched:
        record_failure(throttle_key, request.remote_addr)
        return json_error("That code is not right. Check your authenticator app and try again.", 400)
    clear_account(throttle_key, request.remote_addr)

    user = find_staff(staff["staff_id"])[0]
    user["category_name"] = role_name(user.get("staff_category_id"))
    g.audit_actor = {
        "staff_id": user["staff_id"], "username": user.get("username"), "category_name": user["category_name"],
    }
    response = jsonify({"user": user, "recovery_codes_left": mfa_model.recovery_codes_left(staff["staff_id"])})
    if data.get("remember") is True and matched == "app":
        secret = mfa_model.mfa_record(staff["staff_id"])["totp_secret"]
        remember_device(response, staff["staff_id"], get_staff_password(staff["staff_id"]), secret)
    return set_session_cookie(response, create_token(staff["staff_id"], staff["token_version"]))


@mfa_bp.route("/mfa/status", methods=["GET"])
def mfa_status_route():
    staff_id = request.staff["staff_id"]
    record = mfa_model.mfa_record(staff_id) or {}
    return jsonify({
        "enabled": bool(record.get("totp_enabled")),
        "required": mfa_required_for(request.staff["staff_category_id"]),
        "recovery_codes_left": mfa_model.recovery_codes_left(staff_id),
    })


@mfa_bp.route("/mfa/setup", methods=["POST"])
def mfa_setup_route():
    """A new secret to scan. It only takes effect once a code from it is confirmed."""
    secret = totp.new_secret()
    mfa_model.save_pending_secret(request.staff["staff_id"], secret)
    return jsonify({"secret": secret, "uri": totp.setup_uri(secret, request.staff["username"])})


@mfa_bp.route("/mfa/enable", methods=["POST"])
def mfa_enable_route():
    staff_id = request.staff["staff_id"]
    record = mfa_model.mfa_record(staff_id)
    pending = record and record["totp_pending_secret"]
    if not pending:
        return json_error("Start the setup again.")
    step = totp.matching_step(pending, (request.get_json() or {}).get("code"))
    if step is None:
        return json_error("That code is not right. Check the app shows Healix, then try the newest code.")
    mfa_model.turn_on(staff_id, pending, step)
    # Signed-in elsewhere with the password only: those sessions end now.
    end_sessions(staff_id)
    response = jsonify({"success": True, "recovery_codes": mfa_model.new_recovery_codes(staff_id)})
    return set_session_cookie(response, create_token(staff_id, get_session_staff(staff_id)["token_version"]))


def _password_confirmed():
    password = (request.get_json() or {}).get("password")
    return password_matches(get_staff_password(request.staff["staff_id"]), password)


@mfa_bp.route("/mfa/recoverycodes", methods=["POST"])
def mfa_recovery_codes_route():
    if not _password_confirmed():
        return json_error("Your password is not right.")
    record = mfa_model.mfa_record(request.staff["staff_id"])
    if not record or not record["totp_enabled"]:
        return json_error("Turn on two-step sign-in first.")
    return jsonify({"success": True, "recovery_codes": mfa_model.new_recovery_codes(request.staff["staff_id"])})


@mfa_bp.route("/mfa/disable", methods=["POST"])
def mfa_disable_route():
    if mfa_required_for(request.staff["staff_category_id"]):
        return json_error("Your role needs two-step sign-in, so it can't be turned off.", 403)
    if not _password_confirmed():
        return json_error("Your password is not right.")
    return json_success(mfa_model.turn_off(request.staff["staff_id"]))


@mfa_bp.route("/adminresetmfa", methods=["POST"])
def admin_reset_mfa_route():
    """For a lost phone: clears their two-step sign-in and signs them out everywhere.
    If their role needs it, they set it up again at their next sign-in."""
    target = get_session_staff((request.get_json() or {}).get("staff_id"))
    if not target:
        return json_error("No such staff member", 404)
    mfa_model.turn_off(target["staff_id"])
    end_sessions(target["staff_id"])
    return json_success(True)

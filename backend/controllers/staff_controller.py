"""Staff routes. Each function reads the request, calls the model, and returns JSON."""

from flask import Blueprint, g, jsonify, request

from auth import clear_session_cookie, create_token, set_session_cookie
from controllers.mfa_controller import create_mfa_token
from login_throttle import clear_account, record_failure, retry_after
from passwords import password_matches, password_problem
from remembered_device import DEVICE_COOKIE, is_remembered
from roles import ADMIN, is_known_role, mfa_required_for
from models.staff_model import (
    add_staff,
    find_staff,
    list_staff_categories,
    list_staff_with_categories,
    update_staff,
    find_user_by_username,
    get_staff_password,
    update_staff_password,
    end_sessions,
    get_session_staff,
    other_active_admins,
    public_staff,
    require_password_change,
    set_staff_active,
    username_taken,
)
from views.api_view import json_data, json_error, json_success
import validation

staff_bp = Blueprint("staff", __name__)


# Only admins, and each person for themselves, may see these.
PRIVATE_STAFF_FIELDS = ("email", "phone", "birthday", "username", "last_login")


def _hide_private_fields(rows):
    caller = request.staff
    if int(caller["staff_category_id"]) == ADMIN:
        return rows
    for row in rows:
        if str(row.get("staff_id")) != str(caller["staff_id"]):
            for field in PRIVATE_STAFF_FIELDS:
                row.pop(field, None)
            # So the page can say "hidden" rather than treat the contact as missing.
            row["contact_hidden"] = True
    return rows


@staff_bp.route("/finduser", methods=["GET"])
def find_user():
    staff_id = request.args.get("id")
    return json_data(_hide_private_fields(find_staff(staff_id)))


@staff_bp.route("/findstaff", methods=["GET"])
def find_staff_route():
    staff_id = request.args.get("id")
    return json_data(_hide_private_fields(find_staff(staff_id)))


@staff_bp.route("/getstaffcategories", methods=["GET"])
def get_staff_categories():
    return json_data(list_staff_categories())


@staff_bp.route("/getstaffandcateg", methods=["GET"])
def get_staff_and_categories():
    return json_data(_hide_private_fields(list_staff_with_categories()))


@staff_bp.route("/validateuser", methods=["POST"])
def validate_user_route():
    data = request.get_json() or {}
    username = data.get("username")
    wait = retry_after(username, request.remote_addr)
    if wait:
        response, status = json_error("Too many failed logins. Try again later.", 429)
        response.headers["Retry-After"] = str(wait)
        return response, status

    rows = find_user_by_username(username)
    if rows and not rows[0].get("is_active", 1) and password_matches(rows[0].get("password"), data.get("password")):
        return json_error("This account has been switched off. Ask an admin to turn it back on.", 403)
    if not rows or not password_matches(rows[0].get("password"), data.get("password")):
        record_failure(username, request.remote_addr)
        return json_error("Invalid username or password", 401)
    clear_account(username, request.remote_addr)

    user = dict(rows[0])
    # Passwords set before today's rules still work, once: the person then picks a stronger one.
    if not user.get("must_change_password") and password_problem(data.get("password"), username):
        require_password_change(user["staff_id"])
        user["must_change_password"] = 1
    user["must_change_password"] = bool(user.get("must_change_password"))
    token_version = user.get("token_version", 0)
    remembered = is_remembered(
        request.cookies.get(DEVICE_COOKIE), user["staff_id"], user.get("password"), user.get("totp_secret"))
    if user.get("totp_enabled") and not remembered:
        # The password was right; the 6-digit code comes next (controllers/mfa_controller.py).
        return jsonify({"mfa_required": True, "mfa_token": create_mfa_token(user["staff_id"], token_version)})
    user = public_staff(user)
    g.audit_actor = {
        "staff_id": user["staff_id"],
        "username": user.get("username"),
        "category_name": user.get("category_name"),
    }
    return set_session_cookie(jsonify({"user": user}), create_token(user["staff_id"], token_version))


@staff_bp.route("/me", methods=["GET"])
def me_route():
    """Who the token belongs to and their role right now, so the UI never shows a stale role."""
    me = {key: request.staff[key] for key in ("staff_id", "username", "staff_category_id", "category_name")}
    session = get_session_staff(request.staff["staff_id"])
    me["must_change_password"] = bool(session["must_change_password"])
    # Their role needs two-step sign-in and they haven't set it up: the app shows the setup first.
    me["mfa_setup_required"] = mfa_required_for(session["staff_category_id"]) and not session["totp_enabled"]
    return jsonify(me)


@staff_bp.route("/logout", methods=["POST"])
def logout_route():
    # Ends every session this staff member has open, on all devices.
    return clear_session_cookie(json_success(end_sessions(request.staff["staff_id"])))


@staff_bp.route("/signout", methods=["POST"])
def signout_route():
    """Signs out this browser only (after being idle); other devices carry on.
    Page scripts cannot clear an HttpOnly cookie themselves, so the server does it."""
    return clear_session_cookie(json_success(True))


@staff_bp.route("/addstaff", methods=["POST"])
def add_staff_route():
    data = request.get_json() or {}
    validation.require(data, "first_name", "last_name", "staff_category_id", "username", "password")
    if not is_known_role(data.get("staff_category_id")):
        return json_error("Unknown role")
    problem = password_problem(data.get("password"), data.get("username"))
    if problem:
        return json_error(problem)
    data = {key: value for key, value in data.items()
            if key not in ("staff_id", "is_active", "token_version", "must_change_password")}
    # The admin chose this password, so the new staff member replaces it at first sign-in.
    data["must_change_password"] = 1
    data["username"] = data["username"].strip()
    if username_taken(data["username"]):
        return json_error("That username is already taken")
    data["middle_name"] = (data.get("middle_name") or "").strip()
    if data.get("birthday"):
        data["birthday"] = validation.iso_date(data["birthday"], "birthday")
    return json_success(add_staff(**data))


@staff_bp.route("/updatestaff", methods=["POST"])
def update_staff_route():
    data = request.get_json() or {}
    caller = request.staff
    target_id = data.get("staff_id")
    if not is_known_role(data.get("staff_category_id")):
        return json_error("Unknown role")

    is_self = str(caller.get("staff_id")) == str(target_id)
    is_admin = int(caller.get("staff_category_id")) == ADMIN
    if not is_admin and not is_self:
        return json_error("You do not have permission for this", 403)
    if not is_admin and str(data.get("staff_category_id")) != str(caller.get("staff_category_id")):
        return json_error("You do not have permission to change a role", 403)
    validation.require(data, "first_name", "last_name", "username")
    username = data["username"].strip()
    if username_taken(username, target_id):
        return json_error("That username is already taken")
    target = get_session_staff(target_id)
    if (target and int(target["staff_category_id"]) == ADMIN and int(data["staff_category_id"]) != ADMIN
            and not other_active_admins(target_id, ADMIN)):
        return json_error("This is the only admin. Make someone else an admin first.")

    fields = {
        "staff_id": data["staff_id"],
        "first_name": data["first_name"].strip(),
        "middle_name": (data.get("middle_name") or "").strip(),
        "last_name": data["last_name"].strip(),
        "staff_category_id": data["staff_category_id"],
        "sex": data.get("sex"),
        "phone": data.get("phone"),
        "email": data.get("email"),
        "username": username,
    }
    if data.get("birthday"):
        fields["birthday"] = validation.iso_date(data["birthday"], "birthday")
    return json_success(update_staff(**fields))


@staff_bp.route("/setstaffactive", methods=["POST"])
def set_staff_active_route():
    """Switches a staff account off when someone leaves, or back on. Past records keep their name."""
    data = request.get_json() or {}
    validation.require(data, "staff_id", "is_active")
    active = bool(data["is_active"])
    target = find_staff(data["staff_id"])
    if not target:
        return json_error("No such staff member", 404)
    if not active:
        if str(data["staff_id"]) == str(request.staff["staff_id"]):
            return json_error("You cannot switch off your own account")
        if int(target[0]["staff_category_id"]) == ADMIN and not other_active_admins(data["staff_id"], ADMIN):
            return json_error("This is the only admin. Make someone else an admin first.")
    return json_success(set_staff_active(data["staff_id"], active))


@staff_bp.route("/resetpassword", methods=["POST"])
def reset_password_route():
    data = request.get_json() or {}
    caller = request.staff
    staff_id = caller.get("staff_id")
    current_password = data.get("current_password")
    new_password = data.get("new_password")

    if not current_password or not new_password:
        return json_error("Current password and new password are required")
    problem = password_problem(new_password, caller.get("username"))
    if problem:
        return json_error(problem)

    stored = get_staff_password(staff_id)
    if not password_matches(stored, current_password):
        return json_error("Current password is incorrect", 400)
    if password_matches(stored, new_password):
        return json_error("Choose a password different from your current one.")

    if not update_staff_password(staff_id, new_password):
        return json_success(False)

    # Sign out other devices that may know the old password, and keep this one signed in.
    end_sessions(staff_id)
    token = create_token(staff_id, get_session_staff(staff_id)["token_version"])
    return set_session_cookie(jsonify({"success": True}), token)


@staff_bp.route("/adminresetpassword", methods=["POST"])
def admin_reset_password_route():
    """An admin sets a new password for someone who forgot theirs, and signs them out everywhere."""
    data = request.get_json() or {}
    target = get_session_staff(data.get("staff_id"))
    if not target:
        return json_error("No such staff member", 404)

    new_password = data.get("new_password")
    problem = password_problem(new_password, target["username"])
    if problem:
        return json_error(problem)

    if not update_staff_password(target["staff_id"], new_password, must_change=True):
        return json_success(False)
    end_sessions(target["staff_id"])
    return json_success(True)

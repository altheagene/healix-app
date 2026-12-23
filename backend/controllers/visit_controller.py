"""Visit routes. Reads the request, calls the visit model, and returns JSON."""

from flask import Blueprint, jsonify, request

import clock
from models import excuse_model, queue_model
from models.dashboard_model import dashboard
from models.medicine_safety import as_stored, check_medicines
from models.report_model import clinic_report
from models.visit_model import (
    add_medications_for_visit,
    add_visit_log,
    get_clinic_visits,
    get_medication_details,
    get_patient_clinic_logs,
    replace_visit_medications,
    update_visit,
    visit_basics,
)
from models.visit_outcome_model import (
    DISPOSITIONS,
    NOTIFY_METHODS,
    notify_parent,
    open_visits,
    record_outcome,
    visit_exists,
)
from roles import CLINICIANS
import validation
from views.api_view import json_data, json_error, json_success
from models.visit_search_model import get_visit, search_visits, visits_for_export
from views.report_view import clinic_visits_csv, visits_csv

visit_bp = Blueprint("visits", __name__)


def _report_visits():
    """The visits in the dates asked for. A report covers everyone at once, so only a nurse,
    doctor or admin gets the notes with it."""
    visits = get_clinic_visits(from_date=request.args.get("fromdate"), to_date=request.args.get("todate"))
    if request.staff["staff_category_id"] not in CLINICIANS:
        for visit in visits:
            del visit["notes"]
    return visits


@visit_bp.route("/clinic_visits", methods=["GET"])
def clinic_visits():
    return json_data(_report_visits())


@visit_bp.route("/getpatientcliniclogs", methods=["GET"])
def patient_clinic_logs():
    patient_id = request.args.get("idnum")
    return json_data(get_patient_clinic_logs(patient_id=patient_id))


@visit_bp.route("/getmedicationdetails")
def medication_details():
    visit_id = request.args.get("idnum")
    return json_data(get_medication_details(visit_id=visit_id))


@visit_bp.route("/dashboard", methods=["GET"])
def dashboard_route():
    return json_data(dashboard())


def _review(medications, patient_id, visit_datetime, visit_id=None, adding=False):
    """Runs the safety checks and notes on each medicine who gave it, when, and what was
    warned about. Returns what was found; an entry with needs_reason stops the save.

    Medicines already saved on the visit and not changed keep what was recorded, so fixing
    a typo in an old visit does not ask again."""
    visit_time = as_stored(visit_datetime)
    unmatched = get_medication_details(visit_id=visit_id) if visit_id and not adding else []
    settled = set()
    for index, med in enumerate(medications):
        same = next((old for old in unmatched if old["supply_id"] == med["supply_id"]), None)
        if same is not None:
            unmatched.remove(same)
            before = (same["quantity"] or 0, same["dose"], same["given_at"] or visit_time)
            # Older forms send neither of these, which leaves them as they were.
            med.setdefault("dose", same["dose"])
            med.setdefault("given_at", before[2])
        med["given_at"] = med.get("given_at") or visit_time
        med["given_by"] = request.staff["staff_id"]
        if same is not None and before == (med["quantity"], med["dose"], med["given_at"]):
            settled.add(index)
            med.update(given_by=same["given_by"], warning=same["warning"],
                       override_reason=med["override_reason"] or same["override_reason"])

    # When adding to a visit, what it already holds counts as earlier doses.
    found = check_medicines(patient_id, medications, visit_datetime, None if adding else visit_id)
    for entry in found:
        entry["needs_reason"] = entry["level"] == "warning" and entry["index"] not in settled
    for index, med in enumerate(medications):
        if index not in settled:
            med["warning"] = " ".join(e["message"] for e in found if e["index"] == index and e["needs_reason"]) or None
            if not med["warning"]:
                med["override_reason"] = None
    return found


def _refusal(medications, found):
    """The answer when a warning has no reason written yet, or None when all is well."""
    if not any(entry["needs_reason"] and not medications[entry["index"]]["override_reason"] for entry in found):
        return None
    message = "Check the medicine warnings. To give a medicine anyway, write the reason."
    return jsonify({"error": message, "code": "medicine_warning", "warnings": found}), 409


def _reviewed_for_visit(visit_id, items, adding=False):
    """(medications, refusal) for medicines sent for a visit that is already saved."""
    medications = validation.medications(items)
    visit = visit_basics(visit_id)
    if visit is None:
        return medications, None  # the write itself refuses an unknown visit
    found = _review(medications, visit["patient_id"], visit["visit_datetime"], visit_id, adding)
    return medications, _refusal(medications, found)


@visit_bp.route("/checkmedicines", methods=["POST"])
def check_medicines_route():
    """What the form shows while medicines are being chosen. Saving runs the same checks."""
    data = request.get_json() or {}
    validation.require(data, "patient_id", "visit_datetime")
    medications = validation.medications(data.get("medications"))
    return json_data({"warnings": _review(
        medications, data["patient_id"], data["visit_datetime"], data.get("visit_id"),
    )})


@visit_bp.route("/addvisitlog", methods=["POST"])
def add_visit_log_route():
    data = dict(request.get_json() or {})
    # Medicines are saved with the visit, so stock is never deducted for a visit that failed.
    medications = validation.medications(data.pop("medications", None))
    validation.require(data, "patient_id", "service_id", "staff_id", "visit_datetime")
    refused = _refusal(medications, _review(medications, data["patient_id"], data["visit_datetime"]))
    if refused:
        return refused
    # The student is in the clinic from now until an outcome is recorded.
    data.setdefault("time_in", data["visit_datetime"])
    if data.get("disposition"):
        _check_outcome(data)
        data.setdefault("time_out", clock.timestamp())
    else:
        for key in ("disposition", "referred_to", "picked_up_by", "picked_up_at", "time_out"):
            data.pop(key, None)
    visit_id = add_visit_log(medications=medications, moved_by=request.staff["staff_id"], **data)
    if not visit_id:
        return json_error("Could not save the visit", 400)
    # Off the waiting line; Clinic now shows the visit from here.
    queue_model.visit_started(data["patient_id"], visit_id)
    return jsonify({"success": True, "visit_id": visit_id})


def _short(value, limit=80):
    return (str(value or "")).strip()[:limit] or None


@visit_bp.route("/addexcuseslip", methods=["POST"])
def add_excuse_slip_route():
    """Issues a numbered excuse slip for a visit. Any staff member may issue one; the
    slip carries their name and role, and they sign the printed copy."""
    data = request.get_json() or {}
    validation.require(data, "visit_id")
    visit = excuse_model.visit_for_slip(data["visit_id"])
    if not visit:
        return json_error("No such visit", 404)
    excused = [key for key in (data.get("excused_from") or []) if key in excuse_model.EXCUSED_FROM]
    if not excused:
        return json_error("Tick what the student is excused from.", 400)
    advice = data.get("advice") or None
    if advice and advice not in excuse_model.ADVICE:
        return json_error("Unknown advice", 400)
    fields = {
        "excused_from": excused, "advice": advice,
        "subject": _short(data.get("subject")), "instructor": _short(data.get("instructor")),
        "from_time": _short(data.get("from_time"), 10), "to_time": _short(data.get("to_time"), 10),
        "pe_until": _short(data.get("pe_until"), 40),
    }
    slip_id = excuse_model.add_slip(visit, fields, request.staff["staff_id"], request.staff.get("category_name"))
    if not slip_id:
        return json_error("Could not save the slip", 400)
    return jsonify({"success": True, "slip": excuse_model.slip(slip_id)})


@visit_bp.route("/excuseslips", methods=["GET"])
def excuse_slips_route():
    """A visit's slips (?visit_id=), or every slip issued on a day (?date=YYYY-MM-DD)."""
    if request.args.get("visit_id"):
        return json_data(excuse_model.slips_for_visit(request.args["visit_id"]))
    day = validation.iso_date(request.args.get("date") or clock.today().isoformat(), "date")
    return json_data(excuse_model.slips_on(day))


@visit_bp.route("/clinicqueue", methods=["GET"])
def clinic_queue_route():
    return json_data(queue_model.queue_today())


@visit_bp.route("/addtoqueue", methods=["POST"])
def add_to_queue_route():
    data = request.get_json() or {}
    validation.require(data, "patient_id")
    if not queue_model.patient_exists(data["patient_id"]):
        return json_error("No such patient", 404)
    where = queue_model.already_here(data["patient_id"])
    if where == "queue":
        return json_error("They are already in the queue.", 409)
    if where == "visit":
        return json_error("They are already being seen.", 409)
    reason = (data.get("reason") or "").strip()[:200] or None
    queue_id = queue_model.add_to_queue(data["patient_id"], reason, request.staff["staff_id"])
    return jsonify({"success": bool(queue_id), "queue_id": queue_id})


@visit_bp.route("/callpatient", methods=["POST"])
def call_patient_route():
    """A nurse or doctor takes the student in: waiting becomes being seen."""
    data = request.get_json() or {}
    validation.require(data, "queue_id")
    entry = queue_model.queue_entry(data["queue_id"])
    if not entry:
        return json_error("No such queue entry", 404)
    if entry["status"] != queue_model.WAITING:
        return json_error("Someone is already seeing them.", 409)
    queue_model.call_patient(data["queue_id"], request.staff["staff_id"])
    return jsonify({"success": True, "patient_id": entry["patient_id"]})


@visit_bp.route("/leavequeue", methods=["POST"])
def leave_queue_route():
    """Left before being seen, or added by mistake. Kept, marked as left."""
    data = request.get_json() or {}
    validation.require(data, "queue_id")
    if not queue_model.queue_entry(data["queue_id"]):
        return json_error("No such queue entry", 404)
    return json_success(queue_model.leave_queue(data["queue_id"]))


def _check_outcome(data):
    if data.get("disposition") not in DISPOSITIONS:
        raise validation.ValidationError(f"disposition must be one of: {', '.join(DISPOSITIONS)}")
    if data["disposition"] in ("referred", "emergency") and not (data.get("referred_to") or "").strip():
        raise validation.ValidationError("Say where the student was referred or taken")
    if data["disposition"] == "sent_home" and not (data.get("picked_up_by") or "").strip():
        raise validation.ValidationError("Say who picked the student up")


def _visit_filters(args):
    return {
        "q": args.get("q"),
        "date_from": validation.iso_date(args["date_from"], "date_from") if args.get("date_from") else None,
        "date_to": validation.iso_date(args["date_to"], "date_to") if args.get("date_to") else None,
        "outcome": args.get("outcome") or None,
        "service_id": args.get("service_id") or None,
        "staff_id": args.get("staff_id") or None,
        "department": args.get("department") or None,
        "stage": args.get("stage") or None,
    }


@visit_bp.route("/searchvisits", methods=["GET"])
def search_visits_route():
    args = request.args
    page = validation.non_negative_int(args.get("page", "1"), "page") or 1
    page_size = min(validation.non_negative_int(args.get("page_size", "20"), "page_size") or 20, 200)
    return json_data(search_visits(
        _visit_filters(args), DISPOSITIONS, page, page_size,
        sort=args.get("sort", "date"), direction=args.get("direction", "desc"),
    ))


@visit_bp.route("/getvisit", methods=["GET"])
def get_visit_route():
    visit = get_visit(request.args.get("idnum"))
    if visit is None:
        return json_error("No such visit", 404)
    return json_data(visit)


@visit_bp.route("/download/visits", methods=["GET"])
def download_visits_route():
    return visits_csv(visits_for_export(_visit_filters(request.args), DISPOSITIONS), DISPOSITIONS)


@visit_bp.route("/clinicnow", methods=["GET"])
def clinic_now_route():
    return json_data(open_visits())


@visit_bp.route("/visitoutcome", methods=["POST"])
def visit_outcome_route():
    data = request.get_json() or {}
    validation.require(data, "visit_id", "disposition")
    _check_outcome(data)
    if not visit_exists(data["visit_id"]):
        return json_error("No such visit", 404)
    return json_success(record_outcome(
        data["visit_id"],
        data["disposition"],
        time_out=data.get("time_out"),
        referred_to=(data.get("referred_to") or "").strip() or None,
        picked_up_by=(data.get("picked_up_by") or "").strip() or None,
        picked_up_at=data.get("picked_up_at"),
    ))


@visit_bp.route("/notifyparent", methods=["POST"])
def notify_parent_route():
    data = request.get_json() or {}
    validation.require(data, "visit_id", "method")
    if data["method"] not in NOTIFY_METHODS:
        raise validation.ValidationError(f"method must be one of: {', '.join(NOTIFY_METHODS)}")
    if not visit_exists(data["visit_id"]):
        return json_error("No such visit", 404)
    return json_success(notify_parent(data["visit_id"], data["method"], request.staff.get("username")))


@visit_bp.route("/addmedicationdetails", methods=["POST"])
def add_medication_details():
    data = request.get_json() or {}
    validation.require(data, "visit_id")
    medications, refused = _reviewed_for_visit(data["visit_id"], data.get("medications"), adding=True)
    if refused:
        return refused
    return json_success(add_medications_for_visit(data["visit_id"], medications, request.staff["staff_id"]))


@visit_bp.route("/updatevisitlog", methods=["POST"])
def update_visit_log_route():
    data = request.get_json() or {}
    validation.require(data, "visit_id")
    # Only fields the form sent are changed, so an older form cannot blank newer ones.
    editable = (
        "service_id", "staff_id", "notes", "complaint", "assessment", "treatment",
        "blood_pressure", "pulse_rate", "respiratory_rate",
    )
    fields = {key: data[key] for key in editable if key in data}
    # The edit form has always sent Weight/Temperature capitalised; reading only the
    # lowercase keys used to wipe both values on every edit.
    for key in ("weight", "temperature"):
        for sent in (key, key.capitalize()):
            if sent in data:
                fields[key] = data[sent]
    # When the form sends medicines too, they are replaced in the same transaction.
    medications = None
    if "medications" in data:
        medications, refused = _reviewed_for_visit(data["visit_id"], data["medications"])
        if refused:
            return refused
    return json_success(update_visit(data["visit_id"], fields, medications, request.staff["staff_id"]))


@visit_bp.route("/updatemedicationdetails", methods=["POST"])
def update_medication_details():
    data = request.get_json() or {}
    validation.require(data, "visit_id")
    medications, refused = _reviewed_for_visit(data["visit_id"], data.get("medications"))
    if refused:
        return refused
    return json_success(replace_visit_medications(data["visit_id"], medications, request.staff["staff_id"]))


@visit_bp.route("/getclinicreport", methods=["GET"])
def clinic_report_route():
    date_from = validation.iso_date(request.args.get("date_from"), "date_from")
    date_to = validation.iso_date(request.args.get("date_to"), "date_to")
    if date_from > date_to:
        raise validation.ValidationError("date_from must be on or before date_to")
    return json_data(clinic_report(date_from, date_to))


@visit_bp.route("/generateclinicreport", methods=["GET"])
def generate_clinic_report():
    return clinic_visits_csv(_report_visits(), with_notes=request.staff["staff_category_id"] in CLINICIANS)

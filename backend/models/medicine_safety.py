"""Checks a medicine before it is given: allergies on the record, and doses too close together.

These checks help the nurse or doctor; they do not decide for them. They only know what is
on the record and the names listed below, so no warning does not mean a medicine is safe.
Have a clinician review FAMILIES, KNOWN_NAMES and the hours set on each item.
"""

import re
from datetime import datetime, timedelta

import clock
from db.connection import getprocess

# Until an item has its own number of hours, a repeat sooner than this is warned about.
# Must match app/inventory.ts.
DEFAULT_MIN_HOURS = 4
MAX_MIN_HOURS = 168
# Earlier doses this recent are mentioned even when enough time has passed.
RECENT_HOURS = 24

# Names on a label, and what the medicine contains. Brands are the ones common in the Philippines.
KNOWN_NAMES = {
    "acetaminophen": ("paracetamol",),
    "biogesic": ("paracetamol",),
    "calpol": ("paracetamol",),
    "tempra": ("paracetamol",),
    "tylenol": ("paracetamol",),
    "bioflu": ("paracetamol", "phenylephrine", "chlorphenamine"),
    "neozep": ("paracetamol", "phenylephrine", "chlorphenamine"),
    "decolgen": ("paracetamol", "phenylephrine"),
    "alaxan": ("ibuprofen", "paracetamol"),
    "advil": ("ibuprofen",),
    "medicol": ("ibuprofen",),
    "dolfenal": ("mefenamic acid",),
    "ponstan": ("mefenamic acid",),
    "mefenamic": ("mefenamic acid",),
    "flanax": ("naproxen",),
    "acetylsalicylic acid": ("aspirin",),
    "aspilets": ("aspirin",),
    "amoxil": ("amoxicillin",),
    "co-amoxiclav": ("amoxicillin",),
    "augmentin": ("amoxicillin",),
    "cephalexin": ("cefalexin",),
    "cotrimoxazole": ("sulfamethoxazole",),
    "co-trimoxazole": ("sulfamethoxazole",),
    "bactrim": ("sulfamethoxazole",),
    "chlorpheniramine": ("chlorphenamine",),
    "benadryl": ("diphenhydramine",),
    "claritin": ("loratadine",),
    "zyrtec": ("cetirizine",),
    "diatabs": ("loperamide",),
    "imodium": ("loperamide",),
    "buscopan": ("hyoscine",),
    "solmux": ("carbocisteine",),
    "ventolin": ("salbutamol",),
    "albuterol": ("salbutamol",),
}

# Someone allergic to one of these is usually warned off the others.
FAMILIES = {
    "penicillins": {
        "called": ("penicillin",),
        "members": ("penicillin", "amoxicillin", "ampicillin", "cloxacillin"),
    },
    "cephalosporins": {
        "called": ("cephalosporin",),
        "members": ("cefalexin", "cefaclor", "cefuroxime", "cefixime"),
    },
    "NSAID pain relievers": {
        "called": ("nsaid", "anti-inflammatory", "anti-inflammatories"),
        "members": ("aspirin", "ibuprofen", "mefenamic acid", "naproxen", "diclofenac", "ketorolac", "celecoxib"),
    },
    "sulfa medicines": {
        "called": ("sulfa", "sulpha", "sulfonamide"),
        "members": ("sulfamethoxazole", "sulfadiazine"),
    },
}

_INGREDIENTS = (
    {name for names in KNOWN_NAMES.values() for name in names}
    | {name for family in FAMILIES.values() for name in family["members"]}
)
# Words in an allergy's name that say nothing about what the allergy is to.
_FILLER = re.compile(r"\b(allerg(y|ies|ic)|to|drugs?|medicines?|medications?|antibiotics?|none|n/a|other)\b")


def _mentions(text, name):
    """Whole words only, so "rice" is not found in "licorice"; a plural s is allowed."""
    return re.search(rf"(?<![a-z0-9]){re.escape(name)}s?(?![a-z0-9])", text) is not None


def _named_in(text):
    """The ingredients a piece of text names, by brand or by ingredient."""
    found = {name for name in _INGREDIENTS if _mentions(text, name)}
    for label, contents in KNOWN_NAMES.items():
        if _mentions(text, label):
            found.update(contents)
    return found


def _typed(supply):
    parts = re.split(r"[,;+/&\n]", (supply.get("active_ingredients") or "").lower())
    return [part.strip() for part in parts if part.strip()]


def ingredients_of(supply):
    """What a medicine contains: recognised names on its label, plus what was typed on the item."""
    label = " ".join(str(supply.get(key) or "") for key in ("supply_name", "brand")).lower()
    found = _named_in(label)
    for part in _typed(supply):
        # "Paracetamol 500mg" and "acetaminophen" both count as paracetamol.
        found |= _named_in(part) or {part}
    return found


def allergy_match(allergy, supply):
    """Why this allergy matters for this medicine, or None."""
    name = " ".join(_FILLER.sub(" ", (allergy or "").lower()).split())
    if len(name) < 3:
        return None
    contents = ingredients_of(supply)
    allergic_to = _named_in(name)
    label = " ".join(str(supply.get(key) or "") for key in ("supply_name", "brand", "active_ingredients")).lower()
    singular = name[:-1] if name.endswith("s") else name
    if allergic_to & contents or _mentions(label, singular):
        return "contains it"
    for family, names in FAMILIES.items():
        allergic = allergic_to & set(names["members"]) or any(_mentions(name, called) for called in names["called"])
        if allergic and contents & set(names["members"]):
            return f"is in the same family ({family})"
    return None


def parse_time(value):
    try:
        return datetime.fromisoformat(str(value).strip()).replace(tzinfo=None)
    except ValueError:
        return None


def as_stored(value):
    """A time the way the database keeps it; anything unreadable is left as it is."""
    at = parse_time(value)
    return at.strftime("%Y-%m-%d %H:%M:%S") if at else value


def _min_hours(supply):
    hours = supply.get("min_hours")
    return DEFAULT_MIN_HOURS if hours is None else hours


def _apart(gap):
    minutes = int(gap.total_seconds() // 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours} h {minutes} min" if hours else f"{minutes} min"


def _supplies(ids):
    if not ids:
        return {}
    marks = ",".join("?" * len(ids))
    rows = getprocess(
        f"""SELECT supply_id, supply_name, brand, active_ingredients, min_hours
            FROM supplies WHERE supply_id IN ({marks})""",
        list(ids),
    )
    return {row["supply_id"]: row for row in rows}


def _earlier_doses(patient_id, visit_id, times):
    """Medicines from the patient's other visits, near enough in time to matter."""
    margin = timedelta(hours=MAX_MIN_HOURS)
    rows = getprocess(
        """
        SELECT m.visit_id, coalesce(m.given_at, v.visit_datetime) AS given_at,
               s.supply_id, s.supply_name, s.brand, s.active_ingredients, s.min_hours
        FROM medication_details m
        JOIN visit_logs v ON v.visit_id = m.visit_id
        JOIN supplies s ON s.supply_id = m.supply_id
        WHERE v.patient_id = ? AND v.visit_id != ?
          AND substr(coalesce(m.given_at, v.visit_datetime), 1, 10) BETWEEN ? AND ?
        """,
        [patient_id, visit_id or 0, (min(times) - margin).date().isoformat(), (max(times) + margin).date().isoformat()],
    )
    return [{**row, "at": at} for row in rows if (at := parse_time(row["given_at"]))]


def _repeat_warning(supply, at, other):
    """What to say about one other dose, or None when it does not matter."""
    same_item = supply["supply_id"] == other["supply_id"]
    shared = ingredients_of(supply) & ingredients_of(other)
    if not same_item and not shared:
        return None
    hours = max(_min_hours(supply), _min_hours(other))
    if hours == 0:
        return None  # set to 0 on the item: no limit, e.g. an antiseptic
    gap = abs(at - other["at"])
    too_soon = gap < timedelta(hours=hours)
    if not too_soon and gap > timedelta(hours=RECENT_HOURS):
        return None
    when = other["at"].strftime("%b %d, %H:%M").replace(" 0", " ")
    where = f" (visit {other['visit_id']})" if other.get("visit_id") else " (also in this visit)"
    what = other["supply_name"]
    if not same_item:
        what = f"{supply['supply_name']} and {what} both contain {' and '.join(sorted(shared))}. {what}"
    if too_soon:
        text = (f"{what} is recorded at {when}{where}, only {_apart(gap)} apart. "
                f"Doses should be at least {hours} hours apart.")
    else:
        text = f"{what} is also recorded at {when}{where}, {_apart(gap)} apart."
    return {"kind": "repeat", "level": "warning" if too_soon else "info", "message": text}


def check_medicines(patient_id, medications, default_time, visit_id=None):
    """Everything worth saying about these medicines for this patient, in the order given.
    A "warning" needs a reason before the medicine is saved; an "info" is only shown."""
    supplies = _supplies({med["supply_id"] for med in medications})
    fallback = parse_time(default_time) or clock.now()
    times = [parse_time(med.get("given_at")) or fallback for med in medications]
    if not medications:
        return []
    allergies = [row["allergy_name"] for row in getprocess(
        """SELECT a.allergy_name FROM patient_allergies pa JOIN allergies a ON a.allergy_id = pa.allergy_id
           WHERE pa.patient_id = ?""",
        [patient_id],
    )]
    earlier = _earlier_doses(patient_id, visit_id, times)
    found, this_visit = [], []
    for index, (med, at) in enumerate(zip(medications, times, strict=True)):
        supply = supplies.get(med["supply_id"])
        if not supply:
            continue
        for allergy in allergies:
            why = allergy_match(allergy, supply)
            if why:
                found.append({
                    "index": index, "kind": "allergy", "level": "warning",
                    "message": f"Allergy on record: {allergy}. {supply['supply_name']} {why}.",
                })
        for other in [*this_visit, *earlier]:
            warning = _repeat_warning(supply, at, other)
            if warning:
                found.append({"index": index, **warning})
        this_visit.append({**supply, "at": at})
    return found

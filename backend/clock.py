"""The clinic's own time, wherever the server runs.

Cloud servers usually run on UTC, eight hours behind a clinic in the Philippines, while the
browser sends the clinic's wall-clock time. Every "now" and "today" the server stores or
compares comes from here, so the two agree. Times are stored without a zone, as clinic time;
only audit_logs is kept in UTC.

HEALIX_UTC_OFFSET sets the clinic's offset, e.g. "+08:00" (the default).
"""

import os
import re
from datetime import datetime, timedelta, timezone


def parse_offset(text):
    match = re.fullmatch(r"([+-])(\d{2}):([0-5]\d)", text.strip())
    if not match or int(match[2]) > 14:
        raise RuntimeError(f'HEALIX_UTC_OFFSET must look like "+08:00", not "{text}"')
    offset = timedelta(hours=int(match[2]), minutes=int(match[3]))
    return -offset if match[1] == "-" else offset


OFFSET = parse_offset(os.environ.get("HEALIX_UTC_OFFSET") or "+08:00")


def from_utc(text):
    """A UTC time from the database, "2026-01-31 01:05:00", as clinic time. None stays None."""
    if not text:
        return None
    return (datetime.fromisoformat(text) + OFFSET).strftime("%Y-%m-%d %H:%M:%S")


def now():
    return (datetime.now(timezone.utc) + OFFSET).replace(tzinfo=None)


def today():
    return now().date()


def timestamp():
    """Now, the way the database stores it: "2026-01-31 09:05:00"."""
    return now().strftime("%Y-%m-%d %H:%M:%S")

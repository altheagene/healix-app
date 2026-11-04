"""Slows down password guessing. Failed logins are kept in the database, so a restart
does not wipe the count, and every server process sees the same one."""

import time

from db.connection import getprocess, postprocess

WINDOW_SECONDS = 15 * 60
MAX_FAILS_PER_ACCOUNT = 5   # one username from one address
MAX_FAILS_PER_ADDRESS = 20  # any usernames from one address


def ensure_throttle_table():
    postprocess(
        "CREATE TABLE IF NOT EXISTS login_failures (throttle_key TEXT NOT NULL, failed_at REAL NOT NULL)", []
    )
    postprocess("CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (throttle_key, failed_at)", [])


def _keys(username, ip):
    return (
        (f"account:{(username or '').strip().lower()}:{ip}", MAX_FAILS_PER_ACCOUNT),
        (f"address:{ip}", MAX_FAILS_PER_ADDRESS),
    )


def retry_after(username, ip):
    """Seconds until this login may be tried again, or 0 if it is allowed now."""
    now = time.time()
    wait = 0
    for key, limit in _keys(username, ip):
        rows = getprocess(
            "SELECT failed_at FROM login_failures WHERE throttle_key = ? AND failed_at > ? ORDER BY failed_at",
            [key, now - WINDOW_SECONDS],
        )
        if len(rows) >= limit:
            wait = max(wait, int(rows[0]["failed_at"] + WINDOW_SECONDS - now) + 1)
    return wait


def record_failure(username, ip):
    now = time.time()
    # Old failures no longer count; clear them out so the table stays small.
    postprocess("DELETE FROM login_failures WHERE failed_at <= ?", [now - WINDOW_SECONDS])
    for key, _ in _keys(username, ip):
        postprocess("INSERT INTO login_failures (throttle_key, failed_at) VALUES (?, ?)", [key, now])


def clear_account(username, ip):
    postprocess("DELETE FROM login_failures WHERE throttle_key = ?", [_keys(username, ip)[0][0]])

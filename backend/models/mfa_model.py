"""Two-step sign-in records: each person's authenticator secret and their recovery codes.

The secret is written only by the SQL here, never through the generic record helpers,
so no staff form or API body can set or read it.
"""

import hashlib
import secrets

from db.connection import getprocess, postprocess

RECOVERY_CODE_COUNT = 10


def ensure_mfa_table():
    postprocess(
        """CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
               staff_id INTEGER NOT NULL,
               code_hash TEXT NOT NULL,
               used_at TEXT
           )""",
        [],
    )


def mfa_record(staff_id):
    rows = getprocess(
        "SELECT totp_secret, totp_pending_secret, totp_enabled, totp_last_step FROM staff WHERE staff_id = ?",
        [staff_id],
    )
    return rows[0] if rows else None


def save_pending_secret(staff_id, secret):
    return postprocess("UPDATE staff SET totp_pending_secret = ? WHERE staff_id = ?", [secret, staff_id])


def turn_on(staff_id, secret, step):
    return postprocess(
        """UPDATE staff SET totp_secret = ?, totp_pending_secret = NULL, totp_enabled = 1, totp_last_step = ?
           WHERE staff_id = ?""",
        [secret, step, staff_id],
    )


def turn_off(staff_id):
    postprocess("DELETE FROM mfa_recovery_codes WHERE staff_id = ?", [staff_id])
    return postprocess(
        """UPDATE staff SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled = 0, totp_last_step = NULL
           WHERE staff_id = ?""",
        [staff_id],
    )


def record_used_step(staff_id, step):
    return postprocess("UPDATE staff SET totp_last_step = ? WHERE staff_id = ?", [step, staff_id])


def _hash_code(code):
    # Recovery codes are long and random, so a plain hash is enough; it's the lookup key.
    return hashlib.sha256(normalize_recovery_code(code).encode("ascii")).hexdigest()


def normalize_recovery_code(code):
    return "".join(ch for ch in str(code or "").lower() if ch.isalnum())


def new_recovery_codes(staff_id):
    """Replaces any old codes. Returns the new ones; only their hashes are kept."""
    codes = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw = secrets.token_hex(5)  # 40 bits each, shown as xxxxx-xxxxx
        codes.append(f"{raw[:5]}-{raw[5:]}")
    postprocess("DELETE FROM mfa_recovery_codes WHERE staff_id = ?", [staff_id])
    for code in codes:
        postprocess("INSERT INTO mfa_recovery_codes (staff_id, code_hash) VALUES (?, ?)", [staff_id, _hash_code(code)])
    return codes


def use_recovery_code(staff_id, code):
    """True, and the code is spent, if it is one of this person's unused codes."""
    if len(normalize_recovery_code(code)) != 10:
        return False
    return postprocess(
        """UPDATE mfa_recovery_codes SET used_at = datetime('now')
           WHERE rowid = (SELECT rowid FROM mfa_recovery_codes
                          WHERE staff_id = ? AND code_hash = ? AND used_at IS NULL LIMIT 1)""",
        [staff_id, _hash_code(code)],
    )


def recovery_codes_left(staff_id):
    rows = getprocess(
        "SELECT count(*) AS left FROM mfa_recovery_codes WHERE staff_id = ? AND used_at IS NULL", [staff_id]
    )
    return rows[0]["left"] if rows else 0

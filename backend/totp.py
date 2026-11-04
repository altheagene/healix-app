"""The 6-digit codes authenticator apps show (TOTP, RFC 6238): Google Authenticator,
Microsoft Authenticator, Authy, Bitwarden and the like all make these."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
import urllib.parse

STEP_SECONDS = 30
DIGITS = 6
# Accept the code before and after the current one, for phones whose clock is a little off.
DRIFT_STEPS = 1


def new_secret():
    """160 random bits, base32 encoded, the form authenticator apps expect."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def code_at(secret, step):
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    digest = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 10 ** DIGITS
    return f"{number:0{DIGITS}d}"


def matching_step(secret, code, last_used_step=None, now=None):
    """The time step this code belongs to, or None if it is wrong.

    A code from a step at or before last_used_step is refused, so a code someone saw
    over a shoulder cannot be used again once it has worked.
    """
    code = "".join(ch for ch in str(code or "") if ch.isdigit())
    if not secret or len(code) != DIGITS:
        return None
    current = int((now if now is not None else time.time()) // STEP_SECONDS)
    for step in range(current - DRIFT_STEPS, current + DRIFT_STEPS + 1):
        if last_used_step is not None and step <= last_used_step:
            continue
        if hmac.compare_digest(code_at(secret, step), code):
            return step
    return None


def setup_uri(secret, username, issuer="Healix"):
    """What the QR code holds: an authenticator app reads it to add the account."""
    label = urllib.parse.quote(f"{issuer}:{username}")
    query = urllib.parse.urlencode({"secret": secret, "issuer": issuer, "digits": DIGITS, "period": STEP_SECONDS})
    return f"otpauth://totp/{label}?{query}"

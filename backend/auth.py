"""Signed login tokens. The browser sends the token back on later requests."""

import os
import time

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

SECRET = os.environ.get("HEALIX_SECRET")
if not SECRET:
    raise RuntimeError("Set the HEALIX_SECRET environment variable before starting the server.")
# A token lasts IDLE_TIMEOUT from when it was signed. Each request with a token older
# than REFRESH_AFTER gets a freshly signed one back, so a session ends after IDLE_TIMEOUT
# without requests, and after MAX_SESSION however busy, counted from sign-in.
IDLE_TIMEOUT = 20 * 60
REFRESH_AFTER = 60
MAX_SESSION = 12 * 60 * 60
_serializer = URLSafeTimedSerializer(SECRET, salt="healix-login")


def create_token(staff_id, token_version, signed_in_at=None):
    # The role is not stored here. Each request reads it from the staff row, so a
    # role change applies at once, and a changed token_version ends the session.
    return _serializer.dumps({"staff_id": staff_id, "v": token_version, "t": signed_in_at or int(time.time())})


def read_token(token):
    """The token's claims and its age in seconds. Raises SignatureExpired or BadSignature."""
    claims, signed = _serializer.loads(token, max_age=IDLE_TIMEOUT, return_timestamp=True)
    age = time.time() - signed.timestamp()
    if time.time() - claims.get("t", signed.timestamp()) > MAX_SESSION:
        raise SignatureExpired("Signed in too long ago")
    return claims, age


__all__ = ["BadSignature", "SignatureExpired", "create_token", "read_token"]

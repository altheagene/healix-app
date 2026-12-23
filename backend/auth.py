"""Signed login tokens, kept in an HttpOnly cookie.

The browser holds the token in the healix_session cookie, which page scripts cannot
read, so a script injected into the page cannot steal a session. The cookie is
SameSite=Strict, and writes also need the X-Healix-CSRF header, so another site
cannot make the browser act for someone either (see app.py).
Scripts and tests may still send the token as "Authorization: Bearer <token>".
"""

import os
import time

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from school_lock import SCHOOL

SECRET = os.environ.get("HEALIX_SECRET")
if not SECRET:
    raise RuntimeError("Set the HEALIX_SECRET environment variable before starting the server.")
if SCHOOL:
    # So one school's sign-ins mean nothing at another, even if the secret was copied.
    SECRET = f"{SCHOOL}:{SECRET}"
# A token lasts IDLE_TIMEOUT from when it was signed. Each request with a token older
# than REFRESH_AFTER gets a freshly signed one back, so a session ends after IDLE_TIMEOUT
# without requests, and after MAX_SESSION however busy, counted from sign-in.
IDLE_TIMEOUT = 20 * 60
REFRESH_AFTER = 60
MAX_SESSION = 12 * 60 * 60
_serializer = URLSafeTimedSerializer(SECRET, salt="healix-login")

# The demo (demo_app.py) uses another name, so the two never overwrite each other.
SESSION_COOKIE = os.environ.get("HEALIX_SESSION_COOKIE", "healix_session")
# Browsers keep Secure cookies off plain http, except on localhost. Turn it off only for
# a test server on plain http that is not localhost.
COOKIE_SECURE = os.environ.get("HEALIX_COOKIE_SECURE", "1") != "0"


def set_session_cookie(response, token):
    response.set_cookie(
        SESSION_COOKIE, token, max_age=MAX_SESSION, path="/",
        httponly=True, secure=COOKIE_SECURE, samesite="Strict",
    )
    return response


def clear_session_cookie(response):
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, secure=COOKIE_SECURE, samesite="Strict")
    return response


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


__all__ = [
    "BadSignature", "SignatureExpired", "SESSION_COOKIE", "clear_session_cookie", "create_token", "read_token",
    "set_session_cookie",
]

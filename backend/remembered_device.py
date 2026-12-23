"""Remember this device: skips the 6-digit code, never the password, for 30 days.

After a right code, a browser that asks to be remembered gets a signed cookie for that one
person. It is tied to their password and authenticator as they are now, so changing the
password, or resetting two-step sign-in, forgets every device at once.
"""

import hashlib
import hmac

from itsdangerous import BadData, URLSafeTimedSerializer

from auth import COOKIE_SECURE, SECRET

DEVICE_COOKIE = "healix_device"
REMEMBER_SECONDS = 30 * 24 * 60 * 60
_serializer = URLSafeTimedSerializer(SECRET, salt="healix-device")


def _fingerprint(password_hash, totp_secret):
    message = f"{password_hash}|{totp_secret}".encode()
    return hmac.new(SECRET.encode(), message, hashlib.sha256).hexdigest()


def remember_device(response, staff_id, password_hash, totp_secret):
    token = _serializer.dumps({"staff_id": staff_id, "f": _fingerprint(password_hash, totp_secret)})
    response.set_cookie(
        DEVICE_COOKIE, token, max_age=REMEMBER_SECONDS, path="/",
        httponly=True, secure=COOKIE_SECURE, samesite="Strict",
    )
    return response


def is_remembered(cookie, staff_id, password_hash, totp_secret):
    """True if this browser finished two-step sign-in as this person in the last 30 days."""
    if not cookie or not totp_secret:
        return False
    try:
        claims = _serializer.loads(cookie, max_age=REMEMBER_SECONDS)
    except BadData:
        return False
    return claims.get("staff_id") == staff_id and hmac.compare_digest(
        str(claims.get("f")), _fingerprint(password_hash, totp_secret))

"""Staff password rules and storage, following NIST SP 800-63B-4 (2025).

- At least 15 characters, up to 128; any characters, including spaces and accents.
- Unicode is normalized (NFC) before checking or hashing, so the same password typed
  on another keyboard still matches.
- New passwords are screened against passwords leaked in real breaches (Have I Been
  Pwned) and against common words, keyboard runs and the username.
- Stored salted and hashed with scrypt. Plain text is only accepted long enough to
  upgrade old rows.
"""

import hashlib
import os
import unicodedata
import urllib.request

from werkzeug.security import check_password_hash, generate_password_hash

from db.connection import getprocess
from db.dbhelper import updaterecord


# NIST SP 800-63B (2025): at least 15 characters when a password is the only thing
# needed to sign in. Long phrases are easier to remember than short, mixed-up ones,
# so there are no "one capital, one symbol" rules and no forced changes every few months.
MIN_PASSWORD_LENGTH = 15
MAX_PASSWORD_LENGTH = 128

# Words a guesser tries first, alone or strung together ("passwordpassword", "welcome2026!").
COMMON_WORDS = {
    "password", "passw0rd", "pass", "qwerty", "asdf", "zxcv", "iloveyou", "love", "letmein",
    "welcome", "admin", "administrator", "root", "user", "login", "changeme", "secret",
    "default", "test", "guest", "master", "monkey", "dragon", "sunshine", "princess",
    "football", "baseball", "basketball", "superman", "batman", "trustno1", "abc", "hello",
    "god", "jesus", "angel", "baby", "lovely", "happy", "summer", "winter", "spring",
    "healix", "clinic", "nurse", "doctor", "school", "student", "teacher", "health",
    "medical", "medicine", "hospital", "staff", "office",
}

# Runs along the number row, the alphabet and the keyboard, forwards or backwards.
SEQUENCES = ("0123456789" * 15, "abcdefghijklmnopqrstuvwxyz" * 6, "qwertyuiopasdfghjklzxcvbnm" * 6)


# Have I Been Pwned's k-anonymity range API: only the first 5 characters of the
# password's SHA-1 hash leave the server, never the password or its full hash.
BREACH_API = "https://api.pwnedpasswords.com/range/"
BREACH_TIMEOUT_SECONDS = 3


def normalize(password):
    """NFC, so "ñ" typed as one character or as "n" plus a tilde is the same password."""
    return unicodedata.normalize("NFC", password) if password else password


def breach_count(password):
    """How many times this password appears in known breaches: 0 if none, None if unknown.

    Unknown means the check was off (HEALIX_BREACH_CHECK=0) or the service could not be
    reached; the other rules still apply then, so a network hiccup never blocks anyone.
    """
    if os.environ.get("HEALIX_BREACH_CHECK", "1") == "0" or not password:
        return None
    digest = hashlib.sha1(normalize(password).encode("utf-8")).hexdigest().upper()
    prefix, suffix = digest[:5], digest[5:]
    request = urllib.request.Request(
        BREACH_API + prefix,
        # Padding hides how many matches came back, so the reply size says nothing either.
        headers={"User-Agent": "Healix-school-clinic", "Add-Padding": "true"},
    )
    try:
        with urllib.request.urlopen(request, timeout=BREACH_TIMEOUT_SECONDS) as response:
            body = response.read().decode("utf-8")
    except (OSError, ValueError):
        return None
    for line in body.splitlines():
        candidate, _, count = line.strip().partition(":")
        if candidate == suffix:
            return int(count or 0)
    return 0


def password_problem(password, username=None, check_breaches=True):
    """Return why a new password is not acceptable, or None if it is fine."""
    password = normalize(password)
    if not password or len(password) < MIN_PASSWORD_LENGTH:
        return (f"Use at least {MIN_PASSWORD_LENGTH} characters. "
                "A short phrase is easy to remember, like four words with spaces.")
    if len(password) > MAX_PASSWORD_LENGTH:
        return f"Use at most {MAX_PASSWORD_LENGTH} characters."
    lowered = password.lower()
    name = str(username or "").strip().lower()
    if len(name) >= 3 and name in lowered:
        return "Leave your username out of your password."
    if len(set(lowered)) < 5 or _is_sequence(lowered) or _only_common_words(lowered):
        return "That password is too easy to guess. Try a phrase only you would think of."
    if check_breaches and breach_count(password):
        return ("That password has appeared in a data breach elsewhere, so attackers already "
                "try it. Choose one you have never used anywhere else.")
    return None


def _is_sequence(lowered):
    compact = lowered.replace(" ", "")
    return any(compact in run or compact[::-1] in run for run in SEQUENCES)


def _only_common_words(lowered):
    """True when, ignoring digits and symbols, the password is just common words."""
    letters = "".join(ch for ch in lowered if ch.isalpha())
    if not letters:
        return False
    # can_end[i]: letters[:i] splits into common words.
    can_end = [True] + [False] * len(letters)
    for i in range(1, len(letters) + 1):
        can_end[i] = any(can_end[j] and letters[j:i] in COMMON_WORDS for j in range(max(0, i - 13), i))
    return can_end[-1]


def hash_password(password):
    return generate_password_hash(normalize(password))


def password_matches(stored, password):
    if not stored or not password:
        return False
    if _is_hashed(stored):
        if check_password_hash(stored, normalize(password)):
            return True
        # Hashed before passwords were normalized; only differs for some accented text.
        return normalize(password) != password and check_password_hash(stored, password)
    return stored == password


def _is_hashed(stored):
    return stored.startswith(("pbkdf2:", "scrypt:"))


def upgrade_plaintext_passwords():
    rows = getprocess("SELECT staff_id, password FROM staff", [])
    for row in rows:
        stored = row.get("password") or ""
        if stored and not _is_hashed(stored):
            updaterecord(
                "staff",
                staff_id=row["staff_id"],
                password=hash_password(stored),
            )

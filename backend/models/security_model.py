"""Signs of an attack on sign-in, from the audit log, for the admin dashboard.

Every failed password, lockout and wrong two-step code is already written to audit_logs
(models/audit_model.py). This sums up the last day so admins hear about it: someone
guessing passwords for one account, many addresses trying at once, or a correct
password followed by wrong codes (the password has probably leaked).
"""

from datetime import datetime, timedelta, timezone

from db.dbhelper import getprocess

FAILED = ("login_failed", "login_code_failed")
LOCKOUTS = ("login_throttled", "login_code_throttled")
WATCHED = FAILED + LOCKOUTS

# When the summary turns into an alert.
FAILS_ON_ONE_ACCOUNT = 10
ADDRESSES_FAILING = 5


def security_summary(hours=24):
    since = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")
    marks = ", ".join("?" * len(WATCHED))
    rows = getprocess(
        f"""SELECT action, coalesce(nullif(lower(username), ''), '(unknown)') AS account, ip_address
            FROM audit_logs WHERE created_at >= ? AND action IN ({marks})""",
        [since, *WATCHED],
    )

    counts = {action: 0 for action in WATCHED}
    accounts, addresses = {}, {}
    for row in rows:
        counts[row["action"]] += 1
        account = accounts.setdefault(row["account"], {"account": row["account"], "failures": 0, "lockouts": 0})
        account["lockouts" if row["action"] in LOCKOUTS else "failures"] += 1
        if row["ip_address"]:
            addresses[row["ip_address"]] = addresses.get(row["ip_address"], 0) + 1

    alerts = []
    lockouts = counts["login_throttled"] + counts["login_code_throttled"]
    if lockouts:
        alerts.append(f"{lockouts} sign-in lockout{'s' if lockouts != 1 else ''} after repeated wrong attempts.")
    for account in accounts.values():
        if account["failures"] >= FAILS_ON_ONE_ACCOUNT:
            alerts.append(f"{account['failures']} failed sign-ins on the account \"{account['account']}\".")
    if counts["login_code_failed"]:
        alerts.append(
            f"{counts['login_code_failed']} wrong two-step code{'s' if counts['login_code_failed'] != 1 else ''}: "
            "someone had the right password. Ask that person to change it."
        )
    if len(addresses) >= ADDRESSES_FAILING:
        alerts.append(f"Failed sign-ins came from {len(addresses)} different addresses.")

    top_accounts = sorted(accounts.values(), key=lambda a: (a["failures"] + a["lockouts"]), reverse=True)[:5]
    top_addresses = sorted(addresses.items(), key=lambda item: item[1], reverse=True)[:5]
    return {
        "hours": hours,
        "failed_sign_ins": counts["login_failed"],
        "wrong_codes": counts["login_code_failed"],
        "lockouts": lockouts,
        "accounts": top_accounts,
        "addresses": [{"ip_address": ip, "attempts": n} for ip, n in top_addresses],
        "alerts": alerts,
    }

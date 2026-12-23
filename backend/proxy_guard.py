"""Only the Healix web app may call the API, by way of its /api proxy (app/routes/api.ts).

With HEALIX_PROXY_SECRET set (production), every request must carry that secret in
X-Healix-Proxy, which only the proxy knows. Requests straight to the API's own address
are refused, so nobody can go around the app, and the address the proxy reports in
X-Healix-Client-IP can be trusted for the login throttle and the audit log.
Without the secret (development, tests) the API answers anyone, as before.
"""

import hmac
import ipaddress
import os

from flask import jsonify, request

PROXY_SECRET = os.environ.get("HEALIX_PROXY_SECRET", "")


def check_proxy():
    if not PROXY_SECRET:
        return None
    sent = request.headers.get("X-Healix-Proxy", "")
    if not hmac.compare_digest(sent.encode(), PROXY_SECRET.encode()):
        return jsonify({"error": "Use the Healix app."}), 403
    client = request.headers.get("X-Healix-Client-IP", "").strip()
    try:
        ipaddress.ip_address(client)
    except ValueError:
        return None
    request.environ["REMOTE_ADDR"] = client
    request.remote_addr = client  # read once when the request object was made
    return None

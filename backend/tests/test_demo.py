"""The public demo (demo_app.py). It runs as a server of its own, so these start one and talk
to it over HTTP, with settings for a clinic database that must never be used."""

import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

import pytest

from conftest import BACKEND

SERVER = """
import sys
import demo_app
from waitress import serve
demo_app.STARTS_PER_ADDRESS = (int(sys.argv[2]), 3600)
serve(demo_app.app, host="127.0.0.1", port=int(sys.argv[1]))
"""


class Visitor:
    """A browser: keeps its cookies."""

    def __init__(self, url):
        self.url, self.cookies = url, {}

    def call(self, path, body=None, **headers):
        headers = {"Cookie": "; ".join(f"{k}={v}" for k, v in self.cookies.items()), "X-Healix-CSRF": "1", **headers}
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.url + path, data, {"Content-Type": "application/json", **headers})
        try:
            response = urllib.request.urlopen(request, timeout=20)
        except urllib.error.HTTPError as error:
            response = error
        for cookie in response.headers.get_all("Set-Cookie") or []:
            name, value = cookie.split(";")[0].split("=", 1)
            self.cookies[name] = value
        return response.status, json.loads(response.read())

    def start(self, role="nurse"):
        status, answer = self.call("/demo/start", {"role": role})
        assert status == 200, answer
        return self


def _serve(starts):
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    # .invalid never resolves, so the server could not even start if it used these.
    env = {**os.environ, "MYSQL_HOST": "clinic.invalid", "MYSQL_USER": "clinic", "MYSQL_PASSWORD": "x",
           "HEALIX_DB": "/nowhere/clinic.db", "HEALIX_SECRET": "the-clinics-own-secret"}
    server = subprocess.Popen([sys.executable, "-c", SERVER, str(port), str(starts)], cwd=BACKEND, env=env,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(150):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=1).close()
            break
        except OSError:
            assert server.poll() is None, "the demo server stopped while starting"
            time.sleep(0.2)
    return server, f"http://127.0.0.1:{port}"


@pytest.fixture(scope="module")
def demo():
    server, url = _serve(starts=1000)
    yield url
    server.terminate()
    server.wait(10)


def test_a_demo_is_a_working_clinic(demo):
    visitor = Visitor(demo).start()
    assert [row["last_name"] for row in visitor.call("/clinicnow")[1]] == ["Manalo", "Bautista"]
    assert [row["last_name"] for row in visitor.call("/clinicqueue")[1]] == ["Santos", "Torres"]
    assert visitor.call("/checkin?student_id=2026-0101")[0] == 200
    # The things the demo page says to try.
    now = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + 8 * 3600))
    for patient_id, supply_id in ((1, 3), (4, 1)):
        status, answer = visitor.call("/checkmedicines", {
            "patient_id": patient_id, "visit_datetime": now, "medications": [{"supply_id": supply_id, "quantity": 1, "given_at": now}]})
        assert status == 200 and "warning" in json.dumps(answer).lower(), answer
        assert "enicillin" in json.dumps(answer) or "aracetamol" in json.dumps(answer), answer


def test_no_stock_is_below_zero(demo):
    supplies = Visitor(demo).start().call("/getallsupplies")[1]
    assert len(supplies) == 11 and all(row["total_stock"] > 0 for row in supplies)


def test_visitors_never_see_each_other(demo):
    one, two = Visitor(demo).start(), Visitor(demo).start()
    assert one.call("/addnewallergy", {"allergy_name": "Only in demo one"})[0] == 200
    assert "Only in demo one" in json.dumps(one.call("/getallergies")[1])
    assert "Only in demo one" not in json.dumps(two.call("/getallergies")[1])


def test_changing_role_changes_what_is_allowed(demo):
    visitor = Visitor(demo).start("staff")
    assert visitor.call("/getauditlogs")[0] == 403
    assert visitor.call("/demo/role", {"role": "admin"})[0] == 200
    assert visitor.call("/me")[1]["category_name"] == "Admin"
    assert visitor.call("/getauditlogs")[0] == 200
    assert visitor.call("/demo/role", {"role": "owner"})[0] == 400


def test_leaving_erases_the_demo(demo):
    visitor = Visitor(demo).start()
    kept = dict(visitor.cookies)
    assert visitor.call("/signout", {})[0] == 200
    visitor.cookies = kept
    assert visitor.call("/me")[0] == 401


def test_account_pages_and_real_sign_in_are_off(demo):
    visitor = Visitor(demo).start()
    for path in ("/validateuser", "/resetpassword", "/mfa/setup"):
        assert visitor.call(path, {})[0] == 403


def test_nothing_opens_without_a_demo(demo):
    visitor = Visitor(demo)
    for cookie in ("", "0" * 32, "../template", "template"):
        visitor.cookies = {"healix_demo": cookie}
        assert visitor.call("/getallpatients")[0] == 401
    # Another site cannot start one in someone's browser.
    assert visitor.call("/demo/start", {"role": "nurse"}, **{"X-Healix-CSRF": "0"})[0] == 403


def test_a_demo_session_means_nothing_to_the_clinic(demo, client):
    token = Visitor(demo).start("admin").cookies["healix_demo_session"]
    assert client.get("/getallpatients", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_one_address_cannot_start_demos_forever():
    server, url = _serve(starts=2)
    try:
        assert [Visitor(url).call("/demo/start", {"role": "nurse"})[0] for _ in range(3)] == [200, 200, 429]
    finally:
        server.terminate()
        server.wait(10)

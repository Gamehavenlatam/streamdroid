"""Windows smoke test using the same wire format as MainActivity, with no real input."""
import hashlib
import base64
import json
from pathlib import Path
import re
import socket
import ssl
import subprocess
import sys
import tempfile
import os
import time
import urllib.request
import urllib.error

url = "http://127.0.0.1:49355"
headers = {"Origin": url, "Content-Type": "application/json"}
binary = Path(sys.argv[1]).resolve()


def api(path, body=None, status=200):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url + "/api/" + path, data, headers)
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            assert response.status == status
            return json.load(response)
    except urllib.error.HTTPError as err:
        assert err.code == status, err


def send(conn, **msg):
    conn.sendall(json.dumps(msg).encode() + b"\n")


def receive(stream, kind):
    while True:
        line = stream.readline()
        assert line, "connection closed"
        msg = json.loads(line)
        if msg["type"] != "stats":
            assert msg["type"] == kind, msg["type"]
            return msg


def exercise():
    for _ in range(60):
        try:
            html = urllib.request.urlopen(url, timeout=1).read().decode()
            break
        except OSError:
            time.sleep(.15)
    else:
        raise RuntimeError("no desktop listener")
    api("editor", status=403)
    headers["X-StreamDroid"] = re.search('name="session" content="([^"]+)"', html)[1]
    assert api("editor")["dry"]
    headers["Origin"] = "https://example.org"
    api("control", {"op": "arm"}, status=403)
    headers["Origin"] = url
    api("control", {"op": "arm"})
    # Disposable test identity. Compare the server certificate and the PC's code
    # before approving, then require that same leaf on reconnect.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE

    def connect():
        return context.wrap_socket(socket.create_connection(("127.0.0.1", 49356), timeout=6))

    with connect() as conn, conn.makefile("rb") as stream:
        cert = conn.getpeercert(True)
        send(conn, type="pair")
        nonce = receive(stream, "compare")["nonce"]
        code = hashlib.sha256((hashlib.sha256(cert).hexdigest()+":"+nonce).encode()).hexdigest()[:8]
        req = api("status")["pending"]
        assert req["code"] == code.upper()
        api("control", {"op": "approve", "id": req["id"]})
        token = receive(stream, "paired")["token"]
        initial = receive(stream, "deck")
        assert '"action"' not in json.dumps(initial)
        pages = initial["deck"]["pages"]
        assert [p["name"] for p in pages] == ["New 1", "New 2", "New 3"]
        assert [len(p["items"]) for p in pages] == [31, 0, 0]
        assert api("default") == api("editor")["deck"]
        send(conn, type="screen", width=1920, height=1080)
        data = api("editor")
        raw = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==")
        req = urllib.request.Request(url+"/api/media", raw,
                                     {**headers, "Content-Type":"image/gif"})
        with urllib.request.urlopen(req, timeout=5) as response:
            asset = json.load(response)["id"]
        assert asset == hashlib.sha256(raw).hexdigest()+".gif"

        def fetch_media(secret, allowed):
            with connect() as media, media.makefile("rb") as content:
                assert cert == media.getpeercert(True)
                send(media, type="media", token=secret, name=asset)
                if allowed:
                    assert int.from_bytes(content.read(4),"big")==len(raw)
                    assert content.read(len(raw))==raw
                else:
                    assert not content.read(1)

        fetch_media(token, False)  # An upload is private until it is in the saved deck.
        widget = next(t for t in data["deck"]["pages"][0]["items"] if t["kind"]=="photo")
        widget["image"]="asset:"+asset
        widget["fit"]="contain"
        data["deck"]["pages"][0]["items"][0]["w"] = 177
        api("save", data)
        update = receive(stream, "deck")
        assert update["deck"]["pages"][0]["items"][0]["w"] == 177
        fetch_media("wrong", False)
        fetch_media(token, True)
        api("save", data, status=400)
        tile = next(t for t in update["deck"]["pages"][0]["items"] if t["kind"] == "button")
        for rev, accepted in [(initial["rev"], False), (update["rev"], True)]:
            send(conn, type="press", rev=rev, id=tile["id"], key="")
            assert receive(stream, "ack")["ok"] == accepted
        assert api("status")["aspect"] == 1777
    with connect() as conn, conn.makefile("rb") as stream:
        assert cert == conn.getpeercert(True)
        send(conn, type="login", token=token)
        receive(stream, "deck")
        api("control", {"op": "revoke"})
        fetch_media(token, False)
    with connect() as conn, conn.makefile("rb") as stream:
        assert cert == conn.getpeercert(True)
        send(conn, type="login", token=token)
        receive(stream, "revoked")
    print("PASS editor access, pairing, live save, media authorization and bytes, stale revision, action, reconnect and revoke")


if __name__ == "__main__":
    for port in (49355, 49356):
        with socket.socket() as check:
            check.bind(("127.0.0.1", port))
    with tempfile.TemporaryDirectory() as folder:
        proc = subprocess.Popen([binary, "--test-instance", "--dry-run", "--background", "--no-tray"],
                                env={**os.environ, "STREAMDROID_DATA": folder})
        try:
            exercise()
        finally:
            proc.terminate()
            proc.wait(timeout=10)

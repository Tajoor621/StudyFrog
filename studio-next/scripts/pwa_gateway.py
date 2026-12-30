"""Narrow, authenticated bridge from the public Study Frog PWA to local Studio.

Bind to loopback; expose only with private Tailscale Serve, never Funnel.
No model, credentials, prompts, or outputs are logged or cached here.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.client import HTTPConnection
import argparse
import hmac
import json
from pathlib import Path
import re
import shutil
import tempfile

ORIGIN = "https://tajoor621.github.io"
HOST_PATTERN = r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9-]+\.ts\.net"
ROUTES = {"/studio/status": "/api/studio/status", "/studio/jobs": "/api/studio/jobs"}
MAX_BODY = 11_200_000
MAX_RESULT = 128_000_000


def validate_host(host):
    if not re.fullmatch(HOST_PATTERN, host):
        raise ValueError("Use the exact private Tailscale hostname, without https:// or a path.")
    return host


class Gateway(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def permitted(self):
        return (self.headers.get("Origin") == ORIGIN and self.path in ROUTES and
                self.headers.get("Host", "").lower() in {self.server.private_host, self.server.private_host + ":443",
                                                           "127.0.0.1:8767", "localhost:8767"})

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Vary", "Origin")
        if self.permitted():
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
        super().end_headers()

    def reply(self, code, message):
        body = json.dumps({"error": message}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        requested = {part.strip().lower() for part in self.headers.get("Access-Control-Request-Headers", "").split(",") if part.strip()}
        if not self.permitted() or self.headers.get("Access-Control-Request-Method") != "POST" or not requested <= {"authorization", "content-type"}:
            return self.reply(403, "Origin or request not allowed.")
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        if self.headers.get("Access-Control-Request-Private-Network") == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "300")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        if not self.permitted():
            return self.reply(403, "Origin or route not allowed.")
        if not hmac.compare_digest(self.headers.get("Authorization", "").encode(), ("Bearer " + self.server.token).encode()):
            return self.reply(401, "Pairing code incorrect. Recheck the code on your computer.")
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            return self.reply(415, "Expected a bounded JSON request.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 2 <= length <= MAX_BODY:
                return self.reply(413, "Request too large or empty.")
            self.connection.settimeout(60)
            body = self.rfile.read(length)
            if len(body) != length or not isinstance(json.loads(body), dict):
                return self.reply(400, "Invalid JSON request.")
        except (ValueError, OSError):
            return self.reply(400, "Invalid JSON request.")
        conn = HTTPConnection("127.0.0.1", self.server.studio_port, timeout=1810)
        started = False
        try:
            conn.request("POST", ROUTES[self.path], body=body, headers={
                "Content-Type": "application/json", "Origin": f"http://127.0.0.1:{self.server.studio_port}",
                "X-StudyForge-Studio": "1"})
            result = conn.getresponse()
            content_type = result.headers.get_content_type()
            if not (200 <= result.status < 300 or 400 <= result.status < 600) or content_type not in {"application/json", "image/png", "video/mp4"}:
                return self.reply(502, "Local Studio returned an unexpected response.")
            # Spool bounded output instead of holding large images/videos in memory.
            maximum = 1_000_000 if content_type == "application/json" else MAX_RESULT
            with tempfile.SpooledTemporaryFile(max_size=4_000_000) as data:
                size = 0
                while block := result.read(65536):
                    size += len(block)
                    if size > maximum:
                        return self.reply(502, "Local Studio output exceeded the size limit.")
                    data.write(block)
                if not size:
                    return self.reply(502, "Local Studio returned no output.")
                data.seek(0)
                started = True
                self.send_response(result.status)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(size))
                self.end_headers()
                shutil.copyfileobj(data, self.wfile, length=65536)
        except (OSError, ValueError, TimeoutError):
            if not started:
                self.reply(502, "Local Studio unavailable. Start the local engines and try again.")
        finally:
            conn.close()


def make_server(host, token, port=8767, studio_port=3000):
    validate_host(host)
    if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", token):
        raise ValueError("Use a random pairing code generated by local-studio.py.")
    server = ThreadingHTTPServer(("127.0.0.1", port), Gateway)
    server.private_host = host
    server.token = token
    server.studio_port = studio_port
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True)
    parser.add_argument("--token-file", type=Path, required=True)
    args = parser.parse_args()
    with make_server(args.host, args.token_file.read_text().strip()) as server:
        print("Private PWA gateway listening at 127.0.0.1:8767", flush=True)
        server.serve_forever()

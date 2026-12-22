#!/usr/bin/env python3
"""Local dashboard server. SSH tunnel supplies remote feed; capture.py posts Vast screenshot."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen
import os

HERE = Path(__file__).resolve().parent
REMOTE = os.environ.get("STORMEYE_TUNNEL_URL", "http://127.0.0.1:18765")

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw): super().__init__(*a, directory=str(HERE), **kw)
    def do_GET(self):
        if self.path.startswith("/tunnel/"):
            path = self.path[len("/tunnel"):]
            try:
                with urlopen(REMOTE + path, timeout=4) as r: body, typ = r.read(), r.headers.get("Content-Type", "application/json")
                self.send_response(200); self.send_header("Content-Type", typ); self.end_headers(); self.wfile.write(body)
            except Exception as e:
                self.send_error(502, str(e))
            return
        return super().do_GET()
    def do_POST(self):
        if self.path != "/vast-snapshot": self.send_error(404); return
        n = int(self.headers.get("Content-Length", "0")); data = self.rfile.read(n)
        (HERE / "vast-latest.jpg").write_bytes(data)
        self.send_response(204); self.end_headers()

if __name__ == "__main__":
    ThreadingHTTPServer((os.getenv("DASHBOARD_HOST", "127.0.0.1"), int(os.getenv("DASHBOARD_PORT", "8766"))), Handler).serve_forever()

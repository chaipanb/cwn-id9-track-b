#!/usr/bin/env python3
"""Tiny OpenAI-compatible server used only by `SMOKE=1 ai/run_gpu.sh`."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json, math, os, time

PORT = int(os.environ.get("SMOKE_PORT", "8001"))
LABEL = os.environ.get("SMOKE_LABEL", "damaged")
TEXT = json.dumps({"label": LABEL, "summary_th": "ภาพจำลองผ่าน smoke"}, ensure_ascii=False)
LP = math.log(0.91)

class Handler(BaseHTTPRequestHandler):
    def send_json(self, value, status=200):
        data = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        if self.path == "/health": self.send_json({"status": "ok"})
        else: self.send_json({"data": [{"id": "Qwen/Qwen3-VL-2B-Instruct"}, {"id": "trained"}]})
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0")) or 0) or b"{}")
        time.sleep(0.035)
        lp = [{"token": '{"label": "', "logprob": 0.0}, {"token": LABEL, "logprob": LP},
              {"token": '", "summary_th": "', "logprob": 0.0}, {"token": "ภาพจำลองผ่าน smoke", "logprob": 0.0}, {"token": '"}', "logprob": 0.0}]
        if body.get("stream"):
            self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Cache-Control", "no-cache"); self.end_headers()
            chunks = [{"choices": [{"index": 0, "delta": {"role": "assistant", "content": ""}}]}]
            chunks += [{"choices": [{"index": 0, "delta": {"content": t}}]} for t in ("{", '"label": "', LABEL, '", "summary_th": "ภาพจำลองผ่าน smoke"}')]
            chunks += [{"choices": [], "usage": {"completion_tokens": 8}}]
            for chunk in chunks:
                self.wfile.write(("data: " + json.dumps(chunk, ensure_ascii=False) + "\n\n").encode()); self.wfile.flush()
            self.wfile.write(b"data: [DONE]\n\n"); self.wfile.flush()
        else:
            self.send_json({"id": "chatcmpl-smoke", "choices": [{"index": 0, "message": {"role": "assistant", "content": TEXT},
                            "logprobs": {"content": lp}, "finish_reason": "stop"}], "usage": {"completion_tokens": 8}})
    def log_message(self, *_): pass

ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

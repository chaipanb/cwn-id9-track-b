#!/usr/bin/env python3
"""Read-only status feed to run on rented host and expose only through an SSH tunnel."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import csv, json, os, subprocess

ROOT = Path(os.environ.get("STORMEYE_ROOT", str(Path.home() / "hw")))
RESULTS = ROOT / "results"
def rows(path):
    try:
        with path.open(encoding="utf-8", newline="") as f: return list(csv.DictReader(f))[-500:]
    except OSError: return []
def jsonl(path):
    try:
        with path.open(encoding="utf-8") as f: return [json.loads(x) for x in f if x.strip()]
    except OSError: return []
def gpu_data():
    q = subprocess.run(["nvidia-smi", "--query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=4, check=True)
    out=[]
    for line in q.stdout.splitlines():
        a=[x.strip() for x in line.split(",")]; out.append(dict(index=a[0], name=a[1], util=int(float(a[2])), memory_used=int(float(a[3])), memory_total=int(float(a[4])), temperature=a[5], power=a[6]))
    return out
def status():
    base=jsonl(RESULTS/"quality/baseline_predictions.jsonl"); trained=jsonl(RESULTS/"quality/predictions.jsonl")
    def count(a):
        return dict(done=len(a), errors=sum(bool(x.get("error")) or int(x.get("status",0))!=200 for x in a), upstreams={k:sum(x.get("x_upstream")==k for x in a) for k in sorted({x.get("x_upstream") for x in a if x.get("x_upstream")})})
    b,t=count(base),count(trained); total=0
    try: total=sum(1 for _ in open(ROOT/"hidden_eval/manifest.csv", encoding="utf-8"))-1
    except OSError: pass
    return {"nonce":"yxyyt5ohpmon", "phase":(ROOT/"PHASE").read_text().strip() if (ROOT/"PHASE").exists() else "--", "commit":os.getenv("EVIDENCE_COMMIT","--"), "gpus":gpu_data(), "train":rows(RESULTS/"train/train-log.csv"), "val":rows(RESULTS/"train/val-log.csv"), "eval":dict(total=total, baseline_done=b["done"], baseline_errors=b["errors"], baseline_upstreams=b["upstreams"], trained_done=t["done"], trained_errors=t["errors"], trained_upstreams=t["upstreams"])}
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path!="/api/status": self.send_error(404); return
        try: body=json.dumps(status()).encode(); self.send_response(200); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
        except Exception as e: self.send_error(503,str(e))
if __name__=="__main__": ThreadingHTTPServer(("127.0.0.1",8765),H).serve_forever()

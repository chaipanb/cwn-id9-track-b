#!/usr/bin/env python3
"""Deterministic local OpenAI compatible API used only by docker-compose mock mode."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote
import json, math, os, re, time

PORT = int(os.environ.get('MOCK_PORT', '8001'))
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        data = b'{"data":[{"id":"stormeye"}]}'
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0')) or 0) or b'{}')
        name = unquote(self.headers.get('X-Item-Filename', ''))
        attempt = int(self.headers.get('X-Item-Attempt', '1'))
        if 'poison' in name or ('fail2' in name and attempt <= 2):
            self.send_response(500); self.end_headers(); self.wfile.write(b'{"error":"intentional mock failure"}'); return
        time.sleep(int(os.environ.get('MOCK_DELAY_MS', '200')) / 1000)
        match = re.search(r'p(\d{1,3})(?!\d)', name.rsplit('.', 1)[0], re.I)
        p = min(int(match.group(1)), 100) if match else 10
        label = 'damaged' if p >= 50 else 'undamaged'
        confidence = p if label == 'damaged' else 100-p
        lp = 0 if confidence >= 100 else math.log((confidence + .5) / 100)
        content = json.dumps({'label': label, 'summary_th': f'สรุปจำลอง p{p}'}, ensure_ascii=False)
        result = {'id':'chatcmpl-mock','choices':[{'index':0,'message':{'role':'assistant','content':content},'logprobs':{'content':[{'token':'"label": "','logprob':0},{'token':label,'logprob':lp},{'token':'", "summary_th": "','logprob':0},{'token':f'สรุปจำลอง p{p}','logprob':0},{'token':'"','logprob':0}]},'finish_reason':'stop'}],'usage':{'prompt_tokens':1,'completion_tokens':1,'total_tokens':2}}
        data = json.dumps(result, ensure_ascii=False).encode()
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
    def log_message(self, fmt, *args): print(f'{self.server.server_port} {fmt % args}', flush=True)
ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()

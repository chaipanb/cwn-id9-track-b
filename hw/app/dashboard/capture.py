#!/usr/bin/env python3
"""Capture the 1280x720 local dashboard every 20 s and immediately scp frames to the renter."""
import argparse, asyncio, os, subprocess, time
from pathlib import Path
from urllib.request import Request, urlopen
from playwright.async_api import async_playwright

async def run(a):
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await browser.new_context(storage_state=a.storage_state, viewport={"width":1280,"height":720}, device_scale_factor=1)
        vast=await context.new_page(); await vast.goto("https://cloud.vast.ai/instances/",wait_until="domcontentloaded",timeout=60000); await vast.wait_for_timeout(3500)
        # Blur likely account, balance, email and token values in the authenticated Vast UI.
        await vast.evaluate("""() => { for (const e of document.querySelectorAll('body *')) { if (e.children.length) continue; const t=(e.innerText||e.value||'').trim(); if (t && t.length<180 && (/@/.test(t)||/\\$\\s?\\d|balance|api.?key|token/i.test(t))) e.style.filter='blur(9px)'; } }""")
        dash=await context.new_page(); await dash.set_viewport_size({"width":1280,"height":720}); await dash.goto(a.url,wait_until="domcontentloaded");
        subprocess.run([a.ssh, a.ssh_target, "mkdir -p ~/evidence/evidence/live/timelapse/frames"],check=True,timeout=30)
        frame_dir=Path(a.out_dir); frame_dir.mkdir(parents=True,exist_ok=True); index=1; start=time.monotonic()
        while a.duration<=0 or time.monotonic()-start<a.duration:
            await vast.reload(wait_until="domcontentloaded",timeout=60000); await vast.wait_for_timeout(1200)
            shot=await vast.screenshot(type="jpeg",quality=70,full_page=False)
            req=Request(a.url.rstrip("/")+"/vast-snapshot",data=shot,headers={"Content-Type":"image/jpeg"},method="POST")
            with urlopen(req,timeout=10): pass
            await dash.wait_for_timeout(1800)
            data=await dash.screenshot(type="jpeg",quality=70,full_page=False)
            quality=60
            while len(data)>150*1024 and quality>=25:
                data=await dash.screenshot(type="jpeg",quality=quality,full_page=False); quality-=10
            if len(data)>150*1024: raise RuntimeError(f"dashboard frame exceeds 150 KB ({len(data)} bytes)")
            local=frame_dir/f"{a.phase}_{index:04d}.jpg"; local.write_bytes(data)
            remote=f"{a.ssh_target}:~/evidence/evidence/live/timelapse/frames/{local.name}"
            subprocess.run([a.scp, str(local), remote],check=True,timeout=45)
            print(f"captured {local.name}: {len(data)} bytes; copied to renter",flush=True); index+=1
            await asyncio.sleep(max(0,20-(time.monotonic()%20)))
        await browser.close()

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--phase",choices=["train","eval"],required=True); ap.add_argument("--url",default="http://127.0.0.1:8766/"); ap.add_argument("--storage-state",default=os.getenv("VAST_STORAGE_STATE","storage-state.json")); ap.add_argument("--ssh-target",required=True,help="user@rented-host (SSH config alias also works)"); ap.add_argument("--ssh",default="ssh"); ap.add_argument("--scp",default="scp"); ap.add_argument("--out-dir",default="dashboard-frames"); ap.add_argument("--duration",type=int,default=0,help="seconds; 0 runs until Ctrl-C"); a=p.parse_args(); asyncio.run(run(a))
if __name__=="__main__": main()

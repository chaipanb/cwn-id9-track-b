#!/usr/bin/env python3
"""Run the required c3 90-second failover probe and append protocol rows."""
import argparse, asyncio, json, math, os, sys, time
from pathlib import Path
import loadgen

async def run(a):
    out=Path(a.out).resolve().parent; raw=out/"loadgen_raw.jsonl"
    summary=loadgen.write_summary(out); cap=int(summary.get("c3",{}).get("capacity",0)); n=max(1,math.floor(cap*.5))
    order,urls=loadgen.load_items(Path(a.hidden_dir),Path(a.manifest) if a.manifest else Path(a.hidden_dir)/"manifest.csv",loadgen.NONCE,loadgen.default_image_size())
    prompt=loadgen.load_prompt(Path(a.prompt)); key=loadgen.read_api_key(Path(a.api_key_file) if a.api_key_file else None)
    headers={"Content-Type":"application/json","Authorization":f"Bearer {key}"}; base=os.environ.get("STORMEYE_BASE_URL","http://127.0.0.1:8080").rstrip("/"); url=base+"/v1/chat/completions"
    async with loadgen.make_session(n) as session:
        model=await loadgen.resolve_model(session,base,headers,a.model)
        bodies={i:json.dumps(loadgen.build_body(model,prompt,urls[i],stream=True,logprobs=True),ensure_ascii=False).encode() for i in order}
        scale = 0.05 if os.environ.get("SMOKE") == "1" else 1.0
        t0=loadgen.now_ms(); stop=t0+int(30000*scale); end=t0+int(90000*scale); rows=[]
        def append(row):
            with raw.open("a",encoding="utf-8") as f: f.write(json.dumps(row,ensure_ascii=False)+"\n"); f.flush()
            rows.append(row)
        async def stop_gpu():
            await asyncio.sleep(max(0,(stop-loadgen.now_ms())/1000)); subprocess_run([a.cluster,"kill-gpu1"])
        import subprocess
        stop_task=asyncio.create_task(stop_gpu())
        await loadgen.closed_loop(session=session,url=url,headers=headers,bodies=bodies,order=order,config="failover",n=n,run=1,level_start_ms=t0,stop_start_ms=end,on_row=append,timeout_s=10 if scale < 1 else 60)
        await stop_task
    # Rule: GPU 1 stays down until the 90 s window is over; only then bring port 8002 back (NGINX is never restarted).
    await asyncio.sleep(max(0,(end-loadgen.now_ms())/1000))
    restart=loadgen.now_ms()
    if scale == 1.0: subprocess_run([a.cluster,"restart-gpu1"])
    timeline={"tag":loadgen.TAG,"t0_utc":loadgen.iso_ms(t0),"stop_utc":loadgen.iso_ms(stop),"restart_utc":loadgen.iso_ms(restart),"stopped_upstreams":["127.0.0.1:8002"],"n_users":n,"end_utc":loadgen.iso_ms(end),"capacity_c3":cap}
    Path(a.out).parent.mkdir(parents=True,exist_ok=True); Path(a.out).write_text(json.dumps(timeline,indent=2)+"\n",encoding="utf-8")
    summary=loadgen.write_summary(out); print(json.dumps(summary.get("failover",{}),indent=2))
    if not summary.get("failover",{}).get("pass",False): raise SystemExit("failover SLO failed")

def subprocess_run(cmd):
    import subprocess; subprocess.run(cmd,check=True)
def main():
    home=Path.home(); root=Path(os.getenv("STORMEYE_ROOT",str(home/"hw")))
    p=argparse.ArgumentParser(); p.add_argument("--out",default=str(root/"results/serving/failover_timeline.json")); p.add_argument("--hidden-dir",default=str(root/"hidden_eval")); p.add_argument("--manifest"); p.add_argument("--prompt",default=str(root/"results/train/prompt.md")); p.add_argument("--api-key-file",default=os.getenv("STORMEYE_API_KEY_FILE",str(root/"secrets/serving_api_key"))); p.add_argument("--model",default="auto"); p.add_argument("--cluster",default=str(Path(__file__).resolve().parents[1]/"serving/cluster.sh")); a=p.parse_args(); asyncio.run(run(a))
if __name__=="__main__": main()

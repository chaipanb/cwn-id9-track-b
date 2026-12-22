#!/usr/bin/env bash
# Single, resumable orchestration for the one rented StormEye GPU session.
set -Eeuo pipefail

ROOT=${STORMEYE_ROOT:-${HW_DIR:-"$HOME/hw"}}
APP=${STORMEYE_APP:-"$ROOT/app"}
RESULTS="$ROOT/results"
PHASE_FILE="$ROOT/PHASE"
STATE="$ROOT/.run_gpu"
EVIDENCE="$HOME/evidence/evidence/live/timelapse"
TAG=hw-9b-yxyyt5
SEED=710101772
TRAIN_MAX_MIN=${TRAIN_MAX_MIN:-15}
PYTHON=${PYTHON:-python3}
export VLLM_TRAINED_ADAPTER="$RESULTS/train/weights/adapter"
mkdir -p "$RESULTS/train" "$RESULTS/quality" "$RESULTS/serving" "$STATE" "$EVIDENCE/frames"

die(){ echo "run_gpu: $*" >&2; exit 1; }
phase(){ printf '%s\n' "$1" > "$PHASE_FILE"; echo "===== phase $1 ====="; }
done_phase(){ [[ -f "$STATE/$1.done" ]]; }
mark(){ date -u +%FT%TZ > "$STATE/$1.done"; }
run_once(){ local name=$1; shift; if done_phase "$name"; then echo "skip completed $name"; else "$@"; mark "$name"; fi; }
need(){ command -v "$1" >/dev/null || die "missing command: $1"; }

if [[ "${1:-}" == --check ]]; then
  need nvidia-smi
  gpu_count=$(nvidia-smi --query-gpu=index --format=csv,noheader | awk 'END {print NR}')
  [[ "$gpu_count" == 2 ]] || die "expected 2 GPUs, found $gpu_count"
  pgrep -af '[r]ecorder.py' >/dev/null || die "recorder.py is not running"
  [[ -d "$ROOT/hidden_eval" && -s "$ROOT/hidden_eval/manifest.csv" ]] || die "hidden_eval/manifest.csv missing under $ROOT"
  [[ -n "${HF_TOKEN:-}" ]] || die "HF_TOKEN is not set"
  free_kb=$(df -Pk "$ROOT" | awk 'NR==2 {print $4}')
  (( free_kb >= 60 * 1024 * 1024 )) || die "less than 60 GB free under $ROOT"
  echo "preflight OK: 2 GPUs, recorder, hidden manifest, HF_TOKEN, >=60 GB free"
  exit 0
fi

smoke_run(){
  [[ "${SMOKE:-0}" == 1 ]] || return 1
  [[ "$ROOT" == /tmp/* ]] || die "SMOKE requires STORMEYE_ROOT/HW_DIR under /tmp (got $ROOT)"
  need curl; need ffmpeg
  export NGINX_BIN=${NGINX_BIN:-/usr/sbin/nginx}
  if [[ -z "${STORMEYE_NGINX_PORT:-}" ]]; then
    for port in {18080..18119}; do
      if "$PYTHON" -c 'import socket,sys; s=socket.socket(); s.bind(("127.0.0.1",int(sys.argv[1]))); s.close()' "$port" >/dev/null 2>&1; then STORMEYE_NGINX_PORT=$port; break; fi
    done
  fi
  [[ -n "${STORMEYE_NGINX_PORT:-}" ]] || die "could not find a free local NGINX port for smoke"
  export STORMEYE_NGINX_PORT
  command -v "$NGINX_BIN" >/dev/null || die "SMOKE needs nginx to exercise the actual reverse proxy"
  rm -rf "$RESULTS" "$ROOT/hidden_eval" "$ROOT/data/stormeye" "$ROOT/runtime/serving"
  SMOKE=1 export SMOKE
  mkdir -p "$ROOT/hidden_eval" "$ROOT/data/stormeye/images" "$RESULTS/quality" "$RESULTS/serving" "$ROOT/secrets"
  phase setup
  "$PYTHON" - "$ROOT" <<'PY'
import csv, hashlib, json, sys
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1]); hid=root/'hidden_eval'; data=root/'data/stormeye'; imgs=data/'images'; results=root/'results'
rows=[]
for i in range(4):
    p=hid/f'smoke{i}.png'; Image.new('RGB',(32+i,32),(30*i,80,120)).save(p)
    rows.append((p.stem,hashlib.sha256(p.read_bytes()).hexdigest()))
with (hid/'manifest.csv').open('w',newline='') as f:
    w=csv.writer(f); w.writerow(['id','sha256']); w.writerows(rows)
train=[]; val=[]
for i in range(4):
    iid=f'val{i}'; p=imgs/f'{iid}.png'; Image.new('RGB',(32,32),(i*20,90,130)).save(p)
    val.append({'id':iid,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'label':'damaged' if i%2==0 else 'undamaged','summary_th':'ภาพจำลอง'})
    train.append({'id':f'train{i}','sha256':str(i)*64,'label':'damaged' if i%2==0 else 'undamaged','summary_th':'ภาพจำลอง'})
for name,items in [('train',train),('val',val)]:
    (data/f'{name}.jsonl').write_text(''.join(json.dumps(x,ensure_ascii=False)+'\n' for x in items))
(results/'train/split.json').parent.mkdir(parents=True,exist_ok=True)
(results/'train/split.json').write_text(json.dumps({'train':[{'id':x['id'],'sha256':x['sha256']} for x in train], 'val':[{'id':x['id'],'sha256':x['sha256']} for x in val]},indent=2)+'\n')
PY
  [[ -s "$ROOT/secrets/serving_api_key" ]] || printf 'smoke-only-key\n' > "$ROOT/secrets/serving_api_key"
  phase train
  SMOKE=1 BASE_MODEL=smoke/tiny-qwen-vl-compatible "$PYTHON" "$APP/ai/train/train.py" --out "$RESULTS/train" --data-dir "$ROOT/data/stormeye" --smoke-steps 3 --max-min 1

  export SMOKE=1 BASE_MODEL=smoke/tiny-qwen-vl-compatible STORMEYE_ROOT="$ROOT" STORMEYE_RUNTIME_DIR="$ROOT/runtime/serving" \
    STORMEYE_LOG_DIR="$RESULTS/serving" STORMEYE_API_KEY_FILE="$ROOT/secrets/serving_api_key" VLLM_TRAINED_ADAPTER="$RESULTS/train/weights/adapter" \
    STORMEYE_BASE_URL="http://127.0.0.1:$STORMEYE_NGINX_PORT"
  phase eval
  "$APP/ai/serving/cluster.sh" start c3 trained
  cp -f "$APP/ai/serving/nginx_c3.conf" "$RESULTS/serving/nginx.conf"
  "$PYTHON" "$APP/ai/eval/eval_hidden.py" --hidden-dir "$ROOT/hidden_eval" --prompt "$RESULTS/train/prompt.md" \
    --train-out "$RESULTS/train" --quality-out "$RESULTS/quality" --data-dir "$ROOT/data/stormeye" --concurrency 2
  phase serve
  "$APP/ai/serving/cluster.sh" start c3 trained
  for cfg in c1 c2 c3; do
    phase load
    "$APP/ai/serving/cluster.sh" start "$cfg" trained
    cp -f "$APP/ai/serving/nginx_${cfg}.conf" "$RESULTS/serving/nginx_${cfg}.conf"
    if [[ "$cfg" == c3 ]]; then cp -f "$APP/ai/serving/nginx_c3.conf" "$RESULTS/serving/nginx.conf"; fi
    "$PYTHON" "$APP/ai/bench/loadgen.py" --config "$cfg" --hidden-dir "$ROOT/hidden_eval" --prompt "$RESULTS/train/prompt.md" \
      --base-url "$STORMEYE_BASE_URL" --out-dir "$RESULTS/serving" --api-key-file "$ROOT/secrets/serving_api_key" --levels 1,2 --warmup 1 --measure 2 --timeout 10
    "$PYTHON" "$APP/ai/bench/loadgen.py" --summarize-only --out-dir "$RESULTS/serving"
  done
  phase failover
  "$APP/ai/bench/failover_test.py" --out "$RESULTS/serving/failover_timeline.json" --hidden-dir "$ROOT/hidden_eval" \
    --prompt "$RESULTS/train/prompt.md" --api-key-file "$ROOT/secrets/serving_api_key" --cluster "$APP/ai/serving/cluster.sh"
  "$APP/ai/serving/cluster.sh" stop
  "$PYTHON" - "$APP/ai/serving/smoke_stub.py" <<'PY'
import os, signal, sys
target=sys.argv[1]
for entry in os.listdir('/proc'):
    if not entry.isdigit(): continue
    try:
        args=open(f'/proc/{entry}/cmdline','rb').read().decode(errors='ignore').split('\0')
        if len(args)>1 and args[1] == target: os.kill(int(entry), signal.SIGTERM)
    except (OSError, ProcessLookupError): pass
PY
  phase teardown
  echo "SMOKE complete; artifacts: $RESULTS"
  return 0
}

if [[ "${SMOKE:-0}" == 1 ]]; then smoke_run; exit $?; fi

[[ -f "$APP/ai/train/train.py" ]] || die "app code not found at $APP"
need "$PYTHON"; need curl; need ffmpeg; need nvidia-smi
phase setup
# The recorder must already be staged by the operator. Never substitute or edit it.
RECORDER=${RECORDER:-"$HOME/recorder.py"}
RECORDER_SHA=954d3c36115e00a9f0d90f5f1024283e3d6addc6126e3ac0ead50517545d4f3a
[[ -f "$RECORDER" ]] || die "recorder missing: $RECORDER"
[[ "$(sha256sum "$RECORDER" | awk '{print $1}')" == "$RECORDER_SHA" ]] || die "recorder sha256 mismatch"
[[ -n "${EVIDENCE_REPO:-}" ]] || die "set EVIDENCE_REPO to local evidence-live checkout path on rented machine"
if ! pgrep -af '[r]ecorder.py' >/dev/null; then
  nohup "$PYTHON" "$RECORDER" --repo "$EVIDENCE_REPO" --watch "$RESULTS" --phase-file "$PHASE_FILE" \
    > "$HOME/recorder.log" 2>&1 < /dev/null &
  echo $! > "$STATE/recorder.pid"
fi
if ! pgrep -af '[d]ashboard/feed.py' >/dev/null && [[ -f "$APP/dashboard/feed.py" ]]; then
  nohup "$PYTHON" "$APP/dashboard/feed.py" > "$HOME/dashboard-feed.log" 2>&1 < /dev/null &
fi

run_once setup-deps bash -c 'python3 -m pip install --upgrade pip && python3 -m pip install "vllm>=0.10,<0.12" peft transformers datasets accelerate pillow matplotlib aiohttp'
run_once setup-data "$PYTHON" "$APP/ai/train/prepare_data.py" --out "$RESULTS/train" --data-dir "$ROOT/data/stormeye"
[[ -d "$ROOT/hidden_eval" && -f "$ROOT/hidden_eval/manifest.csv" ]] || die "hidden_eval/manifest.csv missing under $ROOT"

phase train
if ! done_phase train; then
  TRAIN_MAX_MIN="$TRAIN_MAX_MIN" "$PYTHON" "$APP/ai/train/train.py" --out "$RESULTS/train" --data-dir "$ROOT/data/stormeye"
  mark train
fi

# Package the watched Release asset early enough for a recorder heartbeat before teardown.
ADAPTER="$RESULTS/train/weights/adapter.tar.gz"
if [[ ! -s "$ADAPTER" ]]; then
  adapter_dir=$(find "$RESULTS/train/weights" -maxdepth 2 -type f -name adapter_config.json -printf '%h\n' | head -1)
  [[ -n "$adapter_dir" ]] || die "LoRA adapter_config.json not found under train/weights"
  tar -czf "$ADAPTER.tmp" -C "$(dirname "$adapter_dir")" "$(basename "$adapter_dir")"
  mv "$ADAPTER.tmp" "$ADAPTER"
fi

phase eval
# M3 validation and C2 hidden quality share the checked evaluator. C3 replicas are used
# only after C2 has produced both prediction files, and writes remain append/atomic per tool.
"$APP/ai/serving/cluster.sh" start c3 trained
run_once eval "$PYTHON" "$APP/ai/eval/eval_hidden.py" --hidden-dir "$ROOT/hidden_eval" \
  --prompt "$RESULTS/train/prompt.md" --train-out "$RESULTS/train" --quality-out "$RESULTS/quality" \
  --data-dir "$ROOT/data/stormeye"
"$APP/ai/serving/cluster.sh" stop

phase serve
# C1 uses a reverse SSH tunnel from the rented host to the local web app.
# C1_COMMAND sends the first 10 ORDER items through that app and waits for final statuses.
"$APP/ai/serving/cluster.sh" start c3 trained
[[ -n "${C1_COMMAND:-}" ]] || die "set C1_COMMAND to the C1 web integration command (web is on the local machine)"
run_once serve-c1 bash -lc "$C1_COMMAND"

phase load
for cfg in c1 c2 c3; do
  run_once "load-$cfg" bash -c '"$1/ai/serving/cluster.sh" start "$2" trained && "$3" "$1/ai/bench/loadgen.py" --config "$2" --hidden-dir "$4/hidden_eval" --prompt "$4/results/train/prompt.md" --out-dir "$4/results/serving" --api-key-file "$4/secrets/serving_api_key"' _ "$APP" "$cfg" "$PYTHON" "$ROOT"
  cp -f "$APP/ai/serving/nginx_${cfg}.conf" "$RESULTS/serving/nginx_${cfg}.conf"
done
cp -f "$APP/ai/serving/nginx_c3.conf" "$RESULTS/serving/nginx.conf"

phase failover
"$APP/ai/serving/cluster.sh" start c3 trained
run_once failover "$PYTHON" "$APP/ai/bench/failover_test.py" --out "$RESULTS/serving/failover_timeline.json" \
  --hidden-dir "$ROOT/hidden_eval" --prompt "$RESULTS/train/prompt.md" --api-key-file "$ROOT/secrets/serving_api_key"

# Compose train/eval frames on the rented machine before teardown. Missing frames fail closed.
for p in train eval; do
  if compgen -G "$EVIDENCE/frames/${p}_*.jpg" >/dev/null; then
    ffmpeg -y -loglevel error -framerate 1 -pattern_type glob -i "$EVIDENCE/frames/${p}_*.jpg" \
      -vf scale=1280:-2 -c:v libx264 -crf 32 -preset slow -pix_fmt yuv420p "$EVIDENCE/$p.mp4"
  else echo "warning: no $p frames were copied to $EVIDENCE/frames" >&2; fi
done

phase teardown
if command -v vastai >/dev/null && [[ -n "${VAST_INSTANCE_ID:-}" ]]; then
  vastai show instance "$VAST_INSTANCE_ID" --raw | python3 -c 'import json,sys; x=json.load(sys.stdin); secret=lambda k:any(s in k.lower() for s in ("token","secret","password","ssh_key","api_key")); clean=lambda v: ({k:("[REDACTED]" if secret(k) else clean(z)) for k,z in v.items()} if isinstance(v,dict) else [clean(z) for z in v] if isinstance(v,list) else v); print(json.dumps(clean(x),indent=2))' > "$HOME/evidence/evidence/live/vast_instance_end.json"
fi
"$APP/ai/serving/cluster.sh" stop
echo "GPU run phases complete; instance deletion and Vast backcheck are local-machine steps from README step 7."

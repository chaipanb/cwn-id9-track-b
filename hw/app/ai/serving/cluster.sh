#!/usr/bin/env bash
# Local two-GPU vLLM cluster and NGINX entry point for StormEye.
ulimit -n 65536 2>/dev/null || true
set -Eeuo pipefail

HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=${STORMEYE_ROOT:-/root/hw}
RUNTIME_DIR=${STORMEYE_RUNTIME_DIR:-$ROOT/runtime/serving}
LOG_DIR=${STORMEYE_LOG_DIR:-$ROOT/results/serving}
MODEL=${VLLM_MODEL:-Qwen/Qwen3-VL-2B-Instruct}
ADAPTER_DIR=${VLLM_TRAINED_ADAPTER:-$ROOT/models/trained}
API_KEY_FILE=${STORMEYE_API_KEY_FILE:-$ROOT/secrets/serving_api_key}
NGINX_BIN=${NGINX_BIN:-nginx}
VLLM_BIN=${VLLM_BIN:-vllm}
HEALTH_TIMEOUT=${VLLM_HEALTH_TIMEOUT:-900}
NGINX_PORT=${STORMEYE_NGINX_PORT:-8080}

mkdir -p "$RUNTIME_DIR" "$LOG_DIR"
SERVER_LOG="$LOG_DIR/vllm.log"

usage() {
  cat <<'EOF'
Usage:
  cluster.sh start c1|c2|c3 baseline|trained
  cluster.sh stop
  cluster.sh kill-gpu1
  cluster.sh restart-gpu1   # after the 90 s failover window only; NGINX untouched
  cluster.sh status

c1/c2 expose GPU 0 on port 8001; c3 exposes GPU 0 and GPU 1 on 8001/8002.
Environment overrides: STORMEYE_ROOT, VLLM_MODEL, VLLM_TRAINED_ADAPTER,
STORMEYE_API_KEY_FILE, VLLM_BIN, NGINX_BIN, VLLM_HEALTH_TIMEOUT.
EOF
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || { echo "missing command: $1" >&2; exit 1; }
}

ensure_api_key_include() {
  local key
  mkdir -p "$(dirname -- "$API_KEY_FILE")"
  if [[ ! -s "$API_KEY_FILE" ]]; then
    need_cmd openssl
    (umask 077; openssl rand -hex 32 > "$API_KEY_FILE")
  fi
  chmod 600 "$API_KEY_FILE"
  key=$(<"$API_KEY_FILE")
  [[ "$key" =~ ^[A-Za-z0-9._~-]+$ ]] || { echo "API key file contains unsupported characters" >&2; exit 1; }
  # NGINX reads the secret from this runtime include; no key is embedded in the committed script.
  (umask 077; printf '"Bearer %s" 1;\n' "$key" > "$RUNTIME_DIR/apikey.map")
  chmod 600 "$RUNTIME_DIR/apikey.map"
}

write_nginx_config() {
  local name=$1 upstream=$2 port1=$3 port2=${4:-}
  local conf="$HERE/nginx_${name}.conf"
  {
    cat <<EOF
user root;
worker_processes auto;
pid $RUNTIME_DIR/nginx_${name}.pid;
error_log $LOG_DIR/nginx_error.log warn;
events { worker_connections 4096; }
http {
  default_type application/json;
  map_hash_bucket_size 128;
  log_format hw '\$request_id|\$msec|\$upstream_addr|\$upstream_response_time|\$request_time|\$status|\$request_method|\$uri|hw-9b-yxyyt5';
  access_log $LOG_DIR/nginx_access.log hw;
  map \$http_authorization \$auth_ok {
    default 0;
    include $RUNTIME_DIR/apikey.map;
  }
  upstream stormeye_vllm {
    least_conn;
    server 127.0.0.1:$port1 max_fails=1 fail_timeout=10s;
EOF
    if [[ -n "$port2" ]]; then
      printf '    server 127.0.0.1:%s max_fails=1 fail_timeout=10s;\n' "$port2"
    fi
    cat <<'EOF'
    keepalive 64;
  }
  server {
    listen 8080;
    client_max_body_size 32m;
    location = /lb-health {
      add_header Content-Type application/json always;
      return 200 '{"status":"ok","strategy":"least_conn"}';
    }
    location / {
      if ($auth_ok = 0) { return 401 '{"error":{"message":"missing or invalid API key","type":"unauthorized","code":401}}'; }
      proxy_pass http://stormeye_vllm;
      proxy_http_version 1.1;
      proxy_set_header Connection "";
      proxy_set_header Authorization $http_authorization;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_buffering off;
      proxy_cache off;
      gzip off;
      proxy_connect_timeout 2s;
      proxy_read_timeout 600s;
      proxy_send_timeout 600s;
      proxy_next_upstream error timeout non_idempotent;
      add_header X-Request-Id $request_id always;
      add_header X-Upstream $upstream_addr always;
    }
  }
}
EOF
  } > "$conf"
  if [[ "$NGINX_PORT" != 8080 ]]; then sed -i "s/listen 8080;/listen ${NGINX_PORT};/" "$conf"; fi
  chmod 600 "$conf"
}

nginx_stop_one() {
  local conf=$1 pidfile=$2 nginx_pid
  if [[ -s "$pidfile" ]]; then nginx_pid=$(<"$pidfile"); else nginx_pid=; fi
  if [[ "$nginx_pid" =~ ^[0-9]+$ ]] && kill -0 "$nginx_pid" 2>/dev/null; then
    "$NGINX_BIN" -c "$conf" -s quit >/dev/null 2>&1 || true
    for _ in {1..20}; do
      kill -0 "$nginx_pid" 2>/dev/null || break
      sleep 0.25
    done
    kill "$nginx_pid" 2>/dev/null || true
  fi
  rm -f "$pidfile"
}

stop_nginx() {
  local name
  for name in c1 c2 c3; do
    nginx_stop_one "$HERE/nginx_${name}.conf" "$RUNTIME_DIR/nginx_${name}.pid"
  done
}

tree_pids() {
  local root_pid=$1 child
  printf '%s\n' "$root_pid"
  while read -r child; do
    [[ -n "$child" ]] && tree_pids "$child"
  done < <(pgrep -P "$root_pid" 2>/dev/null || true)
}

stop_port() {
  local port=$1 pid pidfile
  pidfile="$RUNTIME_DIR/vllm_${port}.pid"
  local -a victims=()
  if [[ -s "$pidfile" ]]; then
    pid=$(<"$pidfile")
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      mapfile -t victims < <(tree_pids "$pid" | sort -rn -u)
      # vLLM children can outlive the API process; terminate the whole session too.
      kill -TERM -- "-$pid" 2>/dev/null || true
      for pid in "${victims[@]}"; do kill -TERM "$pid" 2>/dev/null || true; done
      sleep 1
      kill -KILL -- "-$pid" 2>/dev/null || true
      for pid in "${victims[@]}"; do kill -KILL "$pid" 2>/dev/null || true; done
    fi
  fi
  # Also catch a listener whose pid file was lost. fuser reports every process using this TCP port.
  if command -v fuser >/dev/null 2>&1; then
    mapfile -t victims < <(fuser -n tcp "$port" 2>/dev/null | tr ' ' '\n' | awk '/^[0-9]+$/ {print}' || true)
    for pid in "${victims[@]}"; do kill -TERM "$pid" 2>/dev/null || true; done
    sleep 1
    for pid in "${victims[@]}"; do kill -KILL "$pid" 2>/dev/null || true; done
  fi
  rm -f "$pidfile"
}

start_server() {
  local gpu=$1 port=$2 mode=$3
  local pidfile="$RUNTIME_DIR/vllm_${port}.pid"
  if [[ "${SMOKE:-0}" == 1 ]]; then
    echo "Starting SMOKE OpenAI stub on port $port (no GPU/vLLM)"
    ( setsid env SMOKE_PORT="$port" python3 "$HERE/smoke_stub.py" >>"$SERVER_LOG" 2>&1 < /dev/null & echo $! > "$pidfile" )
    chmod 600 "$pidfile"
    return
  fi
  local -a args=(serve "$MODEL" --host 127.0.0.1 --port "$port" --enable-lora --max-model-len "${VLLM_MAX_MODEL_LEN:-16384}")
  if [[ "$mode" == trained ]]; then
    [[ -d "$ADAPTER_DIR" ]] || { echo "trained adapter directory not found: $ADAPTER_DIR" >&2; return 1; }
    args+=(--lora-modules "trained=$ADAPTER_DIR")
  fi
  if [[ "$port" == 8001 && "$START_PROFILE" == c1 ]]; then
    args+=(--max-num-seqs 1)
  else
    args+=(--max-num-seqs 256 --gpu-memory-utilization 0.90)
  fi
  echo "Starting $MODEL on GPU $gpu, port $port ($mode)"
  ( setsid env CUDA_VISIBLE_DEVICES="$gpu" "$VLLM_BIN" "${args[@]}" >>"$SERVER_LOG" 2>&1 < /dev/null & echo $! > "$pidfile" )
  chmod 600 "$pidfile"
}

wait_ready() {
  local port=$1 elapsed
  for ((elapsed=0; elapsed<HEALTH_TIMEOUT; elapsed++)); do
    if curl --silent --show-error --fail "http://127.0.0.1:$port/health" >/dev/null 2>&1; then
      echo "vLLM port $port ready (/health, ${elapsed}s)"
      return 0
    fi
    sleep 1
  done
  echo "vLLM port $port did not become healthy within ${HEALTH_TIMEOUT}s" >&2
  return 1
}

start_cluster() {
  local profile=$1 mode=$2
  [[ "$profile" =~ ^c[123]$ ]] || { usage >&2; exit 2; }
  [[ "$mode" == baseline || "$mode" == trained ]] || { usage >&2; exit 2; }
  [[ "${SMOKE:-0}" == 1 ]] || need_cmd "$VLLM_BIN"
  need_cmd "$NGINX_BIN"; need_cmd curl
  [[ "$HEALTH_TIMEOUT" =~ ^[1-9][0-9]*$ ]] || { echo "VLLM_HEALTH_TIMEOUT must be a positive integer" >&2; exit 2; }
  START_PROFILE=$profile
  stop_nginx
  stop_port 8001
  stop_port 8002
  ensure_api_key_include
  start_server 0 8001 "$mode"
  if [[ "$profile" == c3 ]]; then start_server 1 8002 "$mode"; fi
  wait_ready 8001 || { stop_port 8001; stop_port 8002; return 1; }
  if [[ "$profile" == c3 ]]; then
    wait_ready 8002 || { stop_port 8001; stop_port 8002; return 1; }
  fi
  if [[ "$profile" == c1 || "$profile" == c2 ]]; then
    write_nginx_config "$profile" stormeye_vllm 8001
  else
    write_nginx_config c3 stormeye_vllm 8001 8002
  fi
  local conf="$HERE/nginx_${profile}.conf"
  "$NGINX_BIN" -t -c "$conf"
  "$NGINX_BIN" -c "$conf"
  printf '%s\n' "$profile $mode" > "$RUNTIME_DIR/active"
  echo "StormEye serving ready: profile=$profile mode=$mode URL=http://127.0.0.1:$NGINX_PORT/v1/chat/completions"
}

status() {
  local port pid
  for port in 8001 8002; do
    pidfile="$RUNTIME_DIR/vllm_${port}.pid"
    if [[ -s "$pidfile" ]] && kill -0 "$(<"$pidfile")" 2>/dev/null; then
      pid=$(<"$pidfile")
      if curl -fsS "http://127.0.0.1:$port/health" >/dev/null 2>&1; then
        echo "vLLM $port: running pid=$pid healthy"
      else
        echo "vLLM $port: running pid=$pid starting/unhealthy"
      fi
    else
      echo "vLLM $port: stopped"
    fi
  done
  if [[ -s "$RUNTIME_DIR/active" ]]; then echo "NGINX active: $(<"$RUNTIME_DIR/active")"; else echo "NGINX active: unknown/stopped"; fi
  for name in c1 c2 c3; do
    [[ -s "$RUNTIME_DIR/nginx_${name}.pid" ]] && kill -0 "$(<"$RUNTIME_DIR/nginx_${name}.pid")" 2>/dev/null && { echo "NGINX $name: running"; break; }
  done
}

case "${1:-}" in
  start)
    [[ $# == 3 ]] || { usage >&2; exit 2; }
    start_cluster "$2" "$3"
    ;;
  stop)
    [[ $# == 1 ]] || { usage >&2; exit 2; }
    stop_nginx
    stop_port 8001
    stop_port 8002
    rm -f "$RUNTIME_DIR/active"
    echo "StormEye serving stopped"
    ;;
  kill-gpu1)
    [[ $# == 1 ]] || { usage >&2; exit 2; }
    stop_port 8002
    echo "All processes serving port 8002 stopped (GPU 1)"
    ;;
  restart-gpu1)
    [[ $# == 1 ]] || { usage >&2; exit 2; }
    START_PROFILE=c3
    mode=trained; [[ -s "$RUNTIME_DIR/active" ]] && mode=$(cut -d' ' -f2 "$RUNTIME_DIR/active")
    start_server 1 8002 "$mode"
    wait_ready 8002
    echo "GPU 1 (port 8002) restarted"
    ;;
  status)
    [[ $# == 1 ]] || { usage >&2; exit 2; }
    status
    ;;
  *) usage >&2; exit 2 ;;
esac

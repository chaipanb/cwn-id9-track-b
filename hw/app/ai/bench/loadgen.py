#!/usr/bin/env python3
"""StormEye loadgen, track B (spec README "การวัด Serving" + 06_stormeye.md §8).

Runs on the rented machine and always sends to NGINX at http://127.0.0.1:8080. It never calls
upstream 8001/8002 directly.

Protocol (fixed):
  * closed-loop, think time 0, stream:true, temperature 0, max_tokens 128,
    stream_options {"include_usage": true}; the body is the real system body from prompt.md
    (the same prompt as baseline/trained eval), with logprobs:true and top_logprobs:1
  * levels N = 1,2,4,8,16,32,64,128,256,512 · each level = warm-up 10 s (not counted) + 60 s measured
  * user u, request j (both start at 0, j restarts at every level) sends ORDER[(u + j) % len(ORDER)],
    where ORDER = sorted(ids, key=sha256(f"{nonce}:{id}"))
  * timeout 60 s per request, counted up to the last chunk
  * error = HTTP != 200 · timeout · cannot connect · stream ends before [DONE] · completion_tokens < 2
  * ttft_ms = t_first - t_start, where t_first is the first chunk whose delta.content is non-empty
    speed_tps = (completion_tokens - 1) / max(t_end - t_first, 0.001)   (seconds)
  * SLO per level: ttft p95 <= 2000 ms AND speed p5 >= 15.0 tok/s AND error rate < 1 %
  * stop after 2 consecutive levels fail the SLO, or when every level has run
  * request_id / x_upstream are copied from the NGINX response headers X-Request-Id / X-Upstream,
    never generated here (null when the header is missing)

Outputs (default ~/hw/results/serving):
  loadgen_raw.jsonl  one line per request sent, including warm-up and errors (append-only; a repeated
                     level of the same config gets run = 2, 3, ...)
  summary.json       recomputed from loadgen_raw.jsonl exactly as hw_checker does (counted window
                     [level_start+10 s, level_start+70 s), nearest-rank percentiles over successful
                     counted requests, first run of each level, capacity = largest passing N).
                     Keys of other configs and "failover" are kept/merged.

Usage:
  echo load > ~/hw/PHASE
  python3 ai/bench/loadgen.py --config c1
  python3 ai/bench/loadgen.py --config c3 --model auto
  python3 ai/bench/loadgen.py --summarize-only          # rebuild summary.json from the raw file
  python3 ai/bench/loadgen.py --selftest                # mock SSE server, no GPU needed

Library use (failover_test.py / eval_hidden.py should import these so the prompt, image and
request body are byte-identical):
  load_prompt(path) · load_items(hidden_dir, manifest, nonce, image_size) · build_body(...)
  stream_request(...) · closed_loop(...) · summarize(...) · write_summary(...)
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import csv
import hashlib
import io
import json
import math
import os
import re
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

TAG = "hw-9b-yxyyt5"
NONCE = "yxyyt5ohpmon"
LEVELS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512]
WARMUP_S = 10
MEASURE_S = 60
TIMEOUT_S = 60
MAX_TOKENS = 128
SLO = {"ttft_p95_ms_max": 2000, "speed_p5_tps_min": 15.0, "error_rate_pct_lt": 1.0}
CONFIGS = ("c1", "c2", "c3")

# DESIGN.md §2.2 strings. Used only to cross-check prompt.md, never as a silent fallback.
DESIGN_SYSTEM_PROMPT = (
    "คุณประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ ตอบเป็น JSON 1 ก้อนเท่านั้น "
    "ช่องเรียงตามนี้ {\"label\": \"damaged\" หรือ \"undamaged\", \"summary_th\": \"สรุปภาษาไทย 1 ประโยค\"} "
    "damaged = อาคารเสียหายหรือน้ำท่วม · undamaged = อาคารไม่เสียหาย ห้ามพิมพ์ตัวเลขความมั่นใจ")
DESIGN_USER_TEXT = "ประเมินภาพนี้"


def hw_root() -> Path:
    return Path(os.environ.get("STORMEYE_ROOT", str(Path.home() / "hw"))).expanduser()


# ----------------------------------------------------------------------------- time helpers
def now_ms() -> int:
    return time.time_ns() // 1_000_000


def iso_ms(ms: int | None) -> str | None:
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{ms % 1000:03d}Z"


def parse_iso_ms(s: str | None) -> int | None:
    if not s:
        return None
    dt = datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc)
    return int(round(dt.timestamp() * 1000))


# ----------------------------------------------------------------------------- ORDER / prompt / items
def order_ids(ids, nonce: str = NONCE) -> list[str]:
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode()).hexdigest())


def load_prompt(path: Path) -> dict:
    """Return {"system", "user_text", "sha256", "source"} from results/train/prompt.md.

    Accepted formats (the first match wins):
      1. a fenced ```json block holding a request body (or {"messages": [...]}) with a system
         message and a user message whose content list has a {"type": "text"} part
      2. the DESIGN §2.2 strings appear verbatim in the file
    Anything else aborts, so the benchmark can never run with a prompt other than prompt.md.
    """
    raw = path.read_bytes()
    text = raw.decode("utf-8")
    sha = hashlib.sha256(raw).hexdigest()
    for block in re.findall(r"```[a-zA-Z]*[ \t]*\n(.*?)```", text, flags=re.S):
        try:
            obj = json.loads(block)
        except ValueError:
            continue
        msgs = obj.get("messages") if isinstance(obj, dict) else None
        if not isinstance(msgs, list):
            continue
        system = next((m.get("content") for m in msgs if m.get("role") == "system"), None)
        user = next((m.get("content") for m in msgs if m.get("role") == "user"), None)
        user_text = None
        if isinstance(user, list):
            user_text = next((p.get("text") for p in user if isinstance(p, dict) and p.get("type") == "text"), None)
        elif isinstance(user, str):
            user_text = user
        if isinstance(system, str) and isinstance(user_text, str):
            return {"system": system, "user_text": user_text, "sha256": sha, "source": "json-block"}
    if DESIGN_SYSTEM_PROMPT in text and DESIGN_USER_TEXT in text:
        return {"system": DESIGN_SYSTEM_PROMPT, "user_text": DESIGN_USER_TEXT, "sha256": sha, "source": "verbatim"}
    raise SystemExit(f"{path}: no request-body JSON block with system+user messages and no verbatim "
                     "DESIGN §2.2 prompt found; refusing to guess the prompt")


def default_image_size() -> int:
    cfg = hw_root() / "results" / "train" / "train-config.json"
    try:
        v = json.loads(cfg.read_text()).get("image_size")
        if v:
            return int(v)
    except (OSError, ValueError, TypeError):
        pass
    return 256  # B09 train.py default (128 px source upscaled bicubic to 256)


def encode_image(data: bytes, image_size: int | None) -> str:
    """data URL sent to the model. Resized with bicubic to image_size x image_size exactly like train.py.
    An image that is already at that size is sent as the original bytes with its own MIME type."""
    from PIL import Image
    img = Image.open(io.BytesIO(data))
    fmt = (img.format or "PNG").upper()
    if image_size and img.size != (image_size, image_size):
        img = img.convert("RGB").resize((image_size, image_size), Image.BICUBIC)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        data, mime = buf.getvalue(), "image/png"
    else:
        mime = "image/jpeg" if fmt in ("JPEG", "JPG") else "image/png"
    return f"data:{mime};base64," + base64.b64encode(data).decode("ascii")


def find_input(hidden_dir: Path, item_id: str) -> Path:
    p = hidden_dir / item_id
    if p.is_file():
        return p
    cands = sorted(q for q in hidden_dir.glob(f"{glob_escape(item_id)}.*") if q.is_file() and q.suffix.lower() != ".csv")
    if len(cands) != 1:
        raise SystemExit(f"hidden_eval: expected exactly 1 file for id {item_id}, found {[c.name for c in cands]}")
    return cands[0]


def glob_escape(s: str) -> str:
    return re.sub(r"([\[\]*?])", r"[\1]", s)


def load_items(hidden_dir: Path, manifest: Path, nonce: str = NONCE, image_size: int | None = 256,
               verify_sha: bool = True) -> tuple[list[str], dict[str, str]]:
    """Return (ORDER, {id: data_url}). Checks each file's sha256 against manifest.csv."""
    with manifest.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if not rows or "id" not in rows[0]:
        raise SystemExit(f"{manifest}: needs columns id,sha256")
    ids = [r["id"].strip() for r in rows]
    if len(set(ids)) != len(ids):
        raise SystemExit(f"{manifest}: duplicate ids")
    urls = {}
    for r in rows:
        iid = r["id"].strip()
        data = find_input(hidden_dir, iid).read_bytes()
        if verify_sha and r.get("sha256") and hashlib.sha256(data).hexdigest() != r["sha256"].strip().lower():
            raise SystemExit(f"hidden_eval {iid}: sha256 does not match manifest.csv")
        urls[iid] = encode_image(data, image_size)
    return order_ids(ids, nonce), urls


def build_body(model: str, prompt: dict, data_url: str, stream: bool = True, logprobs: bool = True) -> dict:
    body = {
        "model": model,
        "temperature": 0,
        "max_tokens": MAX_TOKENS,
        "logprobs": logprobs,
        "stream": stream,
        "messages": [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": data_url}},
                {"type": "text", "text": prompt["user_text"]},
            ]},
        ],
    }
    if logprobs:
        body["top_logprobs"] = 1
    if stream:
        body["stream_options"] = {"include_usage": True}
    return body


def read_api_key(path: Path | None) -> str:
    key = os.environ.get("AI_API_KEY", "").strip()
    if key:
        return key
    p = path or hw_root() / "secrets" / "serving_api_key"
    try:
        key = p.read_text().strip()
    except OSError:
        raise SystemExit(f"no API key: set AI_API_KEY or create {p} (cluster.sh creates it)")
    if not key:
        raise SystemExit(f"{p} is empty")
    return key


# ----------------------------------------------------------------------------- one streamed request
async def stream_request(session, url: str, headers: dict, body_bytes: bytes, timeout_s: float = TIMEOUT_S) -> dict:
    """POST one streamed chat completion. Returns ms timestamps and the outcome; never raises."""
    import aiohttp
    res = {"t_start": now_ms(), "t_first": None, "t_end": None, "status": 0, "request_id": None,
           "x_upstream": None, "completion_tokens": None, "stream_broken": False, "error": None, "text": ""}
    got_done = False
    headers_seen = False
    n_content_chunks = 0
    parts = []

    async def run():
        nonlocal got_done, headers_seen, n_content_chunks
        async with session.post(url, data=body_bytes, headers=headers) as resp:
            headers_seen = True
            res["status"] = resp.status
            res["request_id"] = resp.headers.get("X-Request-Id")
            res["x_upstream"] = resp.headers.get("X-Upstream")
            if resp.status != 200:
                await resp.read()
                res["t_end"] = now_ms()
                res["error"] = f"http {resp.status}"
                return
            buf = b""
            async for chunk in resp.content.iter_any():
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    line = line.strip()
                    if not line.startswith(b"data:"):
                        continue
                    payload = line[5:].strip()
                    if payload == b"[DONE]":
                        got_done = True
                        res["t_end"] = now_ms()
                        return
                    try:
                        obj = json.loads(payload)
                    except ValueError:
                        continue
                    for ch in obj.get("choices") or []:
                        content = (ch.get("delta") or {}).get("content")
                        if content:
                            if res["t_first"] is None:
                                res["t_first"] = now_ms()
                            n_content_chunks += 1
                            parts.append(content)
                    usage = obj.get("usage")
                    if usage and usage.get("completion_tokens") is not None:
                        res["completion_tokens"] = int(usage["completion_tokens"])
                    if "error" in obj and not obj.get("choices"):
                        res["error"] = f"server error: {json.dumps(obj['error'], ensure_ascii=False)[:200]}"

    try:
        await asyncio.wait_for(run(), timeout=timeout_s)
    except asyncio.TimeoutError:
        res["t_end"] = None
        res["error"] = f"timeout {timeout_s:g}s"
        if not headers_seen:
            res["status"] = 0
    except (aiohttp.ClientPayloadError, aiohttp.ServerDisconnectedError, aiohttp.ClientOSError,
            ConnectionResetError) as e:
        res["t_end"] = now_ms()
        if headers_seen and res["status"] == 200:
            res["stream_broken"] = True
            res["error"] = f"stream_broken: {type(e).__name__}"
        else:
            res["status"] = 0
            res["error"] = f"connect: {type(e).__name__}: {e}"[:300]
    except aiohttp.ClientError as e:
        res["t_end"] = now_ms()
        if not headers_seen:
            res["status"] = 0
        res["error"] = f"client: {type(e).__name__}: {e}"[:300]
    except Exception as e:  # keep the benchmark alive; the row records what happened
        res["t_end"] = now_ms()
        res["error"] = f"exception: {type(e).__name__}: {e}"[:300]

    res["text"] = "".join(parts)
    if res["error"] is None and res["status"] == 200:
        if not got_done:
            res["t_end"] = res["t_end"] or now_ms()
            res["stream_broken"] = True
            res["error"] = "stream_broken: ended before [DONE]"
        else:
            if res["completion_tokens"] is None:
                res["completion_tokens"] = n_content_chunks  # usage chunk missing; best effort
                res["error"] = "no usage chunk"
            if res["error"] is None and res["completion_tokens"] < 2:
                res["error"] = f"completion_tokens<2 ({res['completion_tokens']})"
            if res["error"] is None and res["t_first"] is None:
                res["error"] = "no content chunk"
    return res


def derived(ts: int, tf: int | None, te: int | None, ct: int | None):
    """ttft_ms and speed_tps from ms timestamps, exactly as the checker recomputes them from the ISO strings."""
    if tf is None or te is None or ct is None:
        return None, None
    ttft = tf - ts
    speed = (ct - 1) / max((te - tf) / 1000.0, 0.001)
    return ttft, speed


def make_row(res: dict, config: str, n: int, run: int, user: int, item_id: str, level_start_ms: int) -> dict:
    ttft, speed = derived(res["t_start"], res["t_first"], res["t_end"], res["completion_tokens"])
    return {
        "tag": TAG, "config": config, "n": n, "run": run, "user": user, "item_id": item_id,
        "level_start": iso_ms(level_start_ms),
        "request_id": res["request_id"], "x_upstream": res["x_upstream"], "status": res["status"],
        "t_start": iso_ms(res["t_start"]), "t_first": iso_ms(res["t_first"]), "t_end": iso_ms(res["t_end"]),
        "completion_tokens": res["completion_tokens"], "stream_broken": bool(res["stream_broken"]),
        "ttft_ms": ttft, "speed_tps": None if speed is None else round(speed, 4),
        "error": res["error"],
    }


# ----------------------------------------------------------------------------- closed loop
async def closed_loop(*, session, url: str, headers: dict, bodies: dict[str, bytes], order: list[str],
                      config: str, n: int, run: int, level_start_ms: int, stop_start_ms: int,
                      on_row, timeout_s: float = TIMEOUT_S) -> None:
    """n users, think time 0. User u's j-th request sends order[(u + j) % len(order)].
    Users keep starting requests while now < stop_start_ms, then the in-flight ones are allowed to finish.
    on_row(row) is called once per finished request."""
    L = len(order)

    async def user(u: int):
        j = 0
        while now_ms() < stop_start_ms:
            item = order[(u + j) % L]
            res = await stream_request(session, url, headers, bodies[item], timeout_s)
            on_row(make_row(res, config, n, run, u, item, level_start_ms))
            j += 1

    await asyncio.gather(*(user(u) for u in range(n)))


def make_session(n: int, timeout_s: float = TIMEOUT_S):
    import aiohttp
    conn = aiohttp.TCPConnector(limit=0, limit_per_host=0, force_close=False, ttl_dns_cache=300)
    # per-request deadline is enforced by asyncio.wait_for in stream_request
    return aiohttp.ClientSession(connector=conn, timeout=aiohttp.ClientTimeout(total=None, sock_connect=timeout_s),
                                 read_bufsize=1 << 20)


def raise_nofile():
    try:
        import resource
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        want = hard if hard != resource.RLIM_INFINITY else 65536
        if soft < want:
            resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))
    except (ImportError, ValueError, OSError):
        pass


# ----------------------------------------------------------------------------- summary (hw_checker rules)
def nearest_rank(xs: list, q_pct: int):
    """p(q) = xs[ceil(q * len(xs)) - 1] over ascending xs; q in integer percent to avoid float error."""
    if not xs:
        return None
    xs = sorted(xs)
    k = -(-q_pct * len(xs) // 100)
    return xs[max(k, 1) - 1]


def read_rows(raw_path: Path) -> list[dict]:
    rows = []
    if raw_path.exists():
        with raw_path.open(encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    rows.append(json.loads(line))
    return rows


def level_stats(rows: list[dict], level_start_ms: int, warmup_s: int = WARMUP_S, measure_s: int = MEASURE_S) -> dict:
    lo = level_start_ms + warmup_s * 1000
    hi = lo + measure_s * 1000
    counted = [r for r in rows if lo <= parse_iso_ms(r["t_start"]) < hi]
    ok = [r for r in counted if r.get("error") is None]
    errors = len(counted) - len(ok)
    ttfts, speeds, tokens = [], [], 0
    for r in ok:
        ts, tf, te = parse_iso_ms(r["t_start"]), parse_iso_ms(r["t_first"]), parse_iso_ms(r["t_end"])
        ttft, speed = derived(ts, tf, te, r["completion_tokens"])
        ttfts.append(ttft)
        speeds.append(speed)
        tokens += int(r["completion_tokens"])
    ttft_p95 = nearest_rank(ttfts, 95)
    speed_p5 = nearest_rank(speeds, 5)
    err_pct = (errors * 100 / len(counted)) if counted else 100.0
    passed = bool(counted and ok
                  and ttft_p95 <= SLO["ttft_p95_ms_max"]
                  and speed_p5 >= SLO["speed_p5_tps_min"]
                  and errors * 100 < len(counted) * SLO["error_rate_pct_lt"])  # error rate < 1 % in integers
    return {
        "requests": len(counted), "errors": errors, "error_rate_pct": round(err_pct, 4),
        "throughput_rps": round(len(ok) / measure_s, 4),
        "ttft_p95_ms": ttft_p95, "speed_p5_tps": None if speed_p5 is None else round(speed_p5, 4),
        "tokens_per_s": round(tokens / measure_s, 4), "pass": passed,
    }


def summarize_config(rows: list[dict], config: str, warmup_s: int = WARMUP_S, measure_s: int = MEASURE_S) -> dict:
    groups: dict[tuple[int, int], list[dict]] = {}
    for r in rows:
        if r.get("config") == config:
            groups.setdefault((int(r["n"]), int(r["run"])), []).append(r)
    levels = []
    for (n, run), rs in sorted(groups.items()):
        starts = {r["level_start"] for r in rs}
        if len(starts) != 1:
            raise SystemExit(f"{config} n={n} run={run}: rows carry {len(starts)} different level_start values")
        st = level_stats(rs, parse_iso_ms(starts.pop()), warmup_s, measure_s)
        levels.append({"n": n, "run": run, **st})
    capacity = max([lv["n"] for lv in levels if lv["run"] == 1 and lv["pass"]], default=0)
    return {"capacity": capacity, "levels": levels}


def summarize_failover(rows: list[dict], timeline: dict | None) -> dict | None:
    fr = [r for r in rows if r.get("config") == "failover"]
    if not fr or not timeline or not timeline.get("t0_utc") or not timeline.get("stop_utc"):
        return None
    t0 = parse_iso_ms(timeline["t0_utc"])
    out = {"n_users": int(timeline.get("n_users") or fr[0]["n"])}
    for key in ("0_30", "30_40", "40_90"):
        out[f"errors_{key}"] = 0
        out[f"stream_broken_{key}"] = 0
    for r in fr:
        dt = (parse_iso_ms(r["t_start"]) - t0) / 1000.0
        if dt < 0 or dt >= 90:
            continue
        key = "0_30" if dt < 30 else ("30_40" if dt < 40 else "40_90")
        if key == "0_30":
            # a request started before second 30 that had not finished when the upstream stopped
            # belongs to [30, 40)
            stop = parse_iso_ms(timeline["stop_utc"])
            end = parse_iso_ms(r.get("t_end"))
            if end is None or end > stop:
                key = "30_40"
        if r.get("error") is not None:
            out[f"errors_{key}"] += 1
        if r.get("stream_broken"):
            out[f"stream_broken_{key}"] += 1
    out["pass"] = out["errors_40_90"] == 0
    return out


def write_summary(out_dir: Path) -> dict:
    raw_path = out_dir / "loadgen_raw.jsonl"
    sum_path = out_dir / "summary.json"
    rows = read_rows(raw_path)
    try:
        summary = json.loads(sum_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        summary = {}
    warmup_s, measure_s = (1, 2) if os.environ.get("SMOKE") == "1" else (WARMUP_S, MEASURE_S)
    summary["window_s"] = {"warmup": warmup_s, "measure": measure_s}
    summary["slo"] = {"ttft_p95_ms": SLO["ttft_p95_ms_max"], "speed_p5_tps": SLO["speed_p5_tps_min"],
                      "error_rate_pct_lt": SLO["error_rate_pct_lt"]}
    for c in CONFIGS:
        if any(r.get("config") == c for r in rows):
            summary[c] = summarize_config(rows, c, warmup_s, measure_s)
    try:
        timeline = json.loads((out_dir / "failover_timeline.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        timeline = None
    fo = summarize_failover(rows, timeline)
    if fo is not None:
        summary["failover"] = fo
    tmp = sum_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, sum_path)
    return summary


# ----------------------------------------------------------------------------- main benchmark
async def resolve_model(session, base: str, headers: dict, want: str) -> str:
    if want != "auto":
        return want
    async with session.get(base + "/v1/models", headers=headers) as r:
        if r.status != 200:
            raise SystemExit(f"GET /v1/models through NGINX returned {r.status}")
        ids = [m["id"] for m in (await r.json()).get("data", [])]
    for pref in ("trained", "stormeye"):  # LoRA name in cluster.sh / DESIGN §2.4
        if pref in ids:
            return pref
    if not ids:
        raise SystemExit("/v1/models returned no model")
    return ids[0]


def next_run(rows: list[dict], config: str, n: int) -> int:
    return 1 + max([int(r["run"]) for r in rows if r.get("config") == config and int(r["n"]) == n], default=0)


async def benchmark(a) -> dict:
    out_dir = Path(a.out_dir).expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_path = out_dir / "loadgen_raw.jsonl"
    prompt = load_prompt(Path(a.prompt).expanduser())
    image_size = a.image_size or default_image_size()
    order, urls = load_items(Path(a.hidden_dir).expanduser(), Path(a.manifest).expanduser(), a.nonce,
                             image_size, verify_sha=not a.no_verify)
    phase_file = hw_root() / "PHASE"
    if phase_file.exists() and phase_file.read_text().strip() not in ("load", "failover") and not a.selftest_mode:
        print(f"warning: {phase_file} = {phase_file.read_text().strip()!r}, expected 'load'", file=sys.stderr)
    key = a.api_key if a.api_key is not None else read_api_key(Path(a.api_key_file).expanduser() if a.api_key_file else None)
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {key}"}
    base = a.base_url.rstrip("/")
    url = base + "/v1/chat/completions"
    raise_nofile()
    existing = read_rows(raw_path)
    print(f"[loadgen] config={a.config} items={len(order)} image_size={image_size} "
          f"prompt={a.prompt} sha256={prompt['sha256'][:12]} ({prompt['source']})", flush=True)

    fails_in_a_row = 0
    results = []
    raw_f = raw_path.open("a", encoding="utf-8")
    try:
        async with make_session(max(a.levels)) as session:
            model = await resolve_model(session, base, headers, a.model)
            bodies = {i: json.dumps(build_body(model, prompt, urls[i], stream=True, logprobs=not a.no_logprobs),
                                    ensure_ascii=False).encode("utf-8") for i in order}
            print(f"[loadgen] model={model} levels={a.levels} warmup={a.warmup}s measure={a.measure}s", flush=True)
            for n in a.levels:
                run = next_run(existing, a.config, n)
                level_rows: list[dict] = []

                def on_row(row, _lr=level_rows):
                    raw_f.write(json.dumps(row, ensure_ascii=False) + "\n")
                    raw_f.flush()
                    _lr.append(row)

                start = now_ms()
                print(f"[loadgen] {iso_ms(start)} level n={n} run={run} start", flush=True)
                await closed_loop(session=session, url=url, headers=headers, bodies=bodies, order=order,
                                  config=a.config, n=n, run=run, level_start_ms=start,
                                  stop_start_ms=start + (a.warmup + a.measure) * 1000, on_row=on_row,
                                  timeout_s=a.timeout)
                existing.extend(level_rows)
                st = level_stats(level_rows, start, a.warmup, a.measure)
                results.append({"n": n, "run": run, **st})
                print(f"[loadgen] n={n} run={run} counted={st['requests']} err={st['error_rate_pct']}% "
                      f"ttft_p95={st['ttft_p95_ms']}ms speed_p5={st['speed_p5_tps']}tps "
                      f"rps={st['throughput_rps']} tok/s={st['tokens_per_s']} pass={st['pass']}", flush=True)
                fails_in_a_row = 0 if st["pass"] else fails_in_a_row + 1
                if fails_in_a_row >= 2:
                    print("[loadgen] SLO failed on 2 consecutive levels, stopping", flush=True)
                    break
    finally:
        raw_f.close()
    if a.warmup == WARMUP_S and a.measure == MEASURE_S:
        summary = write_summary(out_dir)
        print(f"[loadgen] capacity {a.config} = {summary[a.config]['capacity']} -> {out_dir / 'summary.json'}", flush=True)
    else:
        print("[loadgen] non-standard warm-up/measure: summary.json not written", flush=True)
    return {"levels": results}


def parse_args(argv=None):
    root = hw_root()
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0],
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", choices=CONFIGS, help="serving profile that cluster.sh started")
    ap.add_argument("--base-url", default="http://127.0.0.1:8080", help="NGINX only (never 8001/8002)")
    ap.add_argument("--model", default=os.environ.get("LOADGEN_MODEL", "auto"),
                    help="served model name; auto = 'trained' if listed by /v1/models else the first id")
    ap.add_argument("--hidden-dir", default=str(root / "hidden_eval"))
    ap.add_argument("--manifest", default=None, help="default <hidden-dir>/manifest.csv")
    ap.add_argument("--prompt", default=str(root / "results" / "train" / "prompt.md"))
    ap.add_argument("--image-size", type=int, default=0, help="0 = image_size of train-config.json (else 256)")
    ap.add_argument("--out-dir", default=str(root / "results" / "serving"))
    ap.add_argument("--api-key", default=None, help=argparse.SUPPRESS)
    ap.add_argument("--api-key-file", default=os.environ.get("STORMEYE_API_KEY_FILE"))
    ap.add_argument("--nonce", default=NONCE)
    ap.add_argument("--levels", default=",".join(map(str, LEVELS)))
    ap.add_argument("--warmup", type=int, default=WARMUP_S)
    ap.add_argument("--measure", type=int, default=MEASURE_S)
    ap.add_argument("--timeout", type=float, default=TIMEOUT_S)
    ap.add_argument("--no-logprobs", action="store_true", help="drop logprobs from the body (default keeps the real system body)")
    ap.add_argument("--no-verify", action="store_true", help="skip sha256 check against manifest.csv")
    ap.add_argument("--summarize-only", action="store_true", help="rebuild summary.json from loadgen_raw.jsonl")
    ap.add_argument("--selftest", action="store_true", help="run against a local mock SSE server (no GPU)")
    a = ap.parse_args(argv)
    a.levels = [int(x) for x in str(a.levels).split(",") if x.strip()]
    a.manifest = a.manifest or str(Path(a.hidden_dir) / "manifest.csv")
    a.selftest_mode = False
    if not (a.summarize_only or a.selftest) and not a.config:
        ap.error("--config c1|c2|c3 is required")
    return a


# ----------------------------------------------------------------------------- selftest (mock vLLM behind "NGINX")
async def _selftest() -> int:
    import uuid
    from aiohttp import web
    from PIL import Image

    inflight = {"n": 0}
    seen = []

    async def models(_req):
        return web.json_response({"data": [{"id": "Qwen/Qwen3-VL-2B-Instruct"}, {"id": "trained"}]})

    async def chat(req):
        if req.headers.get("Authorization") != "Bearer test-key":
            return web.json_response({"error": "unauthorized"}, status=401)
        body = await req.json()
        seen.append(body)
        inflight["n"] += 1
        try:
            resp = web.StreamResponse(headers={"X-Request-Id": uuid.uuid4().hex, "X-Upstream": "127.0.0.1:8001",
                                               "Content-Type": "text/event-stream"})
            await resp.prepare(req)
            await asyncio.sleep(0.25 * inflight["n"])  # ttft grows with concurrency -> SLO breaks at n=8
            def sse(o):
                return ("data: " + json.dumps(o, ensure_ascii=False) + "\n\n").encode()
            await resp.write(sse({"choices": [{"index": 0, "delta": {"role": "assistant", "content": ""}}]}))
            toks = ['{"', 'label', '":', ' "', 'dam', 'aged', '",', ' "summary_th": "x"', '}']
            for t in toks:
                await resp.write(sse({"choices": [{"index": 0, "delta": {"content": t}}]}))
                await asyncio.sleep(0.005)
            await resp.write(sse({"choices": [], "usage": {"completion_tokens": len(toks)}}))
            await resp.write(b"data: [DONE]\n\n")
            return resp
        finally:
            inflight["n"] -= 1

    app = web.Application(client_max_size=64 << 20)
    app.router.add_get("/v1/models", models)
    app.router.add_post("/v1/chat/completions", chat)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]

    with tempfile.TemporaryDirectory(prefix="loadgen-selftest-") as td:
        td = Path(td)
        hid = td / "hidden_eval"
        hid.mkdir()
        ids = [f"id{k:02d}" for k in range(6)]
        with (hid / "manifest.csv").open("w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["id", "sha256"])
            for k, i in enumerate(ids):
                buf = io.BytesIO()
                Image.new("RGB", (128, 128), (k * 30, 90, 160)).save(buf, format="PNG")
                (hid / f"{i}.png").write_bytes(buf.getvalue())
                w.writerow([i, hashlib.sha256(buf.getvalue()).hexdigest()])
        (td / "prompt.md").write_text("# prompt\n\n```json\n" + json.dumps(
            {"messages": [{"role": "system", "content": DESIGN_SYSTEM_PROMPT},
                          {"role": "user", "content": [{"type": "image_url", "image_url": {"url": "<img>"}},
                                                       {"type": "text", "text": DESIGN_USER_TEXT}]}]},
            ensure_ascii=False, indent=1) + "\n```\n", encoding="utf-8")
        out = td / "serving"
        a = parse_args(["--config", "c2", "--base-url", f"http://127.0.0.1:{port}", "--hidden-dir", str(hid),
                        "--prompt", str(td / "prompt.md"), "--out-dir", str(out), "--image-size", "256",
                        "--levels", "1,2,4,8,16,32", "--warmup", "1", "--measure", "3", "--timeout", "10"])
        a.api_key = "test-key"
        a.selftest_mode = True
        res = await benchmark(a)
        rows = read_rows(out / "loadgen_raw.jsonl")
        ns = [lv["n"] for lv in res["levels"]]
        problems = []
        if ns != [1, 2, 4, 8, 16]:
            problems.append(f"levels run {ns}, expected stop after 8,16 fail")
        if [lv["pass"] for lv in res["levels"]] != [True, True, True, False, False]:
            problems.append(f"pass pattern {[lv['pass'] for lv in res['levels']]}")
        b = seen[0]
        if not (b["stream"] and b["stream_options"] == {"include_usage": True} and b["temperature"] == 0
                and b["max_tokens"] == 128 and b["model"] == "trained"
                and b["messages"][0]["content"] == DESIGN_SYSTEM_PROMPT
                and b["messages"][1]["content"][1]["text"] == DESIGN_USER_TEXT):
            problems.append("request body differs from the protocol")
        img = Image.open(io.BytesIO(base64.b64decode(b["messages"][1]["content"][0]["image_url"]["url"].split(",", 1)[1])))
        if img.size != (256, 256):
            problems.append(f"image size {img.size}")
        order = order_ids(ids)
        first = [r for r in rows if r["n"] == 4 and r["user"] == 3][:2]
        if [r["item_id"] for r in first] != [order[3 % 6], order[4 % 6]]:
            problems.append("ORDER[(u+j) % L] mapping wrong")
        need = {"tag", "config", "n", "run", "user", "item_id", "level_start", "request_id", "x_upstream", "status",
                "t_start", "t_first", "t_end", "completion_tokens", "stream_broken", "error"}
        if any(need - r.keys() for r in rows) or any(len(r["request_id"] or "") != 32 for r in rows):
            problems.append("row schema / request_id")
        # percentile helper against the spec example (20 values -> ranks 19 and 1)
        if nearest_rank(list(range(1, 21)), 95) != 19 or nearest_rank(list(range(1, 21)), 5) != 1:
            problems.append("nearest_rank")
        # summary recomputation from the raw file (standard 10+60 windows do not apply to this short run,
        # so check the same functions with the short windows instead)
        for lv in res["levels"]:
            rs = [r for r in rows if r["n"] == lv["n"]]
            st = level_stats(rs, parse_iso_ms(rs[0]["level_start"]), 1, 3)
            if st["pass"] != lv["pass"] or st["requests"] != lv["requests"]:
                problems.append(f"recompute mismatch n={lv['n']}")
        # second invocation of the same level gets run=2
        if next_run(rows, "c2", 1) != 2:
            problems.append("run numbering")
        # broken-stream handling: a server that closes before [DONE]
        async def broken(req):
            resp = web.StreamResponse(headers={"X-Request-Id": "f" * 32, "X-Upstream": "127.0.0.1:8002"})
            await resp.prepare(req)
            await resp.write(b'data: {"choices":[{"delta":{"content":"{\\""}}]}\n\n')
            req.transport.close()
            return resp
        app2 = web.Application()
        app2.router.add_post("/v1/chat/completions", broken)
        r2 = web.AppRunner(app2)
        await r2.setup()
        s2 = web.TCPSite(r2, "127.0.0.1", 0)
        await s2.start()
        p2 = s2._server.sockets[0].getsockname()[1]
        async with make_session(1) as sess:
            br = await stream_request(sess, f"http://127.0.0.1:{p2}/v1/chat/completions", {}, b"{}", 5)
            refused = await stream_request(sess, "http://127.0.0.1:9/v1/chat/completions", {}, b"{}", 5)
        if not (br["stream_broken"] and br["error"] and br["x_upstream"] == "127.0.0.1:8002"):
            problems.append(f"broken stream not detected: {br}")
        if not (refused["status"] == 0 and refused["error"] and refused["request_id"] is None):
            problems.append(f"connect error row wrong: {refused}")
        await r2.cleanup()
        # failover bucketing
        t0 = now_ms()
        fo_rows = [
            {"config": "failover", "n": 2, "t_start": iso_ms(t0 + 5000), "t_end": iso_ms(t0 + 6000), "error": None, "stream_broken": False},
            {"config": "failover", "n": 2, "t_start": iso_ms(t0 + 29500), "t_end": iso_ms(t0 + 31000), "error": "stream_broken: x", "stream_broken": True},
            {"config": "failover", "n": 2, "t_start": iso_ms(t0 + 45000), "t_end": iso_ms(t0 + 46000), "error": None, "stream_broken": False},
        ]
        fo = summarize_failover(fo_rows, {"t0_utc": iso_ms(t0), "stop_utc": iso_ms(t0 + 30000), "n_users": 2})
        if not (fo["errors_30_40"] == 1 and fo["stream_broken_30_40"] == 1 and fo["errors_0_30"] == 0 and fo["pass"]):
            problems.append(f"failover bucketing {fo}")
    await runner.cleanup()
    if problems:
        print("SELFTEST FAIL:\n  " + "\n  ".join(problems))
        return 1
    print(f"SELFTEST OK: {len(rows)} rows, levels {ns}, capacity(short windows)=4, broken/refused/failover checks pass")
    return 0


def main(argv=None) -> int:
    a = parse_args(argv)
    if a.selftest:
        return asyncio.run(_selftest())
    if a.summarize_only:
        s = write_summary(Path(a.out_dir).expanduser())
        print(json.dumps({k: (v.get("capacity") if isinstance(v, dict) and "capacity" in v else v)
                          for k, v in s.items()}, ensure_ascii=False))
        return 0
    base = a.base_url.rstrip("/")
    expected_port = os.environ.get("STORMEYE_NGINX_PORT", "8080")
    if not re.match(rf"^https?://(127\.0\.0\.1|localhost):{re.escape(expected_port)}$", base):
        print(f"warning: base URL {base} is not NGINX 127.0.0.1:8080", file=sys.stderr)
    asyncio.run(benchmark(a))
    return 0


if __name__ == "__main__":
    sys.exit(main())

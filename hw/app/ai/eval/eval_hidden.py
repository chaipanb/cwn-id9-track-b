#!/usr/bin/env python3
"""Evaluate StormEye baseline and LoRA models through the NGINX endpoint.

Runs baseline then trained in manifest ORDER, four requests at a time. It also
evaluates public validation rows for M3 and writes results/train/val_predictions.jsonl.
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import hashlib
import json
import math
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "bench"))
import loadgen  # noqa: E402

TAG = "hw-9b-yxyyt5"
NONCE = "yxyyt5ohpmon"
BASE_MODEL = "Qwen/Qwen3-VL-2B-Instruct"
if os.environ.get("SMOKE") == "1":
    BASE_MODEL = os.environ.get("BASE_MODEL", "smoke/tiny-qwen-vl-compatible")
URL = os.environ.get("STORMEYE_BASE_URL", "http://127.0.0.1:8080").rstrip("/") + "/v1/chat/completions"
TIMEOUT = 60
CONCURRENCY = 4


def utc_ms() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def pct_from_logprobs(label: str, values: list[dict]) -> int:
    conf = math.exp(sum(float(x["logprob"]) for x in values))
    conf_pct = min(100, max(0, math.floor(conf * 100)))
    return conf_pct if label == "damaged" else 100 - conf_pct


def parse_completion(obj: dict) -> tuple[dict | None, dict, str | None]:
    choice = (obj.get("choices") or [{}])[0]
    text = (choice.get("message") or {}).get("content")
    if isinstance(text, list):
        text = "".join(p.get("text", "") for p in text if isinstance(p, dict))
    text = text if isinstance(text, str) else ""
    lp_content = ((choice.get("logprobs") or {}).get("content") or [])
    pieces = [str(x.get("token", "")) for x in lp_content]
    joined = "".join(pieces)
    # Isolate the token(s) that spell the label value, including tokenizer-specific
    # leading whitespace/quotes in the token text. Preserve their exact logprobs.
    marker = '"label"'
    marker_pos = joined.find(marker)
    label_start = joined.find('"', marker_pos + len(marker)) + 1 if marker_pos >= 0 else -1
    label_end = joined.find('"', label_start) if label_start >= 0 else -1
    selected, cursor = [], 0
    if label_start >= 0 and label_end > label_start:
        for token, entry in zip(pieces, lp_content):
            begin, end = cursor, cursor + len(token)
            if end > label_start and begin < label_end and entry.get("logprob") is not None:
                selected.append({"token": token, "logprob": float(entry["logprob"])})
            cursor = end
    raw = {"text": text, "logprobs": selected,
           "completion_tokens": int((obj.get("usage") or {}).get("completion_tokens") or 0)}
    try:
        parsed = json.loads(text.strip())
        if not isinstance(parsed, dict):
            raise ValueError("completion is not an object")
        label = parsed.get("label")
        summary = parsed.get("summary_th")
        if label not in ("damaged", "undamaged") or not isinstance(summary, str):
            raise ValueError("invalid label or summary_th")
        if not selected:
            raise ValueError("label token logprobs missing")
        answer = {"label": label, "p_pct": pct_from_logprobs(label, selected),
                  "summary_len": min(2000, len(summary.strip()))}
        return answer, raw, None
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        return None, raw, f"invalid completion: {exc}"


def api_key(path: Path | None) -> str:
    value = os.environ.get("VLLM_API_KEY") or os.environ.get("AI_API_KEY")
    if not value and path and path.is_file():
        value = path.read_text(encoding="utf-8").strip()
    if not value:
        raise SystemExit("API key missing: set VLLM_API_KEY/AI_API_KEY or STORMEYE_API_KEY_FILE")
    return value


async def request_one(session, sem, model: str, prompt: dict, data_url: str, key: str) -> dict:
    start, t_send = time.monotonic(), utc_ms()
    result = {"t_send": t_send, "t_recv": None, "status": 0, "request_id": None,
              "x_upstream": None, "raw": None, "answer": None, "error": None}
    body = loadgen.build_body(model, prompt, data_url, stream=False, logprobs=True)
    try:
        import aiohttp
        timeout = aiohttp.ClientTimeout(total=TIMEOUT)
        async with sem:
            async with session.post(URL, json=body, headers={"Authorization": f"Bearer {key}"},
                                    timeout=timeout) as response:
                result["status"] = response.status
                result["request_id"] = response.headers.get("X-Request-Id")
                result["x_upstream"] = response.headers.get("X-Upstream")
                result["t_recv"] = utc_ms()
                if response.status != 200:
                    await response.read()
                    result["error"] = f"http {response.status}"
                else:
                    obj = await response.json()
                    answer, raw, error = parse_completion(obj)
                    result.update(raw=raw, answer=answer, error=error)
    except Exception as exc:  # one record per id; no retries per spec
        result["t_recv"] = utc_ms()
        result["error"] = f"{type(exc).__name__}: {exc}"[:300]
    if result["t_recv"] is None:
        result["t_recv"] = utc_ms()
    return result


async def evaluate(rows: list[dict], model_key: str, model_name: str, prompt: dict,
                   key: str, concurrency: int, on_result=None) -> list[dict]:
    import aiohttp
    sem = asyncio.Semaphore(concurrency)
    connector = aiohttp.TCPConnector(limit=concurrency)
    async with aiohttp.ClientSession(connector=connector) as session:
        async def one(row):
            result = await request_one(session, sem, model_name, prompt, row["data_url"], key)
            record = {"tag": TAG, "id": row["id"], "model": model_key, **result,
                      **({"truth": row["truth"]} if "truth" in row else {})}
            if on_result:
                on_result(record)
            return record
        tasks = [asyncio.create_task(one(r)) for r in rows]
        # Preserve manifest order in the returned value; on_result persists each completed
        # request immediately so a long evaluation is observable and resumable evidence exists.
        return await asyncio.gather(*tasks)


def live_writer(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    f = path.open("w", encoding="utf-8")
    def write(record):
        f.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
        f.flush()
    return f, write


def write_jsonl(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        for record in records:
            f.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
    os.replace(tmp, path)


def validation_rows(data_dir: Path, image_size: int) -> list[dict]:
    """Re-fetch the public dataset rows and map only the prepared validation IDs."""
    if os.environ.get("SMOKE") == "1":
        rows = []
        with (data_dir / "val.jsonl").open(encoding="utf-8") as f:
            for line in f:
                item = json.loads(line)
                data = (data_dir / "images" / f"{item['id']}.png").read_bytes()
                label = item["label"]
                rows.append({"id": str(item["id"]), "data_url": loadgen.encode_image(data, image_size),
                             "truth": {"label": label, "p_pct": 100 if label == "damaged" else 0,
                                       "summary_len": len(item.get("summary_th", "").strip())}})
        return rows
    from datasets import Image as HFImage, load_dataset
    ds = load_dataset("jonathan-roberts1/Satellite-Images-of-Hurricane-Damage", split="train",
                      token=os.environ.get("HF_TOKEN") or None).cast_column("image", HFImage(decode=False))
    wanted = {}
    with (data_dir / "val.jsonl").open(encoding="utf-8") as f:
        for line in f:
            item = json.loads(line)
            wanted[str(item["id"])] = item
    rows = []
    for i, ex in enumerate(ds):
        item = wanted.get(str(i))
        if item is None:
            continue
        image = ex["image"]
        data = image.get("bytes")
        if data is None:
            with open(image["path"], "rb") as f:
                data = f.read()
        if hashlib.sha256(data).hexdigest() != item["sha256"]:
            raise SystemExit(f"validation row {i}: sha256 differs from prepared split")
        label = "damaged" if int(ex["label"]) == 0 else "undamaged"
        # Public ground truth label; p_pct is a deterministic 100/0 representation for
        # the label field, while model confidence remains in answer/raw.
        rows.append({"id": str(i), "data_url": loadgen.encode_image(data, image_size),
                     "truth": {"label": label, "p_pct": 100 if label == "damaged" else 0,
                               "summary_len": len(item["summary_th"].strip())}})
    if len(rows) != len(wanted):
        raise SystemExit(f"validation data incomplete: found {len(rows)} of {len(wanted)} rows")
    return rows


def main() -> None:
    home = Path.home()
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--hidden-dir", type=Path, default=Path(os.environ.get("HIDDEN_EVAL_DIR", home / "hw/hidden_eval")))
    ap.add_argument("--manifest", type=Path, default=None)
    ap.add_argument("--prompt", type=Path, default=home / "hw/results/train/prompt.md")
    ap.add_argument("--train-out", type=Path, default=home / "hw/results/train")
    ap.add_argument("--quality-out", type=Path, default=home / "hw/results/quality")
    ap.add_argument("--data-dir", type=Path, default=Path(os.environ.get("STORMEYE_DATA", home / "hw/data/stormeye")))
    ap.add_argument("--image-size", type=int, default=None)
    ap.add_argument("--concurrency", type=int, default=CONCURRENCY)
    ap.add_argument("--api-key-file", type=Path, default=Path(os.environ.get("STORMEYE_API_KEY_FILE", home / "hw/secrets/serving_api_key")))
    ap.add_argument("--skip-validation", action="store_true")
    a = ap.parse_args()
    manifest = a.manifest or (a.hidden_dir / "manifest.csv")
    config_path = a.train_out / "train-config.json"
    config = json.loads(config_path.read_text()) if config_path.exists() else {}
    image_size = a.image_size or int(config.get("image_size", 256))
    prompt = loadgen.load_prompt(a.prompt)
    key = api_key(a.api_key_file)
    ids, urls = loadgen.load_items(a.hidden_dir, manifest, NONCE, image_size)
    hidden_rows = [{"id": iid, "data_url": urls[iid]} for iid in ids]
    print(f"hidden evaluation: {len(hidden_rows)} ids, image_size={image_size}; baseline then trained", flush=True)
    base_file, write_base = live_writer(a.quality_out / "baseline_predictions.jsonl")
    try:
        baseline = asyncio.run(evaluate(hidden_rows, "baseline", BASE_MODEL, prompt, key, a.concurrency, write_base))
    finally:
        base_file.close()
    trained_file, write_trained = live_writer(a.quality_out / "predictions.jsonl")
    try:
        trained = asyncio.run(evaluate(hidden_rows, "trained", "trained", prompt, key, a.concurrency, write_trained))
    finally:
        trained_file.close()
    if not a.skip_validation:
        val_rows = validation_rows(a.data_dir, image_size)
        val_order = loadgen.order_ids([r["id"] for r in val_rows], NONCE)
        by_id = {r["id"]: r for r in val_rows}
        val_rows = [by_id[i] for i in val_order]
        print(f"validation evaluation: {len(val_rows)} ids, baseline then trained", flush=True)
        val_file, write_val = live_writer(a.train_out / "val_predictions.jsonl")
        try:
            val_base = asyncio.run(evaluate(val_rows, "baseline", BASE_MODEL, prompt, key, a.concurrency, write_val))
            val_trained = asyncio.run(evaluate(val_rows, "trained", "trained", prompt, key, a.concurrency, write_val))
        finally:
            val_file.close()
    print(f"wrote {a.quality_out / 'baseline_predictions.jsonl'} and {a.quality_out / 'predictions.jsonl'}", flush=True)


if __name__ == "__main__":
    main()

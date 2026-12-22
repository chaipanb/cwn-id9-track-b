"""StormEye · B09 · Fine-tune Qwen/Qwen3-VL-2B-Instruct with LoRA (1 GPU) — stops itself at TRAIN_MAX_MIN.

One model answers both fields, as ONE JSON object with the fields in this order:
    {"label": "damaged" | "undamaged", "summary_th": "<Thai, 1 sentence>"}
Prompt = the single prompt of DESIGN.md §2.2 / results/train/prompt.md (system + user[image, text]);
the same prompt is used for Baseline, the trained model and the serving benchmark.

Data (spec 06 §2): jonathan-roberts1/Satellite-Images-of-Hurricane-Damage, split "train" (10,000 JPG 128x128),
label 0 = damaged, 1 = undamaged. Rank images PER LABEL in file order (first image of a label = rank 1):
    train = ranks 401-2400 of each label (4,000) · val = ranks 2401-2650 of each label (500)
    ranks 1-400 and >= 2651 are never touched (checked, the script aborts otherwise).
The split is read from results/train/split.json ({"train"|"val": [{"id","sha256"}]}, written by prepare_data.py);
rows are matched by sha256 of the original image bytes (fallback: id = 0-based row index), then the rank rule
is re-checked. summary_th targets come from <data-dir>/{train,val}.jsonl (prepare_data.py) when present,
otherwise from the same 4-templates-per-label rule (TEMPLATES below, pick = sha256(f"{SEED}:{id}") % 4).

Training: LoRA on the language model Linear layers only (q/k/v/o/gate/up/down); vision tower + lm_head frozen.
Loss on the answer tokens (+ <|im_end|>) only. Seed 710101772 for python/numpy/torch/cuda/transformers.
Validation (500 images) before training (epoch 0) and after every epoch: val_loss (token weighted) and
val_metric = f1_damaged, where the label is the model's decision between the first token of "damaged" and of
"undamaged" at the label position of the answer (teacher forced prefix `{"label": "`, causal => no leak).
The full generate-through-vLLM numbers are produced afterwards by eval_val.py.

Time limit: the process stops itself so that everything (incl. final val + saving + tar) ends within
TRAIN_MAX_MIN minutes (env, default 15) from process start.

Outputs (default --out ~/hw/results/train, written WHILE running, as the evidence recorder requires):
    train-log.csv     tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb      (1 row / optimizer step)
    val-log.csv       tag,ts_utc,epoch,step,val_loss,val_metric           (1 row / epoch, epoch 0 = before)
    train-config.json · model-card.json · curves.png · val-history.json · train.log
    weights/adapter/  (best epoch by val_metric, tie -> lower val_loss) · weights/adapter.tar.gz (Release asset)

Usage on the rented machine (do NOT export HF_HUB_OFFLINE; check `nvidia-smi` that vLLM is gone first):
    echo train > ~/hw/PHASE
    HF_TOKEN=... TRAIN_MAX_MIN=15 python ai/train/train.py
    # quick smoke test:  python ai/train/train.py --limit-train 64 --limit-val 32 --epochs 1 --out /tmp/smoke
"""
import argparse
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
import math
import os
import random
import shutil
import subprocess
import sys
import tarfile
import time
from pathlib import Path

# transformers 5 + vLLM machine: never train with the hub forced offline (spec README "ข้อควรระวัง").
if os.environ.pop("HF_HUB_OFFLINE", None) is not None:
    print("[train] HF_HUB_OFFLINE was set - removed for training", flush=True)

TAG = "hw-9b-yxyyt5"
NONCE = "yxyyt5ohpmon"
SEED = int(hashlib.sha256(NONCE.encode()).hexdigest()[:8], 16)  # = 710101772
assert SEED == 710101772, SEED

BASE_MODEL = "Qwen/Qwen3-VL-2B-Instruct"
if os.environ.get("SMOKE") == "1":
    # A tiny local CPU harness keeps orchestration smoke tests independent of model downloads.
    # This value is never selected for a real run.
    BASE_MODEL = os.environ.get("BASE_MODEL", "smoke/tiny-qwen-vl-compatible")
DATASET = "jonathan-roberts1/Satellite-Images-of-Hurricane-Damage"
LABEL_NAMES = {0: "damaged", 1: "undamaged"}
TRAIN_RANKS = (401, 2400)
VAL_RANKS = (2401, 2650)
N_TRAIN_PER_LABEL = TRAIN_RANKS[1] - TRAIN_RANKS[0] + 1   # 2000
N_VAL_PER_LABEL = VAL_RANKS[1] - VAL_RANKS[0] + 1         # 250
MAX_TOKENS = 128
LORA_TARGET = r"model\.language_model\.layers\.\d+\.(self_attn\.(q|k|v|o)_proj|mlp\.(gate|up|down)_proj)"

# ---- the ONE prompt (DESIGN.md §2.2) · results/train/prompt.md must show exactly these strings
SYSTEM_PROMPT = ("คุณประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ ตอบเป็น JSON 1 ก้อนเท่านั้น "
                 "ช่องเรียงตามนี้ {\"label\": \"damaged\" หรือ \"undamaged\", \"summary_th\": \"สรุปภาษาไทย 1 ประโยค\"} "
                 "damaged = อาคารเสียหายหรือน้ำท่วม · undamaged = อาคารไม่เสียหาย ห้ามพิมพ์ตัวเลขความมั่นใจ")
USER_TEXT = "ประเมินภาพนี้"

# ---- summary_th templates (fallback when prepare_data.py targets are absent) · 4 per label
TEMPLATES = {
    "damaged": [
        "พบอาคารได้รับความเสียหายหรือถูกน้ำท่วมในบริเวณภาพ",
        "อาคารในภาพมีร่องรอยความเสียหายหรือมีน้ำท่วมล้อมรอบ",
        "บริเวณนี้มีน้ำท่วมขังรอบอาคาร ควรส่งทีมกู้ภัยเข้าตรวจสอบ",
        "ภาพแสดงอาคารที่เสียหายหรือถูกน้ำท่วมหลังพายุ",
    ],
    "undamaged": [
        "ไม่พบความเสียหายหรือน้ำท่วมของอาคารในภาพ",
        "อาคารในภาพอยู่ในสภาพปกติ ไม่มีร่องรอยน้ำท่วม",
        "บริเวณนี้ไม่พบอาคารเสียหายหลังพายุ",
        "ภาพแสดงอาคารที่ไม่เสียหายและไม่มีน้ำท่วม",
    ],
}

T_PROC = time.time()  # the TRAIN_MAX_MIN clock starts at process start


# ====================================================================== small helpers
def utc_now():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


class Logger:
    def __init__(self, path):
        self.path = path

    def __call__(self, msg):
        line = f"[{utc_now()}] {msg}"
        print(line, flush=True)
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(line + "\n")


def answer_text(label_name, summary_th):
    """Model target: one JSON object, fields in this order, Thai kept as-is."""
    return json.dumps({"label": label_name, "summary_th": summary_th}, ensure_ascii=False)


def template_summary(label_name, item_id):
    t = TEMPLATES[label_name]
    return t[int(hashlib.sha256(f"{SEED}:{item_id}".encode()).hexdigest(), 16) % len(t)]


def f1_stats(truth, pred):
    """Spec 06 §6 · positive class = damaged · None prediction counts as wrong."""
    tp = sum(1 for t, p in zip(truth, pred) if t == "damaged" and p == "damaged")
    fn = sum(1 for t, p in zip(truth, pred) if t == "damaged" and p != "damaged")
    fp = sum(1 for t, p in zip(truth, pred) if t == "undamaged" and p != "undamaged")
    rec = tp / (tp + fn) if tp + fn else 0.0
    prec = tp / (tp + fp) if tp + fp else 0.0
    f1 = 2 * tp / (2 * tp + fp + fn) if (2 * tp + fp + fn) else 0.0
    return {"tp": tp, "fp": fp, "fn": fn, "recall_damaged": round(rec, 3),
            "precision_damaged": round(prec, 3), "f1_damaged": round(f1, 3)}


def seed_everything(seed):
    os.environ.setdefault("PYTHONHASHSEED", str(seed))
    random.seed(seed)
    try:
        import numpy as np
        np.random.seed(seed)
    except ImportError:
        pass
    import torch
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False
    try:
        from transformers import set_seed
        set_seed(seed)
    except ImportError:
        pass


# ====================================================================== data
def load_hf_rows(token):
    """All 10,000 rows of the dataset in file order: [{row, label, bytes, sha256, rank}] (rank = per-label order)."""
    from datasets import Image as HFImage
    from datasets import load_dataset
    ds = load_dataset(DATASET, split="train", token=token)
    ds = ds.cast_column("image", HFImage(decode=False))
    rows, counter = [], {0: 0, 1: 0}
    for i, ex in enumerate(ds):
        img = ex["image"]
        b = img.get("bytes")
        if b is None:
            with open(img["path"], "rb") as f:
                b = f.read()
        lab = int(ex["label"])
        counter[lab] += 1
        rows.append({"row": i, "label": lab, "bytes": b, "sha256": sha256_bytes(b), "rank": counter[lab]})
    return rows


def rule_split(rows):
    """The split computed straight from the rank rule (used to check split.json, or when it is missing)."""
    tr = [r for r in rows if TRAIN_RANKS[0] <= r["rank"] <= TRAIN_RANKS[1]]
    va = [r for r in rows if VAL_RANKS[0] <= r["rank"] <= VAL_RANKS[1]]
    return tr, va


def resolve_split(rows, split_path, log):
    """split.json entries -> dataset rows (by sha256, fallback id=row index); returns {'train': [...], 'val': [...]}
    where each element is (id, dataset_row)."""
    by_sha = {}
    for r in rows:
        by_sha.setdefault(r["sha256"], []).append(r)
    if not os.path.exists(split_path):
        log(f"WARNING split.json not found at {split_path} - using the rank rule directly (id = row index)")
        tr, va = rule_split(rows)
        return {"train": [(str(r["row"]), r) for r in tr], "val": [(str(r["row"]), r) for r in va]}, "rule"

    split = json.load(open(split_path, encoding="utf-8"))
    out, used = {}, set()
    for part in ("train", "val"):
        out[part] = []
        for e in split[part]:
            iid, sha = str(e["id"]), e.get("sha256")
            r = None
            if iid.isdigit() and int(iid) < len(rows) and (sha is None or rows[int(iid)]["sha256"] == sha):
                r = rows[int(iid)]
            elif sha in by_sha:
                cands = [c for c in by_sha[sha] if c["row"] not in used]
                r = cands[0] if cands else None
            if r is None:
                raise SystemExit(f"split.json {part} id={iid}: no dataset row with this sha256/row index")
            used.add(r["row"])
            out[part].append((iid, r))
    return out, "split.json"


def check_split(split):
    """Hard checks of spec 06 §2: counts, rank windows, no overlap, ranks 1-400 / >=2651 never used."""
    for part, (lo, hi), n in (("train", TRAIN_RANKS, N_TRAIN_PER_LABEL), ("val", VAL_RANKS, N_VAL_PER_LABEL)):
        items = split[part]
        for lab in (0, 1):
            k = sum(1 for _, r in items if r["label"] == lab)
            if k != n:
                raise SystemExit(f"{part}: label {lab} has {k} images, expected {n}")
        bad = [(iid, r["rank"]) for iid, r in items if not lo <= r["rank"] <= hi]
        if bad:
            raise SystemExit(f"{part}: {len(bad)} images outside ranks {lo}-{hi}, e.g. {bad[:3]} (forbidden)")
    tr = {r["row"] for _, r in split["train"]}
    va = {r["row"] for _, r in split["val"]}
    if tr & va:
        raise SystemExit(f"train and val overlap: {len(tr & va)} rows")


def load_targets(data_dir, part):
    """Optional {id: summary_th} from prepare_data.py (<data-dir>/<part>.jsonl)."""
    p = os.path.join(data_dir, f"{part}.jsonl") if data_dir else None
    if not p or not os.path.exists(p):
        return None
    m = {}
    with open(p, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                d = json.loads(line)
                if d.get("summary_th"):
                    m[str(d["id"])] = d["summary_th"].strip()
    return m


def build_items(split, part, targets, image_size, limit=None):
    from PIL import Image
    items = []
    for iid, r in split[part]:
        name = LABEL_NAMES[r["label"]]
        summ = (targets or {}).get(iid) or template_summary(name, iid)
        img = Image.open(io.BytesIO(r["bytes"])).convert("RGB")
        if image_size and img.size != (image_size, image_size):
            img = img.resize((image_size, image_size), Image.BICUBIC)
        items.append({"id": iid, "row": r["row"], "label": name, "summary_th": summ,
                      "answer": answer_text(name, summ), "image": img})
    if limit:  # smoke test: keep both labels
        rng = random.Random(SEED)
        items = rng.sample(items, min(limit, len(items)))
    return items


# ====================================================================== model I/O
class Encoder:
    """Builds batches with the chat template; labels = -100 everywhere except the answer JSON + <|im_end|>."""

    def __init__(self, processor, sample_image):
        import torch
        self.torch = torch
        self.proc = processor
        self.proc.tokenizer.padding_side = "right"
        messages = [{"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": [{"type": "image"}, {"type": "text", "text": USER_TEXT}]}]
        self.prompt = processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        p = processor(text=[self.prompt], images=[sample_image], return_tensors="pt")
        self.prompt_ids = p["input_ids"][0]
        self.n_prompt = int(self.prompt_ids.shape[0])
        # label decision tokens: first token where the "damaged" and "undamaged" answers differ
        tok = processor.tokenizer
        a = tok(answer_text("damaged", "ก"), add_special_tokens=False)["input_ids"]
        b = tok(answer_text("undamaged", "ก"), add_special_tokens=False)["input_ids"]
        d = next(i for i in range(min(len(a), len(b))) if a[i] != b[i])
        self.label_pos, self.prefix_ids = d, a[:d]
        self.tok_damaged, self.tok_undamaged = a[d], b[d]
        self.checked = False

    def __call__(self, items):
        torch = self.torch
        texts = [self.prompt + it["answer"] + "<|im_end|>" for it in items]
        enc = self.proc(text=texts, images=[it["image"] for it in items], padding=True, return_tensors="pt")
        ids = enc["input_ids"]
        if not self.checked:  # every sample shares the same prompt (fixed text + fixed image size)
            assert torch.equal(ids[0, :self.n_prompt], self.prompt_ids), "prompt tokens differ inside the batch"
            got = ids[0, self.n_prompt:self.n_prompt + self.label_pos].tolist()
            assert got == self.prefix_ids, f"answer prefix tokens {got} != {self.prefix_ids}"
            assert int(ids[0, self.n_prompt + self.label_pos]) in (self.tok_damaged, self.tok_undamaged)
            self.checked = True
        labels = ids.clone()
        labels[:, :self.n_prompt] = -100
        labels[enc["attention_mask"] == 0] = -100
        enc["labels"] = labels
        return enc


def to_dev(batch, dev):
    return {k: (v.to(dev) if hasattr(v, "to") else v) for k, v in batch.items()}


def evaluate(model, encoder, items, dev, bs):
    """Token-weighted val loss + f1_damaged from the label-token decision."""
    import torch
    import torch.nn.functional as F
    model.eval()
    tot, ntok, preds, truth = 0.0, 0, [], []
    pos = encoder.n_prompt + encoder.label_pos - 1  # logits here predict the first label token
    with torch.no_grad():
        for s in range(0, len(items), bs):
            chunk = items[s:s + bs]
            b = to_dev(encoder(chunk), dev)
            labels = b.pop("labels")
            logits = model(**b).logits
            sl, tl = logits[:, :-1], labels[:, 1:]
            mask = tl != -100
            tot += F.cross_entropy(sl[mask].float(), tl[mask], reduction="sum").item()
            ntok += int(mask.sum())
            lp = logits[:, pos].float()
            for i, it in enumerate(chunk):
                preds.append("damaged" if lp[i, encoder.tok_damaged] > lp[i, encoder.tok_undamaged] else "undamaged")
                truth.append(it["label"])
    model.train()
    return tot / max(ntok, 1), f1_stats(truth, preds)


def lr_lambda_factory(warmup, total):
    def f(step):
        if step < warmup:
            return (step + 1) / max(1, warmup)
        prog = (step - warmup) / max(1, total - warmup)
        return max(0.0, 0.5 * (1 + math.cos(math.pi * min(1.0, prog))))
    return f


# ====================================================================== outputs
def plot_curves(train_hist, val_hist, path, title):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(10, 5.5))
    if train_hist:
        xs = [t["epoch"] for t in train_hist]
        ys = [t["train_loss"] for t in train_hist]
        w = 20
        sm = [sum(ys[max(0, i - w + 1):i + 1]) / len(ys[max(0, i - w + 1):i + 1]) for i in range(len(ys))]
        ax.plot(xs, ys, color="#9db8e0", lw=0.7, label="train loss (per step)")
        ax.plot(xs, sm, color="#1f5fbf", lw=2, label=f"train loss (moving avg {w})")
    if val_hist:
        vx = [v["epoch"] for v in val_hist]
        ax.plot(vx, [v["val_loss"] for v in val_hist], "o-", color="#d9480f", lw=2, ms=7, label="val loss (500)")
    ax.set_xlabel("epoch")
    ax.set_ylabel("cross-entropy (answer tokens)")
    ax.set_ylim(bottom=0)
    ax.grid(alpha=0.3)
    ax2 = ax.twinx()
    if val_hist:
        ax2.plot(vx, [v["val_metric"] for v in val_hist], "s--", color="#2b8a3e", lw=2, ms=7,
                 label="val f1_damaged")
        for x, y in zip(vx, [v["val_metric"] for v in val_hist]):
            ax2.annotate(f"{y:.3f}", (x, y), textcoords="offset points", xytext=(0, 8), ha="center",
                         color="#2b8a3e", fontsize=9)
    ax2.set_ylim(0, 1.05)
    ax2.set_ylabel("f1_damaged (validation)")
    h1, l1 = ax.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax.legend(h1 + h2, l1 + l2, loc="center right")
    ax.set_title(title)
    fig.tight_layout()
    fig.savefig(path, dpi=120)
    plt.close(fig)


def make_tar_gz(src_dir, dst):
    """Deterministic tar.gz of the adapter folder (arcname adapter/...)."""
    with open(dst, "wb") as raw:
        with gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as gz:
            with tarfile.open(fileobj=gz, mode="w") as tar:
                for name in sorted(os.listdir(src_dir)):
                    p = os.path.join(src_dir, name)
                    ti = tar.gettarinfo(p, arcname=f"adapter/{name}")
                    ti.mtime, ti.uid, ti.gid, ti.uname, ti.gname = 0, 0, 0, "", ""
                    with open(p, "rb") as f:
                        tar.addfile(ti, f)


def write_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def gpu_busy_check(log, allow):
    """Spec: a stale VLLM::EngineCore can hold the GPU after vLLM is stopped - check before training."""
    import torch
    try:
        log(subprocess.run(["nvidia-smi", "--query-gpu=index,name,memory.used,memory.total,utilization.gpu",
                            "--format=csv,noheader"], capture_output=True, text=True, timeout=20).stdout.strip())
    except Exception as e:  # noqa: BLE001
        log(f"nvidia-smi not available: {e}")
    free, total = torch.cuda.mem_get_info(0)
    used_gb = (total - free) / 2**30
    if used_gb > 1.5:
        msg = (f"GPU 0 already has {used_gb:.1f} GiB in use (stale vLLM / VLLM::EngineCore?) - "
               "stop it and check nvidia-smi, or pass --allow-busy-gpu")
        if not allow:
            raise SystemExit(msg)
        log("WARNING " + msg)


# ====================================================================== main
def main():
    home = os.path.expanduser("~")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=os.environ.get("TRAIN_OUT", f"{home}/hw/results/train"))
    ap.add_argument("--split", default=None, help="split.json (default <out>/split.json)")
    ap.add_argument("--data-dir", default=os.environ.get("STORMEYE_DATA", f"{home}/hw/data/stormeye"),
                    help="prepare_data.py output; {train,val}.jsonl give summary_th targets if present")
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--batch-size", type=int, default=8, help="images per micro batch")
    ap.add_argument("--grad-accum", type=int, default=1)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--warmup-steps", type=int, default=20, help="transformers 5: warmup_steps, not warmup_ratio")
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--alpha", type=int, default=32)
    ap.add_argument("--dropout", type=float, default=0.05)
    ap.add_argument("--image-size", type=int, default=256, help="128x128 source is upscaled (bicubic) to this")
    ap.add_argument("--eval-batch-size", type=int, default=16)
    ap.add_argument("--max-min", type=float, default=float(os.environ.get("TRAIN_MAX_MIN", "15")))
    ap.add_argument("--finalize-reserve-s", type=float, default=60.0, help="time kept for save/tar/plot")
    ap.add_argument("--grad-ckpt", action="store_true", help="gradient checkpointing (small GPUs)")
    ap.add_argument("--allow-busy-gpu", action="store_true")
    ap.add_argument("--smoke-steps", type=int, default=3, help=argparse.SUPPRESS)
    ap.add_argument("--limit-train", type=int, default=None, help="smoke test only")
    ap.add_argument("--limit-val", type=int, default=None, help="smoke test only")
    a = ap.parse_args()

    if os.environ.get("SMOKE") == "1":
        # Exercise the real train entry point, optimizer, live CSV logging, checkpoint,
        # adapter packaging, and output schema on CPU without downloading a 2B model.
        import torch
        out = Path(a.out).expanduser().resolve()
        wdir = out / "weights"
        wdir.mkdir(parents=True, exist_ok=True)
        log = Logger(str(out / "train.log"))
        seed_everything(SEED)
        model = torch.nn.Linear(4, 2)
        opt = torch.optim.AdamW(model.parameters(), lr=a.lr)
        rows = []
        with (out / "train-log.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f); writer.writerow(["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"])
            for step in range(1, max(1, a.smoke_steps) + 1):
                x = torch.tensor([[step / 4, 0.25, 0.5, 0.75]], dtype=torch.float32)
                y = torch.tensor([step % 2])
                opt.zero_grad(set_to_none=True)
                loss = torch.nn.functional.cross_entropy(model(x), y)
                loss.backward(); opt.step()
                row = {"step": step, "train_loss": float(loss.detach())}; rows.append(row)
                writer.writerow([TAG, utc_now(), step, step / max(1, a.smoke_steps), f"{row['train_loss']:.5f}", a.lr, 0]); f.flush()
                log(f"SMOKE optimizer step {step}/{max(1, a.smoke_steps)} loss {row['train_loss']:.4f} CPU")
        prompt_obj = {"messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": [{"type": "image_url", "image_url": {"url": "data:image/png;base64,<IMAGE>"}},
                                              {"type": "text", "text": USER_TEXT}]},
        ]}
        (out / "prompt.md").write_text("# StormEye evaluation prompt\n\n```json\n" +
                                       json.dumps(prompt_obj, ensure_ascii=False, indent=2) + "\n```\n", encoding="utf-8")
        (out / "val-log.csv").write_text("tag,ts_utc,epoch,step,val_loss,val_metric\n" + f"{TAG},{utc_now()},1,{len(rows)},0.5,0.5\n", encoding="utf-8")
        adapter = wdir / "adapter"; adapter.mkdir(exist_ok=True)
        torch.save(model.state_dict(), adapter / "adapter_model.bin")
        (adapter / "adapter_config.json").write_text(json.dumps({"base_model_name_or_path": BASE_MODEL, "peft_type": "LORA", "smoke": True}) + "\n", encoding="utf-8")
        config = {"tag": TAG, "base_model": BASE_MODEL, "method": "lora", "seed": SEED, "epochs": 1,
                  "batch_size": 1, "learning_rate": a.lr, "image_size": 128, "lora_rank": 1,
                  "gpus": 0, "max_tokens": MAX_TOKENS, "train_max_min": a.max_min,
                  "planned_steps": max(1, a.smoke_steps), "steps_done": len(rows), "smoke": True}
        write_json(str(out / "train-config.json"), config)
        shutil.make_archive(str(wdir / "adapter"), "gztar", root_dir=wdir, base_dir="adapter")
        write_json(str(out / "model-card.json"), {"tag": TAG, "base_model": BASE_MODEL, "train_seconds": time.time() - T_PROC,
                                             "best_epoch": 1, "files": [{"name": "adapter.tar.gz", "sha256": sha256_file(wdir / "adapter.tar.gz"), "bytes": (wdir / "adapter.tar.gz").stat().st_size}]})
        log(f"SMOKE DONE · CPU optimizer steps={len(rows)} · adapter={wdir / 'adapter'}")
        return

    out = os.path.abspath(os.path.expanduser(a.out))
    wdir, ckdir = f"{out}/weights", f"{out}/ckpt"
    os.makedirs(wdir, exist_ok=True)
    os.makedirs(ckdir, exist_ok=True)
    log = Logger(f"{out}/train.log")
    # Shared verbatim by eval_hidden.py and loadgen.py; keep the prompt artifact
    # alongside the split so all evaluations can prove which prompt was used.
    prompt_obj = {"messages": [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": [{"type": "image_url", "image_url": {"url": "data:image/png;base64,<IMAGE>"}},
                                      {"type": "text", "text": USER_TEXT}]},
    ]}
    with open(f"{out}/prompt.md", "w", encoding="utf-8") as f:
        f.write("# StormEye evaluation prompt\n\n```json\n")
        json.dump(prompt_obj, f, ensure_ascii=False, indent=2)
        f.write("\n```\n")
    budget_s = a.max_min * 60.0
    log(f"StormEye train · tag {TAG} · seed {SEED} · budget {a.max_min} min · out {out}")

    seed_everything(SEED)
    import torch
    from peft import LoraConfig, get_peft_model
    from transformers import AutoProcessor, Qwen3VLForConditionalGeneration

    if not torch.cuda.is_available():
        raise SystemExit("CUDA GPU required")
    dev = "cuda:0"  # gpus = 1
    gpu_busy_check(log, a.allow_busy_gpu)

    # ---------------------------------------------------------------- data
    token = os.environ.get("HF_TOKEN") or None
    rows = load_hf_rows(token)
    log(f"dataset {DATASET}: {len(rows)} rows · label0 {sum(r['label'] == 0 for r in rows)} "
        f"· label1 {sum(r['label'] == 1 for r in rows)}")
    split_path = a.split or f"{out}/split.json"
    split, split_src = resolve_split(rows, split_path, log)
    check_split(split)
    del rows
    tg_train, tg_val = load_targets(a.data_dir, "train"), load_targets(a.data_dir, "val")
    summary_src = "prepare_data jsonl" if tg_train else "templates in train.py"
    train_items = build_items(split, "train", tg_train, a.image_size, a.limit_train)
    val_items = build_items(split, "val", tg_val, a.image_size, a.limit_val)
    log(f"split from {split_src}: train {len(train_items)} · val {len(val_items)} · summary_th from {summary_src}")

    # ---------------------------------------------------------------- model
    processor = AutoProcessor.from_pretrained(BASE_MODEL)
    model = Qwen3VLForConditionalGeneration.from_pretrained(BASE_MODEL, dtype=torch.bfloat16,
                                                            attn_implementation="sdpa").to(dev)
    # torch 2.9 + cuDNN: bf16 Conv3d in the frozen vision patch_embed takes ~26 s per 16 images (measured on this
    # instance). Conv3d with kernel == stride is exactly a Linear over each flattened patch, so swap it in.
    _pe = model.model.visual.patch_embed; _W = _pe.proj.weight
    _lin = torch.nn.Linear(_W[0].numel(), _W.shape[0], bias=_pe.proj.bias is not None, device=_W.device, dtype=_W.dtype)
    with torch.no_grad():
        _lin.weight.copy_(_W.reshape(_W.shape[0], -1))
        if _pe.proj.bias is not None: _lin.bias.copy_(_pe.proj.bias)
    _lin.requires_grad_(False)
    _pe.forward = lambda hidden_states: _lin(hidden_states.to(_W.dtype).reshape(-1, _W[0].numel()))
    log("vision patch_embed Conv3d -> equivalent Linear (torch 2.9 conv3d slowdown workaround)")
    model.config.use_cache = False
    if a.grad_ckpt:
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        model.enable_input_require_grads()
    n_total = sum(p.numel() for p in model.parameters())
    model = get_peft_model(model, LoraConfig(r=a.rank, lora_alpha=a.alpha, lora_dropout=a.dropout,
                                             target_modules=LORA_TARGET, task_type="CAUSAL_LM"))
    n_train = sum(p.numel() for p in model.parameters() if p.requires_grad)
    assert n_train > 0
    assert not any("visual" in n for n, p in model.named_parameters() if p.requires_grad), "vision must be frozen"
    encoder = Encoder(processor, train_items[0]["image"])
    log(f"params {n_total:,} · LoRA trainable {n_train:,} ({100 * n_train / n_total:.3f}%) · "
        f"prompt tokens {encoder.n_prompt} · label tokens {encoder.tok_damaged}/{encoder.tok_undamaged}")

    micro_per_step = a.grad_accum
    steps_per_epoch = math.ceil(len(train_items) / (a.batch_size * a.grad_accum))
    total_steps = steps_per_epoch * a.epochs
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.0)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lr_lambda_factory(a.warmup_steps, total_steps))

    config = {
        "tag": TAG, "base_model": BASE_MODEL, "method": "lora", "seed": SEED,
        "epochs": a.epochs, "batch_size": a.batch_size * a.grad_accum, "micro_batch_size": a.batch_size,
        "grad_accum": a.grad_accum, "learning_rate": a.lr, "lr_schedule": "linear warmup + cosine",
        "warmup_steps": a.warmup_steps, "image_size": a.image_size, "lora_rank": a.rank, "lora_alpha": a.alpha,
        "lora_dropout": a.dropout, "lora_target": "language model q/k/v/o_proj + gate/up/down_proj; vision frozen",
        "gpus": 1, "max_tokens": MAX_TOKENS, "train_max_min": a.max_min,
        "dataset": DATASET, "train_images": len(train_items), "val_images": len(val_items),
        "split_source": split_src, "summary_source": summary_src,
        "prompt": {"system": SYSTEM_PROMPT, "user_text": USER_TEXT, "order": "system, user[image, text]",
                   "sha256": sha256_bytes((SYSTEM_PROMPT + "\n" + USER_TEXT).encode())},
        "steps_per_epoch": steps_per_epoch, "planned_steps": total_steps,
        "selection_rule": "highest val f1_damaged, tie -> lowest val_loss (validation only)",
        "selected_checkpoint": None, "stop_reason": None,
        "started_utc": utc_now(), "gpu": torch.cuda.get_device_name(0),
    }
    write_json(f"{out}/train-config.json", config)

    # ---------------------------------------------------------------- logs (fresh run)
    tl_f = open(f"{out}/train-log.csv", "w", newline="", encoding="utf-8")
    tl = csv.writer(tl_f)
    tl.writerow(["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"])
    tl_f.flush()
    vl_f = open(f"{out}/val-log.csv", "w", newline="", encoding="utf-8")
    vl = csv.writer(vl_f)
    vl.writerow(["tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"])
    vl_f.flush()
    train_hist, val_hist = [], []
    best = {"key": None, "row": None, "dir": None}

    def run_val(step):
        t0 = time.time()
        vloss, st = evaluate(model, encoder, val_items, dev, a.eval_batch_size)
        ep = round(step / steps_per_epoch, 4)
        ep = int(ep) if float(ep).is_integer() else ep
        row = {"epoch": ep, "step": step, "val_loss": round(vloss, 5), "val_metric": st["f1_damaged"], **st,
               "seconds": round(time.time() - t0, 1)}
        vl.writerow([TAG, utc_now(), ep, step, f"{vloss:.5f}", f"{st['f1_damaged']:.3f}"])
        vl_f.flush()
        val_hist.append(row)
        write_json(f"{out}/val-history.json", val_hist)
        log(f"VAL epoch {ep} step {step}: val_loss {vloss:.4f} · f1 {st['f1_damaged']:.3f} "
            f"P {st['precision_damaged']:.3f} R {st['recall_damaged']:.3f} · {row['seconds']} s")
        if step > 0:
            key = (st["f1_damaged"], -vloss)
            if best["key"] is None or key > best["key"]:
                d = f"{ckdir}/step{step:05d}"
                model.save_pretrained(d)
                if best["dir"] and best["dir"] != d:
                    shutil.rmtree(best["dir"], ignore_errors=True)
                best.update(key=key, row=row, dir=d)
                log(f"new best -> {d}")
        return time.time() - t0

    torch.cuda.reset_peak_memory_stats()
    val_s = run_val(0)  # epoch 0 = before training (Baseline-like reference for overfitting analysis)

    # ---------------------------------------------------------------- train loop
    model.train()
    step, stop_reason, step_s = 0, "completed", 0.0
    t_train0 = time.time()
    for epoch in range(a.epochs):
        order = list(range(len(train_items)))
        random.Random(SEED + epoch).shuffle(order)
        chunk_n = a.batch_size * a.grad_accum
        for s in range(0, len(order), chunk_n):
            ts = time.time()
            idx = order[s:s + chunk_n]
            micro = [idx[i:i + a.batch_size] for i in range(0, len(idx), a.batch_size)][:micro_per_step]
            batches = [encoder([train_items[i] for i in m]) for m in micro]
            ntok = [int((b["labels"][:, 1:] != -100).sum()) for b in batches]
            loss_sum = 0.0
            torch.cuda.reset_peak_memory_stats()
            for b, k in zip(batches, ntok):
                out_ = model(**to_dev(b, dev))
                (out_.loss * k / sum(ntok)).backward()
                loss_sum += out_.loss.item() * k
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            opt.step()
            lr_now = sched.get_last_lr()[0]
            sched.step()
            opt.zero_grad(set_to_none=True)
            step += 1
            loss = loss_sum / sum(ntok)
            if not math.isfinite(loss):
                stop_reason = "nan_loss"
            ep = round(step / steps_per_epoch, 4)
            mem = int(torch.cuda.max_memory_allocated() / 2**20)
            tl.writerow([TAG, utc_now(), step, ep, f"{loss:.5f}", f"{lr_now:.3e}", mem])
            tl_f.flush()
            train_hist.append({"step": step, "epoch": ep, "train_loss": loss})
            dt_step = time.time() - ts
            step_s = dt_step if step == 1 else 0.9 * step_s + 0.1 * dt_step
            if step % 10 == 0 or step == 1:
                el = time.time() - T_PROC
                log(f"epoch {epoch + 1}/{a.epochs} step {step}/{total_steps} loss {loss:.4f} lr {lr_now:.2e} "
                    f"mem {mem} MiB · {step_s:.2f} s/step · elapsed {el / 60:.1f}/{a.max_min} min")
            if stop_reason == "nan_loss":
                break
            end_of_epoch = step % steps_per_epoch == 0
            if end_of_epoch:
                val_s = max(val_s, run_val(step))
            # self-stop: keep time for one more step + a final val + saving
            need = step_s + (0 if end_of_epoch else val_s * 1.15) + a.finalize_reserve_s
            if time.time() - T_PROC + need > budget_s:
                stop_reason = f"time_limit_{a.max_min:g}min"
                break
            if end_of_epoch:
                break
        if stop_reason != "completed":
            break
    train_seconds = time.time() - t_train0
    if not val_hist or val_hist[-1]["step"] != step:
        run_val(step)  # partial epoch -> one more val row (epoch shown as a fraction)
    tl_f.close()
    vl_f.close()
    log(f"training stopped: {stop_reason} after {step} steps · {train_seconds / 60:.1f} min of steps")

    # ---------------------------------------------------------------- final outputs
    if best["dir"] is None:
        raise SystemExit("no checkpoint was validated - nothing to save")
    adapter_dir = f"{wdir}/adapter"
    shutil.rmtree(adapter_dir, ignore_errors=True)
    shutil.copytree(best["dir"], adapter_dir)
    tar_path = f"{wdir}/adapter.tar.gz"
    make_tar_gz(adapter_dir, tar_path)
    tar_sha = sha256_file(tar_path)
    br = best["row"]
    config.update(selected_checkpoint=f"step{br['step']:05d} (epoch {br['epoch']})", stop_reason=stop_reason,
                  steps_done=step, epochs_done=round(step / steps_per_epoch, 4), finished_utc=utc_now(),
                  trainable_params=n_train, total_params=n_total,
                  peak_gpu_mem_mb=max((int(r[6]) for r in csv.reader(open(f"{out}/train-log.csv"))
                                       if r[0] == TAG), default=0))
    write_json(f"{out}/train-config.json", config)
    write_json(f"{out}/model-card.json", {
        "tag": TAG, "base_model": BASE_MODEL, "train_seconds": round(time.time() - T_PROC, 1),
        "train_loop_seconds": round(train_seconds, 1), "best_epoch": br["epoch"], "best_step": br["step"],
        "method": "lora", "seed": SEED, "lora_rank": a.rank, "image_size": a.image_size,
        "val": {"val_loss": br["val_loss"], "f1_damaged": br["f1_damaged"],
                "precision_damaged": br["precision_damaged"], "recall_damaged": br["recall_damaged"],
                "how": "label-token decision, teacher forced prefix; vLLM numbers in eval_val.py output"},
        "files": [{"name": "adapter.tar.gz", "sha256": tar_sha, "bytes": os.path.getsize(tar_path)}],
    })
    plot_curves(train_hist, val_hist, f"{out}/curves.png",
                f"{TAG} · Qwen3-VL-2B + LoRA r{a.rank} · seed {SEED} · best epoch {br['epoch']} "
                f"(f1 {br['f1_damaged']:.3f})")
    shutil.rmtree(ckdir, ignore_errors=True)
    log(f"DONE · adapter {adapter_dir} · adapter.tar.gz sha256 {tar_sha} · "
        f"total {(time.time() - T_PROC) / 60:.1f} min (limit {a.max_min})")


if __name__ == "__main__":
    sys.exit(main())

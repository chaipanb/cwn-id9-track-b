#!/usr/bin/env python3
"""Download StormEye's public HF dataset and prepare the permitted train/val rows.

The split follows the per-label file-order windows in spec 06. hidden_eval is never
looked up or read by this script. HF_TOKEN is optional for public access.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path

DATASET = "jonathan-roberts1/Satellite-Images-of-Hurricane-Damage"
SEED = 710101772
WINDOWS = {"train": (401, 2400), "val": (2401, 2650)}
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


def summary(label: str, item_id: str) -> str:
    k = int(hashlib.sha256(f"{SEED}:{item_id}".encode()).hexdigest(), 16) % 4
    return TEMPLATES[label][k]


def atomic_json(path: Path, obj: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")
        temp = f.name
    os.replace(temp, path)


def main() -> None:
    home = Path.home()
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=Path(os.environ.get("TRAIN_OUT", home / "hw/results/train")),
                    help="directory for split.json (default ~/hw/results/train)")
    ap.add_argument("--data-dir", type=Path, default=Path(os.environ.get("STORMEYE_DATA", home / "hw/data/stormeye")),
                    help="directory for train.jsonl and val.jsonl")
    args = ap.parse_args()
    out, data_dir = args.out.expanduser().resolve(), args.data_dir.expanduser().resolve()

    from datasets import Image as HFImage, load_dataset

    ds = load_dataset(DATASET, split="train", token=os.environ.get("HF_TOKEN") or None)
    ds = ds.cast_column("image", HFImage(decode=False))
    counts = {0: 0, 1: 0}
    selected: dict[str, list[dict]] = {"train": [], "val": []}
    for row, ex in enumerate(ds):
        label_id = int(ex["label"])
        if label_id not in counts:
            raise ValueError(f"unexpected label {label_id} at dataset row {row}")
        counts[label_id] += 1
        rank = counts[label_id]
        part = next((name for name, (lo, hi) in WINDOWS.items() if lo <= rank <= hi), None)
        if part is None:
            continue
        image = ex["image"]
        raw = image.get("bytes")
        if raw is None:
            with open(image["path"], "rb") as f:
                raw = f.read()
        iid = str(row)
        label = "damaged" if label_id == 0 else "undamaged"
        selected[part].append({"id": iid, "sha256": hashlib.sha256(raw).hexdigest(),
                               "label": label, "summary_th": summary(label, iid)})

    expected = {"train": 4000, "val": 500}
    for part, rows in selected.items():
        if len(rows) != expected[part] or {r["label"] for r in rows} != {"damaged", "undamaged"}:
            raise RuntimeError(f"unexpected {part} split: {len(rows)} rows")
    all_ids = [r["id"] for rows in selected.values() for r in rows]
    if len(set(all_ids)) != len(all_ids):
        raise RuntimeError("train/val overlap detected")

    out.mkdir(parents=True, exist_ok=True)
    data_dir.mkdir(parents=True, exist_ok=True)
    atomic_json(out / "split.json", {part: [{"id": r["id"], "sha256": r["sha256"]}
                                           for r in rows] for part, rows in selected.items()})
    for part, rows in selected.items():
        path = data_dir / f"{part}.jsonl"
        tmp = path.with_suffix(path.suffix + ".tmp")
        with tmp.open("w", encoding="utf-8") as f:
            for row in rows:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
        os.replace(tmp, path)
    card = (f"# StormEye dataset card\n\nDataset: `{DATASET}` (train split).\n\n"
            f"Seed: `{SEED}`. Per-label file-order ranks 401–2400 are train; "
            "2401–2650 are validation. Ranks 1–400 and 2651+ are excluded. "
            "Targets use four deterministic Thai templates per label, selected by "
            "sha256(f\"{SEED}:<row id>\") modulo four. `hidden_eval` is not accessed.\n\n"
            f"Rows: train {len(selected['train'])}, val {len(selected['val'])}.\n")
    (out / "DATA-CARD.md").write_text(card, encoding="utf-8")
    print(f"prepared train={len(selected['train'])} val={len(selected['val'])}; split={out / 'split.json'}")


if __name__ == "__main__":
    main()

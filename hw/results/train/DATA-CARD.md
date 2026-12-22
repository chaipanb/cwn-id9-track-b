# StormEye dataset card

Dataset: `jonathan-roberts1/Satellite-Images-of-Hurricane-Damage` (train split).

Seed: `710101772`. Per-label file-order ranks 401–2400 are train; 2401–2650 are validation. Ranks 1–400 and 2651+ are excluded. Targets use four deterministic Thai templates per label, selected by sha256(f"{SEED}:<row id>") modulo four. `hidden_eval` is not accessed.

Rows: train 4000, val 500.

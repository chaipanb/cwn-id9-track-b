# ai/ · ผังโฟลเดอร์เทียบกับโครงที่โจทย์กำหนด

| โครงในโจทย์ | โฟลเดอร์ใน repo นี้ | เนื้อหา |
|---|---|---|
| `ai/train/` | `train/` | เตรียมข้อมูล · `split.json` · เทรน · เขียน `train-log.csv` / `val-log.csv` |
| `ai/serve/` | `serving/` | `cluster.sh` (เปิด c1/c2/c3 หลัง NGINX และหยุด/เปิดกลุ่ม GPU) |
| `ai/eval/` | `eval/` | วัด validation และชุดวัดผลลับ (`val_predictions.jsonl` · `predictions.jsonl`) |
| `ai/loadgen/` | `bench/` | `loadgen.py` (ยิงโหลด → `loadgen_raw.jsonl` · `summary.json`) · `failover_test.py` (Failover → `failover_timeline.json`) |

`run_gpu.sh` เรียกทุกขั้นตามลำดับบนเครื่อง GPU · ชื่อโฟลเดอร์ใน repo นี้ใช้ตามที่สคริปต์อ้างอยู่ จึงไม่เปลี่ยนชื่อเพื่อไม่ให้สคริปต์เสีย

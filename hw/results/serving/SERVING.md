# SERVING · StormEye (แทร็ก B ข้อ 6) · `hw-9b-yxyyt5`

เครื่อง: Vast.ai instance 67217568 · 2 × RTX 3090 (24 GB) · vLLM 0.11.2 · โมเดล `Qwen/Qwen3-VL-2B-Instruct` + LoRA `trained` · ตัวเลขทั้งหมดจาก `summary.json` (คำนวณจาก `loadgen_raw.jsonl` · warm-up 10 วินาที · วัด 60 วินาที ต่อขั้น)

SLO ของโจทย์: TTFT p95 ≤ **2,000 ms** · ความเร็ว p5 ≥ **15.0 token/s** · error < **1%**

## ความจุ 3 แบบ

| แบบ | ค่าที่ตั้งจริง | ความจุ (ผู้ใช้พร้อมกัน) | ที่ความจุ: TTFT p95 · speed p5 · throughput · error | ขั้นที่ไม่ผ่าน |
|---|---|---|---|---|
| c1 | 1 process vLLM บน GPU 0 (พอร์ต 8001) · `--max-num-seqs 1` · NGINX `least_conn` 1 upstream | **4** | 1,133 ms · 121.1 tok/s · 3.17 req/s · 0% | n = 8: TTFT p95 2,397 ms |
| c2 | 1 process vLLM บน GPU 0 · `--max-num-seqs 256` · `--gpu-memory-utilization 0.90` | **256** | 1,106 ms · 20.3 tok/s · 111.6 req/s · 0% | n = 512: TTFT p95 4,040 ms |
| c3 | 2 process vLLM (GPU 0 → 8001 · GPU 1 → 8002) · `--max-num-seqs 256` ต่อ process · NGINX `least_conn` | **256** | 644 ms · 33.7 tok/s · 178.2 req/s · 0% | n = 512: TTFT p95 2,513 ms |

ทุกแบบ: `--max-model-len 16384` · NGINX `max_fails=1` · `fail_timeout=10s` · `proxy_next_upstream error timeout non_idempotent` · `keepalive 64` · `proxy_read_timeout 600s` · แทร็ก B ไม่มี `MAX_BATCH` (vLLM จัด continuous batching เองตาม `max-num-seqs`)

## อัตราส่วน

- **c2 ÷ c1 = 256 ÷ 4 = 64.0** — c1 จำกัดให้ประมวลผลทีละ 1 คำขอ (`max-num-seqs 1`) throughput จึงคงที่ราว 3.15 req/s ตั้งแต่ n = 2 (3.15 · 3.17 · 3.15 · 3.18) และ TTFT เพิ่มตามคิว (441 → 1,133 → 2,397 → 4,838 ms) · c2 เปิด continuous batching จึงรับได้มากขึ้นหลายสิบเท่า
- **c3 ÷ c2 = 256 ÷ 256 = 1.0** — ความจุเท่ากันเพราะขั้นของการวัดเป็นเลขยกกำลัง 2 (256 → 512) · ที่ n = 256 แบบ c3 ดีกว่า c2 ชัดเจน: throughput 178.2 เทียบ 111.6 req/s (× 1.60) · TTFT p95 644 เทียบ 1,106 ms · token/s 6,333 เทียบ 3,965 (× 1.60) · ที่ n = 512 c3 TTFT p95 2,513 ms เกินเพดาน 2,000 เพียง 26% ขณะที่ c2 ได้ 4,040 ms (เกิน 102%) · ความจุจริงของ c3 จึงอยู่ระหว่าง 256 ถึง 512 แต่ไม่ถึง 512

## คอขวด

1. **c1: การตั้ง `max-num-seqs 1`** — throughput คงที่ ~3.15 req/s และ speed p5 ~121 tok/s ไม่ลดลงตาม n (121.1 → 120.7 → 121.7) แปลว่า GPU ทำทีละคำขอเร็วเท่าเดิม แต่คำขอที่เหลือรอคิว TTFT จึงโตเป็นเส้นตรง
2. **c2: กำลังคำนวณของ GPU ใบเดียว** — token/s อิ่มตัวที่ ~4,000 (3,795 ที่ n = 128 · 3,965 ที่ 256 · 4,089 ที่ 512) ขณะที่ speed p5 ต่อคำขอลดจาก 120.8 เหลือ 17.8 tok/s และ TTFT p95 เพิ่มจาก 442 เป็น 4,040 ms → GPU 0 อิ่มตัว
3. **c3: กระจาย 2 GPU ได้ × 1.6 ไม่ถึง × 2** — token/s อิ่มตัวที่ ~6,400 (6,333 ที่ 256 · 6,466 ที่ 512) · `least_conn` แบ่งงานตามจำนวน connection ไม่ใช่ตามภาระ GPU และ prefill ของภาพ (vision encoder) ทำให้ TTFT ขึ้นเร็วเมื่อคิวยาว

## Failover (แบบ c3 · n = 128 ผู้ใช้)

| ช่วง (วินาที) | error | stream ขาด |
|---|---|---|
| [0, 30) | 0 | 0 |
| [30, 40) | 64 | 64 |
| [40, 90) | **0** | 0 |

`failover_timeline.json`: เริ่มยิง 01:14:30.734Z · หยุด GPU 1 (`127.0.0.1:8002`) 01:15:00.734Z (วินาที 30.0) · เปิดกลับ 01:16:01.449Z (วินาที 90.7 · หลังวินาที 90 ตามกติกา) · `pass = true` · 64 คำขอที่ขาดคือ stream ที่กำลังส่งอยู่บน GPU 1 ตอนหยุด หลังจากนั้น NGINX ส่งงานไป GPU 0 ทั้งหมด

## สิ่งที่ต้องเปิดเผย

- **การเปิด vLLM รอบ `eval` ล้ม 2 ครั้งก่อนสำเร็จ:** (1) เครื่องเช่าไม่มี C compiler ที่ Triton ต้องใช้ → ติดตั้ง `gcc` (2) ค่าเริ่มต้น `max_model_len` 262,144 ต้องใช้ KV cache 28 GB เกินหน่วยความจำ → เพิ่ม `--max-model-len 16384` ใน `cluster.sh` (ภาพ 256 px ใช้ token ไม่ถึง) และ `ulimit -n 65536` ให้ NGINX · เทรนไม่ได้รันซ้ำ (ข้ามด้วย state ของ `run_gpu.sh`) · ดู `run_gpu.log` ใน evidence
- **`gpu-failover.gif` ไม่ครอบคลุมวินาทีที่ 25–45:** ตัวอัดฉากเริ่มเมื่อ PHASE เปลี่ยนเป็น `failover` แต่การเปิด vLLM ใหม่ของ c3 ใช้เวลา 78 วินาที ภาพจึงจบที่ 01:14:39Z (วินาทีที่ 9 ของการยิง) ก่อนหยุด GPU 1 · ไม่ได้รัน Failover ซ้ำเพื่ออัดใหม่ เพราะจะเพิ่มเหตุการณ์ใน `nginx_error.log` และ `loadgen_raw.jsonl` ที่ไม่ตรงกับ `failover_timeline.json` · หลักฐานของ Failover คือ `failover_timeline.json` · `summary.json` · `nginx_error.log` · heartbeat
- `gpu-load.gif` อัดระหว่าง load แบบ c3 ที่ขั้น n = 1–2 (ตัวนับของ 2 กลุ่ม GPU เพิ่มขึ้นทั้งคู่ 15 และ 13 ในภาพสุดท้าย)

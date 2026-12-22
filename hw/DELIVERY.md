# DELIVERY · StormEye (แทร็ก B ข้อ 6) · `hw-9b-yxyyt5`

ผู้สอบ 9 · repo `chaipanb/cwn-id9-track-b` · เว็บ `BUILD_COMMIT=5c58a23` · GPU instance 67217568 (2 × RTX 3090) · ค่าใช้จ่าย GPU 1.001 USD (`results/cost.md`)

## 1. สรุปผู้บริหาร

- **ส่งมอบได้ตาม Exit Criteria** ของ `test/TEST-PLAN.md` ผ่านครบ 6 ข้อ (`test/TEST-REPORT.md`)
  - User Story ระดับ Must ผ่าน **20/20** เรื่อง
  - Test Case ผ่าน **67/67** (Must + ขั้นต่ำโจทย์ 61/61)
  - โหมด `BUG_MODE=1` จับบั๊กได้ **3/3**
- **คุณภาพโมเดล:** `f1_damaged` บน validation 500 ภาพ
  - Trained (Qwen3-VL-2B + LoRA) **0.984** (precision 1.000 · recall 0.968)
  - Baseline 0.000 เพราะโมเดลตั้งต้นใส่ code fence ทุกคำตอบ ถ้าตัด fence ก่อนแปลงจะได้ 0.161
  - ผ่านเป้า ≥ 0.820 และ ≥ +0.050 บน validation (`results/train/COMPARE.md`)
  - ชุดวัดผลลับ 200 ภาพอยู่ใน `results/quality/predictions.jsonl` (เฉลยอยู่ที่ผู้สอน)
- **Serving บน GPU จริง (vLLM):** ภายใต้ SLO (TTFT p95 ≤ 2,000 ms · speed p5 ≥ 15 tok/s · error < 1%)
  - ความจุ c1 = 4 · c2 = 256 · c3 = 256 ผู้ใช้พร้อมกัน
  - ที่ 256 ผู้ใช้ c3 ให้ throughput × 1.60 ของ c2 และ TTFT p95 644 ms
  - **Failover ผ่าน:** หยุด GPU 1 วินาที 30 · เปิดคืนวินาที 90.7 · error ช่วง [40, 90) = 0
  - เว็บต่อ GPU ผ่าน NGINX ครบ 10/10 รายการ ใช้ทั้ง 2 กลุ่ม GPU (`results/deploy/E2E.md`)
- **ข้อบกพร่องที่พบระหว่างทดสอบ 2 ข้อ (เว็บผิด):** หน้า `/results` ไม่แสดงบันทึกการแก้ผล และไม่แสดง `label` · แก้แล้วและทดสอบซ้ำผ่านทั้งชุด
- **งบ:** แทร็กนี้ใช้ 1.001 USD · รวม 2 แทร็ก 1.570 USD จากงบ 3 USD

## 2. ตาราง User Story → Requirement → Test Case → ผล

ผลจาก `test/evidence/run-final.json` (BUG_MODE=0 · 67/67) · ถ้าไม่มี TC อ้าง US ตรง ๆ จะจับคู่ผ่าน FR (มีวงเล็บกำกับว่า "ผ่าน FR")

| User Story | ระดับ | Requirement | Test Case | ผล |
|---|---|---|---|---|
| US-01 เห็นเฉพาะพื้นที่ตัวเอง | Must | FR-01, FR-02, FR-10 | TC-G12-1 · TC-G12-2 | **ผ่าน** 2/2 |
| US-02 ชุด 1–30 ภาพ | Must | FR-03, FR-05 | TC-G1-0 · TC-G1-1 · TC-G1-2 · TC-G1-29 · TC-G1-30 · TC-G1-31 | **ผ่าน** 6/6 |
| US-03 ชนิด/ขนาดไฟล์ | Must | FR-03 | TC-G2-1 · TC-G2-2 · TC-G2-3 | **ผ่าน** 3/3 |
| US-04 ด่วน ≤ 5 | Must | FR-03, FR-10 | TC-G3-1 · TC-G3-2 | **ผ่าน** 2/2 |
| US-05 ลำดับ 4 : 1 | Must | FR-05, FR-17 | TC-G4-1 · TC-G4-2 · TC-G4-3 | **ผ่าน** 3/3 |
| US-06 คิวเต็ม 429 | Must | FR-03, FR-15, FR-17 | TC-G6-1 · TC-G6-2 · TC-FR15-1 | **ผ่าน** 3/3 |
| US-07 `p_pct` | Must | FR-06, FR-07 | TC-MOCK-1 · TC-MOCK-2 · TC-MOCK-3 | **ผ่าน** 3/3 |
| US-08 R1 | Must | FR-07, FR-09, FR-18 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-FR18-1 | **ผ่าน** 7/7 |
| US-09 R2 | Must | FR-07, FR-09 | TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R2-4 | **ผ่าน** 4/4 |
| US-10 R3 เมฆ | Must | FR-04, FR-09 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-FR4-1 | **ผ่าน** 4/4 |
| US-11 R4 ด้านสั้น | Must | FR-04, FR-09, FR-18 | TC-R4-1 · TC-R4-2 · TC-R4-3 | **ผ่าน** 3/3 |
| US-12 INVALID ก่อน | Must | FR-09 | TC-PRI-1 · TC-PRI-2 · TC-PRI-3 | **ผ่าน** 3/3 |
| US-13 ผลและสรุปทุกพื้นที่ | Must | FR-02, FR-07, FR-10 | TC-FR10-1 | **ผ่าน** 1/1 |
| US-14 batch-summary | Must | FR-11 | TC-SUM-1 · TC-SUM-2 · TC-SUM-3 | **ผ่าน** 3/3 |
| US-15 แก้ผล | Must | FR-02, FR-12 | TC-G8-1 · TC-G8-2 · TC-G10-4 | **ผ่าน** 3/3 |
| US-16 รายงานรายวัน | Must | FR-13 | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G10-1 · TC-G10-2 · TC-G10-3 | **ผ่าน** 6/6 |
| US-17 CSV | Must | FR-14 | TC-G11-1 | **ผ่าน** 1/1 |
| US-18 `/telemetry` | Must | FR-02, FR-15, FR-16 | TC-G12-3 · TC-G12-4 · TC-LB-1 | **ผ่าน** 3/3 |
| US-19 ลองซ้ำ 3 ครั้ง | Must | FR-06, FR-07, FR-08, FR-17 | TC-G5-1 · TC-G5-2 · TC-G5-3 · TC-FO-1 | **ผ่าน** 4/4 |
| US-20 ความลับ API key | Must | FR-06 | TC-FR6-1 · TC-FR16-1 | **ผ่าน** 2/2 |
| US-21 TTFT | Should | FR-19 | TC-FR19-1 | **ผ่าน** 1/1 |
| US-22 ความเร็ว/error | Should | FR-19 | TC-FR19-1 (ผ่าน FR) | **ผ่าน** 1/1 |
| US-23 คุณภาพโมเดล | Should | FR-19 | TC-FR19-1 (ผ่าน FR) | **ผ่าน** 1/1 |
| US-24 เช่า 2 GPU และลบ | Could | FR-19 | TC-FR19-1 (ผ่าน FR) | **ผ่าน** 1/1 |

**สรุปตาราง:** Must 20/20 เรื่องผ่าน · Should 3/3 · Could 1/1

## 3. ผล Serving (`results/serving/SERVING.md` · `summary.json`)

| แบบ | ค่าที่ตั้งจริง | ความจุ | TTFT p95 ที่ความจุ | speed p5 | throughput | error |
|---|---|---:|---:|---:|---:|---:|
| c1 | vLLM 1 process (GPU 0) · `--max-num-seqs 1` | 4 | 1,133 ms | 121.1 tok/s | 3.17 req/s | 0% |
| c2 | vLLM 1 process (GPU 0) · `--max-num-seqs 256` | 256 | 1,106 ms | 20.3 tok/s | 111.6 req/s | 0% |
| c3 | vLLM 2 process (GPU 0 · GPU 1) · `--max-num-seqs 256` · NGINX `least_conn` | 256 | 644 ms | 33.7 tok/s | 178.2 req/s | 0% |

- **อัตราส่วน:** c2 ÷ c1 = 64.0 · c3 ÷ c2 = 1.0 (ความจุเท่ากันเพราะขั้นถัดไปคือ 512 ซึ่ง c3 ได้ TTFT 2,513 ms) · ที่ n = 256 c3 ให้ throughput 1.60 เท่าของ c2
- **Failover** (c3 · n = 128 · `failover_timeline.json`): error [0, 30) = 0 · [30, 40) = 64 (stream ขาดขณะหยุด GPU 1) · [40, 90) = 0 → **ผ่าน**

## 4. ข้อจำกัดและเรื่องที่ต้องเปิดเผย

| # | เรื่อง | ผลกระทบ / การจัดการ |
|---|---|---|
| 1 | `gpu-failover.gif` ครอบคลุมช่วงก่อน GPU 1 หยุด (จบที่ 01:14:39Z · หยุดจริง 01:15:00Z) เพราะ vLLM ใช้เวลาเริ่มใหม่ 78 วินาทีหลังเปลี่ยนเฟส | หลักฐานหลักคือ `failover_timeline.json` · `loadgen_raw.jsonl` · `nginx_access.log` · ไม่รันซ้ำเพราะจะทำให้ K7/K11 ไม่สอดคล้อง |
| 2 | ขั้น eval ของ vLLM ล้มเหลว 2 ครั้ง (ไม่มี C compiler สำหรับ Triton → ติดตั้ง `gcc` · `max_model_len` 262,144 ใช้ KV cache เกินหน่วยความจำ → `--max-model-len 16384`) แล้วรัน `run_gpu.sh` ใหม่ (ขั้นเทรนข้ามด้วย state เดิม) | `cluster.sh` ที่แก้แล้วอยู่ใน `app/ai/serving/` |
| 3 | เทรนครั้งแรกช้าเพราะ Conv3d ใน torch 2.9 → เปลี่ยน patch embed เป็น Linear แล้วเริ่มเทรนใหม่ | ดู `PROMPTS.md` / log |
| 4 | Timelapse เฟรม 1–10 ช่วงต้นมีระยะห่างไม่สม่ำเสมอ (ตัวจับภาพเริ่มช้า) | เปิดเผย |
| 5 | C1 (E2E ผ่านเว็บ 10 รายการ) รันด้วยมือแทนสคริปต์อัตโนมัติ เพราะสคริปต์อ่าน API key ไม่ได้ (`docker exec` ไม่มี `-i`) | ผลใน `results/deploy/E2E.md` · request_id ครบ 10/10 ใน `nginx_access.log` |
| 6 | โควตา Codex หมดระหว่างทำ D4 · งานทดสอบที่เหลือ Claude ทำต่อ | ดู `test/TEST-REPORT.md` และ `PROMPTS.md` |
| 7 | หัวหน้าทีมตัดสิน "ok" แทนผู้ตรวจในงาน B04 (ผู้ตรวจพบเพียงประเด็นเล็ก) | ดู `plan/REPORT.md` |
| 8 | Baseline ได้ `answer = null` ทั้งหมดเพราะ code fence (สคริปต์วัดผลแปลงแบบเคร่งครัด ส่วนเว็บตัด `{…}` ก่อนแปลง) | เปิดเผยใน `COMPARE.md` พร้อมค่าอ้างอิง 0.161 |
| 9 | แก้หน้าแสดงผลของเว็บหลังรอบ GPU (เพิ่มคอลัมน์ `label` และบันทึกการแก้ผล) | ไม่กระทบส่วน AI/serving · ทดสอบซ้ำ 67/67 |

## 5. ข้อสรุปการส่งมอบ

**ส่งมอบได้** เพราะผ่าน Exit Criteria ครบ 6 ข้อตาม `test/TEST-PLAN.md`:

1. ทุก TC มีผลและมี GIF
2. Must และขั้นต่ำโจทย์ผ่าน 61/61 · รวม 67/67
3. ไม่มีข้อบกพร่อง Critical/High เปิดค้าง (2 ข้อที่พบแก้แล้ว)
4. ชุด 30 รายการและ failover mock ผ่าน
5. Serving ผ่าน SLO ทุกแบบ (`summary.json`: c1/c2/c3 = 4/256/256 · error 0% · failover pass) · F1 บน validation ผ่านเป้า
6. Bug hunt 3/3

ข้อที่ต้องติดตามหลังส่งมอบ: ผลบนชุดวัดผลลับ (เฉลยอยู่ที่ผู้สอน) และแนวโน้ม recall ที่อาจต่ำกว่า validation (`COMPARE.md` หัวข้อ 3)

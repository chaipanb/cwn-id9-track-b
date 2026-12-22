# TEST-REPORT · StormEye (แทร็ก B ข้อ 6) · `hw-9b-yxyyt5`

## สรุป

| รายการ | ค่า |
|---|---|
| Test Case ในแผน (`TEST-PLAN.md`) | 67 |
| มีผลรายข้อ | 67 / 67 · ทุกข้อมี GIF ใน `evidence/gif/TC-*.gif` (กว้าง ≤ 960 px · ≤ 10 fps · ≤ 20 วินาที · ≤ 3 MB · รวม 52.0 MB) |
| ผ่าน | **67** |
| ไม่ผ่าน | **0** |
| สภาพแวดล้อม | `AI_MODE=mock` · `BUG_MODE=0` · `BUILD_COMMIT=5c58a23` · เว็บ `http://127.0.0.1:3431` · NGINX 8081 · mock-ai-0/1 · Playwright 1 worker · 22 ธ.ค. 2026 |
| ผลรันดิบ (รอบสุดท้าย) | `test/evidence/run-final.json` · `run-final.txt` (67 เทสต์ · 67 ผ่าน · 6.4 นาที · เริ่ม 2026-12-22T02:04:18Z) |
| ข้อ TC ที่ใช้ artifact ของเครื่อง GPU จริง | TC-FR19-1 อ่าน `split.json` · `model-card.json` · `val-history.json` · `DATA-CARD.md` · `train-config.json` · `serving/summary.json` ของรอบ GPU (instance 67217568) |

## เทียบ Exit Criteria (`TEST-PLAN.md` · `[PR-14]`)

| # | เกณฑ์ | ผล | ผ่านเกณฑ์ |
|---|---|---|---|
| 1 | ทุก TC (67) มีผลใน TEST-REPORT และ GIF ≤ 3 MB | 67/67 มีผลและ GIF · GIF ใหญ่สุดไม่เกิน 3 MB | ใช่ |
| 2 | BUG_MODE=0: Must และขั้นต่ำโจทย์ผ่าน 100% (61/61) · รวม ≥ 95% (≥ 64/67) | 61/61 · รวม 67/67 = 100% | ใช่ |
| 3 | Defect เปิดค้าง Critical = 0 · High = 0 | 0 · ข้อบกพร่อง 2 ข้อที่พบ (TC-G8-1 · TC-FR10-1 · ระดับ High เพราะ spec บังคับให้แสดง) แก้แล้วและทดสอบซ้ำผ่าน | ใช่ |
| 4 | Mock: ชุด 30 รายการได้สถานะสุดท้ายครบ ≤ 60 วินาที (NFR-07) · failover mock 20/20 ไม่เป็น ERROR (NFR-09) | TC-LB-1 ผ่าน · TC-FO-1 ผ่าน (`docker compose stop mock-ai-1` → รอ 10 วินาที → ส่ง 20 → ไม่มี ERROR) | ใช่ |
| 5 | Serving: TTFT p95 ≤ 2,000 ms · speed p5 ≥ 15.0 tok/s · error < 1% · Quality: trained `f1_damaged` ≥ 0.820 และ trained − baseline ≥ 0.050 | `summary.json`: ความจุ c1 4 · c2 256 · c3 256 ภายใต้ SLO ทั้ง 3 ค่า (c3 ที่ 256: TTFT p95 644 ms · speed p5 33.7 tok/s · error 0%) · Failover GPU ผ่าน (error [40, 90) = 0) · validation `f1_damaged` 0.984 เทียบ baseline 0.000 (+0.984 · ดู `results/train/COMPARE.md`) | ใช่ (ค่าบนชุดวัดผลลับรอผู้สอนตรวจ) |
| 6 | BUG_MODE=1: รายงานกติกาที่จับได้ x/3 | **3/3** (TC-R1-5 · TC-R4-1 + TC-PRI-2 · TC-G3-1) · ดู `BUG-HUNT.md` | ใช่ |

**ข้อสรุป: ผ่าน Exit Criteria ครบ 6 ข้อ**

## ประวัติการรันและการคัดแยก (Triage)

| รอบ | ไฟล์ผลดิบ | ผล | หมายเหตุ |
|---|---|---|---|
| 1. รอบแรกโดยเอเจนต์ Codex (D4) | `test/evidence/run-codex-initial.json` · `.txt` | 42 ผ่าน · 2 ไม่ผ่าน (TC-SUM-2 · TC-G6-1) · 1 ถูกตัด · 22 ไม่ได้รัน | งานถูกตัดด้วย timeout ภายนอก (serial mode หยุดหลังข้อที่ล้ม) · หลังจากนั้นโควตา Codex หมด (ถึง 2027-01-20) Claude จึงทำต่อ |
| 2. รอบเต็มครั้งแรกของ Claude | ไม่ได้เก็บแยก (ไฟล์ `run-final.*` ถูกรอบถัดไปเขียนทับ) | 52 ผ่าน · 15 ไม่ผ่าน | คัดแยกทุกข้อตามตารางด้านล่าง |
| 3. รันซ้ำเฉพาะข้อที่แก้ | `test/evidence/run-triage-fixed.txt` | 11 ผ่าน · 4 ไม่ผ่าน → แก้ต่อจนเหลือเฉพาะ TC-G8-1 · TC-FR10-1 | |
| 4. BUG_MODE=1 (D5) | `test/evidence/bughunt/run-bugmode1.json` · `.txt` | 60 ผ่าน · 7 ไม่ผ่าน | ดู `BUG-HUNT.md` |
| 5. รอบเต็มก่อนแก้เว็บ | `test/evidence/run-pre-webfix.json` · `.txt` · GIF ของ 2 ข้อที่ล้มอยู่ใน `test/evidence/pre-webfix-gif/` | 65 ผ่าน · 2 ไม่ผ่าน (TC-G8-1 · TC-FR10-1 · **เว็บผิด**) | |
| 6. **รอบสุดท้าย** (หลังแก้เว็บ) | `test/evidence/run-final.json` · `.txt` | **67 ผ่าน · 0 ไม่ผ่าน** | |

### ข้อที่ไม่ผ่านในรอบ 2 และ 5 พร้อมหมวด

| TC | อาการ | หมวด | การแก้ |
|---|---|---|---|
| TC-G9-1 · TC-G10-2 · TC-G10-4 | หาแถวหน่วยงานในรายงานไม่พบ | สคริปต์ผิด | regex ของ `reportRow` จับข้อความทั้งแถว ("U12000110NA") ไม่ได้ → ใช้ `[data-unit="U1"]` |
| TC-G10-1 · TC-G10-3 | ตัวเลขรายงานไม่ตรงที่คาด | สคริปต์ผิด | `sendLots` นับจาก 0 แต่ฐานข้อมูลมีรายการเดิม → เริ่มนับจากจำนวนปัจจุบัน |
| TC-G11-1 · TC-G12-2 | staff2 ไม่เห็นรายการที่รอ | สคริปต์ผิด | staff2 เห็นเฉพาะ U2 ตาม G12 (ถูกต้อง) → รอรายการของ U2 1 รายการ |
| TC-FR15-1 | staff เปิด `/telemetry` ไม่ได้ · ไม่มี `upstream-row` | แผนผิด + สคริปต์ผิด | `/telemetry` เป็นสิทธิ์ admin ตาม spec และ `upstream-row` ปรากฏหลังมีคำตอบแล้ว → ล็อกอิน admin1 และตรวจหลังประมวลผล |
| TC-LB-1 | เปิด `/telemetry` ไม่ได้ | สคริปต์ผิด | ล็อกอินเป็น admin1 |
| TC-FO-1 | ปิด upstream ผิดพอร์ต และเดิมเป็นแค่การอ่าน | สคริปต์ผิด + แผนผิด | mock-ai-1 อยู่ที่ `172.19.0.6:8002` ไม่ใช่ 8001 → ทำตาม V16 จริง: `docker compose stop mock-ai-1` · รอ 10 วินาที · ส่ง 20 · ไม่มี ERROR · `start` คืนใน `finally` |
| TC-FR6-1 | mock ไม่เปิดให้เห็น request body | แผนผิด | ตรวจตัวเลือกคำขอจากซอร์ส `web/dispatcher/index.ts` (Bearer header · model · logprobs) |
| TC-FR16-1 | build stamp แสดง commit `nogit` | สคริปต์ผิด (การ deploy) | deploy ใหม่ด้วย `BUILD_COMMIT=5c58a23` |
| TC-FR19-1 | หา artifact ของ GPU ไม่พบ | สคริปต์ผิด | อ่านจากผลจริงของรอบ GPU |
| TC-G10-4 | override แถวที่เป็น WARN อยู่แล้ว | สคริปต์ผิด | เลือกแถว p10.png |
| TC-SUM-2 · TC-G6-1 · TC-G8-1 (ส่วน dialog) | locator ผิด / ไม่ได้ล็อกอิน / dialog ค้างหลังเหตุผลถูกปฏิเสธ | สคริปต์ผิด | แก้ locator · ล็อกอิน admin1 · ใช้ dialog ที่เปิดอยู่ต่อ |
| **TC-G8-1** | แถวผลไม่แสดงผู้แก้ เวลา และเหตุผลของการ override ตามที่ FR-12/US-15 กำหนด | **เว็บผิด** | แก้ `web/app/_ui/ResultsTable.tsx` + `/api/results` และ `/api/batches/[id]` ให้ส่งและแสดง override ล่าสุด (`override-log`: ผู้แก้ · เวลา Asia/Bangkok · เหตุผล) |
| **TC-FR10-1** | แถวผลไม่แสดง `label` ตาม FR-10 | **เว็บผิด** | เพิ่มคอลัมน์ `label` (`result-label`) |

การแก้เว็บเป็นการเพิ่มการแสดงผลเท่านั้น ไม่เปลี่ยนกติกา R1–R4/G1–G12 หรือ API เดิม (เพิ่ม field `override_by` · `override_at` · `override_reason` ต่อท้าย) · rebuild แล้วรันชุดเต็มใหม่ทั้ง 67 ข้อ (รอบ 6)

## Bug Hunt

ดู `BUG-HUNT.md` · `BUG_MODE=1` จับได้ **3 จาก 3** (BUG-01 R1 ที่ 70 → TC-R1-5 · BUG-02 R4 ด้านสั้น S = 100 (ภาพ 99 × 128 ได้ OK) → TC-R4-1 และ TC-PRI-2 · BUG-03 G3 ที่ 6 รายการ → TC-G3-1)

## ผลรายข้อ (รอบสุดท้าย)

| TC | ชื่อเทสต์ใน Playwright | ผล | เวลา (s) | GIF |
|---|---|---|---|---|
| TC-R1-1 | p39.png ต้อง WARN | ผ่าน | 5.4 | [TC-R1-1.gif](../evidence/gif/TC-R1-1.gif) |
| TC-R1-2 | p40.png ต้อง WARN | ผ่าน | 5.1 | [TC-R1-2.gif](../evidence/gif/TC-R1-2.gif) |
| TC-R1-3 | p41.png ต้อง WARN | ผ่าน | 5.2 | [TC-R1-3.gif](../evidence/gif/TC-R1-3.gif) |
| TC-R1-4 | p69.png ต้อง WARN | ผ่าน | 5.2 | [TC-R1-4.gif](../evidence/gif/TC-R1-4.gif) |
| TC-R1-5 | p70.png ต้อง ALERT | ผ่าน | 5.2 | [TC-R1-5.gif](../evidence/gif/TC-R1-5.gif) |
| TC-R1-6 | p71.png ต้อง ALERT | ผ่าน | 5.3 | [TC-R1-6.gif](../evidence/gif/TC-R1-6.gif) |
| TC-R2-1 | p34.png ต้อง OK | ผ่าน | 5.2 | [TC-R2-1.gif](../evidence/gif/TC-R2-1.gif) |
| TC-R2-2 | p35.png ต้อง WARN | ผ่าน | 5.3 | [TC-R2-2.gif](../evidence/gif/TC-R2-2.gif) |
| TC-R2-3 | p36.png ต้อง WARN | ผ่าน | 5.3 | [TC-R2-3.gif](../evidence/gif/TC-R2-3.gif) |
| TC-R2-4 | p64/p65/p66 ต้อง WARN | ผ่าน | 5.2 | [TC-R2-4.gif](../evidence/gif/TC-R2-4.gif) |
| TC-R3-1 | p10_w59.png ต้อง OK | ผ่าน | 5.3 | [TC-R3-1.gif](../evidence/gif/TC-R3-1.gif) |
| TC-R3-2 | p10_w60.png ต้อง OK | ผ่าน | 5.2 | [TC-R3-2.gif](../evidence/gif/TC-R3-2.gif) |
| TC-R3-3 | p10_w61.png ต้อง INVALID | ผ่าน | 5.2 | [TC-R3-3.gif](../evidence/gif/TC-R3-3.gif) |
| TC-R4-1 | p10_s99.png ต้อง INVALID | ผ่าน | 5.2 | [TC-R4-1.gif](../evidence/gif/TC-R4-1.gif) |
| TC-R4-2 | p10_s100.png ต้อง OK | ผ่าน | 5.2 | [TC-R4-2.gif](../evidence/gif/TC-R4-2.gif) |
| TC-R4-3 | p10_s101.png ต้อง OK | ผ่าน | 5.2 | [TC-R4-3.gif](../evidence/gif/TC-R4-3.gif) |
| TC-PRI-1 | p90_w61.png ต้อง INVALID | ผ่าน | 5.0 | [TC-PRI-1.gif](../evidence/gif/TC-PRI-1.gif) |
| TC-PRI-2 | p90_s99.png ต้อง INVALID | ผ่าน | 5.2 | [TC-PRI-2.gif](../evidence/gif/TC-PRI-2.gif) |
| TC-PRI-3 | p90.png ต้อง ALERT | ผ่าน | 5.1 | [TC-PRI-3.gif](../evidence/gif/TC-PRI-3.gif) |
| TC-SUM-1 | สรุปสถานะและ top 3 ของชุด | ผ่าน | 2.6 | [TC-SUM-1.gif](../evidence/gif/TC-SUM-1.gif) |
| TC-SUM-2 | p_pct เท่ากันเรียงตาม data-seq | ผ่าน | 2.6 | [TC-SUM-2.gif](../evidence/gif/TC-SUM-2.gif) |
| TC-SUM-3 | ชุด 2 รายการแสดง top 2 | ผ่าน | 2.6 | [TC-SUM-3.gif](../evidence/gif/TC-SUM-3.gif) |
| TC-MOCK-1 | ชื่อ house.png ใช้ค่าเริ่ม p10 | ผ่าน | 5.3 | [TC-MOCK-1.gif](../evidence/gif/TC-MOCK-1.gif) |
| TC-MOCK-2 | p49/p50 ต้อง WARN | ผ่าน | 5.3 | [TC-MOCK-2.gif](../evidence/gif/TC-MOCK-2.gif) |
| TC-MOCK-3 | p0 ต้อง OK และ p100 ต้อง ALERT | ผ่าน | 5.3 | [TC-MOCK-3.gif](../evidence/gif/TC-MOCK-3.gif) |
| TC-G1-0 | จำนวนไฟล์ 0 | ผ่าน | 1.8 | [TC-G1-0.gif](../evidence/gif/TC-G1-0.gif) |
| TC-G1-1 | จำนวนไฟล์ 1 | ผ่าน | 1.6 | [TC-G1-1.gif](../evidence/gif/TC-G1-1.gif) |
| TC-G1-2 | จำนวนไฟล์ 2 | ผ่าน | 1.7 | [TC-G1-2.gif](../evidence/gif/TC-G1-2.gif) |
| TC-G1-29 | จำนวนไฟล์ 29 | ผ่าน | 1.8 | [TC-G1-29.gif](../evidence/gif/TC-G1-29.gif) |
| TC-G1-30 | จำนวนไฟล์ 30 | ผ่าน | 2.3 | [TC-G1-30.gif](../evidence/gif/TC-G1-30.gif) |
| TC-G1-31 | จำนวนไฟล์ 31 | ผ่าน | 1.8 | [TC-G1-31.gif](../evidence/gif/TC-G1-31.gif) |
| TC-G2-1 | รับ 5MB พอดีและปฏิเสธ 1 byte เกินแบบ atomic | ผ่าน | 3.8 | [TC-G2-1.gif](../evidence/gif/TC-G2-1.gif) |
| TC-G2-2 | magic bytes ปฏิเสธ fake PNG และชนิด GIF/PDF | ผ่าน | 3.0 | [TC-G2-2.gif](../evidence/gif/TC-G2-2.gif) |
| TC-G2-3 | รับ JPG และ PNG ในชุดเดียว | ผ่าน | 5.4 | [TC-G2-3.gif](../evidence/gif/TC-G2-3.gif) |
| TC-G3-1 | ชุดด่วนรับ 5 และปฏิเสธ 6 ทั้งชุด | ผ่าน | 3.0 | [TC-G3-1.gif](../evidence/gif/TC-G3-1.gif) |
| TC-G3-2 | ชุดด่วน 4 รายการรับและ data-urgent=true | ผ่าน | 2.1 | [TC-G3-2.gif](../evidence/gif/TC-G3-2.gif) |
| TC-G4-1 | dispatcher จัดลำดับ 4:1 ตาม seq 1–20 | ผ่าน | 5.0 | [TC-G4-1.gif](../evidence/gif/TC-G4-1.gif) |
| TC-G4-2 | ไม่มีงานปกติรอ urgent ติดกัน 6 รายการ | ผ่าน | 3.4 | [TC-G4-2.gif](../evidence/gif/TC-G4-2.gif) |
| TC-G4-3 | selector streak 3/4 | ผ่าน | 0.9 | [TC-G4-3.gif](../evidence/gif/TC-G4-3.gif) |
| TC-G5-1 | จำกัด retry ไม่เกิน 3 ครั้ง | ผ่าน | 5.8 | [TC-G5-1.gif](../evidence/gif/TC-G5-1.gif) |
| TC-G5-2 | timeout 59/60/61 วินาที | ผ่าน | 1.1 | [TC-G5-2.gif](../evidence/gif/TC-G5-2.gif) |
| TC-G5-3 | bad JSON/label → answer null และ ERROR หลัง 3 ครั้ง | ผ่าน | 0.8 | [TC-G5-3.gif](../evidence/gif/TC-G5-3.gif) |
| TC-G6-1 | เพดานคิวและ Retry-After 199/200/201 | ผ่าน | 7.0 | [TC-G6-1.gif](../evidence/gif/TC-G6-1.gif) |
| TC-G6-2 | Retry-After 207/208/209 = 60/60/120 | ผ่าน | 5.9 | [TC-G6-2.gif](../evidence/gif/TC-G6-2.gif) |
| TC-G8-1 | เหตุผล override 9/10/11 code point หลัง trim | ผ่าน | 3.8 | [TC-G8-1.gif](../evidence/gif/TC-G8-1.gif) |
| TC-G8-2 | staff/admin แก้ผลไม่ได้ | ผ่าน | 5.3 | [TC-G8-2.gif](../evidence/gif/TC-G8-2.gif) |
| TC-G9-1 | ตัวหารอัตรา OK และ total | ผ่าน | 9.6 | [TC-G9-1.gif](../evidence/gif/TC-G9-1.gif) |
| TC-G9-2 | rounding half-up ที่ 49.94/49.95/49.96 | ผ่าน | 0.8 | [TC-G9-2.gif](../evidence/gif/TC-G9-2.gif) |
| TC-G9-3 | Bangkok day boundary และ report-date | ผ่าน | 1.9 | [TC-G9-3.gif](../evidence/gif/TC-G9-3.gif) |
| TC-G10-1 | 167/335 = 49.9 เป็น red และไม่แบ่งหน้า | ผ่าน | 48.3 | [TC-G10-1.gif](../evidence/gif/TC-G10-1.gif) |
| TC-G10-2 | 1/2 = 50.0 ไม่เป็น red | ผ่าน | 2.9 | [TC-G10-2.gif](../evidence/gif/TC-G10-2.gif) |
| TC-G10-3 | 168/335 = 50.1 ไม่เป็น red | ผ่าน | 52.0 | [TC-G10-3.gif](../evidence/gif/TC-G10-3.gif) |
| TC-G10-4 | override เปลี่ยนอัตราเป็น 0.0 red | ผ่าน | 3.6 | [TC-G10-4.gif](../evidence/gif/TC-G10-4.gif) |
| TC-G11-1 | CSV header และค่าทุกช่องตรงกับ U1/U2 | ผ่าน | 4.1 | [TC-G11-1.gif](../evidence/gif/TC-G11-1.gif) |
| TC-G12-1 | login ครบ 4 บัญชีและรหัสผิด | ผ่าน | 3.0 | [TC-G12-1.gif](../evidence/gif/TC-G12-1.gif) |
| TC-G12-2 | staff2 ไม่เห็น U1 และ reviewer เห็นทุกหน่วย | ผ่าน | 4.7 | [TC-G12-2.gif](../evidence/gif/TC-G12-2.gif) |
| TC-G12-3 | admin ดู /telemetry อย่างเดียว | ผ่าน | 2.0 | [TC-G12-3.gif](../evidence/gif/TC-G12-3.gif) |
| TC-G12-4 | staff1/reviewer1 ถูกกันหน้านอกสิทธิ์ | ผ่าน | 2.1 | [TC-G12-4.gif](../evidence/gif/TC-G12-4.gif) |
| TC-FR4-1 | S/W/P จากพิกเซล RGB จริง | ผ่าน | 2.3 | [TC-FR4-1.gif](../evidence/gif/TC-FR4-1.gif) |
| TC-FR6-1 | คำขอโมเดลและ X-Request-Id/X-Upstream | ผ่าน | 2.2 | [TC-FR6-1.gif](../evidence/gif/TC-FR6-1.gif) |
| TC-FR10-1 | attribute ครบและรายการใหม่อยู่บน | ผ่าน | 2.5 | [TC-FR10-1.gif](../evidence/gif/TC-FR10-1.gif) |
| TC-FR15-1 | telemetry-pending และ upstream-row | ผ่าน | 3.8 | [TC-FR15-1.gif](../evidence/gif/TC-FR15-1.gif) |
| TC-FR16-1 | build-stamp ทุกหน้า | ผ่าน | 3.2 | [TC-FR16-1.gif](../evidence/gif/TC-FR16-1.gif) |
| TC-FR18-1 | BUG_MODE=0 conform และ BUG_MODE=1 มี 3 fault | ผ่าน | 1.3 | [TC-FR18-1.gif](../evidence/gif/TC-FR18-1.gif) |
| TC-LB-1 | 30 รายการเสร็จใน 60 วินาทีผ่าน 2 upstream | ผ่าน | 6.1 | [TC-LB-1.gif](../evidence/gif/TC-LB-1.gif) |
| TC-FO-1 | failover mock ส่ง 20 รายการและตรวจ upstream down | ผ่าน | 30.4 | [TC-FO-1.gif](../evidence/gif/TC-FO-1.gif) |
| TC-FR19-1 | artifacts pipeline AI และ quality/SLO | ผ่าน | 0.7 | [TC-FR19-1.gif](../evidence/gif/TC-FR19-1.gif) |

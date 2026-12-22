# PLAN · hw9b-stormeye

**โจทย์:** สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case

วางแผนเมื่อ 21/12/2026 09:33 · MAX_AGENTS 6 · บัญชี cyolo1, yolo1 · ตัวปรับเวลา k (ยังไม่มี calib.json → k=1)

> แผนนี้ยังไม่ได้รันจริง — KC-QUEST เลือกบัญชีจากโควตา แล้วจำลองเวลาตาม dependency

## 1) โควตาของแต่ละบัญชี

| บัญชี | แพลน | ใช้ไป 5 ชม. | ใช้ไปสัปดาห์ | headroom | รีเซ็ต/หมดอายุ (ชม.) | U | slot | ที่มา |
|---|---|---|---|---|---|---|---|---|
| cyolo1 | free | 0% | 0% | **100%** | 719.5 | 0.032 | 3 | team.py quota |
| yolo1 | default | 30% | 5% | **70%** | 144.4 | 0.142 | 3 | team.py quota |


## 2) DAG + สกิล + บัญชี

![DAG](dag.png)

**สายวิกฤต:** B01 → B03 → B07 → B08 → B13 · ยาว 9.6M tok

## 3) ตารางแจกงาน (เหตุผล KC-QUEST ทุกบล็อก)

| บล็อก | สกิล | ชื่อ | ขนาด · c | รอ | rank | บัญชี (บทบาท) | เริ่ม–จบ (นาที) | เหตุผล KC-QUEST |
|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold | S · 0.6 | – | 9.6 | cyolo1 (ทำ) | 0.0–7.5 | ทำ: cyolo1 26.6 (U=0.032 F=0.002 S=0.984 S=0.7 L=0.0) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| B02 | 🖼️ image | โลโก้ StormEye (PNG) | S · 0.6 | – | 5.1 | cyolo1 (ทำ) | 0.0–7.5 | ทำ: cyolo1 18.1 (U=0.032 F=0.002 S=0.969 S=0.372 L=0.333) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| **B03** | ⚙️ cyolo | PostgreSQL Schema, Migration และ Seed บัญชีทดสอบ | M · 1.5 | B01 | 9 | cyolo1 (ทำ) | 7.5–26.2 | ทำ: cyolo1 25.2 (U=0.032 F=0.005 S=0.93 S=0.657 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B04 | 🔍 review | กติกา R1-R4, conf/p_pct, เมฆ/ขนาดภาพ, G1-G12, BUG_MODE=1 และ Unit Tests | M · 1.5 | B01 | 9 | yolo1 (ทำ), cyolo1 (ตรวจ) | 7.5–25.6 | ทำ: yolo1 29.8 (U=0.143 F=0.005 S=0.661 S=0.938 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% <br> ตรวจ: cyolo1 21.6 (U=0.032 F=0.001 S=0.918 S=0.657 L=0.333) · 0.45M ≈ 5ชม. 1.17% / สัปดาห์ 0.15% |
| B09 | 🧠 yolo | เตรียมข้อมูล เทรน Qwen3-VL-2B + LoRA (หยุดเอง ≤15 นาที) และวัด Validation | L · 3 | B01 | 7.5 | yolo1 (ทำ) | 7.5–32.5 | ทำ: yolo1 23.0 (U=0.143 F=0.01 S=0.583 S=0.781 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B10 | ⚙️ cyolo | GPU Serving: vLLM 2 replica, NGINX c1/c2/c3 และ cluster.sh | M · 1.5 | B01 | 6 | cyolo1 (ทำ) | 7.5–26.2 | ทำ: cyolo1 14.5 (U=0.032 F=0.005 S=0.879 S=0.438 L=0.667) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B05 | ⚙️ cyolo | Mock AI แบบ OpenAI-compatible (mock-ai-0/1) และ NGINX โหมดจำลอง | S · 0.6 | B01 | 5.1 | cyolo1 (ทำ) | 25.6–33.1 | ทำ: cyolo1 13.2 (U=0.032 F=0.002 S=0.863 S=0.372 L=0.667) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| **B07** | 🧠 yolo | Next.js API Routes ทั้งหมด | L · 3 | B03, B04 | 7.5 | yolo1 (ทำ) | 26.2–51.2 | ทำ: yolo1 21.9 (U=0.143 F=0.01 S=0.505 S=0.781 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B11 | 🧠 yolo | สคริปต์วัดชุดลับ, Loadgen streaming, Failover, Live Dashboard และ run_gpu.sh อัตโนมัติ | L · 3 | B09, B10 | 4.5 | yolo1 (ทำ) | 32.5–57.5 | ทำ: yolo1 16.0 (U=0.143 F=0.011 S=0.427 S=0.469 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B06 | 🔍 review | Outbox Dispatcher (G4 4:1, G5 Retry 3x, Telemetry) | L · 3 | B03, B04, B05 | 4.5 | yolo1 (ทำ), cyolo1 (ตรวจ) | 33.1–69.4 | ทำ: yolo1 11.5 (U=0.143 F=0.011 S=0.349 S=0.469 L=0.667) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% <br> ตรวจ: cyolo1 18.9 (U=0.032 F=0.003 S=0.84 S=0.328 L=0.0) · 0.90M ≈ 5ชม. 2.34% / สัปดาห์ 0.29% |
| **B08** | 🧠 yolo | หน้าเว็บ UI ทุกเส้นทาง พร้อม data-testid, batch-summary และ build-stamp | L · 3 | B02, B07 | 4.5 | yolo1 (ทำ) | 51.2–76.2 | ทำ: yolo1 10.4 (U=0.143 F=0.011 S=0.271 S=0.469 L=0.667) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B12 | ⚙️ cyolo | ชุดทดสอบ Playwright ≥30 Test Case พร้อม GIF | L · 3 | B07 | 4.5 | cyolo1 (ทำ) | 51.2–88.7 | ทำ: cyolo1 14.5 (U=0.032 F=0.01 S=0.762 S=0.328 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| **B13** | ⚙️ cyolo | รวมระบบ รัน Docker Compose โหมดจำลอง และ Smoke Test | M · 1.5 | B06, B08, B11, B12 | 1.5 | cyolo1 (ทำ) | 88.7–107.5 | ทำ: cyolo1 13.9 (U=0.032 F=0.005 S=0.723 S=0.109 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |

## 4) Gantt แผน

![Gantt](gantt-plan.png)

## 5) รอบแจกงาน

| นาทีที่ | บล็อกที่เริ่ม |
|---|---|
| 0 | B01→cyolo1, B02→cyolo1 |
| 7.5 | B03→cyolo1, B04→yolo1+cyolo1, B09→yolo1, B10→cyolo1 |
| 25.6 | B05→cyolo1 |
| 26.2 | B07→yolo1 |
| 32.5 | B11→yolo1 |
| 33.1 | B06→yolo1+cyolo1 |
| 51.2 | B08→yolo1, B12→cyolo1 |
| 88.7 | B13→cyolo1 |

## 6) สรุป

- บล็อก 13 · แจกได้ 13 · agent พร้อมกันสูงสุด 5/6
- เวลาประมาณ 107.5 นาที (แท่ง Gantt) · ไฟล์ผลของทีม: `/workspace/plans/hw9b-stormeye/app/`

ต่อไป: `dagplan.py export hw9b-stormeye` → `dagplan.py run hw9b-stormeye` → `dagplan.py report hw9b-stormeye`

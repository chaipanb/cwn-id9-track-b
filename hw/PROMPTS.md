# PROMPTS · StormEye (แทร็ก B ข้อ 6)

พรอมต์ทุกขั้นที่ใช้จริง · ส่วนที่ 1 คือพรอมต์ที่ส่งให้ agent-team (`team.py`) ตามที่บันทึกใน `graph.json` ของแต่ละ run (คัดลอกตรงตัว) · ส่วนที่ 2 คือขั้นที่ผู้คุมทีม (Claude Code แบบโต้ตอบ) ทำเอง · คำตอบของแต่ละ node อยู่ใน `results/answers/<run>/<node>.md` และ log การเรียกอยู่ใน `agent-team/ledger.jsonl`

## run `hw9b-stormeye-20261221-094955`

**เป้าหมาย (goal):** สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case

### hw9b-stormeye-20261221-094955 · B01 · บัญชี `cyolo` · ประเภท `task` · รอ —

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B01 (1 ใน 13 บล็อก): โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold
รายละเอียดงาน: อ้างอิง /workspace/hw9b/docs/DESIGN.md (ส่วนข้อกำหนดของเว็บเพื่อการตรวจ) และ /workspace/hw9b/ref/app/docker-compose.yml: เปิดเว็บที่พอร์ต 3430, mount ./logs สำหรับ nginx_access.log, cp .env.example .env && docker compose up -d --build รันได้ทันทีและ /api/health ตอบภายใน 600 วินาที, ติดตั้งไลบรารีอ่านพิกเซลภาพ (เช่น sharp หรือ pngjs+jpeg-js) ใน web สำหรับคำนวณ S และ W ห้ามใส่ secret จริง
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/docker-compose.yml (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): docker-compose.yml มี 5 service ชื่อ web (พอร์ต 3430), db, nginx, mock-ai-0, mock-ai-1 และ .env.example (AI_MODE=mock, ENABLE_TEST_API=1, TEST_KEY=hw-test-key, BUG_MODE=0, MOCK_DELAY_MS=200, STUDENT_TAG=hw-9b-yxyyt5) พร้อม web/package.json, web/Dockerfile, tsconfig.json, next.config.mjs, .gitignore ที่กัน .env
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ docker-compose.yml
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B02 · บัญชี `cyolo` · ประเภท `image` · รอ —

```text
โลโก้ StormEye (PNG). โลโก้สี่เหลี่ยมจัตุรัสแบบ flat icon สำหรับเว็บประเมินความเสียหายของอาคารหลังพายุ ไม่มีข้อความ พื้นหลังเรียบ (ภาพสำหรับโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case) เงื่อนไขที่ต้องครบ: ไฟล์ PNG โลโก้ StormEye รูปดวงตากับวงพายุมุมมองดาวเทียม โทนน้ำเงินเข้มและฟ้า เรียบสะอาด ใช้บนแถบนำทางได้
```

### hw9b-stormeye-20261221-094955 · B03 · บัญชี `cyolo` · ประเภท `task` · รอ B01

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B03 (1 ใน 13 บล็อก): PostgreSQL Schema, Migration และ Seed บัญชีทดสอบ
รายละเอียดงาน: อ้างอิง /workspace/hw9b/docs/DESIGN.md (ER): ตาราง units, users, sessions, batches, items (status, original_status, seq, attempts, urgent, submit_date Asia/Bangkok, file name, image bytes, S, W_pct ข้อมูลเมฆ, raw text, logprobs, label, p_pct, summary_th, summary_len, x_upstream, x_request_id), overrides (append-only), dispatcher_state (paused, next_seq, urgent_streak), upstream_stats และดัชนี Outbox
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/web/db/schema.sql (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): web/db/schema.sql, migrate.ts, seed.ts และ web/lib/db.ts ครบทุกตารางตาม ER ใน DESIGN.md และ seed หน่วย U1/U2 กับ 4 บัญชี (staff1 U1, staff2 U2, reviewer1, admin1 รหัส Hw-test-pass) แบบ idempotent รันอัตโนมัติตอน web start
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/docker-compose.yml (ผลของ B01: โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ web/db/schema.sql
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B04 · บัญชี `cyolo1` · ประเภท `review` · รอ B01

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B04 (1 ใน 13 บล็อก): กติกา R1-R4, conf/p_pct, เมฆ/ขนาดภาพ, G1-G12, BUG_MODE=1 และ Unit Tests
รายละเอียดงาน: อ้างอิง /workspace/hw9b/spec/06_stormeye.md หัวข้อ 4-5 และ /workspace/hw9b/docs/REQUIREMENTS.md, BUGS-SECRET.md: R1 p<40 OK, 40-69 WARN, ≥70 ALERT; R2 35-65 อย่างน้อย WARN; R3 เมฆ INVALID; R4 S<100 INVALID; ลำดับ INVALID>ALERT>WARN>OK เทียบจำนวนเต็ม; รวมฟังก์ชันสร้าง batch-summary (นับต่อสถานะ + summary_th ของ 3 รายการ p_pct สูงสุด เท่ากันเรียงตาม data-seq); บั๊กทำงานเฉพาะ BUG_MODE=1 ห้ามมีคำใบ้
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/web/lib/rules.ts (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): web/lib/rules.ts เป็นแหล่งเดียวของกติกา R1-R4 StormEye + G7, conf_pct = floor(exp(ผลรวม logprob ของ token ค่า label)*100), p_pct, ฟังก์ชันคำนวณ S (ด้านสั้น) และ W (พิกเซล R,G,B ≥230) จากไฟล์ภาพจริงทั้ง PNG/JPG, เมฆเมื่อ W*100 > 60*P, G1-G3, G6 Retry-After, G8, G9, G10 (ต่ำกว่า 50.0 แดง) และ BUG_MODE=1 (3 บั๊กตาม BUGS-SECRET.md) พร้อม web/tests/rules.test.ts ที่ตรวจค่าขอบทุกจุดในตารางค่าขอบของ /workspace/hw9b/spec/06_stormeye.md ผ่านครบ
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/docker-compose.yml (ผลของ B01: โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ web/lib/rules.ts
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B09 · บัญชี `yolo` · ประเภท `task` · รอ B01

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B09 (1 ใน 13 บล็อก): เตรียมข้อมูล เทรน Qwen3-VL-2B + LoRA (หยุดเอง ≤15 นาที) และวัด Validation
รายละเอียดงาน: อ้างอิง /workspace/hw9b/spec/06_stormeye.md หัวข้อ 2-3, 6-7, 10, /workspace/hw9b/spec/README.md หัวข้อรูปแบบของไฟล์ผลและข้อควรระวังบนเครื่องที่เช่า (transformers 5: warmup_steps ไม่ใช่ warmup_ratio, ไม่ตั้ง HF_HUB_OFFLINE ตอนเทรน, ตรวจ nvidia-smi ว่า GPU ว่างหลังปิด vLLM) และโค้ด /workspace/hw9b/ref/lab2_vlm: คำตอบเป็น JSON {"label":...,"summary_th":...} ช่องเรียงตามนี้, ทุกบรรทัดของ train-log.csv (tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb) และ val-log.csv (tag,ts_utc,epoch,step,val_loss,val_metric) มี tag=hw-9b-yxyyt5, ใช้ GPU 1 ใบ (gpus=1 ใน train-config.json)
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/ai/train/train.py (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): มี ai/train/prepare_data.py (ดาวน์โหลด jonathan-roberts1/Satellite-Images-of-Hurricane-Damage ด้วย HF_TOKEN, ลำดับแยกตาม label ตามลำดับในไฟล์, train = ลำดับ 401-2400 ของแต่ละ label รวม 4,000, val = 2401-2650 รวม 500, ห้ามใช้ 1-400 และ ≥2651, สร้าง summary_th จากแม่แบบ 3-5 แบบต่อ label, เขียน split.json {train,val:[{id,sha256}]} และ DATA-CARD.md), results/train/prompt.md, ai/train/train.py (LoRA, seed 710101772 ทุกไลบรารี, หยุดเองที่ TRAIN_MAX_MIN=15, เขียน train-log.csv ทุก step, val-log.csv ทุก epoch, curves.png, train-config.json, model-card.json, adapter ลง ~/hw/results/train/weights/adapter และ adapter.tar.gz) และ ai/train/eval_val.py (val_predictions.jsonl ของ baseline และ trained ผ่าน vLLM + f1_damaged/recall/precision)
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/docker-compose.yml (ผลของ B01: โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ ai/train/train.py
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B10 · บัญชี `cyolo` · ประเภท `task` · รอ B01

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B10 (1 ใน 13 บล็อก): GPU Serving: vLLM 2 replica, NGINX c1/c2/c3 และ cluster.sh
รายละเอียดงาน: อ้างอิง /workspace/hw9b/ref/lab7 และ /workspace/hw9b/ref/app/ai/nginx: ไฟล์ conf ที่ commit ไม่มี key จริง, upstream ทุกตัว 127.0.0.1, ล็อกไฟล์เดียวต่อเนื่องห้ามหมุน, รอ vLLM พร้อมด้วย /health ก่อนคืน, kill-gpu1 หยุดทุก process ของพอร์ต 8002 รวม VLLM::EngineCore
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/ai/serving/cluster.sh (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): มี ai/serving/cluster.sh (start c1|c2|c3 baseline|trained, stop, kill-gpu1, status) เปิด vLLM Qwen/Qwen3-VL-2B-Instruct พร้อม --enable-lora ใช้ adapter ชื่อ trained (baseline = เรียกโมเดลฐานไม่ใส่ adapter) พอร์ต 8001 CUDA_VISIBLE_DEVICES=0 และ 8002 CUDA_VISIBLE_DEVICES=1, c1 --max-num-seqs 1, c2/c3 --max-num-seqs 256 --gpu-memory-utilization 0.90, ai/serving/nginx.conf (c3: 8001+8002, ตรวจ API key จากไฟล์ include ที่ไม่ commit, least_conn, proxy_buffering off, proxy_next_upstream error timeout non_idempotent, log_format hw ลงท้าย hw-9b-yxyyt5, access_log/error_log warn ที่ /root/hw/results/serving/), nginx_c1.conf และ nginx_c2.conf (8001 อย่างเดียว)
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/docker-compose.yml (ผลของ B01: โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ ai/serving/cluster.sh
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B05 · บัญชี `cyolo` · ประเภท `task` · รอ B01

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B05 (1 ใน 13 บล็อก): Mock AI แบบ OpenAI-compatible (mock-ai-0/1) และ NGINX โหมดจำลอง
รายละเอียดงาน: อ้างอิง /workspace/hw9b/docs/DESIGN.md (API contract) และ /workspace/hw9b/spec/06_stormeye.md หัวข้อ 4 รูปแบบจำลอง: ชื่อไฟล์ส่งมาใน header X-Item-Name หรือใน message, conf สำหรับ undamaged = (100-p)/100 ดังนั้น logprob = ln(conf) ใส่เป็น token เดียว (ระวังการปัดให้ floor แล้วได้ค่าตรง เช่นใช้ conf = (k+0.5)/100), รองรับ stream_options include_usage
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/nginx/nginx.conf (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): nginx/nginx.conf ใช้ least_conn + proxy_buffering off + proxy_next_upstream error timeout non_idempotent + client_max_body_size 32m + add_header X-Request-Id/X-Upstream + log_format hw ลงท้าย hw-9b-yxyyt5 เขียน logs/nginx_access.log และ mock-ai/server.js ตอบ POST /v1/chat/completions ทั้งแบบ stream และไม่ stream โดยอ่านชื่อไฟล์ p<p_pct> (มีส่วนต่อท้ายได้, ค่าตั้งต้น p10) คืน text {"label":...,"summary_th":"สรุปจำลอง p<p_pct>"} และ logprobs ของ token label ที่ทำให้ conf_pct ได้ค่าตามกติกา (damaged เมื่อ p≥50), poison=500 เสมอ, fail2=500 สองครั้งแรก, MOCK_DELAY_MS, ตรวจ Bearer key
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/docker-compose.yml (ผลของ B01: โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ nginx/nginx.conf
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B07 · บัญชี `cyolo1` · ประเภท `task` · รอ B03, B04

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B07 (1 ใน 13 บล็อก): Next.js API Routes ทั้งหมด
รายละเอียดงาน: อ้างอิง /workspace/hw9b/docs/DESIGN.md และ REQUIREMENTS.md: ปฏิเสธทั้งชุดโดยไม่บันทึก, pg_advisory_xact_lock สำหรับ G6, RBAC G12 ทุก route, reset ล้างรายการคงบัญชี ตั้ง next_seq=0 เปิด dispatcher, report ใช้วันที่ส่ง Asia/Bangkok และสถานะหลังแก้
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/web/app/api/submit/route.ts (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): ครบ: /api/health, /api/auth/login|logout|me, /api/submit (atomic G1-G3, G2 magic bytes JPG/PNG ≤ 5,242,880 ไบต์, G6 429 + Retry-After โดย urgent ไม่นับ), /api/results, /api/batches/[id] (batch-summary), /api/results/[id]/override (G8), /api/report และ CSV (G11), /api/telemetry, /api/test/reset, /api/test/dispatcher (X-Test-Key + ENABLE_TEST_API=1)
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/web/db/schema.sql (ผลของ B03: PostgreSQL Schema, Migration และ Seed บัญชีทดสอบ)
- /workspace/plans/hw9b-stormeye/app/web/lib/rules.ts (ผลของ B04: กติกา R1-R4, conf/p_pct, เมฆ/ขนาดภาพ, G1-G12, BUG_MODE=1 และ Unit Tests)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ web/app/api/submit/route.ts
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B11 · บัญชี `cyolo1` · ประเภท `task` · รอ B09, B10

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B11 (1 ใน 13 บล็อก): สคริปต์วัดชุดลับ, Loadgen streaming, Failover, Live Dashboard และ run_gpu.sh อัตโนมัติ
รายละเอียดงาน: อ้างอิง /workspace/hw9b/spec/README.md หัวข้อ การวัดคุณภาพบนชุดวัดผลลับ, การวัด Serving (แทร็ก B), Failover, ระบบหลักฐาน และรูปแบบของไฟล์ผล: request_id/x_upstream มาจาก header NGINX เท่านั้น, ORDER = sorted(ids, key=sha256(f'{nonce}:{id}')), t_first = chunk แรกที่มีข้อความคำตอบ, error รวมสตรีมขาดก่อน [DONE] และ completion_tokens<2, answer=null เมื่อแปลงไม่ได้ ห้ามตัดทิ้ง, ใช้ prompt.md ชุดเดียวทั้ง baseline/trained/loadgen, run_gpu.sh ลำดับ setup→train→eval→serve→load→failover แล้วหยุดรอก่อน teardown
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/ai/bench/loadgen.py (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): มี ai/bench/eval_hidden.py (ยิงผ่าน http://127.0.0.1:8080 ตาม ORDER จาก nonce พร้อมกัน 4 คำขอ temperature 0 → quality/baseline_predictions.jsonl และ predictions.jsonl ตาม schema แทร็ก B พร้อม raw.text, raw.logprobs ของ token ค่า label, completion_tokens), ai/bench/loadgen.py (closed-loop stream:true ขั้น 1,2,4,8,16,32,64,128,256,512, warm-up 10s + วัด 60s, ttft_ms, speed_tps, หยุดเมื่อไม่ผ่าน SLO ttft p95≤2000ms และ speed p5≥15.0 และ error<1% 2 ขั้นติด → loadgen_raw.jsonl + summary.json nearest-rank), ai/bench/failover_test.py (90 วินาที หยุด 8002 ที่วินาที 30 นับ stream_broken → failover_timeline.json), app/dashboard/ (เว็บ 1280x720 4 ช่อง + capture.py ทุก 20 วินาที ใช้ storage state จาก env VAST_STATE เบลออีเมล ยอดเงิน key แล้ว scp ขึ้นเครื่องเช่า) และ ai/run_gpu.sh รันทุกช่วงอัตโนมัติพร้อมเขียน ~/hw/PHASE
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/ai/train/train.py (ผลของ B09: เตรียมข้อมูล เทรน Qwen3-VL-2B + LoRA (หยุดเอง ≤15 นาที) และวัด Validation)
- /workspace/plans/hw9b-stormeye/app/ai/serving/cluster.sh (ผลของ B10: GPU Serving: vLLM 2 replica, NGINX c1/c2/c3 และ cluster.sh)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ ai/bench/loadgen.py
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B06 · บัญชี `cyolo1` · ประเภท `review` · รอ B03, B04, B05

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B06 (1 ใน 13 บล็อก): Outbox Dispatcher (G4 4:1, G5 Retry 3x, Telemetry)
รายละเอียดงาน: อ้างอิง /workspace/hw9b/docs/DESIGN.md และ /workspace/hw9b/ref/app/web และ /workspace/hw9b/ref/example_prompt.md: ใช้ system prompt เดียวกับไฟล์ results/train/prompt.md ของบล็อก B09, pause/resume ผ่าน dispatcher_state, X-Upstream หลายค่าคั่นจุลภาค, background loop ใน web container ไม่เพิ่ม service
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/web/dispatcher/index.ts (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): web/dispatcher/index.ts หยิบงานด้วย FOR UPDATE SKIP LOCKED ตาม G4, data-seq ครั้งแรกเพิ่มทีละ 1, ลองซ้ำ G5 ไม่เกิน 3 ครั้ง (HTTP≠200, เกิน 60 วินาที หรือ JSON แปลงไม่ได้/label ผิด → ERROR หลังครบ), เรียก vLLM แบบ OpenAI chat พร้อมภาพ base64, temperature 0, max_tokens 128, logprobs true, top_logprobs 1, คำนวณ conf_pct จาก token ของค่า label, คิดสถานะด้วย rules.ts (รวม S/W จากไฟล์จริง), บันทึก X-Request-Id/X-Upstream และ upstream_stats; ชุด 30 รายการเสร็จภายใน 60 วินาทีในโหมดจำลอง
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/web/db/schema.sql (ผลของ B03: PostgreSQL Schema, Migration และ Seed บัญชีทดสอบ)
- /workspace/plans/hw9b-stormeye/app/web/lib/rules.ts (ผลของ B04: กติกา R1-R4, conf/p_pct, เมฆ/ขนาดภาพ, G1-G12, BUG_MODE=1 และ Unit Tests)
- /workspace/plans/hw9b-stormeye/app/nginx/nginx.conf (ผลของ B05: Mock AI แบบ OpenAI-compatible (mock-ai-0/1) และ NGINX โหมดจำลอง)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ web/dispatcher/index.ts
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B08 · บัญชี `cyolo1` · ประเภท `task` · รอ B02, B07

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B08 (1 ใน 13 บล็อก): หน้าเว็บ UI ทุกเส้นทาง พร้อม data-testid, batch-summary และ build-stamp
รายละเอียดงาน: อ้างอิง /workspace/hw9b/docs/DESIGN.md ส่วนที่ 4 และ /workspace/hw9b/spec/06_stormeye.md หัวข้อ 4: result-row มี data-item (ชื่อไฟล์), data-unit, data-urgent, data-status, data-original-status, data-seq, data-attempts, data-upstream, data-request-id และแสดง p_pct กับ summary_th; หลังส่งชุดพาไปหน้าชุดงานที่มี batch-summary; ผู้ไม่มีสิทธิ์ถูกพากลับ /login หรือ 403; ใช้ /logo.png; รีเฟรชอัตโนมัติ
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/web/app/results/page.tsx (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): ครบ /login, /submit, /results (หน้าเดียว ≥300 แถว ใหม่อยู่บน + กล่องแก้ผล), หน้ารายละเอียดชุดงานที่มี data-testid=batch-summary, /report (วันนี้ Asia/Bangkok + CSV), /telemetry และ build-stamp ทุกหน้า โดย data-testid และ data-* ตรงตารางส่วนที่ 4 ของข้อกำหนดของเว็บทุกตัว
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/web/public/logo.png (ผลของ B02: โลโก้ StormEye (PNG))
- /workspace/plans/hw9b-stormeye/app/web/app/api/submit/route.ts (ผลของ B07: Next.js API Routes ทั้งหมด)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ web/app/results/page.tsx
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B12 · บัญชี `cyolo` · ประเภท `task` · รอ B07

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B12 (1 ใน 13 บล็อก): ชุดทดสอบ Playwright ≥30 Test Case พร้อม GIF
รายละเอียดงาน: อ้างอิง /workspace/hw9b/spec/06_stormeye.md หัวข้อ 9, /workspace/hw9b/docs/TEST-DATA.md และ /workspace/hw9b/ref/example_web/e2e: ใช้ /api/test/reset และ /api/test/dispatcher กับ X-Test-Key: hw-test-key, BASE_URL=http://127.0.0.1:3430, ภาพ R3 ต้องเป็น PNG, ใช้ ffmpeg แปลง webm เป็น gif
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/test/e2e/tc.spec.js (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): test/e2e/ มี Playwright spec ≥30 Test Case (รวม TC-R1-1..6, TC-R2-1..3, TC-R3-1..3, TC-R4-1..3, TC-PRI-1..2, TC-SUM-1, TC-MOCK-1 และ G1-G12) ใช้ data-testid ตามข้อกำหนด, สร้างภาพทดสอบจริงด้วยโค้ด (PNG 100x100 แถวขาว 59/60/61, ภาพเทา 99/100/101x128, ภาพเทา 128x128) ชื่อตามรูปแบบจำลอง, บันทึกวิดีโอแล้วแปลงเป็น evidence/gif/TC-*.gif (10 fps กว้าง 960 ≤3MB ≤20s) และ run-tests.sh
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/web/app/api/submit/route.ts (ผลของ B07: Next.js API Routes ทั้งหมด)
ห้ามแก้หรือลบไฟล์ของบล็อกอื่น เขียนเฉพาะ test/e2e/tc.spec.js
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

### hw9b-stormeye-20261221-094955 · B13 · บัญชี `cyolo` · ประเภท `task` · รอ B06, B08, B11, B12

```text
เป้าหมายรวมของโปรเจกต์: สร้างระบบ StormEye (แทร็ก B ข้อ 6 · ป้ายเครื่อง hw-9b-yxyyt5 · nonce yxyyt5ohpmon · SEED 710101772) ครบ: เว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 ตาม /workspace/hw9b/docs/DESIGN.md, ชุด AI เทรน Qwen3-VL-2B-Instruct + LoRA (หยุดเองไม่เกิน 15 นาที), GPU Serving vLLM 1 replica ต่อ GPU (8001 / 8002) + NGINX c1/c2/c3, Benchmark แบบ streaming (eval/loadgen/failover), Live Training Dashboard, สคริปต์รันอัตโนมัติบนเครื่องเช่า และชุดทดสอบ Playwright ≥30 Test Case
คุณรับผิดชอบบล็อก B13 (1 ใน 13 บล็อก): รวมระบบ รัน Docker Compose โหมดจำลอง และ Smoke Test
รายละเอียดงาน: ตรวจไฟล์ทั้งหมดใน app/ ให้ครบ แก้จุดที่เชื่อมกันไม่ได้ ห้ามใส่ secret จริง ห้ามลบไฟล์ของบล็อกอื่น
ไฟล์ผลที่ต้องเขียน: /workspace/plans/hw9b-stormeye/app/TEST.md (โฟลเดอร์ทำงานร่วมของทีม = /workspace/plans/hw9b-stormeye/app)
เกณฑ์เสร็จ (ต้องตรวจได้): docker compose up -d --build โหมดจำลองผ่านจริง, GET http://127.0.0.1:3430/api/health ตอบ 200 {"status":"ok"}, unit tests ผ่าน, smoke test ครบค่าขอบ R1-R4, batch-summary, G1-G12, 2 upstream ใน logs/nginx_access.log และ stop mock-ai-1 แล้วยังได้ผล และบันทึกผลใน TEST.md
ไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์ ไม่ต้องให้ใครส่งเนื้อหามา):
- /workspace/plans/hw9b-stormeye/app/web/dispatcher/index.ts (ผลของ B06: Outbox Dispatcher (G4 4:1, G5 Retry 3x, Telemetry))
- /workspace/plans/hw9b-stormeye/app/web/app/results/page.tsx (ผลของ B08: หน้าเว็บ UI ทุกเส้นทาง พร้อม data-testid, batch-summary และ build-stamp)
- /workspace/plans/hw9b-stormeye/app/ai/bench/loadgen.py (ผลของ B11: สคริปต์วัดชุดลับ, Loadgen streaming, Failover, Live Dashboard และ run_gpu.sh อัตโนมัติ)
- /workspace/plans/hw9b-stormeye/app/test/e2e/tc.spec.js (ผลของ B12: ชุดทดสอบ Playwright ≥30 Test Case พร้อม GIF)
บล็อกนี้เป็นบล็อกรวมระบบ/ทดสอบสุดท้าย (รันคนเดียว) แก้ไฟล์ของบล็อกอื่นได้เท่าที่จำเป็นเพื่อรวมและทดสอบ
ห้ามทำงานนอกโฟลเดอร์ app/ ของแผนนี้
เมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่
```

## run `smoke-b-1`

**เป้าหมาย (goal):** CPU smoke test ของ pipeline GPU StormEye ก่อนเช่าเครื่องจริง

### smoke-b-1 · S1 · บัญชี `cyolo` · ประเภท `None` · รอ —

```text
Goal: make ai/run_gpu.sh of this StormEye project (Qwen3-VL-2B-Instruct + LoRA, vLLM 1 replica per GPU on 8001/8002 behind NGINX 8080) work FIRST TIME on a paid rented 2x24GB GPU machine (image pytorch/pytorch cuda12.x runtime), by a CPU smoke rehearsal here (no GPU). Read ai/run_gpu.sh, ai/train/*.py, ai/eval/*.py, ai/serving/cluster.sh, ai/bench/*.py, and README /workspace/hw9b/spec/README.md (ระบบหลักฐาน ขั้นที่ 3 phases+files, 'ข้อควรระวังบนเครื่องที่เช่า' incl. transformers v5 warmup_steps & no HF_HUB_OFFLINE in train & stale VLLM::EngineCore, schema predictions.jsonl / loadgen_raw.jsonl, การวัด Serving streaming TTFT) and problem /workspace/hw9b/spec/06_stormeye.md (p_pct from logprobs, max_tokens 128, temperature 0). Smoke plan: scratch HW_DIR=/tmp/smoke_hw; SMOKE=1 env you add: tiny dataset subset (HF dataset may be downloadable without token if not gated; otherwise synthesize a few images+labels), training 2-3 optimizer steps on CPU with the real train.py code path (tiny max_steps; if a 2B model on CPU is too slow/RAM-heavy, use a tiny Qwen2-VL-compatible test model id via env BASE_MODEL only in SMOKE), and replace vLLM with a small local OpenAI-compatible stub server (stream + logprobs) ONLY in SMOKE so NGINX, eval_hidden, loadgen streaming and failover code paths are exercised for real. Fix every bug found in real code paths without weakening real-run defaults (TRAIN_MAX_MIN 15, both GPUs, README durations). Ensure: phase file written before each phase; results written live under ~/hw/results; NGINX logs in results/serving with log_format hw ending tag hw-9b-yxyyt5; request_id/x_upstream saved from NGINX headers; predictions one line per manifest id; adapter saved under results/train/weights before teardown and packaged adapter.tar.gz; vllm served adapter via --enable-lora with correct lora module name; GPU checks skipped only when SMOKE=1. Add run_gpu.sh --check (2 GPUs via nvidia-smi, recorder running, hidden_eval+manifest.csv present, HF_TOKEN set, disk>=60GB). Do not touch web/ or test/. Report: what ran, bugs fixed, remaining risks, exact real-run command sequence.
```

## run `gap-hw9b-1`

**เป้าหมาย (goal):** เติมส่วน GPU ที่ขาดของ StormEye

### gap-hw9b-1 · G1 · บัญชี `cyolo` · ประเภท `None` · รอ —

```text
You are filling GAPS in an exam project before a single, budget-capped GPU rental (2 GPUs, one continuous session, ~$0.33/h, must finish fast). Read the exam spec in /workspace/hw9b/spec/README.md (sections: ระยะ M, ระยะ C, ระบบหลักฐาน steps 1-7 incl. phases table around 'ขั้นที่ 3'/'phase', รูปแบบของไฟล์ผล / schema of predictions.jsonl and loadgen_raw.jsonl, การวัด Serving, Live Training Dashboard 'ขั้นที่ 4') and the problem file /workspace/hw9b/spec/06_stormeye.md, and our design /workspace/hw9b/docs/DESIGN.md. Existing code in /workspace/plans/hw9b-stormeye/app/ai (read it first and keep its contracts: file paths, ports, env names, results dirs). Machine tag hw-9b-yxyyt5, nonce yxyyt5ohpmon, SEED 710101772, ORDER = sorted(ids, key=sha256(f'{nonce}:{id}')). Never put real secrets in files; tokens come from env vars. Do not modify recorder.py (it is supplied separately, sha 954d3c36115e00a9f0d90f5f1024283e3d6addc6126e3ac0ead50517545d4f3a). Keep code runnable on Ubuntu + CUDA image (pytorch/pytorch or vllm/vllm-openai). Syntax-check what you write (python -m py_compile, bash -n). Reply with a short list of files written and how to run them.

TASK: Write ai/train/prepare_data.py (download the HF dataset named in the problem file with HF_TOKEN env, build train/val splits with SEED, never touch hidden_eval) and make sure ai/train/train.py consumes it (read train.py and align paths). Write ai/eval/eval_hidden.py: baseline (base model, no adapter) then trained (LoRA adapter served by vLLM) over hidden_eval/ through NGINX port 8080 in ORDER, prompt/temperature 0/max_tokens 128 identical for both, p_pct from logprobs as the problem defines, writing results/quality/baseline_predictions.jsonl and predictions.jsonl per README schema (request_id/x_upstream from NGINX headers), plus results/train/val_predictions.jsonl (M3). Check ai/serving/cluster.sh to learn how vLLM is started (baseline vs adapter via --enable-lora / lora module name) and align.
```

### gap-hw9b-1 · G2 · บัญชี `cyolo` · ประเภท `None` · รอ G1

```text
You are filling GAPS in an exam project before a single, budget-capped GPU rental (2 GPUs, one continuous session, ~$0.33/h, must finish fast). Read the exam spec in /workspace/hw9b/spec/README.md (sections: ระยะ M, ระยะ C, ระบบหลักฐาน steps 1-7 incl. phases table around 'ขั้นที่ 3'/'phase', รูปแบบของไฟล์ผล / schema of predictions.jsonl and loadgen_raw.jsonl, การวัด Serving, Live Training Dashboard 'ขั้นที่ 4') and the problem file /workspace/hw9b/spec/06_stormeye.md, and our design /workspace/hw9b/docs/DESIGN.md. Existing code in /workspace/plans/hw9b-stormeye/app/ai (read it first and keep its contracts: file paths, ports, env names, results dirs). Machine tag hw-9b-yxyyt5, nonce yxyyt5ohpmon, SEED 710101772, ORDER = sorted(ids, key=sha256(f'{nonce}:{id}')). Never put real secrets in files; tokens come from env vars. Do not modify recorder.py (it is supplied separately, sha 954d3c36115e00a9f0d90f5f1024283e3d6addc6126e3ac0ead50517545d4f3a). Keep code runnable on Ubuntu + CUDA image (pytorch/pytorch or vllm/vllm-openai). Syntax-check what you write (python -m py_compile, bash -n). Reply with a short list of files written and how to run them.

TASK: Write ai/run_gpu.sh: the single orchestrator for the rented machine, phase by phase exactly per README phases table (setup -> train -> eval -> serving/bench c1,c2,c3 + failover -> teardown) with the phase signalling README ระบบหลักฐาน requires for recorder.py, deps install (vllm, peft, transformers), prepare_data, train (TRAIN_MAX_MIN 15), eval, serving via ai/serving/cluster.sh, ai/bench/loadgen.py streaming bench, failover test, adapter.tar.gz packaging, and timelapse MP4 via ffmpeg. Idempotent per phase, stop on error. Also write /workspace/plans/hw9b-stormeye/app/dashboard/ (1280x720 4-panel Live Training Dashboard: Vast panel, nvidia-smi, train loss from train-log.csv, eval progress) served locally and fed via SSH tunnel, plus dashboard/capture.py (Playwright python) capturing every 20 s to JPEG <=150KB and scp'ing each frame to ~/evidence/evidence/live/timelapse/frames/ on the rented machine. Host is Windows (Git Bash + python).
```

## run `qa-docs-1`

**เป้าหมาย (goal):** เขียนเอกสาร QA ระยะ D (Test Charter + Test Plan) ทั้ง 2 แทร็ก

### qa-docs-1 · QB · บัญชี `cyolo` · ประเภท `None` · รอ —

```text
Write Thai QA docs for StormEye (Track B, problem 6). Sources: /workspace/hw9b/spec/README.md (phase D rows D1-D5 ~lines 440-460, rubric ~985-1000, web requirements section), /workspace/hw9b/spec/06_stormeye.md (minimum required test cases - include ALL), /workspace/hw9b/docs/USER-STORIES.md, REQUIREMENTS.md, DESIGN.md, TEST-DATA.md, and the existing Playwright suite under test/e2e/. DO NOT read /workspace/hw9b/docs/BUGS-SECRET.md. Write: test/CHARTERS.md (>=4 exploratory charters Explore/With/To discover, timebox, risks; for each 'ผลที่คาด' filled, 'ผลที่พบ' = 'รอสำรวจ') and test/TEST-PLAN.md (header 'ผู้เขียน: Codex (OpenAI) — บัญชี cyolo1'; >=30 TC with ids matching TC ids already used in the e2e suite where possible; every problem-file minimum TC marked; traceability matrix every FR and BR -> TC; boundary values e.g. R1 p_pct 39/40/69/70, R4 S 99/100; each TC: id, title, FR/BR/US, preconditions, data, steps, expected (data-testid/status), automation (spec test name); numeric Exit Criteria: 100% Must pass, 0 open Critical/High, >=95% overall; scope, env (mock mode port 3430), risks). Copy thresholds exactly from spec. Report TC count and any FR/BR without TC.
```

## run `review-plan-1`

**เป้าหมาย (goal):** D3 ตรวจไขว้ Test Plan (ผู้ตรวจ Claude ต่างค่ายจากผู้เขียน Codex) ทั้ง 2 แทร็ก

### review-plan-1 · RB · บัญชี `yolo` · ประเภท `None` · รอ —

```text
You are the D3 cross-vendor reviewer (Claude, Anthropic, account yolo1) of a Test Plan written by Codex (OpenAI, account cyolo1). Target: test/TEST-PLAN.md and test/CHARTERS.md for StormEye (Track B, problem 6). Ground truth: /workspace/hw9b/spec/README.md (phase D rows ~440-460 and rubric ~985-1000), /workspace/hw9b/spec/06_stormeye.md (thresholds, business rules, minimum required TCs), /workspace/hw9b/docs/REQUIREMENTS.md, USER-STORIES.md, TEST-DATA.md, and the Playwright suite under test/e2e/. DO NOT read /workspace/hw9b/docs/BUGS-SECRET.md. Check: every minimum TC from the problem file present and marked; every FR and BR traced; threshold/boundary values copied exactly from the problem file (off-by-one at each boundary); expected results concrete (data-testid/status/HTTP code); numeric exit criteria; >=30 TC; automation mapping matches real test names in test/e2e; charters >=4 with Explore/With/To discover. Then write test/PLAN-REVIEW.md in Thai with header lines: 'ผู้ตรวจ: Claude (Anthropic) — CLI claude — บัญชี yolo1 — run_id review-plan-1 node RB' and 'ผู้เขียนแผน: Codex (OpenAI) — CLI codex — บัญชี cyolo1 — run_id qa-docs-1 node QB'; a findings table: id (PR-xx), severity (สูง/กลาง/ต่ำ), location (section/TC id), finding, evidence (spec line quote), fix. FIX every high-severity finding directly in test/TEST-PLAN.md (and medium ones if cheap), and in PLAN-REVIEW.md add column 'ผลการแก้' saying exactly what changed. Do not modify app code or tests. Add a short summary: counts per severity, all high fixed yes/no. Report the counts.
```

## run `d4-b-1`

**เป้าหมาย (goal):** D1 exploration + D4 full automation StormEye (Track B, problem 6)

### d4-b-1 · EXPB · บัญชี `cyolo` · ประเภท `task` · รอ —

```text
Project StormEye (Track B, problem 6). App root /workspace/plans/hw9b-stormeye/app; the web runs in MOCK mode at http://127.0.0.1:3431 (docker compose stack already up; test reset endpoint POST /api/test/reset with header X-Test-Key: hw-test-key; users staff1/staff2/reviewer1/admin1 password Hw-test-pass — check docs/TEST-DATA.md). Spec: /workspace/hw9b/spec/README.md and /workspace/hw9b/spec/06_stormeye.md. Docs: /workspace/hw9b/docs/ (USER-STORIES, REQUIREMENTS, DESIGN, TEST-DATA). ABSOLUTELY DO NOT open or read /workspace/hw9b/docs/BUGS-SECRET.md or any file named BUGS-SECRET. DO NOT modify any web/app source code (web/, nginx/, mock-ai/, docker-compose.yml) and do not restart containers; if the web looks wrong, record it as a finding. Never print or write secrets. Write in Thai for docs. TASK D1 exploration: read test/CHARTERS.md (>=4 charters). Explore the live web for EVERY charter using the `playwright-cli` command (installed globally; run `playwright-cli --help`; use a named session e.g. -s=exp, `open http://127.0.0.1:3431/login`, fill/click/snapshot/screenshot, close at end). Save each charter's playwright-cli command transcript and 1-3 screenshots under test/evidence/exploration/CH-<n>/ (commands.txt + png). Then write test/EXPLORATION.md: header 'ผู้สำรวจ: Codex (OpenAI) — CLI codex + playwright-cli — บัญชี cyolo1'; for each charter in order: charter id/title, timebox used, 'ผลที่คาด' (copied from CHARTERS.md, written BEFORE) then 'ผลที่พบ' (what you actually observed, with evidence file paths), deviations/questions, follow-up TC ids. Also update CHARTERS.md 'ผลที่พบ' field from 'รอสำรวจ' to a one-line pointer to EXPLORATION.md section. Every charter MUST have findings. Report a summary.
```

### d4-b-1 · AUTOB · บัญชี `cyolo` · ประเภท `task` · รอ EXPB

```text
Project StormEye (Track B, problem 6). App root /workspace/plans/hw9b-stormeye/app; the web runs in MOCK mode at http://127.0.0.1:3431 (docker compose stack already up; test reset endpoint POST /api/test/reset with header X-Test-Key: hw-test-key; users staff1/staff2/reviewer1/admin1 password Hw-test-pass — check docs/TEST-DATA.md). Spec: /workspace/hw9b/spec/README.md and /workspace/hw9b/spec/06_stormeye.md. Docs: /workspace/hw9b/docs/ (USER-STORIES, REQUIREMENTS, DESIGN, TEST-DATA). ABSOLUTELY DO NOT open or read /workspace/hw9b/docs/BUGS-SECRET.md or any file named BUGS-SECRET. DO NOT modify any web/app source code (web/, nginx/, mock-ai/, docker-compose.yml) and do not restart containers; if the web looks wrong, record it as a finding. Never print or write secrets. Write in Thai for docs. TASK D4 automation: test/TEST-PLAN.md (already cross-reviewed; see test/PLAN-REVIEW.md 'ช่องว่าง automation' and open items) lists every TC. Goal: EVERY TC id in TEST-PLAN.md gets exactly ONE Playwright test in test/e2e/tc.spec.js whose title STARTS with that TC id followed by a space (split multi-id tests like 'TC-X-1 to TC-X-3' into one test per id; keep existing passing tests' logic). Each test must record video and afterEach must convert it to test/e2e/evidence/gif/<TC-id>.gif (960px wide, 10fps, <=20s, <=3MB; ffmpeg available) — keep/adapt the existing afterEach. Assertions must follow the TC 'Expected' exactly (data-testid, data-* attributes, HTTP codes). Fix weak assertions listed in PLAN-REVIEW (e.g. role checks must assert the forbidden page is NOT shown). Respect business rules in tests themselves (e.g. batch size limits; staff has no report permission -> use the right role). For TCs that are not UI (artifact/model/SLO/unit-level/failover), still write a Playwright test that genuinely performs the check (e.g. request API, run a script via child_process, read result files under ~/hw or repo if present) and render the evidence it checked into the page with page.setContent so the GIF shows it; if the needed artifact does not exist in mock mode, the test should fail honestly (do not fake). Do not use test.skip. Then run the full suite serially: `cd /workspace/plans/hw9b-stormeye/app && BASE_URL=http://127.0.0.1:3431 NODE_PATH=<the node_modules that has @playwright/test> <playwright bin> test test/e2e/tc.spec.js --workers=1 --reporter=list,json` saving JSON to test/evidence/run-normal.json and the list output to test/evidence/run-normal.txt. Iterate to fix SCRIPT errors only. For each remaining failure decide category เว็บผิด / แผนผิด / สคริปต์ผิด with evidence; if แผนผิด, fix TEST-PLAN.md and note it. Write test/evidence/TRIAGE-DRAFT.md listing every failing TC with category, error message and reasoning. Report: total TCs in plan, tests in spec, passed/failed, GIF count, any TC id without GIF.
```

## ส่วนที่ 2 · ขั้นที่ผู้คุมทีมทำเอง (Claude Code แบบโต้ตอบ · บัญชี Claude ของผู้สอบ)

ผู้สอบสั่งงานผู้คุมทีมเป็นภาษาไทยในหน้าต่าง Claude Code (VS Code) · พรอมต์ของผู้สอบที่ใช้จริงในแต่ละช่วง (คัดลอกตรงตัว) และงานที่ผู้คุมทีมทำต่อจากพรอมต์นั้น:

| ช่วง | พรอมต์ของผู้สอบ (ตรงตัว) | สิ่งที่ผู้คุมทีมทำ |
|---|---|---|
| อ่านโจทย์ | "Mr.Act ช่วยอ่าน Readme ของ 05_Final_Homework ว่ารอบนี้เขาให้สอบอะไร ... ก่อนเริ่มทำข้อสอบ ผมจะบอกให้เริ่ม ค่อยเริ่ม" | สรุปโจทย์ แทร็ก ป้ายเครื่อง nonce SEED และขั้นตอนส่ง |
| เตรียม (ไม่เสียเงิน) | "เอาส่วนที่ Mr.Act ช่วยทำได้ทันทีก่อน เสร็จแล้วสรุปอีกทีว่าขาดอะไร" | สร้าง repo · `submission.json` · ระยะ A (`docs/`) · แผน `blocks.json` / `PLAN.md` · สั่ง `team.py` รันบล็อก B01–B13 (ส่วนที่ 1) |
| งบ | "อาจารย์เตรียมเงินให้ใช้ไม่เกิน 3$ ต่อคน เพราะฉะนั้นต้องใช้อย่างประหยัดและคุ้มค่า ห้ามเกินวงเงินที่เขาให้เด็ดขาดนะ" | ตั้งตัวคุมงบ `vast_guard.py` (เพดานเงิน · เพดานนาที · ลบเครื่องเอง) ทุกครั้งที่เช่าเครื่อง · ขออนุมัติก่อนเช่าทุกครั้ง |
| รันจริง | "ทำต่อ" · "ไม่ถามนะ ทำต่อได้เลย ทำให้ถูกต้องครบถ้วนและสมบูรณ์แบบ แต่ยังคงต้องไม่ใช้เงินเกินงบนะ ..." | เช่า 2 GPU · รัน `ai/run_gpu.sh` (train → eval → serve/C1 → load → failover → teardown) · ทำ C1 ผ่านเว็บ · ดึงผลเทียบ sha256 · หยุด recorder (`final_push=ok`) · ลบเครื่อง · อัดวิดีโอ backcheck · ส่งออก billing |
| QA | (ต่อจาก "ทำต่อ") | สั่ง `team.py` รัน `qa-docs-1` (Codex เขียน CHARTERS/TEST-PLAN) · `review-plan-1` (Claude ตรวจแผน — คนละค่าย) · `d4-*-1` (Codex เขียน/รัน Playwright) · เมื่อโควตา Codex หมด (ถึง 20 ม.ค. 2027) ผู้คุมทีม (Claude) คัดแยกข้อที่ไม่ผ่าน แก้สคริปต์ รันชุดเต็มรอบสุดท้าย รัน Bug Hunt (`BUG_MODE=1`) และเขียน `TEST-REPORT.md` · `BUG-HUNT.md` |
| ส่งงาน | "Mr.Act ทำไปก่อนนะ เดี๋ยวผมมา ..." · "ทำต่อ" | เขียน `SERVING.md` · `COMPARE.md` · `DELIVERY.md` · `REPORT.md` · รวมไฟล์ · สแกนความลับ · push · tag/Release `hw-final` |

ทุกขั้นของผู้คุมทีมทำบนเครื่องของผู้สอบ (Windows + container `multi-account`) · ไม่มีการแก้ตัวเลขในไฟล์ผลดิบ · ปัญหาที่พบระหว่างทางเปิดเผยไว้ใน `DELIVERY.md`


# Test Plan · StormEye (Track B · Problem 6)

**ผู้เขียน: Codex (OpenAI) — บัญชี cyolo1**
**แก้ไขหลังตรวจไขว้ (D3): Claude (Anthropic) — บัญชี yolo1 — run_id review-plan-1 · รายการแก้ดู test/PLAN-REVIEW.md (แถวที่แก้มีป้าย `[PR-xx]`)**

## ขอบเขตและสภาพแวดล้อม

ทดสอบเว็บ StormEye ในโหมดจำลองตั้งแต่ login, upload, status, queue, results, batch summary, override, report, CSV, telemetry และ role authorization. ทดสอบผ่าน Playwright suite test/e2e/tc.spec.js ที่ BASE_URL=http://127.0.0.1:3430, AI_MODE=mock. ก่อนกรณีแยกให้ reset ด้วย POST /api/test/reset และ X-Test-Key: hw-test-key; account staff1/staff2/reviewer1/admin1 ใช้รหัส Hw-test-pass. Fixtures สร้างใน test/e2e/fixtures/generated ตาม docs/TEST-DATA.md (ภาพของกติกาอื่นเป็นภาพเทา (128,128,128) ขนาด 128×128 เว้นแต่ระบุ).

หน่วยขนาดไฟล์ G2 คือ 5×1024×1024 = 5,242,880 bytes: 5,242,879 รับ, 5,242,880 รับ, 5,242,881 ปฏิเสธ. G2 ข้อความไม่อยู่ใน scope เพราะโจทย์รับเฉพาะภาพ. TC ที่ระบุ “ขั้นต่ำโจทย์” คือครบทั้ง 19 ข้อใน spec/06_stormeye.md §9.

กรณีที่ mock ของโจทย์สร้างสถานการณ์ไม่ได้ (timeout 59/60/61 วินาที, คำตอบ JSON เสีย, วันที่ข้ามเที่ยงคืน, การปัดเศษที่ D=10,000) ทดสอบด้วย unit test ของ web (`web/tests/`) ด้วยนาฬิกา/stub จำลอง ตาม docs/TEST-DATA.md §2 และเก็บ log + GIF หน้าจอ terminal เป็นหลักฐาน `[PR-07][PR-02]`

## ค่าขอบและ threshold ตาม spec

- R1: p_pct <40 = OK; 40–69 = WARN; ≥70 = ALERT. ค่าขอบ p39/p40/p41 และ p69/p70/p71 ได้ WARN/WARN/WARN และ WARN/ALERT/ALERT ตามลำดับ (p39 ถูก R2 ยกระดับ).
- R2: 35≤p_pct≤65 ต้องอย่างน้อย WARN; p34=OK, p35/p36=WARN; ขอบบน p64/p65/p66 = WARN ทั้งหมด (จาก R1).
- R3: INVALID เมื่อ W×100 > 60×P; ที่ 59% และ 60% ประเมินตาม R1, ที่ 61% INVALID. R4: S<100 INVALID; S 99/100/101 คือ INVALID/OK/OK.
- G1: batch 1–30 (0/1/2/29/30/31); G2: 5,242,879 และ 5,242,880 bytes รับ, 5,242,881 ปฏิเสธ, JPG/PNG รับ ชนิดอื่นปฏิเสธ; G3: urgent 4/5 รับ, 6 ปฏิเสธ.
- G4: เมื่อมี normal รอ urgent streak 3 → ถัดไปเป็น urgent ได้; streak 4 → ถัดไปต้องเป็น normal; ไม่มี normal รอ → urgent ติดกันกี่รายการก็ได้. G5: timeout ต่อครั้ง >60 วินาทีล้มเหลว; 59 และ 60 วินาทีสำเร็จ; รวม retry ไม่เกิน 3 ครั้ง; JSON เสีย/label ผิด = answer null = ล้มเหลว.
- G6: P=normal QUEUED+PROCESSING ทั้งระบบ; รับเมื่อ P+n≤200; เกินได้ HTTP 429 และ Retry-After=max(60, ceil((P+n−200)/8)×60) วินาที: P+n 199/200 รับ, 201 → 60, 207 → 60, 208 → 60, 209 → 120 (unit: 216 → 120, 217 → 180).
- G8: reason ≥10 Unicode code points หลัง trim (9 ปฏิเสธ, 10/11 รับ). G9: OK/(OK+WARN+ALERT)×100 ปัดครึ่งขึ้น 1 ตำแหน่ง (49.94→49.9, 49.95→50.0, 49.96→50.0), INVALID/ERROR ไม่รวม, denominator 0=NA, ใช้สถานะหลังแก้, วัน = วันที่ส่งตาม Asia/Bangkok. G10: red เฉพาะ rate <50.0 (49.9 red, 50.0 none, 50.1 none, NA none).

## Exit Criteria `[PR-14]`

1. ทุก TC ในแผน (67 ข้อ) มีผลใน test/TEST-REPORT.md และ GIF `evidence/gif/TC-<id>.gif` ≤ 3 MB = 100%.
2. BUG_MODE=0: TC ระดับ Must และ “ขั้นต่ำโจทย์” ผ่าน 100% (61/61); ภาพรวมผ่าน ≥ 95% (≥ 64/67) โดยข้อที่ไม่ผ่านต้องเป็นระดับ Should และจัดสาเหตุ เว็บผิด/แผนผิด/สคริปต์ผิด.
3. Defect ที่ยังเปิดระดับ Critical = 0 และ High = 0 (Critical = สถานะผิดที่ค่าขอบ R1–R4/G1–G8, ข้อมูลรั่วข้ามหน่วยงาน, รายการหาย/บันทึกบางส่วน; High = ตัวเลขรายงาน/CSV ผิด, data-testid หรือ data-* ที่ spec บังคับขาด).
4. โหมดจำลอง: ชุด 30 รายการได้สถานะสุดท้ายครบ ≤ 60 วินาที (NFR-07); failover mock 20/20 รายการไม่เป็น ERROR (NFR-09).
5. คง threshold ตาม spec: serving p95(ttft_ms) ≤2,000 ms; p5(speed_tps) ≥15.0 token/s; error rate <1%. Quality: trained f1_damaged ≥0.820 และ trained − baseline ≥0.050.
6. BUG_MODE=1 (D5): รายงานจำนวนกติกาที่จับได้ x/3 พร้อมรหัส TC (เป้าหมาย 3/3; ไม่ใช่เงื่อนไขส่งมอบ).

## ความเสี่ยงในการทดสอบ

- กรณี G4–G6 ใช้คิวและ dispatcher แบบมี state; reset/pause ที่ผิดลำดับทำให้ผลลวงหรือ case ค้าง.
- Mock mode พิสูจน์การคำนวณ/การไหลในเว็บได้ แต่ไม่แทนคุณภาพจริงของโมเดลหรือ performance ของ GPU; จึงแยก FR-19 เป็นตรวจ artifacts.
- หลาย assertion ที่จำเป็นต่อ FR-04/06/10/15/16 และ G2–G12 ยังไม่มีใน suite ปัจจุบัน; ช่อง “ระบบอัตโนมัติ” ระบุชื่อ test ที่ต้องเพิ่มและ assertion ที่ขาด ต้องเพิ่มก่อน D4 (D4a ต้องมี GIF ทุก TC) `[PR-13]`.
- เวลาและรายงานต้องอิง Asia/Bangkok ขณะที่ build stamp ระบุ UTC; fixture ที่จัดวันไม่ตรง timezone ทำให้ผลรายงานคลาดเคลื่อน.
- TC-G10-1/3 ใช้ 335 รายการ (12 ชุด ≤ 30) ต้องเปิด dispatcher ระหว่างส่งเพื่อไม่ชนเพดาน G6 และใช้เวลานานขึ้น; ได้ตรวจ FR-10 “ไม่แบ่งหน้า ≥ 300 แถว” ไปพร้อมกัน.

## Test Cases

ทุกแถวระบุ ID, ชื่อ, requirement, precondition, data, steps, expected และ automation. ชื่อ test ในช่อง “ระบบอัตโนมัติ” ตรงกับชื่อใน test/e2e/tc.spec.js ทุกตัวอักษร; test ของกติกากลางใช้ชื่อขึ้นต้น `G…` (ไม่มี `TC-`) ซึ่ง TEST-REPORT ต้องจับคู่เป็น `TC-G…` และ GIF ถูกตั้งชื่อ `TC-G…` โดย finishVideo `[PR-17]`. “ต้องเพิ่ม:” = ชื่อ test ที่ต้องเขียนเพิ่ม; “+assert:” = test มีอยู่แต่ต้องเพิ่ม assertion ให้ตรงผลที่คาด. สถานะใน expected เป็นค่าของ data-status หรือ HTTP/API ที่ตรวจ.

| รหัส | ชื่อ / ระดับ | FR / BR / US | เงื่อนไขก่อนทดสอบ | ข้อมูล | ขั้นตอน | ผลที่คาด | ระบบอัตโนมัติ |
|---|---|---|---|---|---|---|---|
| TC-R1-1 | p39 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R1/US-08 | staff1, reset แล้ว | p39.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | result-row data-status=WARN | TC-R1-1 · p39 ต้อง WARN |
| TC-R1-2 | p40 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R1/US-08 | staff1 | p40.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=WARN | TC-R1-2 · p40 ต้อง WARN |
| TC-R1-3 | p41 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R1/US-08 | staff1 | p41.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=WARN | TC-R1-3 · p41 ต้อง WARN |
| TC-R1-4 | p69 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R1/US-08 | staff1 | p69.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=WARN | TC-R1-4 · p69 ต้อง WARN |
| TC-R1-5 | p70 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R1/US-08 | staff1 | p70.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=ALERT | TC-R1-5 · p70 ต้อง ALERT |
| TC-R1-6 | p71 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R1/US-08 | staff1 | p71.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=ALERT | TC-R1-6 · p71 ต้อง ALERT |
| TC-R2-1 | p34 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R2/US-09 | staff1 | p34.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=OK | TC-R2-1 · p34 ต้อง OK |
| TC-R2-2 | p35 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R2/US-09 | staff1 | p35.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=WARN | TC-R2-2 · p35 ต้อง WARN |
| TC-R2-3 | p36 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/R2/US-09 | staff1 | p36.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=WARN | TC-R2-3 · p36 ต้อง WARN |
| TC-R2-4 | ขอบบน R2 = 65 (Should) `[PR-16]` | FR-09/R2,R1/US-09 | staff1 | p64.png, p65.png, p66.png เทา 128×128 | ส่งชุดเดียว; เปิดผลลัพธ์ | data-status WARN · WARN · WARN | ต้องเพิ่ม: `TC-R2-4 · p64/p65/p66 ต้อง WARN` |
| TC-R3-1 | เมฆ 59% (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-04,09/R3/US-10 | staff1 | p10_w59.png: PNG 100×100, 59 แถวบนขาว (255,255,255) ที่เหลือเทา; W=5,900 `[PR-18]` | ส่งภาพและเปิดผลลัพธ์ | data-status=OK | TC-R3-1 · PNG เมฆ 59 แถวต้อง OK |
| TC-R3-2 | เมฆ 60% (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-04,09/R3/US-10 | staff1 | p10_w60.png: PNG 100×100, 60 แถวขาว; W=6,000 | ส่งภาพและเปิดผลลัพธ์ | data-status=OK | TC-R3-2 · PNG เมฆ 60 แถวต้อง OK |
| TC-R3-3 | เมฆ 61% (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-04,09/R3/US-10 | staff1 | p10_w61.png: PNG 100×100, 61 แถวขาว; W=6,100 | ส่งภาพและเปิดผลลัพธ์ | data-status=INVALID | TC-R3-3 · PNG เมฆ 61 แถวต้อง INVALID |
| TC-R4-1 | S=99 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-04,09/R4/US-11 | staff1 | p10_s99.png เทา 99×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=INVALID | TC-R4-1 · ภาพ 99x128 ต้อง INVALID |
| TC-R4-2 | S=100 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-04,09/R4/US-11 | staff1 | p10_s100.png เทา 100×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=OK | TC-R4-2 · ภาพ 100x128 ต้อง OK |
| TC-R4-3 | S=101 (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-04,09/R4/US-11 | staff1 | p10_s101.png เทา 101×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=OK | TC-R4-3 · ภาพ 101x128 ต้อง OK |
| TC-PRI-1 | เมฆ INVALID สำคัญกว่า ALERT (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/G7/US-12 | staff1 | p90_w61.png PNG 100×100, 61 แถวขาว | ส่งภาพและเปิดผลลัพธ์ | data-status=INVALID | TC-PRI-1 · G7 เมฆชนะ ALERT เป็น INVALID |
| TC-PRI-2 | ภาพเล็ก INVALID สำคัญกว่า ALERT (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-09/G7/US-12 | staff1 | p90_s99.png เทา 99×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=INVALID | TC-PRI-2 · G7 ภาพเล็กชนะ ALERT เป็น INVALID |
| TC-PRI-3 | ตัวควบคุม G7: p90 ไม่มีเมฆไม่เล็ก (Should) `[PR-16]` | FR-09/G7,R1/US-12 | staff1 | p90.png เทา 128×128 | ส่งภาพและเปิดผลลัพธ์ | data-status=ALERT (ยืนยันว่า PRI-1/2 เป็น INVALID เพราะ R3/R4 ไม่ใช่เพราะ p90) | ต้องเพิ่ม: `TC-PRI-3 · p90 ภาพเทาต้อง ALERT` |
| TC-SUM-1 | สรุปสถานะชุดและ top 3 (ต้องผ่าน; ขั้นต่ำโจทย์) `[PR-10]` | FR-11/G7/US-14 | staff1 | ชุดเดียว p10,p45,p72,p90 เทา 128×128 | submit batch; รอ batch-summary data-complete=true; เปิด /batches/<id> | batch-summary data-n-ok=1, data-n-warn=1, data-n-alert=2, data-n-invalid=0, data-n-error=0; batch-summary-top data-rank 1/2/3 = data-item p90.png/p72.png/p45.png และข้อความ “สรุปจำลอง p90”, “สรุปจำลอง p72”, “สรุปจำลอง p45” ตามลำดับ | TC-SUM-1 · สรุปสถานะและ top 3 ของชุด · +assert: data-n-* และลำดับ data-rank (ปัจจุบันตรวจแค่ toContainText) |
| TC-SUM-2 | p_pct เท่ากันเรียงตาม data-seq (Must) `[PR-10]` | FR-11/—/US-14 | staff1 | ชุดเดียว p80_a.png, p80_b.png, p80_c.png, p20.png | submit; เปิด /batches/<id> | batch-summary-top rank 1/2/3 = p80_a/p80_b/p80_c (data-seq น้อยไปมาก); p20 ไม่อยู่ใน top 3 | ต้องเพิ่ม: `TC-SUM-2 · p_pct เท่ากันเรียงตาม data-seq` (+fixture p80_a/b/c) |
| TC-SUM-3 | ชุดน้อยกว่า 3 รายการ (Should) `[PR-10]` | FR-11/—/US-14 | staff1 | ชุดเดียว p55.png, p30.png | submit; เปิด /batches/<id> | batch-summary-top 2 รายการ: p55 แล้ว p30; data-n-warn=1, data-n-ok=1 | ต้องเพิ่ม: `TC-SUM-3 · ชุด 2 รายการแสดง top 2` (+fixture p30) |
| TC-MOCK-1 | ค่าเริ่มต้นของ mock (ต้องผ่าน; ขั้นต่ำโจทย์) | FR-17,09/—/US-07 | mock, staff1 | house.png เทา 128×128 | submit, results | p10 mock → data-status=OK | TC-MOCK-1 · ชื่อ house.png ใช้ค่าเริ่ม p10 |
| TC-MOCK-2 | ขอบ label ของ mock p49/p50 (Should) `[PR-16]` | FR-07,09,17/R1,R2/US-07 | staff1 | p49.png, p50.png | submit; results | ทั้งสองแถว data-status=WARN (p49 undamaged conf 51; p50 damaged conf 50) | ต้องเพิ่ม: `TC-MOCK-2 · p49/p50 ต้อง WARN` |
| TC-MOCK-3 | ปลายช่วง p0/p100 (Should) `[PR-16]` | FR-07,09,17/R1/US-07 | staff1 | p0.png, p100.png | submit; results | p0 → OK; p100 → ALERT | ต้องเพิ่ม: `TC-MOCK-3 · p0 ต้อง OK และ p100 ต้อง ALERT` |
| TC-G1-0 | ชุดว่าง (Must) | FR-03/G1/US-02 | staff1 | 0 files | ส่งชุดว่าง | HTTP 422, submit-error มองเห็น, GET /api/results count=0 `[PR-15]` | G1-0 · จำนวนไฟล์ 0 · +assert: count=0 |
| TC-G1-1 | หนึ่งภาพ (Must) | FR-03/G1/US-02 | staff1 | 1×p10 | submit | HTTP 201, item_count=1 | G1-1 · จำนวนไฟล์ 1 |
| TC-G1-2 | สองภาพ (Must) | FR-03/G1/US-02 | staff1 | 2×p10 | submit | HTTP 201, item_count=2 | G1-2 · จำนวนไฟล์ 2 |
| TC-G1-29 | 29 ภาพ (Must) | FR-03/G1/US-02 | staff1 | 29×p10 | submit | HTTP 201, item_count=29 | G1-29 · จำนวนไฟล์ 29 |
| TC-G1-30 | 30 ภาพ (Must) | FR-03/G1/US-02 | staff1 | 30×p10 | submit | HTTP 201, item_count=30; result-row 30 แถว | G1-30 · จำนวนไฟล์ 30 |
| TC-G1-31 | ปฏิเสธทั้งชุดเมื่อมี 31 ภาพ (Must) | FR-03/G1/US-02 | staff1 | 31×p10 | submit | HTTP 422, submit-error, GET /api/results count=0 `[PR-15]` | G1-31 · จำนวนไฟล์ 31 · +assert: count=0 |
| TC-G2-1 | ขนาดสูงสุดพอดีและเกิน 1 byte (Must) `[PR-09]` | FR-03/G2/US-03 | staff1 | p10_5mb_m1.png 5,242,879 / p10_5mb.png 5,242,880 / p10_5mb_p1.png 5,242,881 bytes แต่ละไฟล์คู่กับ p10.png | reset แล้วส่งทีละคู่ 3 ครั้ง | 5,242,879 → HTTP 201 item_count=2; 5,242,880 → HTTP 201 item_count=2; 5,242,881 → HTTP 422 + submit-error และ count=0 (ไม่รับแม้ p10.png) | G2-1 · ยอมรับ 5MB พอดีและปฏิเสธ 1 byte เกินแบบ atomic · +assert: คู่ 5,242,879 (fixture มีแล้วแต่ไม่ถูกส่ง) |
| TC-G2-2 | ปฏิเสธตาม magic bytes/ชนิดไฟล์ (Must) `[PR-09]` | FR-03/G2/US-03 | staff1 | fake.png (ข้อความ), p10.gif, p10.pdf แต่ละไฟล์คู่ p10.png | ส่งแต่ละชุด | ทุกชุด HTTP 422 + submit-error; GET /api/results count=0 หลังทั้ง 3 ชุด | G2-2 · magic bytes ปฏิเสธ fake PNG และชนิด GIF/PDF · +assert: submit-error และ count=0 |
| TC-G2-3 | รับ JPG (Must) `[PR-09]` | FR-03,04/G2/US-03 | staff1 | p10.jpg เทา 128×128 + p10.png | submit; results | HTTP 201 item_count=2; ทั้งสองแถว data-status=OK | ต้องเพิ่ม: `G2-3 · รับ JPG และ PNG ในชุดเดียว` (+fixture JPG) |
| TC-G3-1 | งานด่วน 5/6 ภาพ (Must) `[PR-08]` | FR-03/G3/US-04 | staff1 | urgent 5 และ urgent 6 | ติ๊ก submit-urgent ส่ง 5 ภาพ; reset; ส่ง 6 ภาพ | 5 → HTTP 201 และ result-row ทั้ง 5 data-urgent="true"; 6 → HTTP 422 + submit-error, count=0 | G3-1 · ชุดด่วนรับ 5 และปฏิเสธ 6 ทั้งชุด · +assert: data-urgent, submit-error, count=0 |
| TC-G3-2 | งานด่วน 4 ภาพ (Must) `[PR-08]` | FR-03,10/G3/US-04 | staff1 | urgent 4 | ติ๊ก submit-urgent ส่ง 4 ภาพ | HTTP 201; result-row 4 แถว data-urgent="true" | ต้องเพิ่ม: `G3-2 · ชุดด่วน 4 รายการรับและ data-urgent=true` |
| TC-G4-1 | dispatcher จัดลำดับ 4:1 (Must) `[PR-06]` | FR-05/G4/US-05 | reset; pause dispatcher; staff1 | normal 10 (p10_n01…n10), urgent 5 (u01…u05), urgent 5 (u06…u10) | เข้าคิวตามลำดับนี้; เปิด dispatcher; อ่าน data-seq | seq 1–4 urgent u01–u04 · 5 normal n01 · 6–9 urgent u05–u08 · 10 normal n02 · 11–12 urgent u09–u10 · 13–20 normal n03–n10; ไม่มี urgent ติดกันเกิน 4 ขณะมี normal รอ; urgent ทั้ง 10 ถูกหยิบก่อน normal รายการที่ 3 | G4-1 · dispatcher สลับงานปกติหลัง urgent streak สี่รายการ · +assert: รูปแบบ seq 1–20 ทั้งหมด (ปัจจุบันตรวจแค่ seq 1–5) |
| TC-G4-2 | ไม่มีงานปกติรอ urgent ติดกันได้ (Must) `[PR-06]` | FR-05/G4/US-05 | reset; pause; staff1 | urgent 5 + urgent 1 ไม่มี normal | ส่ง 2 ชุด; เปิด dispatcher | data-seq 1–6 เป็น urgent ทั้งหมดตามเวลาที่รับ (FIFO) | ต้องเพิ่ม: `G4-2 · ไม่มีงานปกติรอ urgent ติดกัน 6 รายการ` |
| TC-G4-3 | urgent streak 3 ยังเลือก urgent (Must) `[PR-06]` | FR-05/G4/US-05 | unit test ตัวเลือกงาน | urgent_streak=3 และ 4 ขณะมี normal รอ | เรียกฟังก์ชันเลือกงานถัดไป | streak 3 → urgent; streak 4 → normal | ต้องเพิ่ม (unit test web/tests): `G4-3 selector streak 3/4` |
| TC-G5-1 | จำกัด retry ไม่เกิน 3 ครั้ง (Must) | FR-07,08/G5/US-19 | staff1, active dispatcher | p10_ok, p10_fail2, p10_poison | ส่งภาพ; รอสถานะสุดท้าย; ส่ง p10_poison ใหม่อีกครั้ง | p10_ok OK data-attempts=1; p10_fail2 OK data-attempts=3; p10_poison ERROR data-attempts=3, ไม่มีครั้งที่ 4; ส่งใหม่ได้ HTTP 201 เป็นรายการใหม่ | G5-1 · fail2 ลอง 3 ครั้งแล้วสำเร็จและ poison จบ ERROR ที่ 3 · +assert: ok attempts=1, ส่งซ้ำได้ |
| TC-G5-2 | timeout 59/60/61 วินาที (Must) `[PR-07]` | FR-08/G5/US-19 | unit test dispatcher + นาฬิกาจำลอง | upstream stub ตอบ 200 ถูกต้องที่ 59, 60, 61 วินาที | รัน dispatcher กับ stub | 59 และ 60 → สำเร็จครั้งแรก attempts=1; 61 → ครั้งนั้นล้มเหลว ลองครั้งที่ 2 (attempts=2) | ต้องเพิ่ม (unit test): `G5-2 timeout 59/60/61` |
| TC-G5-3 | คำตอบเสีย → answer null → retry → ERROR (Must) `[PR-07]` | FR-07,08/G5/US-19 | unit test + stub | content `{"label": "damaged"` (ไม่ครบ), `{"label":"flooded","summary_th":"x"}`, ไม่มี logprobs | รัน dispatcher กับ stub ทั้ง 3 ครั้ง | answer=null; ลองซ้ำ; ครบ 3 ครั้ง → ERROR data-attempts=3 | ต้องเพิ่ม (unit test): `G5-3 bad JSON/label → ERROR` |
| TC-G6-1 | เพดานคิวและ Retry-After (Must) | FR-03,05,15,17/G6/US-06 | staff1; pause dispatcher | P+n=199/200/201; urgent 5 | เรียก reset ไม่มี key; เติมคิวปกติ 30×6+19; ส่ง 1; ส่ง 1; ส่งด่วน 5 | no-key HTTP 403; P+n=199 → 201; 200 → 201; 201 → HTTP 429 + Retry-After: 60 + submit-error และไม่บันทึก (count ยัง 200); urgent 5 → 201; telemetry-pending=200 | G6-1 · Test API reset/dispatcher มี X-Test-Key และตรวจ capacity 429 · +assert: telemetry-pending=200, count หลัง 429 |
| TC-G6-2 | ขั้นของ Retry-After (Must) `[PR-05]` | FR-03/G6/US-06 | ต่อจาก TC-G6-1 (P=200, pause) | ชุดปกติ n=7, 8, 9 | ส่งทีละชุด | 207 → 429 Retry-After: 60; 208 → 429 Retry-After: 60; 209 → 429 Retry-After: 120 (unit เพิ่ม 216 → 120, 217 → 180) | ต้องเพิ่ม: `G6-2 · Retry-After 207/208/209 = 60/60/120` |
| TC-G8-1 | เหตุผล override 9/10/11 code point หลัง trim (Must) `[PR-03]` | FR-12/G8/US-15 | reviewer1; รายการ p45 WARN | `" 123456789 "`, `" 1234567890 "`, `" 12345678901 "` และภาษาไทย `"ตรวจภาพซ้ำแล้ว"` (14 code point) | แก้ WARN→OK ด้วยเหตุผล 9 (แล้ว 10 กับอีกรายการด้วย 11 และภาษาไทย) | 9 → override-error, data-status ยัง WARN; 10/11/ไทย → data-status=OK และ data-original-status=WARN; บันทึกผู้แก้ reviewer1 เวลา และเหตุผล | G8-1 · reviewer แก้ผลต้องใช้เหตุผลอย่างน้อย 10 ตัวอักษร · +assert: 11, trim, data-original-status |
| TC-G8-2 | สิทธิ์แก้ผลเฉพาะผู้ตรวจทาน (Must) `[PR-03]` | FR-02,12/G8,G12/US-15 | มีรายการ WARN | staff1, admin1 | เปิด /results; เรียก API แก้ผลโดยตรง | staff1/admin1 ไม่เห็น override-open; API แก้ผลตอบ 403 (หรือพากลับ /login); สถานะไม่เปลี่ยน | ต้องเพิ่ม: `G8-2 · staff/admin แก้ผลไม่ได้` |
| TC-G9-1 | ตัวหารอัตรา OK และ total (Must) `[PR-02]` | FR-13/G9/US-16 | staff1 → reviewer1 | U1: p10_s99 (INVALID) + p10_poison (ERROR) → เพิ่ม p10 (OK) → เพิ่ม p45 (WARN) | ส่งทีละขั้น; เปิด /report หลังแต่ละขั้น | report-row U1: data-ok-rate NA → 100.0 → 50.0; data-total 2 → 3 → 4; สุดท้าย data-n-invalid=1, data-n-error=1, data-n-ok=1, data-n-warn=1; NA → data-alert=none | G9-1 · รายงานนับ INVALID/ERROR ใน total แต่ไม่หาร OK rate · +assert: NA/100.0/50.0 และ data-n-* (ปัจจุบันตรวจแค่ data-total=4) |
| TC-G9-2 | ปัดครึ่งขึ้น (Must) `[PR-02]` | FR-13/G9/US-16 | unit test ฟังก์ชันอัตรา | D=10,000; OK=4,994/4,995/4,996 | คำนวณ | 49.9 / 50.0 / 50.0 | ต้องเพิ่ม (unit test): `G9-2 rounding half-up` |
| TC-G9-3 | วันตาม Asia/Bangkok (Must) `[PR-02]` | FR-13/G9/US-16 | unit test query รายงาน | created_at 23:59:59 และ 00:00:00 เวลาไทย | สรุปรายวัน | 23:59:59 → วันนั้น (แม้เสร็จหลังเที่ยงคืน); 00:00:00 → วันถัดไป; /report เปิดมาเป็นวันนี้ตามเวลาไทย (report-date) | ต้องเพิ่ม (unit test): `G9-3 Bangkok day boundary` |
| TC-G10-1 | 49.9 → แดง (Must) `[PR-01]` | FR-13/G10/US-16 | reset; dispatcher ทำงาน; staff1 → reviewer1 | 167×p10 (OK) + 168×p45 (WARN) ส่งชุดละ ≤30 | ส่งครบ; รอสถานะสุดท้าย 335 แถว; เปิด /report | U1 data-ok-rate=49.9 (167/335=49.85%), data-alert=red; /results แสดง 335 แถวไม่แบ่งหน้า | ต้องเพิ่ม: `G10-1b · 167/335 = 49.9 เป็น red` |
| TC-G10-2 | 50.0 → ไม่แดง (Must) `[PR-01]` | FR-13/G10/US-16 | reset | 1×p10 + 1×p45 (หรือ 30+30) | ส่ง; เปิด /report | data-ok-rate=50.0, data-alert=none | G10-1 · อัตรา 49.9 เป็น red และ 50.0 ไม่เป็น red (ส่วน 50.0) · +assert: data-alert=none |
| TC-G10-3 | 50.1 → ไม่แดง (Must) `[PR-01]` | FR-13/G10/US-16 | reset | 168×p10 + 167×p45 | ส่ง; เปิด /report | data-ok-rate=50.1 (168/335=50.15%), data-alert=none | ต้องเพิ่ม: `G10-3 · 168/335 = 50.1 ไม่เป็น red` |
| TC-G10-4 | อัตราเปลี่ยนตามการแก้ผล (Must) `[PR-01][PR-02]` | FR-12,13/G9,G10/US-15,16 | ต่อจาก TC-G10-2 (1 OK + 1 WARN) | reviewer1 แก้ p10 OK→WARN เหตุผล 10+ ตัว | แก้ผล; เปิด /report | data-ok-rate=0.0, data-alert=red, data-total ยัง 2 | ต้องเพิ่ม: `G10-4 · override เปลี่ยนอัตราเป็น 0.0 red` |
| TC-G11-1 | หัวตาราง CSV และ U1/U2 (Must) `[PR-12]` | FR-14/G11/US-17 | staff1 ส่ง p10; staff2 ส่ง p45; reviewer1 | 1 แถวต่อหน่วยงาน | ดาวน์โหลด report-export-csv | บรรทัด 1 = `date,unit,total,ok,warn,alert,invalid,error,ok_rate`; แถว U1 = `<report-date>,U1,1,1,0,0,0,0,100.0`; แถว U2 = `<report-date>,U2,1,0,1,0,0,0,0.0`; ทุกช่องตรง report-row | G11-1 · CSV มี header และหน่วยงานทั้งสอง · +assert: ค่าทุกช่องเทียบ report-row |
| TC-G12-1 | login ครบ 4 บัญชีและรหัสผิด (Must) `[PR-04]` | FR-01/G12/US-01 | ทุกบัญชี | Hw-test-pass, Wrong-pass | login แต่ละบัญชี; login staff1 ด้วยรหัสผิด | 4 บัญชีเข้าได้ (ออกจาก /login); รหัสผิด → login-error มองเห็นและยังอยู่ /login | G12-1 · รหัสผิดและสิทธิ์ admin/reviewer · +assert: login ครบ 4 บัญชี |
| TC-G12-2 | แยกข้อมูลหน่วยงาน (Must) `[PR-04]` | FR-02,10/G12/US-01,13 | staff1 ส่ง p10 (U1); staff2 ส่ง p45 (U2) | /results, /batches/<id ของ U1> | staff2 เปิด /results และ /batches ของ U1; reviewer1 เปิด /results | staff2 ไม่เห็น result-row data-unit=U1 และ /batches/<U1> → 403 หรือ /login; reviewer1 เห็นทั้ง U1 และ U2 | ต้องเพิ่ม: `G12-2 · staff2 ไม่เห็น U1 และ reviewer เห็นทุกหน่วย` |
| TC-G12-3 | admin ดู /telemetry อย่างเดียว (Must) `[PR-04]` | FR-02,15/G12/US-18 | admin1 | /submit /results /report /telemetry + POST /api/batches | เปิดแต่ละหน้า; เรียก API ส่งงาน | /telemetry เห็น telemetry-pending; /submit /results /report → /login หรือ 403; POST /api/batches → 403 | G12-1 · รหัสผิดและสิทธิ์ admin/reviewer (เฉพาะ /telemetry และ /report) · ต้องเพิ่ม assert /submit /results และ API |
| TC-G12-4 | staff/reviewer เข้าหน้านอกสิทธิ์ไม่ได้ (Must) `[PR-04]` | FR-02/G12/US-18 | staff1, reviewer1 | /telemetry /report /submit | staff1 เปิด /telemetry, /report; reviewer1 เปิด /telemetry, /submit | ทุกกรณี → /login หรือ 403 | ต้องเพิ่ม: `G12-4 · staff1/reviewer1 ถูกกันหน้านอกสิทธิ์` |
| TC-FR4-1 | คำนวณ S/W จากพิกเซล RGB (Must) | FR-04/R3,R4/US-10,11 | mock, staff1 | known RGB pixel values 230 and 229; image dimensions | ส่งภาพ; ตรวจ metadata ที่บันทึก | S=min dimensions; W only counts pixels with all channels ≥230; P=width×height | ต้องเพิ่ม: `TC-FR4-1 · S/W/P จากพิกเซลจริง` (metadata assertion) |
| TC-FR6-1 | คำขอโมเดลและ response headers (Must) | FR-06/G5/US-20 | mock/nginx logs available | one image | ส่งภาพ; ตรวจ request/log/result | POST one image; temperature=0,max_tokens=128,logprobs=true,top_logprobs=1,bearer auth; persisted request-id/upstream match response | ต้องเพิ่ม: `TC-FR6-1 · คำขอโมเดลและ X-Request-Id/X-Upstream` |
| TC-FR10-1 | metadata และลำดับแถวผลลัพธ์ (Must) | FR-10/—/US-13 | staff1 | p10,p70 | ส่งภาพ; เปิดผลลัพธ์ | result-row contains data-item/unit/urgent/status/original-status/seq/attempts/upstream/request-id; newest first; label,p_pct,summary visible | ต้องเพิ่ม: `TC-FR10-1 · attribute ครบและรายการใหม่อยู่บน` |
| TC-FR15-1 | จำนวนงานค้างและ upstream ใน telemetry (Must) | FR-15/G6/US-06 | paused dispatcher, two mocks | normal queued rows | ตรวจ telemetry; เปิด dispatcher; ตรวจอีกครั้ง | telemetry-pending=normal QUEUED+PROCESSING (urgent ไม่นับ); upstream-row 2 แถว data-state=up, data-count เพิ่มขึ้น | ต้องเพิ่ม: `TC-FR15-1 · telemetry-pending และ upstream-row` |
| TC-FR16-1 | build stamp ทุกหน้า (Must) | FR-16/—/US-20 | mock mode | login, submit, results, report, telemetry | เปิดแต่ละหน้า | build-stamp has hw-9b-yxyyt5, AI_MODE=mock, short commit, UTC time; GPU adds instance ID | ต้องเพิ่ม: `TC-FR16-1 · build-stamp ทุกหน้า` |
| TC-FR18-1 | สัญญาการทำงาน BUG_MODE (Must) | FR-18/R1-R4,G3-G6/US-08,10 | mode configuration documented | public boundary cases | รันกรณีแยกใน BUG_MODE=0/1 | mode 0 conforms; mode 1 exercises configured three faults; no secret file used as oracle | ต้องเพิ่ม: รันทั้ง suite ด้วย BUG_MODE=1 → test/evidence/bughunt/ |
| TC-LB-1 | กระจายโหลด 2 upstream และ throughput mock (Must) `[PR-11]` | FR-06,15/—/US-18; NFR-07 | reset; dispatcher ทำงาน | 30 ไฟล์ p10_lb_01…30 | ส่ง 1 ชุด; จับเวลา; เปิด /telemetry; อ่าน logs/nginx_access.log | สถานะสุดท้ายครบ 30 ภายใน ≤ 60 วินาที; upstream-row 2 แถว data-count > 0 ทั้งคู่; access log มี upstream 2 ที่อยู่ ท้ายบรรทัด hw-9b-yxyyt5 | ต้องเพิ่ม: `TC-LB-1 · 30 รายการเสร็จใน 60 วินาทีผ่าน 2 upstream` |
| TC-FO-1 | failover mock (Must) `[PR-11]` | FR-06,15/G5/US-19; NFR-09 | `docker compose stop mock-ai-1` แล้วรอ 10 วินาที | 20 ไฟล์ p10_fo_01…20 | ส่ง 20 รายการ; รอผล; เปิด /telemetry; start mock-ai-1 คืน | 20/20 สถานะสุดท้ายไม่ใช่ ERROR; upstream-row ของ mock-ai-1 data-state=down | test/failover-smoke.cjs · ต้องเพิ่ม Playwright `TC-FO-1 · stop mock-ai-1 แล้ว 20 รายการไม่ ERROR` เพื่อ GIF |
| TC-FR19-1 | หลักฐาน pipeline AI และ quality/SLO (Should) | FR-19/—/US-21–24 | train/eval/serve artifacts available | split, metrics, benchmark summary | ตรวจผลลัพธ์และคำนวณซ้ำ | train 4,000/validation 500; train ≤60 min; f1≥0.820; delta≥0.050; p95 TTFT≤2,000ms; p5 speed≥15.0; error rate<1% | ตรวจมือ; outside Playwright (GIF หน้าจอคำนวณซ้ำ) |

## Traceability Matrix `[PR-20]`

| Requirement | Test Case |
|---|---|
| FR-01 | TC-G12-1 |
| FR-02 | TC-G12-1, TC-G12-2, TC-G12-3, TC-G12-4, TC-G8-2 |
| FR-03 | TC-G1-0, TC-G1-1, TC-G1-2, TC-G1-29, TC-G1-30, TC-G1-31, TC-G2-1, TC-G2-2, TC-G2-3, TC-G3-1, TC-G3-2, TC-G6-1, TC-G6-2 |
| FR-04 | TC-R3-1–3, TC-R4-1–3, TC-FR4-1, TC-G2-3 |
| FR-05 | TC-G4-1, TC-G4-2, TC-G4-3, TC-G6-1 |
| FR-06 | TC-FR6-1, TC-LB-1, TC-FO-1 |
| FR-07 | TC-G5-1, TC-G5-3, TC-FR6-1, TC-MOCK-2, TC-MOCK-3 |
| FR-08 | TC-G5-1, TC-G5-2, TC-G5-3 |
| FR-09 | TC-R1-1–6, TC-R2-1–4, TC-R3-1–3, TC-R4-1–3, TC-PRI-1–3, TC-MOCK-1–3 |
| FR-10 | TC-FR10-1, TC-G3-2, TC-G12-2, TC-G10-1 |
| FR-11 | TC-SUM-1, TC-SUM-2, TC-SUM-3 |
| FR-12 | TC-G8-1, TC-G8-2, TC-G10-4 |
| FR-13 | TC-G9-1, TC-G9-2, TC-G9-3, TC-G10-1–4 |
| FR-14 | TC-G11-1 |
| FR-15 | TC-FR15-1, TC-G6-1, TC-G12-3, TC-LB-1, TC-FO-1 |
| FR-16 | TC-FR16-1 |
| FR-17 | TC-MOCK-1, TC-G6-1 |
| FR-18 | TC-FR18-1 |
| FR-19 | TC-FR19-1 |
| G1 | TC-G1-0, TC-G1-1, TC-G1-2, TC-G1-29, TC-G1-30, TC-G1-31 |
| G2 | TC-G2-1, TC-G2-2, TC-G2-3 |
| G3 | TC-G3-1, TC-G3-2 |
| G4 | TC-G4-1, TC-G4-2, TC-G4-3 |
| G5 | TC-G5-1, TC-G5-2, TC-G5-3, TC-FO-1 |
| G6 | TC-G6-1, TC-G6-2 |
| G7 | TC-PRI-1, TC-PRI-2, TC-PRI-3, TC-SUM-1 |
| G8 | TC-G8-1, TC-G8-2 |
| G9 | TC-G9-1, TC-G9-2, TC-G9-3, TC-G10-4 |
| G10 | TC-G10-1, TC-G10-2, TC-G10-3, TC-G10-4 |
| G11 | TC-G11-1 |
| G12 | TC-G12-1, TC-G12-2, TC-G12-3, TC-G12-4, TC-G8-2 |
| R1 | TC-R1-1–6, TC-MOCK-2, TC-MOCK-3, TC-PRI-3 |
| R2 | TC-R2-1–4 |
| R3 | TC-R3-1–3, TC-PRI-1 |
| R4 | TC-R4-1–3, TC-PRI-2 |
| NFR-07 | TC-LB-1 |
| NFR-09 | TC-FO-1 |

## สรุป coverage

จำนวน Test Case: **67** (เดิม 43 + เพิ่ม 24 หลังตรวจไขว้; Must/ขั้นต่ำโจทย์ 61 · Should 6 = TC-R2-4, TC-PRI-3, TC-SUM-3, TC-MOCK-2, TC-MOCK-3, TC-FR19-1). FR ที่ไม่มี TC: **ไม่มี**. BR ที่ไม่มี TC: **ไม่มี**. ขั้นต่ำเฉพาะโจทย์ครบ 19 ข้อ. ทุกกติกา G1–G6, G8–G10, R1–R4 มีค่าขอบต่ำกว่า/เท่ากับ/สูงกว่าเส้นครบตาม docs/TEST-DATA.md.

สถานะ automation: มี test อยู่แล้ว 36 ชื่อ (ครอบ 37 TC เพราะ `G12-1 · …` ใช้กับ TC-G12-1 และ TC-G12-3; ในนั้น 14 TC ต้องเพิ่ม assertion ตามที่ระบุ “+assert”; ชื่อ `G1-${n} · จำนวนไฟล์ ${n}` สร้างจาก loop) · ต้องเขียน Playwright เพิ่ม 23 TC + TC-FO-1 (มี test/failover-smoke.cjs แต่ต้องทำเป็น Playwright เพื่อ GIF) · unit test เพิ่ม 5 TC (TC-G4-3, TC-G5-2, TC-G5-3, TC-G9-2, TC-G9-3) · ตรวจมือ 1 TC (TC-FR19-1) · ต้องเพิ่ม fixture p10.jpg, p30, p80_a/b/c, p10_lb_*, p10_fo_*. `[PR-13]`

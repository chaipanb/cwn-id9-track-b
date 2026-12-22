# ผลสำรวจ D1 · StormEye (Track B · Problem 6)

ผู้สำรวจ: Codex (OpenAI) — CLI codex + playwright-cli — บัญชี cyolo1

สภาพแวดล้อมที่สำรวจ: AI_MODE=mock · `http://127.0.0.1:3431` · วันที่ 21/12/2569 เวลาไทย

ข้อสังเกต: `test/CHARTERS.md` ระบุพอร์ต 3430 แต่คำสั่งงาน D1 ระบุ 3431 จึงใช้ 3431 ตามคำสั่งงานล่าสุด เว็บเปิดได้ที่พอร์ตนี้

## Charter 1 — รับภาพเป็นชุดและ atomic rejection

**Timebox ที่ใช้:** ประมาณ 1 นาที

**ผลที่คาด** (คัดจาก CHARTERS.md ก่อนสำรวจ): G1 รับ 1–30 และปฏิเสธ 0/31; G2 รับ JPG/PNG ไม่เกิน 5,242,880 bytes และปฏิเสธทั้งชุดเมื่อมีไฟล์ผิด; G3 รับด่วนไม่เกิน 5; G6 เกิน P+n=200 ได้ 429 พร้อม Retry-After ตามสูตร

**ผลที่พบ:** หน้า submit แจ้งเงื่อนไข 1–30 ไฟล์, JPG/PNG ขนาดไม่เกิน 5,242,880 bytes และงานด่วนไม่เกิน 5 ภาพ เมื่อกดส่งโดยไม่เลือกไฟล์ ระบบแสดง “ต้องเลือกอย่างน้อย 1 ภาพ · ไม่มีรายการใดในชุดนี้ถูกบันทึก” และไม่เพิ่ม batch. ทดลองส่ง PNG หนึ่งไฟล์พร้อมเลือกงานด่วน ระบบสร้าง batch ด่วน 1 รายการ; ตอนเปิดรายละเอียดแสดง QUEUED แล้วรีเฟรชเป็น OK โดยมี seq=2 และ attempts=1.

หลักฐาน: [หน้าส่งเมื่อไม่มีไฟล์](evidence/exploration/CH-1/01-submit-empty.png), [batch ด่วนหนึ่งไฟล์](evidence/exploration/CH-1/02-urgent-single.png), transcript ที่ [commands.txt](evidence/exploration/CH-1/commands.txt)

**ความเบี่ยงเบน/คำถาม:** ยังไม่ได้ลองจำนวน 30/31, ชนิด fake PNG/GIF/PDF, ขอบขนาด 5 MB, atomic rejection, urgent 5/6 หรือ API status/header ของ capacity; การสำรวจนี้จึงยืนยันได้เฉพาะการปฏิเสธชุดว่างและการรับ urgent หนึ่งภาพ. เวลาใช้ประมาณ 1 นาที เทียบกับ timebox 35 นาที. มี batch เดิมในสภาพแวดล้อมก่อน reset ซึ่งไม่ใช่ข้อมูลจากการทดสอบชุดนี้.

**ติดตาม:** TC-G1-0, TC-G1-1, TC-G1-30, TC-G1-31, TC-G2-1–3, TC-G3-1–2, TC-G6-1.

## Charter 2 — สถานะและภาพจริงที่ใช้ตัดสิน

**Timebox ที่ใช้:** ประมาณ 1–2 นาที

**ผลที่คาด** (คัดจาก CHARTERS.md ก่อนสำรวจ): R1/R2/R3/R4 ได้ผลตามโจทย์; R3 ใช้ PNG และ W×100 > 60×P; R4 ใช้ S<100; G7 เรียง INVALID > ALERT > WARN > OK

**ผลที่พบ:** อัปโหลด PNG ชื่อ `p90_w61.png` ขนาด 100×100 ที่มี 61 แถวสีขาว และค่าจำลอง p_pct=90. หลังประมวลผลแสดง `INVALID`, สถานะเดิม `INVALID`, p_pct=90 และ “สรุปจำลอง p90”; สรุป batch นับ INVALID=1 และยังแสดงภาพนี้ใน Top 3. เป็นการสังเกตกรณีเมฆชนะ ALERT ตามลำดับสถานะ แต่ไม่ได้ทดสอบเส้น 59/60/61, พิกเซล RGB 229/230 หรือด้านสั้น 99/100/101 แยกกัน.

หลักฐาน: [รายละเอียด batch ภาพเมฆบังและ p_pct สูง](evidence/exploration/CH-2/01-cloud-precedence.png), transcript ที่ [commands.txt](evidence/exploration/CH-2/commands.txt)

**ความเบี่ยงเบน/คำถาม:** ยังไม่ได้ตรวจค่าขอบ p_pct 35/40/65/70 หรือกฎเมฆ/ขนาดชนกันแบบแยก fixture; ผลที่พบยืนยันเพียง precedence ผ่าน fixture รวมหนึ่งกรณี. ใช้เวลาประมาณ 1–2 นาที เทียบกับ timebox 30 นาที.

**ติดตาม:** TC-R1-1–6, TC-R2-1–4, TC-R3-1–3, TC-R4-1–3, TC-PRI-1–2.

## Charter 3 — Queue, retry และ telemetry

**Timebox ที่ใช้:** ประมาณ 2 นาที

**ผลที่คาด** (คัดจาก CHARTERS.md ก่อนสำรวจ): หลัง urgent 4 ครั้งขณะ normal รอต้องหยิบ normal; fail2 สำเร็จที่ attempts=3; poison จบ ERROR ที่ attempts=3; result และ telemetry สะท้อนข้อมูลที่บันทึก

**ผลที่พบ:** หน้า Results แสดงผลรวมและข้อมูลต่อแถว ได้แก่ seq, จำนวนครั้งที่ลอง, upstream และ request id; รายการที่เปิดดูมี attempts=1. หน้า `/telemetry` เมื่อเข้าสู่ระบบ admin แสดง pending ปกติ=0, urgent pending=0, กำลังประมวลผล=0, dispatcher ทำงาน, seq ล่าสุด=3, urgent streak=0 และสถานะ upstream 3 แถว (2 up, 1 down ใน snapshot ขณะนั้น). เรียก test reset ผ่าน `playwright-cli run-code` สำเร็จ HTTP 200 หลังเก็บภาพหลักฐาน.

หลักฐาน: [ตารางผลและ metadata](evidence/exploration/CH-3/01-results-telemetry.png), [telemetry admin](evidence/exploration/CH-3/02-admin-telemetry.png), transcript ที่ [commands.txt](evidence/exploration/CH-3/commands.txt)

**ความเบี่ยงเบน/คำถาม:** ไม่ได้ pause dispatcher, จัดคิว urgent/normal, หรือส่ง fail2/poison จึงยังไม่มีหลักฐานยืนยัน FIFO, 4:1, attempts=3, ERROR หรือ pending-count ภายใต้คิวจริง. พบว่าการเปิด `/api/auth/logout` จาก 3431 พาไป `http://0.0.0.0:3430/login` ซึ่งแสดงหน้า SiteGate; กลับไปเปิด 3431/login โดยตรงแล้วดำเนินการต่อได้. ขอให้ตรวจว่า redirect นี้ตั้งใจหรือเป็นปัญหา base URL.

**ติดตาม:** TC-G4-1–3, TC-G5-1–3, TC-G6-1–2, TC-FR15-1, TC-FR10-1, TC-G12-4.

## Charter 4 — สิทธิ์ Override รายงาน CSV

**Timebox ที่ใช้:** ประมาณ 5 นาที

**ผลที่คาด** (คัดจาก CHARTERS.md ก่อนสำรวจ): G8 ปฏิเสธ 9 และรับตั้งแต่ 10 หลัง trim; G9 ใช้สถานะหลังแก้ ไม่นับ INVALID/ERROR และ denominator 0=NA; G10 แดงเมื่อ <50.0 เท่านั้น; G11 header ตรงสเปก; G12 จำกัดตาม role

**ผลที่พบ:** reviewer1 เห็นหน้าผลทุกหน่วยงาน มีตัวกรอง U1/U2, ปุ่มแก้ผล และเมนูรายงานรายวัน. หน้า report แสดงช่องวันที่, ลิงก์ส่งออก CSV, total/OK/WARN/ALERT/INVALID/ERROR/รอผล/อัตราปกติ และแสดง NA เมื่อไม่มีรายการ. ในหน้าต่างแก้ผล ทดลองส่งเหตุผล 9 ตัวอักษร ระบบปฏิเสธพร้อม alert “เหตุผลต้องยาวอย่างน้อย 10 ตัวอักษร”; เมื่อใส่เหตุผลภาษาไทยยาวเกินขั้นต่ำและเลือก WARN ระบบบันทึก และตารางแสดงสถานะใหม่ `WARN (แก้ผล)` ควบคู่สถานะเดิม `INVALID`.

หลักฐาน: [รายงานรายวันหลัง reset แสดง NA](evidence/exploration/CH-4/01-daily-report.png), [เหตุผลสั้นถูกปฏิเสธ](evidence/exploration/CH-4/02-override-validation.png), [สถานะหลัง override พร้อมสถานะเดิม](evidence/exploration/CH-4/03-override-success.png), transcript ที่ [commands.txt](evidence/exploration/CH-4/commands.txt)

**ความเบี่ยงเบน/คำถาม:** staff1 เปิด `/report` แล้วถูกพาไป `/login?denied=%2Freport` พร้อม 403 จึงมีหลักฐานการกัน role นี้ แต่ยังไม่ได้ทดสอบ staff2 กับข้อมูล U1, admin กับ report, 10/11 code points หลัง trim, CSV header/content, timezone boundary, rate 49.9/50.0 หลังแก้ หรือสถานะ ERROR. ภาพ report หลักฐานถ่ายหลัง test reset จึงแสดง U1/U2 เป็นศูนย์และ NA. ใช้เวลาประมาณ 5 นาที เทียบกับ timebox 35 นาที.

**ติดตาม:** TC-G8-1–2, TC-G9-1–3, TC-G10-1–4, TC-G11-1, TC-G12-1–4.

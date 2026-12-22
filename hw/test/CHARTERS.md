# Test Charters · StormEye (Track B · Problem 6)

สภาพแวดล้อม: AI_MODE=mock, http://127.0.0.1:3430 · fixture/บัญชีอ้าง docs/TEST-DATA.md · เติมผลสำรวจจริงใน test/EXPLORATION.md

## Charter 1 — รับภาพเป็นชุดและ atomic rejection
- **Explore:** ส่งชุดปกติ/ด่วนที่จำนวนและชนิดไฟล์ทั้งผ่านและไม่ผ่าน
- **With:** staff1, 0/1/2/29/30/31 ไฟล์, 5 MB ±1 byte, JPG/PNG และ fake PNG/GIF/PDF, urgent 5/6, reset API
- **To discover:** atomic rejection, ข้อความ submit-error, HTTP/header, ไม่มีรายการตกค้างหลังปฏิเสธ
- **Timebox:** 35 นาที
- **ความเสี่ยง:** หน่วย MB ผิด, partial insert, error message ไม่ชัด, request ซ้ำ
- **ผลที่คาด:** G1 รับ 1–30 และปฏิเสธ 0/31; G2 รับ JPG/PNG ไม่เกิน 5,242,880 bytes และปฏิเสธทั้งชุดเมื่อมีไฟล์ผิด; G3 รับด่วนไม่เกิน 5; G6 เกิน P+n=200 ได้ 429 พร้อม Retry-After ตามสูตร
- **ผลที่พบ:** ดู [EXPLORATION.md § Charter 1](EXPLORATION.md#charter-1--รับภาพเป็นชุดและ-atomic-rejection)

## Charter 2 — สถานะและภาพจริงที่ใช้ตัดสิน
- **Explore:** p_pct รอบ 35/40/70, เมฆ 59/60/61%, ด้านสั้น S=99/100/101 และกฎชนกัน
- **With:** staff1, fixtures p34–p71, PNG เมฆ 100×100, p90_w61, p90_s99
- **To discover:** ทิศทาง p_pct, ความเที่ยงตรงขอบ inclusive/exclusive, การนับ RGB pixel และลำดับ INVALID
- **Timebox:** 30 นาที
- **ความเสี่ยง:** สับสน confidence กับโอกาสเสียหาย, float rounding, JPG เปลี่ยนสีพิกเซล, ALERT กลบ INVALID
- **ผลที่คาด:** R1/R2/R3/R4 ได้ผลตามโจทย์; R3 ใช้ PNG และ W×100 > 60×P; R4 ใช้ S<100; G7 เรียง INVALID > ALERT > WARN > OK
- **ผลที่พบ:** ดู [EXPLORATION.md § Charter 2](EXPLORATION.md#charter-2--สถานะและภาพจริงที่ใช้ตัดสิน)

## Charter 3 — Queue, retry และ telemetry
- **Explore:** dispatch 4:1, FIFO, คำขอล้มเหลวซ้ำ, metadata และ pending count
- **With:** staff1, reset/dispatcher API, urgent/normal batches, fail2/poison, /results และ /telemetry
- **To discover:** งานปกติไม่อด, retry ไม่เกิน 3, seq/attempts/upstream/request-id ถูกต้อง, test API มี key
- **Timebox:** 35 นาที
- **ความเสี่ยง:** starvation, retry เกิน, งานหาย, test endpoint เปิดโดยไม่มี key, นับ urgent ปน capacity ปกติ
- **ผลที่คาด:** หลัง urgent 4 ครั้งขณะ normal รอต้องหยิบ normal; fail2 สำเร็จที่ attempts=3; poison จบ ERROR ที่ attempts=3; result และ telemetry สะท้อนข้อมูลที่บันทึก
- **ผลที่พบ:** ดู [EXPLORATION.md § Charter 3](EXPLORATION.md#charter-3--queue-retry-และ-telemetry)

## Charter 4 — สิทธิ์ Override รายงาน CSV
- **Explore:** แยก U1/U2, override, daily rate, red threshold และ CSV
- **With:** staff1/staff2/reviewer1/admin1, status ทุกชนิด, reason 9/10/11 code points
- **To discover:** role isolation, เก็บ original status/audit, denominator/rounding/day-boundary, CSV ตรง UI
- **Timebox:** 35 นาที
- **ความเสี่ยง:** data leak ข้ามพื้นที่, INVALID/ERROR เข้า denominator, คิดจากสถานะก่อนแก้, CSV column ผิด
- **ผลที่คาด:** G8 ปฏิเสธ 9 และรับตั้งแต่ 10 หลัง trim; G9 ใช้สถานะหลังแก้ ไม่นับ INVALID/ERROR และ denominator 0=NA; G10 แดงเมื่อ <50.0 เท่านั้น; G11 header ตรงสเปก; G12 จำกัดตาม role
- **ผลที่พบ:** ดู [EXPLORATION.md § Charter 4](EXPLORATION.md#charter-4--สิทธิ์-override-รายงาน-csv)

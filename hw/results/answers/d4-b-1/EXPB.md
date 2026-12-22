สำรวจครบทั้ง 4 charter ด้วย `playwright-cli` บน `http://127.0.0.1:3431` แล้ว บันทึกผลที่พบ ข้อที่ยังต้องตรวจ และ follow-up TC ใน [EXPLORATION.md](/workspace/plans/hw9b-stormeye/app/test/EXPLORATION.md) และชี้ลิงก์ไว้ใน [CHARTERS.md](/workspace/plans/hw9b-stormeye/app/test/CHARTERS.md)

หลักฐานมี `commands.txt` ทุก charter และภาพ PNG รวม 8 ภาพ ใน `test/evidence/exploration/CH-1` ถึง `CH-4` ผลสำคัญที่พบ:

- ส่งโดยไม่เลือกภาพถูกปฏิเสธพร้อมข้อความชัดเจน; ส่งภาพด่วนหนึ่งภาพได้ผล OK
- ภาพ p_pct=90 ที่เมฆบัง 61% ได้สถานะ INVALID และแสดงสถานะนี้ในสรุป batch
- Results และ telemetry แสดง metadata รวมถึง seq, attempts, upstream และ request id
- เหตุผล override 9 ตัวอักษรถูกปฏิเสธ; เมื่อผ่าน ระบบแสดงสถานะใหม่คู่กับสถานะเดิม
- staff1 เปิด `/report` แล้วถูกปฏิเสธด้วย 403

ข้อที่ยังไม่พิสูจน์ เช่น ค่าขอบจำนวนไฟล์/ขนาด, คิว 4:1, retry, CSV และอัตรารายวัน ระบุไว้พร้อม follow-up TC แล้ว ไม่ได้รัน test suite และไม่ได้แก้ source code เว็บ ติดตั้ง Google Chrome เพิ่มเพื่อให้ `playwright-cli` เปิด browser ได้



ไฟล์ progress: [EXPB__progress.md](/workspace/.agent-team/d4-b-1/msgs/EXPB__progress.md)
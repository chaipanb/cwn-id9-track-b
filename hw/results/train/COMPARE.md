# COMPARE · StormEye (แทร็ก B ข้อ 6) · `hw-9b-yxyyt5`

- **โมเดล:** `Qwen/Qwen3-VL-2B-Instruct` + LoRA (rank 16 · alpha 32 · เฉพาะ language model q/k/v/o + gate/up/down · vision frozen) · `image_size = 256` · `seed = 710101772`
- **Checkpoint:** Baseline = โมเดลตั้งต้นไม่มี adapter · Trained = adapter step 1368 (epoch 2.736) เลือกด้วยกฎ "val `f1_damaged` สูงสุด เสมอกันใช้ `val_loss` ต่ำสุด" · `adapter.tar.gz` sha256 `623b973e…b848` อยู่ใน Release `hw-final`
- **Dataset:** `jonathan-roberts1/Satellite-Images-of-Hurricane-Damage` · train 4,000 / val 500 (`split.json`) · prompt sha256 `90750633…f5df` (`train-config.json`)
- **การวัด:** เรียกผ่าน vLLM บนเครื่อง GPU ด้วย prompt จริงของระบบ · `val_predictions.jsonl` มี 1,000 บรรทัด = 500 `baseline` + 500 `trained`

## 1. ตัวชี้วัดบน Validation (M4a)

คำนวณซ้ำจาก `results/train/val_predictions.jsonl` ตามข้อ 6 ของไฟล์โจทย์ · คลาสบวก = `damaged` · บรรทัดที่ `answer` เป็น `null` นับเป็นคำตอบผิด (เฉลย `damaged` → FN · เฉลย `undamaged` → FP) · ปัดทศนิยม 3 ตำแหน่งแบบครึ่งขึ้น

| ตัวชี้วัด | Baseline | Trained (LoRA step 1368) | ส่วนต่าง |
|---|---:|---:|---:|
| N · เฉลย `damaged` / `undamaged` | 500 · 250 / 250 | 500 · 250 / 250 | — |
| `answer = null` | **500** | 0 | — |
| TP · FP · FN · TN | 0 · 250 · 250 · 0 | 242 · 0 · 8 · 250 | — |
| `recall_damaged` | 0.000 | 0.968 | +0.968 |
| `precision_damaged` | 0.000 | 1.000 | +1.000 |
| **`f1_damaged`** (ตัวชี้วัดหลัก) | **0.000** | **0.984** | **+0.984** |

ค่าของ Trained ตรงกับ `model-card.json` (`f1_damaged 0.984 · precision 1.0 · recall 0.968`) และแถว step 1368 ของ `val-history.json` · คำสั่งตรวจซ้ำ:

```bash
python - <<'EOF'
import json
for m in ('baseline','trained'):
    tp=fp=fn=0
    for l in open('hw/results/train/val_predictions.jsonl', encoding='utf8'):
        d=json.loads(l)
        if d['model']!=m: continue
        pos=d['truth']['label']=='damaged'; a=d['answer']
        pred=(not pos) if a is None else a['label']=='damaged'   # null = ผิด
        tp+=pos and pred; fp+=(not pos) and pred; fn+=pos and not pred
    f1=0 if tp==0 else 2*tp/(2*tp+fp+fn); print(m,tp,fp,fn,round(f1,3))
EOF
```

**ทำไม Baseline ได้ 0.000 (เปิดเผยตรง ๆ):** โมเดลตั้งต้นตอบเป็น JSON แต่ครอบด้วย markdown code fence (```` ```json … ``` ````) ทั้ง 500 บรรทัด · สคริปต์วัดผล `ai/eval/eval_hidden.py` แปลงคำตอบแบบเคร่งครัดด้วย `json.loads(text.strip())` ข้อความที่มี code fence จึงแปลงไม่ได้ สคริปต์ตั้ง `answer = null` และบันทึก `error = "invalid completion: Expecting value …"` ตามกติกาของโจทย์ ("JSON แปลงไม่ได้ = `answer` เป็น `null`") · สคริปต์นี้ใช้กติกาเดียวกันกับทั้ง 2 โมเดลและกับ `quality/baseline_predictions.jsonl` · **ข้อแตกต่างที่ต้องเปิดเผย:** ฝั่งเว็บ (`web/lib/rules.ts`) ตัดข้อความตั้งแต่ `{` แรกถึง `}` สุดท้ายก่อนแปลง จึงรับคำตอบที่มี code fence ได้ · ถ้าวัดด้วยกติกาแบบเว็บ ผลของ baseline จะเป็นค่าอ้างอิงด้านล่าง · **ค่าอ้างอิงประกอบเท่านั้น (ไม่ใช่ค่าในไฟล์ predictions):** ถ้าตัด code fence ออกก่อน baseline จะได้ TP 22 · FP 2 · FN 228 → `f1_damaged` 0.161 ซึ่งตรงกับแถว step 0 ของ `val-history.json` (0.161) · ส่วนต่างจากโมเดลที่เทรนจึงยังสูงมาก (+0.823) แม้ใช้ตัวแปลงแบบผ่อนปรน

## 2. รายการในชุดวัดผลลับที่โมเดลที่เทรนตอบผิด (M4b)

ผมดูภาพจาก `hidden_eval/` (128×128 px) ด้วยตา โดยเน้นรายการที่ `p_pct` ไม่สุดขั้ว (ช่วง 4–96) 23 รายการก่อน · ใน validation โมเดลนี้ผิดเฉพาะแบบ FN (FP = 0 · FN = 8) และทายชุดลับเป็น `damaged` เพียง 78 จาก 200 รายการ · จึงตั้งสมมติฐานว่าข้อผิดหลักคือ "เสียหายจริงแต่ทายว่าไม่เสียหาย" · ระบุเฉพาะ 5 `id` ที่เห็นความเสียหายชัด

| # | `id` | กลุ่มสาเหตุ | โมเดลทาย | สิ่งที่เห็นในภาพ |
|---|---|---|---|---|
| 1 | `be1da766` | ก. อาคารพังทั้งหลังเหลือแต่เศษซาก | `undamaged` · `p_pct` 17 | ไม่เหลือหลังคา เห็นเศษไม้และวัสดุกระจายเป็นลานกว้างกลางสนามหญ้า |
| 2 | `f619193a` | ก. อาคารพังทั้งหลังเหลือแต่เศษซาก | `undamaged` · `p_pct` 25 | ภาพโทนมืด เหลือแค่รอยฐานอาคารสี่เหลี่ยมกับเศษซากรอบ ๆ |
| 3 | `fce24c00` | ข. หลังคาเสียหายบางส่วน | `undamaged` · `p_pct` 10 | หลังคาฉีกขาดเป็นหย่อม มีเศษสีแดงอิฐกระจายรอบตัวอาคาร |
| 4 | `3e0c5cf5` | ข. หลังคาเสียหายบางส่วน | `undamaged` · `p_pct` 14 | ภาพโทนมืด หลังคาบ้านมีรอยเปิดและเศษวัสดุรอบตัวบ้าน |
| 5 | `47e5ae92` | ค. น้ำท่วมรอบอาคาร ตัวอาคารยังอยู่ | `undamaged` · `p_pct` 6 | น้ำสีน้ำตาลล้อมพื้นที่บ้านและลานจอดรถ เหลือเป็นเกาะเล็ก ๆ (โจทย์นับน้ำท่วมเป็น `damaged`) |

**สรุปกลุ่มสาเหตุ:**
- ทั้ง 5 รายการเป็น FN แบบเดียวกับที่พบใน validation
- กลุ่ม ก. และ ข. มักเป็นภาพโทนมืดหรือสีกลมกลืนกับพื้นดิน ที่ความละเอียด 128 px เศษซากจึงดูคล้ายพื้นดินหรือหลังคาเก่า
- กลุ่ม ค. ตัวอาคารยังดูปกติ ต้องอาศัยการเห็นน้ำรอบอาคาร ซึ่งโมเดลให้น้ำหนักน้อยกว่าตัวหลังคา
- โมเดลให้ `p_pct` ต่ำกว่า 50 ทุกรายการ แต่ไม่ใกล้ 0 (6–25) แสดงว่าโมเดลไม่มั่นใจ

## 3. Overfitting (M4c)

`train_loss` เป็นค่าเฉลี่ยต่อช่วง epoch จาก `train-log.csv` (1 epoch = 500 step · batch 8) · `val_loss` และ `val_metric` (`f1_damaged`) มาจาก `val-log.csv`

| Epoch (step) | `train_loss` เฉลี่ยทั้ง epoch | `train_loss` เฉลี่ย 100 step สุดท้าย | `val_loss` | `val_metric` |
|---|---:|---:|---:|---:|
| 0 (step 0, ก่อนเทรน) | — | — | 1.09297 | 0.161 |
| 1 (step 1–500) | 0.07225 | 0.04697 | 0.04544 | 0.941 |
| 2 (step 501–1000) | 0.04238 | 0.04113 | 0.03985 | 0.978 |
| 2.736 (step 1001–1368) | 0.03959 | 0.03879 | **0.03956** | **0.984** |

**ข้อสรุป: ไม่พบ Overfitting**
- `val_loss` ลดลงทุกครั้งที่วัด (1.09297 → 0.04544 → 0.03985 → 0.03956) และ `f1_damaged` บน validation เพิ่มตาม (0.941 → 0.978 → 0.984)
- `train_loss` ช่วงท้ายของแต่ละ epoch ใกล้กับ `val_loss` มาก (epoch 2: 0.04113 เทียบ 0.03985 · epoch 2.736: 0.03879 เทียบ 0.03956) ช่องว่างไม่ถ่างออก
- การเทรนหยุดเพราะเพดานเวลา 15 นาที (`stop_reason = time_limit_15min` หลัง 1,368 จาก 1,500 step) ก่อนถึงจุดที่ `val_loss` จะกลับขึ้น
- แต่การลดของ `val_loss` เริ่มช้าลงมาก: epoch 2 → 2.736 ลดเพียง 0.7%

**ข้อสังเกตเรื่องการนำไปใช้กับข้อมูลจริง:** validation มี `damaged` 50% แต่โมเดลทายชุดลับเป็น `damaged` เพียง 39% (78/200) · ร่วมกับ FN ที่เห็นในหัวข้อ 2 ทำให้คาดว่า recall บนชุดลับจะต่ำกว่า validation (ยังยืนยันไม่ได้เพราะไม่มีเฉลยลับ) · ปัญหานี้เป็นเรื่อง bias ไปทาง `undamaged` ไม่ใช่ Overfitting

**สิ่งที่ควรทำต่อ**
1. **ปรับจุดตัดสินจาก `p_pct`** (ความน่าจะเป็นของ token `damaged`) เช่นให้ `p_pct ≥ 30` นับเป็น `damaged` และเลือกค่าบน validation แยก เพื่อเพิ่ม recall ของกลุ่ม ก.–ค. ซึ่ง `p_pct` อยู่ที่ 6–25
2. **เพิ่มตัวอย่างภาพโทนมืด/เศษซากกลมกลืนพื้นดิน และภาพน้ำท่วมที่ตัวอาคารยังสมบูรณ์** ในชุดเทรน (หรือ class-weighting ฝั่ง `damaged`)
3. **ขยายเวลาเทรนให้ครบ 3 epoch และใช้ early stopping ตาม `val_loss`** เพราะยังไม่ถึงจุด Overfitting
4. **ใช้ guided decoding (JSON schema) หรือสั่งใน prompt ห้ามใส่ code fence** ถ้าต้องเทียบกับโมเดลตั้งต้นอีกครั้ง เพื่อแยกผลของรูปแบบคำตอบออกจากความสามารถจริง

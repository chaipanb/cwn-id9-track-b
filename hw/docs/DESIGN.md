# System Design · แทร็ก B ข้อ 6 · StormEye

> **โปรเจกต์:** StormEye — ประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ (`Qwen/Qwen3-VL-2B-Instruct` + LoRA · vLLM 1 replica ต่อ GPU หลัง NGINX `least_conn`)
> **ค่าประจำข้อ:** เลขผู้สอบ `9` · แทร็ก B · ป้ายเครื่อง / `STUDENT_TAG` = `hw-9b-yxyyt5`
> **Stack:** Next.js (เว็บ + Dispatcher ในโปรเซสเดียวกัน) · PostgreSQL 16 · NGINX · `docker compose` (service `web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1`) · เว็บพอร์ต **3430** · NGINX พอร์ต **8080**
> **อ้างอิง:** [REQUIREMENTS.md](REQUIREMENTS.md) · [USER-STORIES.md](USER-STORIES.md) · `05_Final_Homework/README.md` · `05_Final_Homework/problems/06_stormeye.md`

---

## 1. แผนภาพ Mermaid 4 ภาพ

### 1.1 Architecture (flowchart)

ระบบ 2 ฝั่งคุยกันด้วย HTTP โดยตรง ไม่มีโบรกเกอร์ข้อความ · เครื่องที่เช่าเรียกกลับมาหาเครื่องเราไม่ได้ Dispatcher จึงเป็นฝ่ายเรียก NGINX เสมอ · กติกาสถานะคิดที่เว็บ ฝั่ง GPU ส่งกลับเฉพาะผลของโมเดล

```mermaid
flowchart LR
    subgraph LOCAL["เครื่องเรา - docker compose"]
        BR["Browser - staff1 staff2 reviewer1 admin1"]
        WEB["web - Next.js port 3430 - Auth G12 - Submit G1 G2 G3 G6 - Rules R1-R4 G7 - Report G9-G11 - Telemetry"]
        DSP["Dispatcher worker ในโปรเซส web - G4 4:1 - G5 retry 3 - logprobs parser"]
        DB[("db - PostgreSQL 16 - users batches items overrides - Outbox")]
        BR -->|"HTTP 3430"| WEB
        WEB <-->|"SQL transaction"| DB
        DSP <-->|"FOR UPDATE SKIP LOCKED"| DB
    end

    subgraph MOCK["โหมดจำลอง AI_MODE=mock - container บนเครื่องเรา"]
        MN["nginx port 8080 - least_conn - passive failover - log_format hw"]
        M0["mock-ai-0 port 8001"]
        M1["mock-ai-1 port 8002"]
        MN -->|"least_conn"| M0
        MN -->|"least_conn"| M1
    end

    subgraph GPU["เครื่องที่เช่า 1 โหนด x 2 GPU - AI_MODE=gpu - label hw-9b-yxyyt5"]
        GN["NGINX port 8080 - ตรวจ Bearer key - least_conn - proxy_buffering off"]
        V0["vLLM GPU 0 - 127.0.0.1:8001 - CUDA_VISIBLE_DEVICES=0"]
        V1["vLLM GPU 1 - 127.0.0.1:8002 - CUDA_VISIBLE_DEVICES=1"]
        GN -->|"least_conn"| V0
        GN -->|"least_conn"| V1
    end

    DSP -->|"POST /v1/chat/completions - AI_MODE=mock"| MN
    DSP -->|"POST /v1/chat/completions + Bearer AI_API_KEY - AI_MODE=gpu"| GN
```

### 1.2 ER (erDiagram)

ตาราง `items` ทำหน้าที่เป็น Outbox ในตัว (1 แถวต่อ 1 รายการ)

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "has"
    USERS ||--o{ BATCHES : "submits"
    BATCHES ||--|{ ITEMS : "contains"
    ITEMS ||--o{ ITEM_OVERRIDES : "history"
    USERS ||--o{ ITEM_OVERRIDES : "overrides"

    USERS {
        uuid id PK
        text username UK
        text password_hash
        text role "staff or reviewer or admin"
        text unit "U1 or U2 or null"
    }
    SESSIONS {
        text token PK
        uuid user_id FK
        timestamptz expires_at
    }
    BATCHES {
        uuid id PK
        uuid submitted_by FK
        text unit "U1 or U2"
        boolean urgent
        int item_count "1 to 30"
        timestamptz created_at
    }
    ITEMS {
        uuid id PK
        uuid batch_id FK
        text unit "U1 or U2"
        boolean urgent
        bigint enqueue_order UK "FIFO order of acceptance"
        text file_name "data-item"
        text file_path
        text mime_type "image/jpeg or image/png"
        int size_bytes "max 5242880"
        int width_px
        int height_px
        int short_side_px "S"
        int white_px "W"
        int total_px "P of R3"
        text status "QUEUED PROCESSING OK WARN ALERT INVALID ERROR"
        text original_status "first final status"
        bigint dispatch_seq "data-seq first pick"
        int attempts "0 to 3"
        timestamptz next_attempt_at
        timestamptz lease_until
        text label "damaged or undamaged or null"
        int conf_pct "0 to 100"
        int p_pct "0 to 100"
        text summary_th
        int summary_len
        jsonb raw_response "text logprobs completion_tokens"
        text x_upstream "data-upstream"
        text request_id "data-request-id"
        text error_message
        timestamptz created_at "Asia Bangkok date for report"
        timestamptz completed_at
    }
    ITEM_OVERRIDES {
        uuid id PK
        uuid item_id FK
        text prev_status
        text new_status
        text reason "min 10 code points"
        uuid overridden_by FK
        timestamptz created_at
    }
    UPSTREAM_STATS {
        text upstream PK "same as X-Upstream"
        int response_count "data-count"
        boolean last_ok
        timestamptz last_response_at
        timestamptz last_attempt_at
    }
    SYSTEM_STATE {
        text key PK "dispatcher_paused urgent_streak last_dispatch_seq"
        text value
        timestamptz updated_at
    }
```

### 1.3 Sequence (sequenceDiagram)

```mermaid
sequenceDiagram
    actor S as staff1
    participant W as Web Nextjs 3430
    participant D as PostgreSQL Outbox
    participant P as Dispatcher
    participant N as NGINX 8080
    participant G as vLLM GPU0 GPU1 or mock-ai
    actor R as reviewer1

    S->>W: 1 POST /api/batches files และ urgent
    W->>W: 2 ตรวจ G12 G1 G2 G3 แล้ว decode ภาพจริง คำนวณ S W P
    W->>D: 3 BEGIN และ advisory lock แล้วนับ P ปกติ ตรวจ G6
    alt ผ่านทุกกติกา
        D-->>W: INSERT batch และ items สถานะ QUEUED แล้ว COMMIT
        W-->>S: 201 รับทั้งชุด
    else P บวก n เกิน 200
        W-->>S: 429 พร้อม Retry-After และ submit-error
    end

    loop จนคิวว่าง เมื่อ dispatcher_paused เป็น false
        P->>D: 4 หยิบ 1 แถวตาม G4 ด้วย FOR UPDATE SKIP LOCKED ตั้ง PROCESSING attempts บวก 1
        P->>N: 5 POST /v1/chat/completions พร้อม Bearer key ภาพ temperature 0 max_tokens 128 logprobs
        N->>G: 6 least_conn และ failover ถ้า upstream ล่ม
        G-->>N: JSON label summary_th และ logprobs
        N-->>P: 7 คำตอบ พร้อม X-Request-Id และ X-Upstream
        alt HTTP 200 ภายใน 60 วินาที และแปลง JSON ได้
            P->>P: 8 conf_pct จาก logprobs ของค่า label แล้วคิด p_pct และ R1-R4 G7
            P->>D: 9 บันทึก status original_status raw x_upstream request_id
        else ล้มเหลว และ attempts น้อยกว่า 3
            P->>D: 10 คืนเป็น QUEUED คง data-seq เดิม
        else ล้มเหลวครั้งที่ 3
            P->>D: 11 ERROR answer เป็น null ไม่มีครั้งที่ 4
        end
    end

    R->>W: 12 เปิด /batches/id และ /results
    W->>D: SELECT ตามสิทธิ์ G12
    W-->>R: batch-summary และ result-row
    R->>W: 13 แก้ผล G8 และเปิด /report
    W-->>R: report-row และ CSV
```

### 1.4 State (stateDiagram-v2) · สถานะของ 1 รายการ

```mermaid
stateDiagram-v2
    [*] --> QUEUED : รับทั้งชุด ผ่าน G1 G2 G3 G6
    QUEUED --> PROCESSING : Dispatcher หยิบตาม G4 attempts บวก 1
    PROCESSING --> QUEUED : ล้มเหลว และ attempts น้อยกว่า 3 คง data-seq
    PROCESSING --> ERROR : ล้มเหลวครั้งที่ 3 answer เป็น null
    PROCESSING --> INVALID : R3 เมฆบัง หรือ R4 ด้านสั้นน้อยกว่า 100
    PROCESSING --> ALERT : p_pct ตั้งแต่ 70
    PROCESSING --> WARN : p_pct 35 ถึง 69
    PROCESSING --> OK : p_pct น้อยกว่า 35
    WARN --> OK : แก้ผล G8 โดย reviewer1
    ALERT --> WARN : แก้ผล G8 โดย reviewer1
    OK --> ALERT : แก้ผล G8 โดย reviewer1
    OK --> [*]
    WARN --> [*]
    ALERT --> [*]
    INVALID --> [*]
    ERROR --> [*]
    note right of ERROR : ผู้ส่งงานส่งภาพนั้นใหม่ได้เป็นรายการใหม่
    note left of PROCESSING : lease 90 วินาที ถ้า worker ตาย ถือเป็นการล้มเหลว 1 ครั้ง
```

การแก้ผล (G8) เปลี่ยนจากสถานะสุดท้ายใดก็ได้ไปเป็น `OK` · `WARN` · `ALERT` · `INVALID` · `ERROR` · ภาพแสดงเพียงตัวอย่าง 3 เส้น · `original_status` ไม่เปลี่ยนเมื่อแก้ผล

---

## 2. API contract · Dispatcher ↔ NGINX

ใช้ contract เดียวกันทั้งโหมด GPU (vLLM OpenAI-compatible) และโหมดจำลอง (`mock-ai-0` · `mock-ai-1`)

### 2.1 Endpoint

| Method / Path | ที่ | Auth | หน้าที่ |
|---|---|---|---|
| `POST /v1/chat/completions` | NGINX `:8080` → upstream | `Authorization: Bearer <AI_API_KEY>` (ไม่มี/ผิด → **401** จาก NGINX ไม่ส่งต่อ upstream) | ส่งภาพ 1 ภาพ ได้ JSON `{"label","summary_th"}` + logprobs |
| `GET /v1/models` | NGINX → upstream | Bearer เหมือนกัน | ตรวจความพร้อมของ upstream ก่อนเริ่มงาน |

### 2.2 Request

**Headers**

| Header | ค่า | หมายเหตุ |
|---|---|---|
| `Content-Type` | `application/json` | |
| `Authorization` | `Bearer <AI_API_KEY>` | ค่าจาก `.env` (`AI_API_KEY`) · ไม่ commit ค่าจริง |
| `X-Item-Id` | uuid ของรายการ | ใช้ติดตาม · vLLM ไม่สนใจ |
| `X-Item-Filename` | ชื่อไฟล์เดิม | mock ใช้แปลงชื่อไฟล์เป็นผล · vLLM ไม่สนใจ |
| `X-Item-Attempt` | `1` · `2` · `3` | mock ใช้ทำ `fail2` (ตอบ 500 เมื่อ attempt ≤ 2) โดยไม่ต้องเก็บสถานะข้าม 2 container |

**Body** (prompt ชุดเดียวกับที่ใช้ Baseline · โมเดลที่เทรน · Serving benchmark · ฉบับจริงเก็บใน `results/train/prompt.md`)

```json
{
  "model": "stormeye",
  "temperature": 0,
  "max_tokens": 128,
  "logprobs": true,
  "top_logprobs": 1,
  "stream": false,
  "messages": [
    {"role": "system",
     "content": "คุณประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ ตอบเป็น JSON 1 ก้อนเท่านั้น ช่องเรียงตามนี้ {\"label\": \"damaged\" หรือ \"undamaged\", \"summary_th\": \"สรุปภาษาไทย 1 ประโยค\"} damaged = อาคารเสียหายหรือน้ำท่วม · undamaged = อาคารไม่เสียหาย ห้ามพิมพ์ตัวเลขความมั่นใจ"},
    {"role": "user",
     "content": [
       {"type": "image_url", "image_url": {"url": "data:image/png;base64,<ภาพ>"}},
       {"type": "text", "text": "ประเมินภาพนี้"}
     ]}
  ]
}
```

- ภาพที่ส่งคือไฟล์จริงที่อัปโหลด (MIME ตามไฟล์) · ถ้า `train-config.json` กำหนด `image_size` ให้ขยายก่อนส่งด้วยค่าเดียวกับตอนวัดคุณภาพ · **S และ W คำนวณจากไฟล์ต้นฉบับก่อนขยายเสมอ**
- 1 ภาพเรียกโมเดล 1 ครั้ง (ไม่หมุน/พลิกภาพแล้วเรียกซ้ำ) · การลองซ้ำตาม G5 เป็นการส่งคำขอเดิมซ้ำเท่านั้น

### 2.3 Response

**Headers ที่ NGINX แนบทุกคำตอบ (`always`)**

| Header | ค่า | Dispatcher ทำอะไร |
|---|---|---|
| `X-Request-Id` | `$request_id` 32 ตัวอักษรฐาน 16 | เก็บใน `items.request_id` → `data-request-id` ตามที่ได้รับ ไม่สร้างเอง |
| `X-Upstream` | `$upstream_addr` เช่น `127.0.0.1:8001` หรือ `127.0.0.1:8002, 127.0.0.1:8001` เมื่อ NGINX ลองซ้ำช่วง Failover | เก็บใน `items.x_upstream` → `data-upstream` ตามที่ได้รับ · ที่อยู่ตัวสุดท้ายคือผู้ตอบ |

**Body (HTTP 200)**

```json
{
  "id": "chatcmpl-...",
  "choices": [{
    "index": 0,
    "message": {"role": "assistant", "content": "{\"label\": \"damaged\", \"summary_th\": \"อาคารถูกน้ำท่วมล้อมรอบ\"}"},
    "logprobs": {"content": [
      {"token": "{\"", "logprob": 0.0},
      {"token": "label", "logprob": 0.0},
      {"token": "\": \"", "logprob": -0.0001},
      {"token": "dam", "logprob": -0.041},
      {"token": "aged", "logprob": -0.002},
      {"token": "\", \"", "logprob": 0.0}
    ]},
    "finish_reason": "stop"
  }],
  "usage": {"prompt_tokens": 300, "completion_tokens": 30, "total_tokens": 330}
}
```

**การจัดการรหัสตอบ**

| ผล | Dispatcher ทำ |
|---|---|
| 200 + JSON แปลงได้ + `label` ∈ {`damaged`,`undamaged`} + มี logprobs ของค่า `label` | สำเร็จ → คิดสถานะ |
| 200 แต่ JSON แปลงไม่ได้ / `label` ผิด / ไม่มี logprobs | `answer` = `null` → ล้มเหลว 1 ครั้งตาม G5 |
| 401 · 429 · 5xx · ไม่ใช่ 200 อื่น ๆ | ล้มเหลว 1 ครั้งตาม G5 |
| เชื่อมต่อไม่ได้ · เกิน 60 วินาที (AbortController 60,000 ms นับถึงอ่าน body ครบ) | ล้มเหลว 1 ครั้งตาม G5 · `status` = 0 |

### 2.4 NGINX (ฝั่งเครื่องที่เช่า · ไฟล์ที่ commit ใช้ `<AI_API_KEY>`)

```nginx
# http { ... }
log_format hw '$request_id|$msec|$upstream_addr|$upstream_response_time|$request_time|$status|$request_method|$uri|hw-9b-yxyyt5';
include /etc/nginx/stormeye_key.conf;   # ไม่ commit: map $http_authorization $auth_ok { default 0; "Bearer <AI_API_KEY>" 1; }

upstream stormeye_vllm {
    least_conn;
    server 127.0.0.1:8001 max_fails=1 fail_timeout=30s;   # กลุ่ม GPU 0
    server 127.0.0.1:8002 max_fails=1 fail_timeout=30s;   # กลุ่ม GPU 1
}

server {
    listen 8080;
    client_max_body_size 32m;
    access_log /root/hw/results/serving/nginx_access.log hw;
    error_log  /root/hw/results/serving/nginx_error.log warn;
    add_header X-Request-Id $request_id always;
    add_header X-Upstream   $upstream_addr always;

    location / {
        if ($auth_ok = 0) { return 401; }
        proxy_pass http://stormeye_vllm;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header X-Request-Id $request_id;
        proxy_buffering off;
        proxy_connect_timeout 2s;
        proxy_read_timeout 60s;
        proxy_next_upstream error timeout non_idempotent;
    }
}
```

- vLLM เปิด 1 replica ต่อ GPU: `CUDA_VISIBLE_DEVICES=0 vllm serve Qwen/Qwen3-VL-2B-Instruct --enable-lora --lora-modules stormeye=<adapter> --port 8001 --host 127.0.0.1 --max-num-seqs 256 --gpu-memory-utilization 0.90` และ GPU 1 ที่พอร์ต `8002` · `max_tokens` ทุกคำขอ = **128**
- `nginx_c1.conf` (1 replica GPU 0 · `--max-num-seqs 1`) · `nginx_c2.conf` (1 replica GPU 0 · Continuous Batching) · `nginx.conf` (แบบที่ 3) ใช้ `log_format hw` เดียวกัน · ค่า `max_fails` / `fail_timeout` ที่ใช้จริงรายงานใน `SERVING.md`
- โหมดจำลองใช้ไฟล์เดียวกันแต่ upstream เป็น `mock-ai-0:8001` และ `mock-ai-1:8002` · `max_fails=1 fail_timeout=10s` · log ที่ `/var/log/hw/nginx_access.log` ซึ่ง mount ออกมาเป็น `hw/app/logs/nginx_access.log` · key ของโหมดจำลองมาจาก `.env.example` (ค่าจำลอง ไม่ใช่ key จริง)

### 2.5 การคำนวณค่าที่เว็บใช้ตัดสิน

**`conf_pct` จาก logprobs ของค่า `label`**

1. อ่าน `choices[0].logprobs.content` (top 1) · ต่อ `token` เรียงกันเป็นข้อความ `T` พร้อมเก็บช่วงอักขระ `[start, end)` ของแต่ละ token
2. หาค่าของช่อง `label` ใน `T` ด้วย regex `/"label"\s*:\s*"([^"]*)"/` ได้ช่วง `[vs, ve)` ของ **ค่า** เท่านั้น (ไม่รวมคีย์และเครื่องหมายคำพูด)
3. เลือก token ทุกตัวที่ `[start, end)` ซ้อนทับ `[vs, ve)` (token ที่คร่อมเครื่องหมายคำพูดนับด้วย) → เก็บเป็น `raw.logprobs` = `[{token, logprob}, ...]` ตามลำดับ
4. `conf` = exp(Σ logprob) · `conf_pct` = ⌊`conf` × 100⌋ จำกัด 0–100 · ไม่มี token ที่เลือกได้ → `answer` = `null`
5. แปลง `message.content` ด้วย `JSON.parse` (ตัดข้อความก่อน `{` ตัวแรกและหลัง `}` ตัวสุดท้าย) · ต้องได้ `label` ∈ {`damaged`, `undamaged`} และ `summary_th` เป็น string
6. `p_pct` = `conf_pct` ถ้า `label` = `damaged` · `p_pct` = 100 − `conf_pct` ถ้า `label` = `undamaged`
7. `summary_len` = `Array.from(summary_th.trim()).length` (Unicode code point)
8. `answer` ที่เก็บ = `{"label", "p_pct", "summary_len"}` ตาม schema ของโจทย์

**S และ W จากไฟล์ภาพจริง (ทำตอนรับไฟล์ ทั้งโหมดจำลองและโหมด GPU)**

- decode ด้วย `sharp(buf).removeAlpha().toColourspace('srgb').raw()` ได้ RGB 8 บิต (ภาพเทา/ภาพมีพาเลตถูกขยายเป็น 3 ช่อง)
- S = min(width, height) · P = width × height · W = นับพิกเซลที่ `r >= 230 && g >= 230 && b >= 230`
- เมฆบัง (R3) เมื่อ `W * 100 > 60 * P` (จำนวนเต็มล้วน ไม่ใช้ทศนิยม)

**กติกาสถานะ (`web/lib/rules.ts` · ใช้ร่วมทั้ง 2 โหมด · G7)**

```text
if S < 100                → INVALID   (R4)
else if W*100 > 60*P      → INVALID   (R3)
else if p_pct >= 70       → ALERT     (R1)
else if p_pct >= 40       → WARN      (R1)
else if 35 <= p_pct <= 65 → WARN      (R2 มีผลจริงเฉพาะ 35–39)
else                      → OK        (R1)
```

ทุกรายการผ่าน Dispatcher และเรียกโมเดลเสมอ (รวมรายการที่ R3/R4 จะได้ `INVALID`) เพื่อให้มี `p_pct` · `data-seq` · `data-upstream` ครบทุกแถว · ถ้าการเรียกโมเดลล้มเหลวครบ 3 ครั้ง รายการเป็น `ERROR`

**สรุปชุดงาน (`batch-summary`)**

```sql
SELECT summary_th, p_pct, dispatch_seq, file_name FROM items
WHERE batch_id = $1 AND p_pct IS NOT NULL
ORDER BY p_pct DESC, dispatch_seq ASC
LIMIT 3;
```

จำนวนต่อสถานะนับจาก `status` ปัจจุบัน (หลังแก้ผล) ของรายการในชุด

---

## 3. การออกแบบ Outbox และ Dispatcher (G3 · G4 · G5 · G6)

Dispatcher รันเป็น background worker ในโปรเซสของ service `web` (เริ่มจาก Next.js instrumentation hook) · worker 4 ตัวทำงานพร้อมกัน · ขั้น **หยิบ** ทำทีละตัวในธุรกรรมสั้น ส่วนขั้น **เรียก HTTP** ทำพร้อมกันได้ · ชุด 30 รายการ × 200 ms ÷ 4 worker ≈ 1.5 วินาที (เป้า ≤ 60 วินาที)

### 3.1 รับชุดแบบ atomic: G1 · G2 · **G3** · **G6**

`POST /api/batches` (multipart: `files[]`, `urgent`) ตรวจตามลำดับ:

1. **G12** ผู้เรียกต้องเป็น `staff` · หน่วยงานของชุด = หน่วยงานของผู้ใช้ (ไม่รับจาก client)
2. **G1** `1 ≤ n ≤ 30` · ไม่ผ่าน → 422
3. **G2** ทุกไฟล์: magic bytes เป็น JPG (`FF D8 FF`) หรือ PNG (`89 50 4E 47 0D 0A 1A 0A`) และ `size ≤ 5 × 1024 × 1024 = 5,242,880` ไบต์ · decode ได้จริง · ไม่ผ่านไฟล์ใด → 422 ทั้งชุด
4. **G3** ถ้า `urgent = true` ต้อง `n ≤ 5` · `n ≥ 6` → 422 ทั้งชุด (BUG_MODE=1 เปลี่ยนเป็น `n ≤ 6` ดู `BUGS-SECRET.md`)
5. คำนวณ S · W · P ของทุกไฟล์ (หัวข้อ 2.5)
6. **G6** เปิดธุรกรรม `BEGIN` → `SELECT pg_advisory_xact_lock(9006)` (กันส่งพร้อมกันหลายคำขอแล้วนับ P ผิด) → ถ้าเป็นชุด **ปกติ**:
   - `P = SELECT count(*) FROM items WHERE urgent = false AND status IN ('QUEUED','PROCESSING')`
   - `P + n ≤ 200` → รับ · `P + n > 200` → `ROLLBACK` ตอบ **HTTP 429** + header `Retry-After: max(60, ceil((P + n − 200) / 8) × 60)` (คิดด้วยจำนวนเต็ม `Math.max(60, Math.floor((P + n - 200 + 7) / 8) * 60)`) + ข้อความไทยใน `submit-error` เช่น "คิวเต็ม กรุณาลองใหม่ใน 60 วินาที"
   - ชุด **ด่วน** ข้ามขั้นนี้ทั้งหมด (ไม่นับใน P และไม่ถูกปฏิเสธด้วย 429)
7. `INSERT batches` + `INSERT items` (`status='QUEUED'`, `attempts=0`, `dispatch_seq=NULL`, `enqueue_order` จาก sequence ตามลำดับไฟล์) → `COMMIT` → 201
8. ปฏิเสธใด ๆ = ไม่มีแถวใดถูกบันทึก (ไฟล์ที่เขียนชั่วคราวถูกลบ)

### 3.2 หยิบตามลำดับ 4 : 1 (**G4**)

state ใน `system_state`: `dispatcher_paused` · `urgent_streak` (จำนวนด่วนที่หยิบครั้งแรกติดกัน) · `last_dispatch_seq`

```sql
BEGIN;
SELECT pg_advisory_xact_lock(9004);                 -- หยิบทีละ worker
-- ถ้า dispatcher_paused = true → COMMIT ไม่หยิบ
-- (1) รายการที่รอลองซ้ำ (เคยหยิบแล้ว) ไปก่อน ไม่นับใน G4
SELECT * FROM items
 WHERE status = 'QUEUED' AND dispatch_seq IS NOT NULL AND next_attempt_at <= now()
 ORDER BY dispatch_seq LIMIT 1 FOR UPDATE SKIP LOCKED;
-- (2) ถ้าไม่มี: หยิบครั้งแรกตาม 4 : 1
--   normal_waiting = EXISTS(QUEUED, urgent=false, dispatch_seq IS NULL)
--   urgent_waiting = EXISTS(QUEUED, urgent=true,  dispatch_seq IS NULL)
--   เลือกด่วน เมื่อ urgent_waiting AND (NOT normal_waiting OR urgent_streak < 4)
--   นอกนั้นเลือกปกติ
SELECT * FROM items
 WHERE status = 'QUEUED' AND dispatch_seq IS NULL AND urgent = :pick_urgent
 ORDER BY enqueue_order ASC LIMIT 1 FOR UPDATE SKIP LOCKED;
-- หยิบด่วน → urgent_streak + 1 · หยิบปกติ → urgent_streak = 0
-- last_dispatch_seq + 1 → items.dispatch_seq (data-seq เริ่ม 1 เพิ่มทีละ 1 ทั้งระบบ)
UPDATE items SET status='PROCESSING', attempts = attempts + 1,
       lease_until = now() + interval '90 seconds' WHERE id = :id;
COMMIT;
```

- ในกลุ่มเดียวกันเรียงตาม `enqueue_order` (เวลาที่รับ) · ด่วนติดกัน 3 → ถัดไปด่วนได้ · ด่วนติดกัน 4 และมีปกติรอ → ถัดไปต้องปกติ · ไม่มีปกติรอ → ด่วนต่อได้ไม่จำกัด
- ตัวอย่าง V9 (หยุด → ปกติ 10 → ด่วน 5 + 5 → เปิด): `data-seq` 1–4 ด่วน · 5 ปกติ#1 · 6–9 ด่วน · 10 ปกติ#2 · 11–12 ด่วน · 13–20 ปกติ#3–#10 → ด่วนทั้ง 10 ถูกหยิบก่อนปกติรายการที่ 3
- `POST /api/test/dispatcher {"paused":true|false}` เขียน `dispatcher_paused` ภายใต้ lock เดียวกัน

### 3.3 ลองซ้ำ 3 ครั้ง (**G5**)

- ส่งคำขอด้วย `X-Item-Attempt = attempts` · timeout 60,000 ms นับถึงอ่าน body ครบ
- **สำเร็จ** (หัวข้อ 2.3) → คิดสถานะ บันทึก `status` = `original_status` = ผลที่คิด · `label` · `conf_pct` · `p_pct` · `summary_th` · `raw_response` · `x_upstream` · `request_id` · `completed_at`
- **ล้มเหลว** (HTTP ≠ 200 · เกิน 60 วินาที · เชื่อมต่อไม่ได้ · **JSON แปลงไม่ได้หรือ `label` ไม่ใช่ 2 ค่า → `answer` = `null`**):
  - `attempts < 3` → `status='QUEUED'`, `next_attempt_at = now() + 1s`, คง `dispatch_seq` เดิม
  - `attempts = 3` → `status='ERROR'`, `original_status='ERROR'`, `label/conf_pct/p_pct = NULL` (answer = null), บันทึก header ล่าสุด · **ไม่มีครั้งที่ 4**
- worker ตายระหว่าง `PROCESSING` → แถวที่ `lease_until < now()` ถูกคืนตามกติกาเดียวกัน (นับเป็นล้มเหลว 1 ครั้ง)
- `data-attempts` = `attempts` (0–3) · ผู้ส่งงานส่งภาพเดิมใหม่ได้เป็นรายการใหม่

### 3.4 สถิติ upstream และ `/telemetry`

- แถว `upstream_stats` สร้างเมื่อได้ค่า `X-Upstream` ครั้งแรก (key = ค่าเดียวกับ `X-Upstream` จึงตรงกับ `data-upstream`) · ค่าแบบหลายที่อยู่ `a, b`: ที่อยู่ตัวสุดท้ายนับเป็นผู้ตอบ (`response_count + 1`, `last_ok` ตามผล) · ตัวก่อนหน้าบันทึก `last_ok = false`
- `data-state="down"` เมื่อคำขอล่าสุดที่ส่งไป upstream นั้นล้มเหลว หรือไม่มีคำตอบจาก upstream นั้นใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี · นอกนั้น `up`
- `telemetry-pending` = `count(*) WHERE urgent = false AND status IN ('QUEUED','PROCESSING')` (ค่าเดียวกับ P ของ G6)

---

## 4. ข้อกำหนดของเว็บเพื่อการตรวจ (ครบ 5 ส่วน)

### ส่วนที่ 1 · การเปิดระบบ

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

- หลังคำสั่งที่ 3 จบ `GET http://127.0.0.1:3430/api/health` ต้องตอบ **200** พร้อม `{"status":"ok"}` ภายใน **600 วินาที** โดยไม่ต้องแก้ไฟล์ใด (health ตอบ ok เมื่อต่อ db ได้ · migrate และ seed บัญชีเสร็จ)
- `.env.example` (โหมดจำลอง · ค่าทั้งหมดเป็นค่าจำลอง ไม่ใช่ความลับจริง):

```dotenv
AI_MODE=mock
AI_BASE_URL=http://nginx:8080
AI_API_KEY=hw-mock-key
AI_MODEL=stormeye
ENABLE_TEST_API=1
TEST_KEY=hw-test-key
BUG_MODE=0
MOCK_DELAY_MS=200
STUDENT_TAG=hw-9b-yxyyt5
DATABASE_URL=postgres://stormeye:stormeye@db:5432/stormeye
```

- service ใน `docker-compose.yml` ใช้ชื่อ: **`web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1`** (Dispatcher อยู่ใน `web`) · `web` เปิดพอร์ต `3430:3430`
- NGINX ของโหมดจำลองใช้ `least_conn` + Failover และ `log_format hw` (ท้ายบรรทัด `hw-9b-yxyyt5`) เขียนล็อกที่ `hw/app/logs/nginx_access.log` (bind mount `./logs` ออกนอก container)
- ชุดขนาด 30 รายการต้องได้สถานะสุดท้ายครบภายใน **60 วินาที**

### ส่วนที่ 2 · บัญชีทดสอบ

รหัสผ่านทุกบัญชี `Hw-test-pass` (ใช้ได้เฉพาะโหมดจำลอง · seed อัตโนมัติ · คงอยู่หลัง `POST /api/test/reset`)

| ชื่อผู้ใช้ | บทบาท | หน่วยงาน | สิทธิ์ |
|---|---|---|---|
| `staff1` | ผู้ส่งงาน (เจ้าหน้าที่พื้นที่ชายฝั่ง) | `U1` | `/submit` · `/results` · `/batches/<id>` ของ `U1` |
| `staff2` | ผู้ส่งงาน (เจ้าหน้าที่พื้นที่ตอนใน) | `U2` | `/submit` · `/results` · `/batches/<id>` ของ `U2` |
| `reviewer1` | ผู้ตรวจทาน (หัวหน้าศูนย์) | ทุกหน่วยงาน | `/results` · `/batches/<id>` ทุกหน่วยงาน · แก้ผล · `/report` + CSV |
| `admin1` | ผู้ดูแลระบบ (เจ้าหน้าที่ไอที) | — | `/telemetry` อย่างเดียว |

### ส่วนที่ 3 · ตัวประมวลผลจำลองและ API สำหรับทดสอบ

**`mock-ai-0` และ `mock-ai-1`** ใช้ API contract เดียวกับฝั่ง GPU (หัวข้อ 2) · หน่วง `MOCK_DELAY_MS` มิลลิวินาทีต่อรายการ · อ่านชื่อไฟล์จาก `X-Item-Filename`

1. ชื่อไฟล์มี `poison` → HTTP 500 ทุกครั้ง
2. ชื่อไฟล์มี `fail2` → HTTP 500 เมื่อ `X-Item-Attempt` ≤ 2 · ครั้งที่ 3 ตอบปกติตามข้อ 3
3. ตัดนามสกุล แล้วจับรูปแบบ `p<p_pct>` (regex ไม่สนตัวพิมพ์ `^p(\d{1,3})(?!\d)` ตามด้วยข้อความต่อท้ายได้ เช่น `p72_a.png`) ที่ 0 ≤ `p_pct` ≤ 100 · ชื่อไฟล์แบบอื่น (เช่น `house.png`) = `p10`
4. `label` = `damaged` เมื่อ `p_pct` ≥ 50 นอกนั้น `undamaged` · `summary_th` = `สรุปจำลอง p<p_pct>` · `content` = `{"label": "<label>", "summary_th": "สรุปจำลอง p<p_pct>"}`
5. logprobs: token ค่า `label` 1 token (`damaged` หรือ `undamaged`) มี `logprob = ln((c + 0.5) / 100)` เมื่อ `c` < 100 และ `0.0` เมื่อ `c` = 100 โดย `c` = `p_pct` (damaged) หรือ 100 − `p_pct` (undamaged) · token อื่น `0.0` → เว็บคำนวณได้ `conf_pct` = `c` และ `p_pct` ตรงกับชื่อไฟล์พอดี (เช่น `p10` → `undamaged` `conf_pct` 90 → `p_pct` 10)
6. S และ W ไม่อยู่ในชื่อไฟล์ เว็บคำนวณจากภาพจริงเสมอ · ภาพทดสอบของกติกาอื่นใช้ภาพสีเทา (128, 128, 128) ขนาด 128 × 128

**API ทดสอบ** (เปิดเมื่อ `ENABLE_TEST_API=1` · ต้องมี header `X-Test-Key: hw-test-key` ไม่เช่นนั้น 403/404)

| API | ผล |
|---|---|
| `POST /api/test/reset` | ล้างรายการ ผล ประวัติแก้ผล และรายงานทั้งหมด คงบัญชีผู้ใช้ · ล้าง `upstream_stats` · ตั้ง Dispatcher เป็นทำงาน (`dispatcher_paused=false`) · `urgent_streak=0` · ตั้งเลข `data-seq` กลับเป็น 0 (รายการแรกที่หยิบได้ 1) |
| `POST /api/test/dispatcher` body `{"paused": true}` หรือ `{"paused": false}` | หยุดหรือเปิด Dispatcher (ใช้ทดสอบ G4 และ G6: หยุด → ส่งชุด → เปิด) |

### ส่วนที่ 4 · หน้าเว็บและ `data-testid`

| หน้า | เส้นทาง | `data-testid` ที่ต้องมี |
|---|---|---|
| เข้าสู่ระบบ | `/login` | `login-username` · `login-password` · `login-submit` · `login-error` |
| ส่งงาน | `/submit` | `submit-files` (input type=file เลือกหลายไฟล์) · `submit-urgent` (checkbox) · `submit-send` · `submit-error` · (โจทย์นี้เป็นภาพ จึงใช้ `submit-files` ไม่ใช้ `submit-text`) |
| ผล | `/results` | `result-row` (1 แถวต่อ 1 รายการ) · ในแถวมีปุ่ม `override-open` (เห็นเฉพาะผู้ตรวจทาน) |
| แก้ผล | กล่องโต้ตอบ | `override-status` (select) · `override-reason` · `override-submit` · `override-error` |
| รายละเอียดชุดงาน | `/batches/<id>` (ลิงก์จาก `/submit` หลังส่งสำเร็จ และจากแถวใน `/results`) | `batch-summary` (ข้อกำหนดของโจทย์ข้อ 6) |
| รายงานรายวัน | `/report` | `report-date` (input type=date) · `report-row` (1 แถวต่อ 1 หน่วยงาน) · `report-export-csv` |
| สถานะระบบ | `/telemetry` | `telemetry-pending` (จำนวนรายการปกติที่ `QUEUED` + `PROCESSING`) · `upstream-row` (1 แถวต่อ 1 upstream) |
| ทุกหน้า | — | `build-stamp` ท้ายหน้า แสดง `STUDENT_TAG` (`hw-9b-yxyyt5`) · `AI_MODE` · รหัส commit แบบสั้น · เวลา UTC ของเซิร์ฟเวอร์ (โหมด GPU แสดง instance id ของ Vast.ai ด้วย) |

| องค์ประกอบ | แอตทริบิวต์ที่ต้องมี |
|---|---|
| `result-row` | `data-item` (ชื่อไฟล์) · `data-unit` · `data-urgent` (`true`/`false`) · `data-status` · `data-original-status` · `data-seq` (เลขลำดับที่ Dispatcher หยิบครั้งแรก เริ่มที่ 1 เพิ่มทีละ 1 ทั้งระบบ · ว่างเมื่อยังไม่ถูกหยิบ) · `data-attempts` (0–3) · `data-upstream` · `data-request-id` · (เพิ่มเอง: `data-p-pct` · `data-label` · `data-batch-id`) |
| `report-row` | `data-unit` · `data-ok-rate` (เช่น `90.0` หรือ `NA`) · `data-alert` (`red`/`none`) · `data-total` · `data-n-ok` · `data-n-warn` · `data-n-alert` · `data-n-invalid` · `data-n-error` |
| `upstream-row` | `data-upstream` (ค่าเดียวกับ `X-Upstream`) · `data-state` (`up` หรือ `down`: `down` เมื่อคำขอล่าสุดที่ส่งไป upstream นี้ล้มเหลว หรือไม่มีคำตอบจาก upstream นี้ใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี) · `data-count` (จำนวนคำตอบที่ได้จาก upstream นี้ตั้งแต่ reset) |
| `batch-summary` (ออกแบบเอง ตามโจทย์ §4) | `data-n-ok` · `data-n-warn` · `data-n-alert` · `data-n-invalid` · `data-n-error` · `data-n-pending` และรายการลูก `batch-summary-top` สูงสุด 3 ตัว เรียงตามลำดับที่แสดง แต่ละตัวมี `data-rank` (1–3) · `data-item` · `data-p-pct` · `data-seq` และข้อความ `summary_th` |

- หน้า `/results` แสดงทุกรายการที่ผู้ใช้มีสิทธิ์เห็นในหน้าเดียว **ไม่แบ่งหน้า** (อย่างน้อย 300 แถว) รายการใหม่อยู่บน
- หน้า `/report` เปิดมาเป็นวันนี้ตามเวลา Asia/Bangkok · `total` คือจำนวนรายการที่ได้สถานะสุดท้ายแล้ว (`OK` + `WARN` + `ALERT` + `INVALID` + `ERROR`) · `ok_rate` คิดด้วยจำนวนเต็ม `x10 = floor((2000 × OK + D) / (2 × D))` (D = OK + WARN + ALERT) แล้วแสดง `x10 / 10` ทศนิยม 1 ตำแหน่ง · แดงเมื่อ `x10 < 500` (เกณฑ์ 50.0)
- คำขอที่ถูกปฏิเสธต้องแสดงข้อความใน `submit-error` หรือ `override-error` และ **ไม่บันทึกรายการใดในชุดนั้น** · การปฏิเสธตาม G6 ต้องตอบ HTTP 429 พร้อม `Retry-After` ที่ API ส่งชุด (`POST /api/batches`)
- ผู้ใช้ที่ไม่มีสิทธิ์เข้าหน้าใด ต้องถูกพากลับ `/login` หรือได้รหัส 403

### ส่วนที่ 5 · สิ่งที่ชุดทดสอบของผู้สอนตรวจ (หมวด V · 22 คะแนน · K14)

| รหัส | ทดสอบอะไร (ค่าของข้อ 6 StormEye) | กติกา | คะแนน |
|---|---|---|---|
| V1 | เปิดระบบได้ · `/api/health` · ล็อกอินครบ 4 บัญชี · รหัสผิดเข้าไม่ได้ · รายการปกติได้ `OK` (เช่น `p10` ภาพเทา 128 × 128) | — | 1 |
| V2 | `p39` · `p40` · `p41` → `WARN` · `WARN` · `WARN` และ `p69` · `p70` · `p71` → `WARN` · `ALERT` · `ALERT` | R1 | 2 |
| V3 | `p34` · `p35` · `p36` → `OK` · `WARN` · `WARN` | R2 | 2 |
| V4 | `p10` PNG 100 × 100 แถวขาว 59 · 60 · 61 → `OK` · `OK` · `INVALID` | R3 | 2 |
| V5 | `p10` ภาพเทา 99 × 128 · 100 × 128 · 101 × 128 → `INVALID` · `OK` · `OK` | R4 | 2 |
| V6 | รายการที่เข้าหลายเงื่อนไขได้สถานะตามลำดับ (`p90` + 61 แถวขาว → `INVALID` · `p90` 99 × 128 → `INVALID`) | G7 | 1 |
| V7 | ขนาดชุด 30 และ 31 · ขนาดรายการพอดีขีดจำกัด (5,242,880 ไบต์) และเกิน (5,242,881) | G1 · G2 | 1 |
| V8 | ชุดด่วน 5 รายการรับ · 6 รายการปฏิเสธ · `data-urgent` ถูก | G3 | 1 |
| V9 | หยุด Dispatcher → ส่งปกติ 10 และด่วน 5 + 5 → เปิด → ตรวจ `data-seq` ว่าไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ และด่วนทุกรายการถูกหยิบก่อนปกติรายการที่ 3 | G4 | 1 |
| V10 | `fail2` ได้ผลปกติ `data-attempts` = 3 · `poison` ได้ `ERROR` `data-attempts` = 3 · รายการอื่นในชุดได้ผลครบ | G5 | 1 |
| V11 | หยุด Dispatcher → ค้าง 200 รับ · รายการที่ 201 ได้ 429 + `Retry-After: 60` · ชุดด่วนยังรับ | G6 | 1 |
| V12 | การแก้ผล: สิทธิ์ · เหตุผล 9 · 10 · 11 ตัวอักษร · สถานะเดิมยังอยู่ | G8 | 1 |
| V13 | อัตราปกติและสีแดงที่ค่าขอบ 3 จุด (49.9 · 50.0 · 50.1) · ไม่นับ `INVALID` · เปลี่ยนตามการแก้ผล (1) · ไฟล์ CSV คอลัมน์ถูกและตัวเลขตรงกับ `report-row` (1) | G9 · G10 · G11 | 2 |
| V14 | `staff2` ไม่เห็นรายการของ `U1` · `admin1` ส่งงานและแก้ผลไม่ได้ · `staff1` เปิด `/telemetry` ไม่ได้ | G12 | 1 |
| V15 | ส่ง 30 รายการ → `upstream-row` 2 แถว `data-count` > 0 ทั้งคู่ และ `nginx_access.log` มี upstream 2 ที่อยู่ | — | 1 |
| V16 | `docker compose stop mock-ai-1` → รอ 10 วินาที → ส่ง 20 รายการ → ได้สถานะสุดท้ายที่ไม่ใช่ `ERROR` ครบ 20 | — | 1 |
| V17 | เปิดเว็บด้วย `BUG_MODE=1` แล้วชุดทดสอบของผู้สอนไม่ผ่านอย่างน้อย 3 กติกา (ในกลุ่ม R1–R4 และ G3–G6) | — | 1 |

V2–V5: ถูกครบ 3 จุดได้ 2 · ผิด 1 จุดได้ 1 · ผิดตั้งแต่ 2 จุดได้ 0 · V13: ได้ส่วนละ 1 ตามวงเล็บในแถว · ข้ออื่นได้คะแนนเมื่อผ่านทุกเงื่อนไขในแถว

**การออกแบบที่รองรับ V15–V16:** NGINX โหมดจำลองใช้ `proxy_connect_timeout 2s` + `proxy_next_upstream error timeout non_idempotent` + `max_fails=1 fail_timeout=10s` เมื่อ `mock-ai-1` ถูกหยุด คำขอแรกที่ไปถึงจะถูกส่งต่อไป `mock-ai-0` ภายใน 2 วินาที และ upstream นั้นถูกพัก 10 วินาที · หาก NGINX ยังส่งไม่สำเร็จ Dispatcher ยังมี G5 อีก 2 ครั้ง จึงไม่ควรมีรายการใดเป็น `ERROR`

/**
 * StormEye · POST /api/submit (และ POST /api/batches ใช้ตัวเดียวกัน) · B07
 *
 * multipart/form-data: `files` (หรือ `files[]`/`file`) หลายไฟล์ · `urgent` (true/1/on)
 * ลำดับตรวจตาม DESIGN §3.1 — ผิดข้อใดปฏิเสธทั้งชุด ไม่บันทึกรายการใดเลย
 *   1. G12  ต้องเป็น staff · หน่วยงานของชุด = หน่วยงานของผู้ใช้ (ไม่รับจาก client)   → 401/403
 *   2. G1   1 ≤ n ≤ 30                                                           → 422
 *   3. G2   ทุกไฟล์ ≤ 5,242,880 ไบต์ · magic bytes JPG (FF D8 FF) / PNG (89 50 4E 47 0D 0A 1A 0A)
 *           · decode ได้จริง แล้วคิด S W P (lib/rules.ts)                          → 422
 *   4. G3   ชุดด่วน n ≤ 5 (BUG_MODE=1 → 6 ตาม BUG-03 ใน rules.ts)                 → 422
 *   5. G6   BEGIN → pg_advisory_xact_lock(9006) → ชุดปกติ: P = ปกติ QUEUED+PROCESSING
 *           P + n > 200 → ROLLBACK · 429 + Retry-After = max(60, ⌈(P+n−200)/8⌉×60) · ชุดด่วนไม่นับ/ไม่ถูกปฏิเสธ
 *   6. INSERT batches + items (QUEUED · attempts 0 · dispatch_seq NULL · enqueue_order ตามลำดับไฟล์) → COMMIT → 201
 *
 * ไฟล์ภาพเก็บใน items.image_bytes (ธุรกรรมเดียวกัน จึงไม่มีไฟล์ค้างเมื่อปฏิเสธ) · items.file_path = 'db:image_bytes'
 */
import { NextResponse, type NextRequest } from 'next/server';
import {
  checkBatchSize,
  checkImageFile,
  checkQueueCapacity,
  validateBatchAsync,
  type BatchFileInput,
  type ImageInfo,
} from '../../../lib/rules';
import { requireUser, jsonError } from '../_lib/auth';
import { LOCK_SUBMIT, TxAbort, kickDispatcher, withTx } from '../_lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FILE_FIELDS = ['files', 'files[]', 'file', 'images', 'images[]'];
const TRUE_VALUES = new Set(['true', '1', 'on', 'yes']);

function baseName(name: string): string {
  const n = (name || '').split(/[\\/]/).pop() || '';
  return n.trim() || 'image';
}

function reject(status: number, code: string, message: string, headers?: Record<string, string>) {
  return jsonError(status, message, { code }, headers);
}

export async function POST(req: NextRequest) {
  // 1. G12
  const g = await requireUser(req, 'submit');
  if (g.res) return g.res;
  const user = g.user;
  if (user.role !== 'staff' || !user.unit) return reject(403, 'G12', 'เฉพาะผู้ส่งงานที่มีหน่วยงานเท่านั้นที่ส่งชุดภาพได้');

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return reject(400, 'BAD_REQUEST', 'ต้องส่งแบบ multipart/form-data');
  }

  // ไฟล์ว่างชื่อว่าง (input file ที่ไม่ได้เลือก) ไม่นับเป็นรายการ
  const files: File[] = [];
  for (const key of FILE_FIELDS) {
    for (const v of form.getAll(key)) {
      if (typeof v === 'string') continue;
      const f = v as File;
      if (!f.name && f.size === 0) continue;
      files.push(f);
    }
  }
  const urgent = TRUE_VALUES.has(String(form.get('urgent') ?? '').trim().toLowerCase());
  const n = files.length;

  // 2. G1 (ก่อนอ่าน bytes)
  const g1 = checkBatchSize(n);
  if (!g1.ok) return reject(g1.status, g1.code, g1.message);

  // 3a. G2 ขนาด (ก่อนอ่าน bytes เพื่อไม่โหลดไฟล์ใหญ่เกินเข้าหน่วยความจำ)
  for (const f of files) {
    const c = checkImageFile(baseName(f.name), f.size);
    if (!c.ok) return reject(c.status, c.code, c.message);
  }

  // 3b–4. G2 magic bytes + decode จริง + S W P · แล้ว G3
  const inputs: Array<BatchFileInput & { bytes: Uint8Array }> = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    inputs.push({ name: baseName(f.name), size: bytes.length, bytes });
  }
  const v = await validateBatchAsync({ files: inputs, urgent });
  if (!v.ok) return reject(v.status, v.code, v.message);
  const images = v.images as ImageInfo[];

  // 5–6. G6 + INSERT ในธุรกรรมเดียว
  type Created = { batchId: string; items: Array<{ id: string; file_name: string; enqueue_order: number }> };
  try {
    const created = await withTx<Created>(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_SUBMIT]);
      let pending = 0;
      if (!urgent) {
        const r = await c.query<{ p: string }>(
          `SELECT count(*)::bigint AS p FROM items WHERE urgent = false AND status IN ('QUEUED','PROCESSING')`,
        );
        pending = Number(r.rows[0]?.p ?? 0);
      }
      const g6 = checkQueueCapacity(pending, n, urgent);
      if (!g6.ok) throw new TxAbort(g6);

      const b = await c.query<{ id: string }>(
        `INSERT INTO batches (submitted_by, unit, urgent, item_count) VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, user.unit, urgent, n],
      );
      const batchId = b.rows[0].id;
      const items: Created['items'] = [];
      // ทีละแถวตามลำดับไฟล์ → enqueue_order (nextval) เรียงตามลำดับที่ส่ง
      for (let i = 0; i < n; i++) {
        const f = inputs[i];
        const im = images[i];
        const r = await c.query<{ id: string; file_name: string; enqueue_order: string }>(
          `INSERT INTO items (batch_id, unit, urgent, file_name, file_path, image_bytes, mime_type, size_bytes,
                              width_px, height_px, short_side_px, white_px, total_px, s, w_pct,
                              status, attempts, dispatch_seq, next_attempt_at)
           VALUES ($1, $2, $3, $4, 'db:image_bytes', $5, $6, $7,
                   $8, $9, $10::int, $11::int, $12::bigint, $10::int, round(($11::int)::numeric * 100 / ($12::bigint)::numeric, 4),
                   'QUEUED', 0, NULL, now())
           RETURNING id, file_name, enqueue_order`,
          [
            batchId,
            user.unit,
            urgent,
            f.name,
            Buffer.from(f.bytes),
            im.format === 'png' ? 'image/png' : 'image/jpeg',
            f.size,
            im.width,
            im.height,
            im.S,
            im.W,
            im.P,
          ],
        );
        items.push({ ...r.rows[0], enqueue_order: Number(r.rows[0].enqueue_order) });
      }
      return { batchId, items };
    });

    kickDispatcher();
    return NextResponse.json(
      {
        ok: true,
        batch_id: created.batchId,
        id: created.batchId,
        unit: user.unit,
        urgent,
        item_count: n,
        url: `/batches/${created.batchId}`,
        items: created.items,
      },
      { status: 201 },
    );
  } catch (e) {
    if (e instanceof TxAbort) {
      const g6 = e.payload as { status: 429; code: string; retryAfter: number; message: string };
      return jsonError(429, g6.message, { code: g6.code, retry_after: g6.retryAfter }, { 'Retry-After': String(g6.retryAfter) });
    }
    console.error('[api/submit] failed', e);
    return reject(500, 'SERVER', 'บันทึกชุดงานไม่สำเร็จ ไม่มีรายการใดถูกบันทึก');
  }
}

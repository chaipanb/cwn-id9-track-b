/**
 * StormEye · GET /api/batches/[id] → ข้อมูลชุด + รายการ + batch-summary (B07)
 * batch-summary: จำนวนต่อสถานะปัจจุบัน (หลังแก้ผล) + 3 รายการ p_pct สูงสุด
 *                (เท่ากันเรียงตาม data-seq น้อยไปมาก) จาก buildBatchSummary() ใน lib/rules.ts
 * G12: staff เฉพาะชุดของหน่วยงานตัวเอง (อื่น → 403) · reviewer ทุกชุด · admin → 403
 */
import { NextResponse, type NextRequest } from 'next/server';
import { buildBatchSummary, canViewUnit } from '../../../../lib/rules';
import { requireUser, jsonError } from '../../_lib/auth';
import { q } from '../../_lib/db';
import { ITEM_COLUMNS, NO_STORE, UUID_RE, itemJson } from '../../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireUser(req, 'view_batch');
  if (g.res) return g.res;
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError(404, 'ไม่พบชุดงาน');

  const bs = await q(
    `SELECT b.id, b.unit, b.urgent, b.item_count, b.created_at, u.username AS submitted_by
       FROM batches b JOIN users u ON u.id = b.submitted_by
      WHERE b.id = $1`,
    [id],
  );
  const b = bs[0];
  if (!b) return jsonError(404, 'ไม่พบชุดงาน');
  if (!canViewUnit(g.user, b.unit)) return jsonError(403, 'ไม่มีสิทธิ์ดูชุดงานนี้');

  const rows = await q(
    `SELECT ${ITEM_COLUMNS},
            EXISTS (SELECT 1 FROM overrides o WHERE o.item_id = i.id) AS overridden,
            lo.override_by, lo.override_at, lo.override_reason
       FROM items i
       LEFT JOIN LATERAL (
         SELECT u.username AS override_by, o.created_at AS override_at, o.reason AS override_reason
           FROM overrides o JOIN users u ON u.id = o.overridden_by
          WHERE o.item_id = i.id ORDER BY o.created_at DESC LIMIT 1) lo ON true
      WHERE i.batch_id = $1
      ORDER BY i.enqueue_order ASC`,
    [id],
  );
  const items = rows.map(itemJson);
  const s = buildBatchSummary(
    items.map((it) => ({ status: it.status, p_pct: it.p_pct, seq: it.seq, summary_th: it.summary_th, item: it.file_name })),
  );

  return NextResponse.json(
    {
      ok: true,
      batch: {
        id: b.id,
        unit: b.unit,
        urgent: !!b.urgent,
        item_count: Number(b.item_count),
        submitted_by: b.submitted_by,
        created_at: new Date(b.created_at).toISOString(),
      },
      summary: {
        // ชื่อเดียวกับ data-* ของ batch-summary
        n_ok: s.counts.ok,
        n_warn: s.counts.warn,
        n_alert: s.counts.alert,
        n_invalid: s.counts.invalid,
        n_error: s.counts.error,
        n_pending: s.counts.pending,
        total: s.counts.total,
        top: s.top.map((t) => ({ rank: t.rank, item: t.item, p_pct: t.p_pct, seq: t.seq, summary_th: t.summary_th })),
      },
      items,
    },
    { headers: NO_STORE },
  );
}

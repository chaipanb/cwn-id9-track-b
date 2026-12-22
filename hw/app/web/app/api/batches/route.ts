/**
 * StormEye · /api/batches (B07)
 *  - POST: ส่งชุดภาพ — ตัวเดียวกับ POST /api/submit (DESIGN §3.1 เรียกเส้นทางนี้)
 *  - GET : รายการชุดงานที่ผู้ใช้มีสิทธิ์เห็น (staff เฉพาะหน่วยงานตัวเอง · reviewer ทุกหน่วยงาน) ใหม่อยู่บน
 */
import { NextResponse, type NextRequest } from 'next/server';
import { can } from '../../../lib/rules';
import { requireUser } from '../_lib/auth';
import { q } from '../_lib/db';
import { NO_STORE } from '../_lib/common';

export { POST } from '../submit/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const g = await requireUser(req, 'view_batch');
  if (g.res) return g.res;
  const all = can(g.user.role, 'view_all_units');
  const rows = await q(
    `SELECT b.id, b.unit, b.urgent, b.item_count, b.created_at, u.username AS submitted_by,
            count(*) FILTER (WHERE i.status IN ('QUEUED','PROCESSING'))::int AS n_pending
       FROM batches b
       JOIN users u ON u.id = b.submitted_by
       LEFT JOIN items i ON i.batch_id = b.id
      ${all ? '' : 'WHERE b.unit = $1'}
      GROUP BY b.id, u.username
      ORDER BY b.created_at DESC`,
    all ? [] : [g.user.unit],
  );
  return NextResponse.json({ ok: true, batches: rows }, { headers: NO_STORE });
}

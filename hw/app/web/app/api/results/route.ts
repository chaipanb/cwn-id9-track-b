/**
 * StormEye · GET /api/results (B07)
 * ทุกรายการที่ผู้ใช้มีสิทธิ์เห็น หน้าเดียว ไม่แบ่งหน้า · ใหม่อยู่บน
 * G12: staff → เฉพาะหน่วยงานตัวเอง · reviewer → ทุกหน่วยงาน · admin → 403
 * ตัวกรองเสริม: ?batch=<uuid> · ?unit=U1|U2 (reviewer เท่านั้น; staff ถูกบังคับเป็นหน่วยงานตัวเอง)
 */
import { NextResponse, type NextRequest } from 'next/server';
import { can } from '../../../lib/rules';
import { requireUser, jsonError } from '../_lib/auth';
import { q } from '../_lib/db';
import { ITEM_COLUMNS, NO_STORE, UUID_RE, itemJson } from '../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const g = await requireUser(req, 'view_results');
  if (g.res) return g.res;
  const user = g.user;

  const where: string[] = [];
  const params: unknown[] = [];
  if (!can(user.role, 'view_all_units')) {
    if (!user.unit) return jsonError(403, 'ไม่มีสิทธิ์ดูผล');
    params.push(user.unit);
    where.push(`i.unit = $${params.length}`);
  } else {
    const unit = req.nextUrl.searchParams.get('unit');
    if (unit) {
      params.push(unit);
      where.push(`i.unit = $${params.length}`);
    }
  }
  const batch = req.nextUrl.searchParams.get('batch');
  if (batch) {
    if (!UUID_RE.test(batch)) return jsonError(400, 'รหัสชุดงานไม่ถูกต้อง');
    params.push(batch);
    where.push(`i.batch_id = $${params.length}`);
  }

  const rows = await q(
    `SELECT ${ITEM_COLUMNS},
            EXISTS (SELECT 1 FROM overrides o WHERE o.item_id = i.id) AS overridden,
            lo.override_by, lo.override_at, lo.override_reason
       FROM items i
       LEFT JOIN LATERAL (
         SELECT u.username AS override_by, o.created_at AS override_at, o.reason AS override_reason
           FROM overrides o JOIN users u ON u.id = o.overridden_by
          WHERE o.item_id = i.id ORDER BY o.created_at DESC LIMIT 1) lo ON true
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY i.created_at DESC, i.enqueue_order DESC`,
    params,
  );
  return NextResponse.json(
    {
      ok: true,
      user: { username: user.username, role: user.role, unit: user.unit },
      can_override: can(user.role, 'override'),
      count: rows.length,
      items: rows.map(itemJson),
    },
    { headers: NO_STORE },
  );
}

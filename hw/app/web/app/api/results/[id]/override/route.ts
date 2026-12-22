/**
 * StormEye · POST /api/results/[id]/override (G8) · B07
 * body JSON (หรือฟอร์ม) {status, reason}
 *  - ผู้ตรวจทานเท่านั้น (ไม่ล็อกอิน 401 · บทบาทอื่น 403)
 *  - รายการต้องได้สถานะสุดท้ายแล้ว (ไม่เช่นนั้น 409) · สถานะใหม่ ∈ OK WARN ALERT INVALID ERROR
 *  - เหตุผล ≥ 10 Unicode code point หลังตัดช่องว่างหัวท้าย (9 → 422 · 10 → รับ)
 *  - เก็บ prev_status · new_status · ผู้แก้ · เวลา · เหตุผล ลง overrides · original_status ไม่เปลี่ยน
 */
import { NextResponse, type NextRequest } from 'next/server';
import { validateOverride } from '../../../../../lib/rules';
import { requireUser, jsonError } from '../../../_lib/auth';
import { TxAbort, withTx } from '../../../_lib/db';
import { ITEM_COLUMNS, UUID_RE, itemJson } from '../../../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireUser(req, 'override');
  if (g.res) return g.res;
  const user = g.user;
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError(404, 'ไม่พบรายการ', { code: 'G8' });

  let status = '';
  let reason = '';
  try {
    const ctype = req.headers.get('content-type') || '';
    if (ctype.includes('application/json')) {
      const b = await req.json();
      status = String(b?.status ?? b?.new_status ?? '');
      reason = String(b?.reason ?? '');
    } else {
      const f = await req.formData();
      status = String(f.get('status') ?? f.get('new_status') ?? '');
      reason = String(f.get('reason') ?? '');
    }
  } catch {
    return jsonError(400, 'รูปแบบคำขอไม่ถูกต้อง', { code: 'G8' });
  }
  status = status.trim().toUpperCase();

  // ตรวจเบื้องต้นก่อนเปิดธุรกรรม (สิทธิ์ · สถานะใหม่ · เหตุผล)
  const pre = validateOverride({ role: user.role, reason, newStatus: status });
  if (!pre.ok) return jsonError(pre.status, pre.message, { code: pre.code });

  try {
    const row = await withTx(async (c) => {
      const cur = await c.query<{ status: string }>(`SELECT status FROM items WHERE id = $1 FOR UPDATE`, [id]);
      if (!cur.rows[0]) throw new TxAbort({ status: 404, code: 'G8', message: 'ไม่พบรายการ' });
      const prev = cur.rows[0].status;
      const chk = validateOverride({ role: user.role, reason, newStatus: status, currentStatus: prev });
      if (!chk.ok) throw new TxAbort(chk);
      await c.query(
        `INSERT INTO overrides (item_id, prev_status, new_status, reason, overridden_by) VALUES ($1, $2, $3, $4, $5)`,
        [id, prev, status, reason.trim(), user.id],
      );
      // original_status คงผลแรก (กันกรณีแถวเก่ายังไม่ได้ตั้ง: ใช้สถานะก่อนแก้ครั้งแรก)
      const up = await c.query(
        `UPDATE items i SET status = $2, original_status = COALESCE(i.original_status, $3)
          WHERE i.id = $1
          RETURNING ${ITEM_COLUMNS}, true AS overridden`,
        [id, status, prev],
      );
      return { ...up.rows[0], prev_status: prev };
    });
    return NextResponse.json({
      ok: true,
      item: itemJson(row),
      override: { prev_status: row.prev_status, new_status: status, by: user.username, reason: reason.trim() },
    });
  } catch (e) {
    if (e instanceof TxAbort) {
      const p = e.payload as { status: number; code: string; message: string };
      return jsonError(p.status, p.message, { code: p.code });
    }
    console.error('[api/override] failed', e);
    return jsonError(500, 'แก้ผลไม่สำเร็จ', { code: 'G8' });
  }
}

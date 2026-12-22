/** StormEye · GET /api/results/[id]/image → ไบต์ภาพของรายการ ตามสิทธิ์ G12 (staff เฉพาะหน่วยงานตัวเอง · reviewer ทุกหน่วยงาน) · B07 */
import { type NextRequest } from 'next/server';
import { canViewUnit } from '../../../../../lib/rules';
import { requireUser, jsonError } from '../../../_lib/auth';
import { q } from '../../../_lib/db';
import { UUID_RE } from '../../../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireUser(req, 'view_results');
  if (g.res) return g.res;
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError(404, 'ไม่พบรายการ');
  const rows = await q<{ unit: string; mime_type: string; image_bytes: Buffer | null }>(
    `SELECT unit, mime_type, image_bytes FROM items WHERE id = $1`,
    [id],
  );
  const r = rows[0];
  if (!r || !r.image_bytes) return jsonError(404, 'ไม่พบรายการ');
  if (!canViewUnit(g.user, r.unit)) return jsonError(403, 'ไม่มีสิทธิ์ดูรายการนี้');
  return new Response(new Uint8Array(r.image_bytes), {
    status: 200,
    headers: { 'Content-Type': r.mime_type, 'Cache-Control': 'private, max-age=300' },
  });
}

/**
 * StormEye · GET /api/telemetry (B07) · ผู้ดูแลระบบเท่านั้น (G12)
 *  - pending = รายการปกติ QUEUED + PROCESSING (ค่าเดียวกับ P ของ G6) → telemetry-pending
 *  - upstreams[] 1 แถวต่อ upstream: upstream (= X-Upstream) · state up/down · count (คำตอบตั้งแต่ reset)
 *    down เมื่อคำขอล่าสุดไป upstream นั้นล้มเหลว หรือไม่มีคำตอบจาก upstream นั้นใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี
 */
import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '../_lib/auth';
import { q } from '../_lib/db';
import { NO_STORE } from '../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const g = await requireUser(req, 'view_telemetry');
  if (g.res) return g.res;

  const [p] = await q<{ pending: number; urgent_pending: number; processing: number }>(
    `SELECT count(*) FILTER (WHERE urgent = false)::int AS pending,
            count(*) FILTER (WHERE urgent = true)::int  AS urgent_pending,
            count(*) FILTER (WHERE status = 'PROCESSING')::int AS processing
       FROM items WHERE status IN ('QUEUED','PROCESSING')`,
  );
  const ups = await q<{
    upstream: string;
    response_count: number;
    last_ok: boolean | null;
    last_response_at: Date | null;
    last_attempt_at: Date | null;
    state: 'up' | 'down';
  }>(
    `WITH s AS (
       SELECT u.*, (u.last_response_at IS NOT NULL AND u.last_response_at > now() - interval '30 seconds') AS fresh
         FROM upstream_stats u)
     SELECT s.upstream, s.response_count, s.last_ok, s.last_response_at, s.last_attempt_at,
            CASE WHEN s.last_ok IS FALSE THEN 'down'
                 WHEN NOT s.fresh AND EXISTS (SELECT 1 FROM s o WHERE o.upstream <> s.upstream AND o.fresh) THEN 'down'
                 ELSE 'up' END AS state
       FROM s ORDER BY s.upstream`,
  );
  const ds = await q<{ paused: boolean; next_seq: string; urgent_streak: number }>(
    `SELECT paused, next_seq, urgent_streak FROM dispatcher_state WHERE id = 1`,
  );

  return NextResponse.json(
    {
      ok: true,
      pending: p?.pending ?? 0,
      urgent_pending: p?.urgent_pending ?? 0,
      processing: p?.processing ?? 0,
      upstreams: ups.map((u) => ({
        upstream: u.upstream,
        state: u.state,
        count: Number(u.response_count),
        last_ok: u.last_ok,
        last_response_at: u.last_response_at ? new Date(u.last_response_at).toISOString() : null,
        last_attempt_at: u.last_attempt_at ? new Date(u.last_attempt_at).toISOString() : null,
      })),
      dispatcher: ds[0]
        ? { paused: ds[0].paused, last_seq: Number(ds[0].next_seq), urgent_streak: ds[0].urgent_streak }
        : null,
      ai_mode: process.env.AI_MODE || 'mock',
      server_time_utc: new Date().toISOString(),
    },
    { headers: NO_STORE },
  );
}

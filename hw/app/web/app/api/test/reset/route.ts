/**
 * StormEye · POST /api/test/reset (B07) · ต้อง ENABLE_TEST_API=1 (ไม่เช่นนั้น 404) และ X-Test-Key (ผิด → 403)
 * ล้างรายการ ผล ประวัติแก้ผล (รายงานคิดจากรายการ จึงหายตาม) · คงบัญชีผู้ใช้และ session
 * ล้าง upstream_stats · dispatcher_paused=false · urgent_streak=0 · next_seq (data-seq ล่าสุด) = 0 → รายการแรกที่หยิบได้ 1
 * ถือ advisory lock ของการรับชุด (9006) และการหยิบงาน (9004) ระหว่างล้าง กันแข่งกับ submit/Dispatcher
 */
import { NextResponse } from 'next/server';
import { LOCK_DISPATCH, LOCK_SUBMIT, ensureReady, kickDispatcher, withTx } from '../../_lib/db';
import { testApiGuard } from '../../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const denied = testApiGuard(req);
  if (denied) return denied;
  await ensureReady();
  await withTx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_SUBMIT]);
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_DISPATCH]);
    await c.query('TRUNCATE TABLE overrides, items, batches, upstream_stats');
    await c.query('ALTER SEQUENCE items_enqueue_order_seq RESTART WITH 1');
    await c.query(
      `INSERT INTO dispatcher_state (id, paused, next_seq, urgent_streak, updated_at)
       VALUES (1, false, 0, 0, now())
       ON CONFLICT (id) DO UPDATE SET paused = false, next_seq = 0, urgent_streak = 0, updated_at = now()`,
    );
    await c.query(
      `INSERT INTO system_state (key, value, updated_at)
       VALUES ('dispatcher_paused', 'false', now()), ('urgent_streak', '0', now()), ('last_dispatch_seq', '0', now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    );
  });
  kickDispatcher();
  return NextResponse.json({ ok: true, paused: false, next_seq: 0, urgent_streak: 0 });
}

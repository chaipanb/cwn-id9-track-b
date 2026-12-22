/**
 * StormEye · /api/test/dispatcher (B07) · ต้อง ENABLE_TEST_API=1 (ไม่เช่นนั้น 404) และ X-Test-Key (ผิด → 403)
 *  - POST {"paused": true|false} → หยุด/เปิด Dispatcher (เขียน dispatcher_state.paused ใต้ lock 9004 เดียวกับการหยิบ)
 *  - GET → สถานะปัจจุบัน
 */
import { NextResponse } from 'next/server';
import { LOCK_DISPATCH, ensureReady, kickDispatcher, q, withTx } from '../../_lib/db';
import { testApiGuard } from '../../_lib/common';
import { jsonError } from '../../_lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function toBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === '1' || v === 1) return true;
  if (v === 'false' || v === '0' || v === 0) return false;
  return null;
}

async function state() {
  const r = await q<{ paused: boolean; next_seq: string; urgent_streak: number }>(
    `SELECT paused, next_seq, urgent_streak FROM dispatcher_state WHERE id = 1`,
  );
  const s = r[0];
  return { paused: s?.paused ?? false, next_seq: Number(s?.next_seq ?? 0), urgent_streak: s?.urgent_streak ?? 0 };
}

export async function GET(req: Request) {
  const denied = testApiGuard(req);
  if (denied) return denied;
  await ensureReady();
  return NextResponse.json({ ok: true, ...(await state()) });
}

export async function POST(req: Request) {
  const denied = testApiGuard(req);
  if (denied) return denied;
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    /* handled below */
  }
  const paused = toBool(body?.paused);
  if (paused === null) return jsonError(400, 'ต้องส่ง {"paused": true} หรือ {"paused": false}');
  await ensureReady();
  await withTx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_DISPATCH]);
    await c.query(
      `INSERT INTO dispatcher_state (id, paused, updated_at) VALUES (1, $1, now())
       ON CONFLICT (id) DO UPDATE SET paused = EXCLUDED.paused, updated_at = now()`,
      [paused],
    );
    await c.query(
      `INSERT INTO system_state (key, value, updated_at) VALUES ('dispatcher_paused', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [String(paused)],
    );
  });
  if (!paused) kickDispatcher();
  return NextResponse.json({ ok: true, ...(await state()) });
}

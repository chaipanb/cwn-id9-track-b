/** StormEye · GET /api/health → 200 {"status":"ok"} เมื่อต่อ db ได้ · migrate และ seed บัญชีเสร็จ (B07) */
import { NextResponse } from 'next/server';
import { ensureReady, q } from '../_lib/db';
import { NO_STORE } from '../_lib/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureReady();
    const r = await q<{ n: string }>(
      `SELECT count(*)::int AS n FROM users WHERE username IN ('staff1','staff2','reviewer1','admin1')`,
    );
    if (Number(r[0]?.n) < 4) return NextResponse.json({ status: 'starting' }, { status: 503, headers: NO_STORE });
    return NextResponse.json({ status: 'ok' }, { status: 200, headers: NO_STORE });
  } catch (e) {
    return NextResponse.json(
      { status: 'error', error: (e as Error).message },
      { status: 503, headers: NO_STORE },
    );
  }
}

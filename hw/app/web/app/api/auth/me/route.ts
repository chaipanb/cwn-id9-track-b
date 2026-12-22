/** StormEye · GET /api/auth/me → 200 {ok, user, permissions} · ไม่ล็อกอิน 401 (B07) */
import { NextResponse, type NextRequest } from 'next/server';
import { can, type Action } from '../../../../lib/rules';
import { currentUser, jsonError, landingPath } from '../../_lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIONS: Action[] = [
  'submit',
  'view_results',
  'view_all_units',
  'view_batch',
  'override',
  'view_report',
  'export_csv',
  'view_telemetry',
];

export async function GET(req: NextRequest) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, 'กรุณาเข้าสู่ระบบ');
  const permissions = Object.fromEntries(ACTIONS.map((a) => [a, can(user.role, a)]));
  return NextResponse.json(
    { ok: true, user, permissions, home: landingPath(user.role) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

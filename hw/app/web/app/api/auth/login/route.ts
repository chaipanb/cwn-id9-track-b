/**
 * StormEye · POST /api/auth/login (B07)
 * รับ JSON {username, password} หรือฟอร์ม (urlencoded/multipart)
 *  - JSON: 200 {ok, user, redirect} + cookie · ผิด → 401 {ok:false, error}
 *  - ฟอร์ม HTML (ไม่ใช้ JS): 303 ไปหน้าแรกของบทบาท · ผิด → 303 /login?error=1
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ensureReady, q } from '../../_lib/db';
import { createSession, jsonError, landingPath, setSessionCookie, verifyPassword } from '../../_lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BAD_LOGIN = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';

export async function POST(req: NextRequest) {
  const ctype = req.headers.get('content-type') || '';
  const isForm = ctype.includes('application/x-www-form-urlencoded') || ctype.includes('multipart/form-data');
  let username = '';
  let password = '';
  try {
    if (isForm) {
      const f = await req.formData();
      username = String(f.get('username') ?? '');
      password = String(f.get('password') ?? '');
    } else {
      const b = await req.json();
      username = String(b?.username ?? '');
      password = String(b?.password ?? '');
    }
  } catch {
    return jsonError(400, 'รูปแบบคำขอไม่ถูกต้อง');
  }
  username = username.trim();

  const fail = () =>
    isForm ? NextResponse.redirect(new URL('/login?error=1', req.url), 303) : jsonError(401, BAD_LOGIN);

  if (!username || !password) return fail();
  await ensureReady();
  const rows = await q<{ id: string; username: string; role: string; unit: string | null; password_hash: string }>(
    `SELECT id, username, role, unit, password_hash FROM users WHERE username = $1`,
    [username],
  );
  const u = rows[0];
  if (!u || !(await verifyPassword(password, u.password_hash))) return fail();

  const token = await createSession(u.id);
  const redirect = landingPath(u.role);
  const user = { id: u.id, username: u.username, role: u.role, unit: u.unit };
  const res = isForm
    ? NextResponse.redirect(new URL(redirect, req.url), 303)
    : NextResponse.json({ ok: true, user, redirect });
  return setSessionCookie(res, token);
}

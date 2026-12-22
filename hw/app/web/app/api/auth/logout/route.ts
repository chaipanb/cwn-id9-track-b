/** StormEye · POST /api/auth/logout (GET ใช้ได้ด้วย → 303 /login) · ลบ session และ cookie (B07) */
import { NextResponse, type NextRequest } from 'next/server';
import { q } from '../../_lib/db';
import { clearSessionCookie, sessionToken } from '../../_lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function drop(req: NextRequest) {
  const token = sessionToken(req);
  if (token) {
    try {
      await q(`DELETE FROM sessions WHERE token = $1`, [token]);
    } catch {
      /* db ไม่พร้อมก็ยังล้าง cookie */
    }
  }
}

export async function POST(req: NextRequest) {
  await drop(req);
  return clearSessionCookie(NextResponse.json({ ok: true, redirect: '/login' }));
}

export async function GET(req: NextRequest) {
  await drop(req);
  return clearSessionCookie(NextResponse.redirect(new URL('/login', req.url), 303));
}

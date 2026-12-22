/**
 * StormEye · session + RBAC (G12) สำหรับ API routes (B07)
 *
 * cookie `stormeye_session` (httpOnly · SameSite=Lax · 12 ชม.) → ตาราง sessions
 * requireUser(req, action?) คืน { user } หรือ { res } (401 ไม่ล็อกอิน · 403 ไม่มีสิทธิ์)
 */
import { randomBytes, scryptSync, pbkdf2Sync, createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { can, type Action, type Role } from '../../../lib/rules';
import { ensureReady, q } from './db';

export const SESSION_COOKIE = 'stormeye_session';
export const SESSION_TTL_SEC = 12 * 60 * 60;

export interface SessionUser {
  id: string;
  username: string;
  role: Role;
  unit: string | null;
}

export function jsonError(status: number, message: string, extra: Record<string, unknown> = {}, headers?: HeadersInit) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status, headers });
}

function readToken(req: NextRequest | Request): string | null {
  const anyReq = req as NextRequest;
  const fromCookies = anyReq.cookies?.get?.(SESSION_COOKIE)?.value;
  if (fromCookies) return fromCookies;
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE) return decodeURIComponent(v.join('='));
  }
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim() || null;
  return null;
}

export async function currentUser(req: NextRequest | Request): Promise<SessionUser | null> {
  const token = readToken(req);
  if (!token) return null;
  await ensureReady();
  const rows = await q<SessionUser>(
    `SELECT u.id, u.username, u.role, u.unit
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = $1 AND s.expires_at > now()`,
    [token],
  );
  return rows[0] ?? null;
}

export type Guard = { user: SessionUser; res?: undefined } | { user?: undefined; res: NextResponse };

/** G12: ไม่ล็อกอิน → 401 · ล็อกอินแต่บทบาทไม่มีสิทธิ์ action → 403 */
export async function requireUser(req: NextRequest | Request, ...actions: Action[]): Promise<Guard> {
  const user = await currentUser(req);
  if (!user) return { res: jsonError(401, 'กรุณาเข้าสู่ระบบ') };
  if (actions.length && !actions.some((a) => can(user.role, a))) {
    return { res: jsonError(403, 'ไม่มีสิทธิ์ใช้งานส่วนนี้') };
  }
  return { user };
}

/** หน้าแรกของแต่ละบทบาท (ใช้หลังล็อกอิน) */
export function landingPath(role: Role | string): string {
  if (role === 'staff') return '/submit';
  if (role === 'reviewer') return '/results';
  if (role === 'admin') return '/telemetry';
  return '/login';
}

// ───────────────────────────── password ─────────────────────────────

function safeEq(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * ตรวจรหัสผ่านกับ hash หลายรูปแบบ เผื่อ seed ของบล็อกอื่น:
 * bcrypt/md5-crypt ($2*, $1$) ตรวจด้วย pgcrypto crypt() · scrypt$… · pbkdf2… · sha256 hex · ข้อความตรง
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  try {
    if (/^\$(2[abxy]?|1)\$/.test(hash)) {
      const r = await q<{ ok: boolean }>(`SELECT crypt($1, $2) = $2 AS ok`, [password, hash]);
      return !!r[0]?.ok;
    }
    const parts = hash.split(/[$:]/).filter(Boolean);
    if (parts[0] === 'scrypt') {
      // scrypt$salt$hash · scrypt$N$r$p$salt$hash · (hex หรือ base64)
      const [salt, digest] = parts.slice(-2);
      const nums = parts.slice(1, -2).map(Number);
      const want = Buffer.from(digest, /^[0-9a-f]+$/i.test(digest) ? 'hex' : 'base64');
      const opts = nums.length === 3 ? { N: nums[0], r: nums[1], p: nums[2] } : undefined;
      const got = scryptSync(password, salt, want.length, opts);
      return safeEq(got, want);
    }
    if (parts[0]?.startsWith('pbkdf2')) {
      // pbkdf2[_sha256]$iter$salt$hash
      const digestAlg = parts[0].includes('sha512') ? 'sha512' : 'sha256';
      const [iter, salt, digest] = parts.slice(1);
      const want = Buffer.from(digest, /^[0-9a-f]+$/i.test(digest) ? 'hex' : 'base64');
      return safeEq(pbkdf2Sync(password, salt, Number(iter), want.length, digestAlg), want);
    }
    if (parts[0] === 'sha256' && parts.length === 3) {
      const [, salt, digest] = parts;
      return safeEq(Buffer.from(createHash('sha256').update(salt + password).digest('hex')), Buffer.from(digest));
    }
    if (/^[0-9a-f]{64}$/i.test(hash)) {
      return safeEq(Buffer.from(createHash('sha256').update(password).digest('hex')), Buffer.from(hash.toLowerCase()));
    }
    return safeEq(Buffer.from(password), Buffer.from(hash));
  } catch {
    return false;
  }
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('hex');
  await q(`DELETE FROM sessions WHERE expires_at <= now()`);
  await q(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [token, userId, SESSION_TTL_SEC],
  );
  return token;
}

export function setSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SEC,
    secure: process.env.COOKIE_SECURE === '1',
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}

export function sessionToken(req: NextRequest | Request): string | null {
  return readToken(req);
}

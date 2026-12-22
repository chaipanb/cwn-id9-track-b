/**
 * StormEye · ตัวช่วยฝั่งเซิร์ฟเวอร์ของหน้าเว็บ (B08)
 *
 * หน้าเว็บเรียก route handler ของ B07 ตรง ๆ (ไม่ผ่าน HTTP) ด้วย NextRequest ที่แนบ cookie ของผู้ใช้
 * จึงใช้ SQL · RBAC (G12) · การจัดรูป JSON ชุดเดียวกับ API ทุกประการ
 */
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { notFound, redirect } from 'next/navigation';
import { can, type Action } from '../../lib/rules';
import { currentUser, SESSION_COOKIE, type SessionUser } from '../api/_lib/auth';

const INTERNAL_ORIGIN = 'http://stormeye.internal';

/** NextRequest ภายในที่แนบ cookie session ของผู้ใช้ปัจจุบัน */
export async function internalRequest(path: string): Promise<NextRequest> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const headers: Record<string, string> = {};
  if (token) headers.cookie = `${SESSION_COOKIE}=${token}`;
  return new NextRequest(new URL(path, INTERNAL_ORIGIN), { headers });
}

/** ผู้ใช้ที่ล็อกอินอยู่ (db ไม่พร้อม → null) */
export async function pageUser(): Promise<SessionUser | null> {
  try {
    return await currentUser(await internalRequest('/'));
  } catch (e) {
    console.error('[ui] currentUser failed', e);
    return null;
  }
}

/**
 * G12 ของหน้าเว็บ: ไม่ล็อกอิน → /login?next=<path> · ล็อกอินแต่ไม่มีสิทธิ์ → /login?denied=<path>
 * (ข้อกำหนด: ผู้ที่ไม่มีสิทธิ์ต้องถูกพากลับ /login หรือได้ 403)
 */
export async function requirePage(path: string, ...actions: Action[]): Promise<SessionUser> {
  const user = await pageUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (actions.length && !actions.some((a) => can(user.role, a))) {
    redirect(`/login?denied=${encodeURIComponent(path)}`);
  }
  return user;
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response> | Response;

/**
 * เรียก route handler แล้วแปลงผล · 401 → /login · 403 → /login?denied · 404 → notFound()
 * คืน JSON ของคำตอบ 2xx
 */
export async function callApi<T, C = undefined>(
  handler: Handler<C>,
  apiPath: string,
  pagePath: string,
  ctx?: C,
): Promise<T> {
  const res = await handler(await internalRequest(apiPath), ctx as C);
  if (res.status === 401) redirect(`/login?next=${encodeURIComponent(pagePath)}`);
  if (res.status === 403) redirect(`/login?denied=${encodeURIComponent(pagePath)}`);
  if (res.status === 404) notFound();
  const body = (await res.json().catch(() => null)) as T | null;
  if (!res.ok || body === null) {
    const msg = (body as { error?: string } | null)?.error ?? `HTTP ${res.status}`;
    throw new Error(`${apiPath}: ${msg}`);
  }
  return body;
}

/** build-stamp: STUDENT_TAG · AI_MODE · commit สั้น · เวลา UTC ของเซิร์ฟเวอร์ · (gpu) instance id ของ Vast.ai */
export interface BuildInfo {
  tag: string;
  aiMode: string;
  commit: string;
  utc: string;
  instance: string | null;
}

export function buildInfo(): BuildInfo {
  const env = process.env;
  const rawCommit =
    env.GIT_COMMIT || env.COMMIT_SHA || env.SOURCE_COMMIT || env.BUILD_COMMIT || env.NEXT_PUBLIC_GIT_COMMIT || '';
  const commit = rawCommit.trim() ? rawCommit.trim().slice(0, 7) : 'nogit';
  const aiMode = env.AI_MODE || 'mock';
  const instance =
    aiMode === 'gpu'
      ? env.VAST_INSTANCE_ID || env.VAST_CONTAINERLABEL || env.CONTAINER_ID || 'unknown'
      : env.VAST_INSTANCE_ID || null;
  return {
    tag: env.STUDENT_TAG || 'hw-9b-yxyyt5',
    aiMode,
    commit,
    utc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    instance,
  };
}
